import { QueuedSignAvatar } from '../QueuedSignAvatar'
import type { SignResult } from '../SignAvatar'
import { isPlaying, parseUnityEvent, UNITY_EVENT } from './unityEvents'

/**
 * Avatar VLibras usando o widget oficial, sem cópia do código (ADR-0003, spike #1).
 *
 * O widget não tem API de tradução. Quando aberto, ele traduz qualquer texto da página
 * que recebe um clique. Então: a frase vai para um elemento de legenda e disparamos nele
 * um clique sintético. Início e fim da sinalização vêm dos eventos do player Unity.
 */

export const VLIBRAS_DEFAULT_PATH = 'https://vlibras.gov.br/app'

/**
 * Flag interna do widget (src/widget/utils/text-capture/index.ts): cliques com ela são
 * ignorados pela captura de texto. NÃO é API pública: se mudar, os botões do app deixam
 * de funcionar com o widget aberto. Coberto pelo teste de fumaça previsto no ADR-0003.
 */
export const VLIBRAS_IGNORE_CLICK_FLAG = '__vlibrasSyntheticClick'

export interface VLibrasAvatarOptions {
  /** Endereço do widget. Padrão: produção do governo. */
  path?: string
  /** Janela onde o widget roda. Padrão: `window`. Útil em testes. */
  window?: Window
  /** Carrega um script. Padrão: injeta `<script>` no `<head>`. */
  loadScript?: (src: string) => Promise<void>
  /** Tempo máximo até o player avisar que carregou. */
  loadTimeoutMs?: number
  /** Tempo máximo entre o envio e o início da sinalização. */
  startTimeoutMs?: number
  /** Tempo máximo de sinalização de uma frase. */
  signTimeoutMs?: number
}

interface VLibrasGlobals {
  VLibras?: { Widget?: new (path: string) => unknown }
  VLibrasWidget?: { open?: (auto?: boolean) => void }
}

/** Cliques sintéticos disparados por qualquer VLibrasAvatar: esses o widget deve traduzir. */
const ownClicks = new WeakSet<Event>()
/** Janelas que já têm a proteção; uma por janela, mesmo com vários avatares. */
const guardedWindows = new WeakSet<Window>()

/**
 * Com o widget aberto, ele intercepta cliques em qualquer texto ou botão da página
 * (preventDefault + stopPropagation) e os traduz. Este listener roda antes, em captura
 * no `window`, e marca todo clique que não é nosso para o widget ignorar.
 */
function installClickGuard(win: Window): void {
  if (guardedWindows.has(win)) return
  guardedWindows.add(win)

  win.addEventListener(
    'click',
    (event) => {
      if (ownClicks.has(event) || VLIBRAS_IGNORE_CLICK_FLAG in event) return
      Object.defineProperty(event, VLIBRAS_IGNORE_CLICK_FLAG, { value: true })
    },
    true,
  )
}

export class VLibrasAvatar extends QueuedSignAvatar {
  readonly #win: Window
  readonly #path: string
  readonly #origin: string
  readonly #loadScript: (src: string) => Promise<void>
  readonly #loadTimeoutMs: number
  readonly #startTimeoutMs: number
  readonly #signTimeoutMs: number

  #caption: HTMLElement | null = null

  constructor(options: VLibrasAvatarOptions = {}) {
    super()
    this.#win = options.window ?? window
    this.#path = (options.path ?? VLIBRAS_DEFAULT_PATH).replace(/\/+$/, '')
    this.#origin = new URL(this.#path).origin
    this.#loadScript = options.loadScript ?? ((src) => injectScript(this.#win.document, src))
    this.#loadTimeoutMs = options.loadTimeoutMs ?? 30_000
    this.#startTimeoutMs = options.startTimeoutMs ?? 15_000
    this.#signTimeoutMs = options.signTimeoutMs ?? 120_000
  }

