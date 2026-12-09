import type { SpeechErrorKind, SpeechHandlers, SpeechToText } from './SpeechToText'

/*
 * Tipos mínimos da Web Speech API: ela não está no lib.dom do TypeScript
 * porque ainda é prefixada (`webkitSpeechRecognition`) no Chrome e no Safari.
 */
interface RecognitionAlternative {
  transcript: string
}
interface RecognitionResult {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: RecognitionAlternative
}
interface RecognitionResultEvent {
  readonly resultIndex: number
  readonly results: { readonly length: number; [index: number]: RecognitionResult }
}
interface RecognitionErrorEvent {
  readonly error: string
}
export interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: RecognitionResultEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export type RecognitionConstructor = new () => Recognition

interface SpeechWindow {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

/** Erros da Web Speech API → o que a interface mostra. */
function toErrorKind(error: string): SpeechErrorKind {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'not-allowed'
    case 'no-speech':
      return 'no-speech'
    case 'audio-capture':
      return 'audio-capture'
    case 'network':
      return 'network'
    default:
      return 'unknown'
  }
}

/**
 * Reconhecimento de fala do navegador, em pt-BR, com resultados parciais.
 * No Chrome, o áudio é processado em servidores do Google (ADR-0004, ADR-0011).
 */
export class WebSpeechToText implements SpeechToText {
  readonly #Recognition: RecognitionConstructor | undefined
  #active: Recognition | null = null

  constructor(win: Window = window) {
    const w = win as unknown as SpeechWindow
    this.#Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition
  }

  get supported(): boolean {
    return this.#Recognition !== undefined
  }

  start(handlers: SpeechHandlers): void {
    if (!this.#Recognition) {
      handlers.onError('unknown')
      handlers.onEnd()
      return
    }
    this.#active?.abort()

    const recognition = new this.#Recognition()
    recognition.lang = 'pt-BR'
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1

    recognition.onresult = (event) => {
      let partial = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const transcript = result[0]?.transcript.trim() ?? ''
        if (!transcript) continue
        if (result.isFinal) handlers.onFinal(transcript)
        else partial = partial ? `${partial} ${transcript}` : transcript
      }
      if (partial) handlers.onPartial(partial)
    }
    recognition.onerror = (event) => handlers.onError(toErrorKind(event.error))
    recognition.onend = () => {
      if (this.#active === recognition) this.#active = null
      handlers.onEnd()
    }

    this.#active = recognition
    try {
      recognition.start()
    } catch {
      this.#active = null
      handlers.onError('unknown')
      handlers.onEnd()
    }
  }

  stop(): void {
    this.#active?.stop()
  }
}
