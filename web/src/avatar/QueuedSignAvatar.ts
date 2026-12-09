import type { AvatarState, SignAvatar, SignResult } from './SignAvatar'

interface QueueItem {
  text: string
  resolve: (result: SignResult) => void
}

/**
 * Fila e máquina de estados comuns a todos os avatares.
 *
 * O spike #1 mostrou que enviar uma frase ao VLibras interrompe a que está tocando,
 * então a fila garante uma frase por vez. As subclasses só implementam
 * `loadAvatar()` e `signOne()`.
 */
export abstract class QueuedSignAvatar implements SignAvatar {
  #state: AvatarState = 'idle'
  #listeners = new Set<(state: AvatarState) => void>()
  #queue: QueueItem[] = []
  #current: AbortController | null = null
  #loading: Promise<void> | null = null
  #loaded = false
  #draining = false

  /** Carrega o avatar de verdade. Deve rejeitar se não ficar pronto. */
  protected abstract loadAvatar(): Promise<void>

  /**
   * Sinaliza uma frase e resolve quando ela termina. Quando `signal` é abortado,
   * deve liberar o que estiver usando; a fila já trata a frase como cancelada.
   */
  protected abstract signOne(text: string, signal: AbortSignal): Promise<SignResult>

  get state(): AvatarState {
    return this.#state
  }

  onStateChange(listener: (state: AvatarState) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  load(): Promise<void> {
    if (!this.#loading) {
      this.#setState('loading')
      this.#loading = this.loadAvatar().then(
        () => {
          this.#loaded = true
          this.#setState('ready')
          void this.#drain()
        },
        (error: unknown) => {
          this.#loading = null
          this.#setState('error')
          throw error
        },
      )
    }
    return this.#loading
  }

  translate(text: string): Promise<SignResult> {
    const trimmed = text.trim()
    if (!trimmed) return Promise.resolve('failed')

    return new Promise((resolve) => {
      this.#queue.push({ text: trimmed, resolve })
      void this.#drain()
    })
  }

  cancel(): void {
    for (const item of this.#queue.splice(0)) item.resolve('cancelled')
    this.#current?.abort()
  }

  async #drain(): Promise<void> {
    if (this.#draining || !this.#loaded) return
    this.#draining = true

    try {
      for (let item = this.#queue.shift(); item; item = this.#queue.shift()) {
        const controller = new AbortController()
        this.#current = controller
        this.#setState('signing')

        const result = await Promise.race([
          this.signOne(item.text, controller.signal).catch((): SignResult => 'failed'),
          whenAborted(controller.signal),
        ])

        this.#current = null
        item.resolve(controller.signal.aborted ? 'cancelled' : result)
      }
    } finally {
      this.#draining = false
      this.#setState('ready')
    }
  }

  #setState(state: AvatarState): void {
    if (state === this.#state) return
    this.#state = state
    for (const listener of this.#listeners) listener(state)
  }
}

function whenAborted(signal: AbortSignal): Promise<SignResult> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve('cancelled')
    else signal.addEventListener('abort', () => resolve('cancelled'), { once: true })
  })
}
