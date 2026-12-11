import type { TextToSpeech } from './TextToSpeech'

/** O que usamos de `window.speechSynthesis`; injetável nos testes. */
export interface Synthesis {
  speak(utterance: SpeechSynthesisUtterance): void
  cancel(): void
  getVoices(): SpeechSynthesisVoice[]
}

type MakeUtterance = (text: string) => SpeechSynthesisUtterance

const LANG = 'pt-BR'

/** Prefere uma voz do aparelho em pt-BR; depois qualquer pt-BR; depois qualquer português. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const br = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === 'pt-br')
  return br.find((v) => v.localService) ?? br[0] ?? voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ?? null
}

/**
 * Síntese de voz do navegador (Web Speech API). A voz escolhida é a do próprio aparelho quando
 * existe; algumas vozes do Chrome são geradas em servidores do Google (ver a tela Sobre).
 */
export class WebTextToSpeech implements TextToSpeech {
  readonly #synth: Synthesis | null
  readonly #make: MakeUtterance

  constructor(
    synth: Synthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null,
    make: MakeUtterance = (text) => new SpeechSynthesisUtterance(text),
  ) {
    this.#synth = synth
    this.#make = make
  }

  get supported(): boolean {
    return this.#synth !== null
  }

  speak(text: string): void {
    const clean = text.trim()
    if (!this.#synth || !clean) return
    const utterance = this.#make(clean)
    utterance.lang = LANG
    const voice = pickVoice(this.#synth.getVoices())
    if (voice) utterance.voice = voice
    this.#synth.speak(utterance)
  }

  cancel(): void {
    this.#synth?.cancel()
  }
}