  protected async loadAvatar(): Promise<void> {
    installClickGuard(this.#win)

    // Começa a ouvir antes de abrir, para não perder o aviso de carregamento.
    const loaded = this.#waitForUnityEvent(UNITY_EVENT.LOADED, this.#loadTimeoutMs)
    try {
      await this.#loadScript(`${this.#path}/vlibras-plugin.js`)

      const globals = this.#win as unknown as VLibrasGlobals
      const Widget = globals.VLibras?.Widget
      if (!Widget) throw new Error('O script do VLibras não expôs VLibras.Widget')

      new Widget(this.#path)
      const open = globals.VLibrasWidget?.open
      if (!open) throw new Error('O script do VLibras não expôs VLibrasWidget.open')
      open(true)

      await loaded.promise
    } finally {
      loaded.dispose()
    }
  }

  protected signOne(text: string, signal: AbortSignal): Promise<SignResult> {
    const caption = this.#ensureCaption()
    caption.textContent = text

    return new Promise((resolve) => {
      let started = false
      let signTimer: ReturnType<typeof setTimeout> | undefined

      const finish = (result: SignResult) => {
        this.#win.removeEventListener('message', onMessage)
        signal.removeEventListener('abort', onAbort)
        clearTimeout(startTimer)
        clearTimeout(signTimer)
        resolve(result)
      }

      // O widget primeiro para o que estava tocando ("False"), depois toca a frase ("True")
      // e termina ("False"). Só o "False" depois de um "True" encerra a frase.
      const onMessage = (message: MessageEvent) => {
        const event = parseUnityEvent(message, this.#origin)
        if (event?.event !== UNITY_EVENT.PLAYING_STATE) return

        if (isPlaying(event.data)) {
          if (started) return
          started = true
          clearTimeout(startTimer)
          signTimer = setTimeout(() => finish('failed'), this.#signTimeoutMs)
        } else if (started) {
          finish('signed')
        }
      }
      const onAbort = () => finish('cancelled')
      const startTimer = setTimeout(() => finish('failed'), this.#startTimeoutMs)

      this.#win.addEventListener('message', onMessage)
      signal.addEventListener('abort', onAbort, { once: true })

      const click = new (this.#win as Window & typeof globalThis).MouseEvent('click', { bubbles: true, cancelable: true })
      ownClicks.add(click)
      caption.dispatchEvent(click)
    })
  }

  /** Elemento que recebe a frase e o clique. Fica fora da tela e escondido de leitores de tela. */
  #ensureCaption(): HTMLElement {
    if (this.#caption?.isConnected) return this.#caption

    const doc = this.#win.document
    const caption = doc.createElement('p')
    caption.dataset.traduzlibraAvatarCaption = ''
    caption.setAttribute('aria-hidden', 'true')
    Object.assign(caption.style, { position: 'fixed', left: '-10000px', top: '0', whiteSpace: 'nowrap' })
    doc.body.appendChild(caption)

    this.#caption = caption
    return caption
  }

  #waitForUnityEvent(name: string, timeoutMs: number) {
    let dispose = () => {}
    const promise = new Promise<void>((resolve, reject) => {
      const onMessage = (message: MessageEvent) => {
        if (parseUnityEvent(message, this.#origin)?.event === name) {
          dispose()
          resolve()
        }
      }
      const timer = setTimeout(() => {
        dispose()
        reject(new Error(`O player VLibras não respondeu em ${timeoutMs} ms`))
      }, timeoutMs)

      dispose = () => {
        clearTimeout(timer)
        this.#win.removeEventListener('message', onMessage)
      }
      this.#win.addEventListener('message', onMessage)
    })
    // Evita "unhandled rejection" se o carregamento do script falhar antes.
    promise.catch(() => {})
    return { promise, dispose: () => dispose() }
  }
}

function injectScript(doc: Document, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Não foi possível carregar ${src}`))
    doc.head.appendChild(script)
  })
}
