/**
 * Fala em português → texto (R2, ADR-0004).
 *
 * O app conhece só esta interface. `WebSpeechToText` usa a Web Speech API do navegador;
 * `FakeSpeechToText` serve para testes.
 */

/** Motivo de uma falha, já traduzido para o que a interface precisa mostrar. */
export type SpeechErrorKind = 'not-allowed' | 'no-speech' | 'audio-capture' | 'network' | 'unknown'

export interface SpeechHandlers {
  /** Texto parcial enquanto a pessoa fala; substitui o parcial anterior. */
  onPartial(text: string): void
  /** Trecho confirmado. Pode vir mais de um por sessão. */
  onFinal(text: string): void
  onError(kind: SpeechErrorKind): void
  /** A sessão terminou (pausa na fala, `stop()` ou erro). Sempre é chamado. */
  onEnd(): void
}

export interface SpeechToText {
  /** `false` quando o navegador não tem reconhecimento de fala (ex.: Firefox). */
  readonly supported: boolean
  /** Começa a ouvir. Se já estava ouvindo, encerra a sessão anterior antes. */
  start(handlers: SpeechHandlers): void
  /** Para de ouvir; o reconhecedor ainda entrega o que já ouviu e chama `onEnd`. */
  stop(): void
}
