import type { SpeechErrorKind, SpeechHandlers, SpeechToText } from './SpeechToText'

/** Reconhecimento de fala controlado pelo teste: o teste "fala" chamando os métodos. */
export class FakeSpeechToText implements SpeechToText {
  readonly supported: boolean
  #handlers: SpeechHandlers | null = null
  startCalls = 0
  stopCalls = 0

  constructor({ supported = true }: { supported?: boolean } = {}) {
    this.supported = supported
  }

  get listening(): boolean {
    return this.#handlers !== null
  }

  start(handlers: SpeechHandlers): void {
    this.startCalls++
    this.#handlers = handlers
  }

  stop(): void {
    this.stopCalls++
    this.end()
  }

  partial(text: string): void {
    this.#handlers?.onPartial(text)
  }

  final(text: string): void {
    this.#handlers?.onFinal(text)
  }

  error(kind: SpeechErrorKind): void {
    this.#handlers?.onError(kind)
  }

  end(): void {
    const handlers = this.#handlers
    this.#handlers = null
    handlers?.onEnd()
  }
}
