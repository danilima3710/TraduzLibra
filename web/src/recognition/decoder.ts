/**
 * Decodificador temporal (ADR-0007), cópia fiel de `ml/src/traduzlibra_ml/decoder.py`.
 * Recebe as probabilidades de cada janela (classe 0 = "nenhum sinal") e emite eventos.
 */

export interface DecoderConfig {
  smoothingWindows: number
  minConsecutive: number
  threshold: number
}

export type DecoderEvent =
  | { kind: 'candidate'; window: number; label: number; confidence: number }
  | { kind: 'recognized'; window: number; label: number; confidence: number }
  | { kind: 'rejected'; window: number; label: 0; confidence: 0 }

const NONE = 0

export class SignDecoder {
  readonly config: DecoderConfig
  #history: ArrayLike<number>[] = []
  #leader = NONE
  #count = 0
  #lastEmitted = NONE
  #segmentWindows = 0
  #segmentEmitted = false
  #window = -1

  constructor(config: DecoderConfig) {
    this.config = config
  }

  step(probs: ArrayLike<number>): DecoderEvent[] {
    this.#window++
    this.#history.push(probs)
    if (this.#history.length > this.config.smoothingWindows) this.#history.shift()

    const classes = probs.length
    const avg = new Float64Array(classes)
    for (const p of this.#history) for (let c = 0; c < classes; c++) avg[c] += p[c]
    for (let c = 0; c < classes; c++) avg[c] /= this.#history.length
    let leader = 0
    for (let c = 1; c < classes; c++) if (avg[c] > avg[leader]) leader = c
    const confidence = avg[leader]
    const events: DecoderEvent[] = []

    if (leader === NONE) {
      if (this.#segmentWindows >= this.config.minConsecutive && !this.#segmentEmitted) {
        events.push({ kind: 'rejected', window: this.#window, label: 0, confidence: 0 })
      }
      this.#segmentWindows = 0
      this.#segmentEmitted = false
      this.#leader = NONE
      this.#count = 0
      this.#lastEmitted = NONE
      return events
    }

    this.#segmentWindows++
    if (confidence < this.config.threshold) {
      this.#leader = NONE
      this.#count = 0
      return events
    }

    if (leader !== this.#leader) {
      this.#leader = leader
      this.#count = 0
      if (leader !== this.#lastEmitted) this.#lastEmitted = NONE // outro sinal libera a repetição
    }
    this.#count++
    if (leader === this.#lastEmitted) return events
    if (this.#count >= this.config.minConsecutive) {
      events.push({ kind: 'recognized', window: this.#window, label: leader, confidence })
      this.#lastEmitted = leader
      this.#segmentEmitted = true
    } else {
      events.push({ kind: 'candidate', window: this.#window, label: leader, confidence })
    }
    return events
  }

  reset(): void {
    this.#history = []
    this.#leader = NONE
    this.#count = 0
    this.#lastEmitted = NONE
    this.#segmentWindows = 0
    this.#segmentEmitted = false
    this.#window = -1
  }
}
