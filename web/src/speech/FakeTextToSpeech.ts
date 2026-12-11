import type { TextToSpeech } from './TextToSpeech'

/** Voz falsa: guarda o que foi falado. */
export class FakeTextToSpeech implements TextToSpeech {
  readonly supported: boolean
  readonly spoken: string[] = []
  cancelCalls = 0

  constructor({ supported = true }: { supported?: boolean } = {}) {
    this.supported = supported
  }

  speak(text: string): void {
    this.spoken.push(text)
  }

  cancel(): void {
    this.cancelCalls++
  }
}
