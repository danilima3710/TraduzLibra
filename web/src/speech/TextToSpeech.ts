/**
 * Texto em português → voz (R9). O app conhece só esta interface; `WebTextToSpeech` usa a
 * síntese de voz do navegador e `FakeTextToSpeech` serve para testes.
 */
export interface TextToSpeech {
  /** `false` quando o navegador não tem síntese de voz. */
  readonly supported: boolean
  /** Fala o texto depois do que já está na fila. */
  speak(text: string): void
  /** Para de falar e esvazia a fila. */
  cancel(): void
}
