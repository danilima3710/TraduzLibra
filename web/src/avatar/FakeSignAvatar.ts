import { QueuedSignAvatar } from './QueuedSignAvatar'
import type { SignResult } from './SignAvatar'

export interface FakeSignAvatarOptions {
  /** Tempo de carregamento simulado. */
  loadDelayMs?: number
  /** Tempo simulado por palavra (o VLibras leva cerca de 1 s por sinal). */
  msPerWord?: number
  /** Faz `load()` falhar, para testar o estado de erro. */
  failLoad?: boolean
}

/** Avatar sem rede, para testes e para desenvolver a interface. Guarda o que "sinalizou". */
export class FakeSignAvatar extends QueuedSignAvatar {
  readonly signed: string[] = []
  readonly #loadDelayMs: number
  readonly #msPerWord: number
  readonly #failLoad: boolean

  constructor(options: FakeSignAvatarOptions = {}) {
    super()
    this.#loadDelayMs = options.loadDelayMs ?? 0
    this.#msPerWord = options.msPerWord ?? 0
    this.#failLoad = options.failLoad ?? false
  }

  protected loadAvatar(): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => (this.#failLoad ? reject(new Error('falha simulada')) : resolve()), this.#loadDelayMs)
    })
  }

  protected signOne(text: string, signal: AbortSignal): Promise<SignResult> {
    const words = text.split(/\s+/).length
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.signed.push(text)
        resolve('signed')
      }, words * this.#msPerWord)
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    })
  }
}
