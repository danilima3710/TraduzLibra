/**
 * Da câmera aos sinais (ADR-0005, ADR-0007, ADR-0008): a cada quadro processado pelo MediaPipe,
 *
 * 1. reamostra para `fps` quadros/s pelo carimbo de tempo (mesma regra do treino);
 * 2. normaliza o quadro (`shoulder-center-width-v1`) e guarda os últimos `windowFrames`;
 * 3. a cada `strideFrames` quadros, classifica a janela e passa as probabilidades ao decodificador;
 * 4. traduz os eventos do decodificador para a máquina de estados da tela (ADR-0012).
 *
 * Não sabe nada de câmera nem de React: os testes passam quadros gravados.
 */
import type { RecognitionEvent } from './recognitionMachine'
import { labelToPortuguese, type ModelContract } from './contract'
import { SignDecoder, type DecoderEvent } from './decoder'
import { Normalizer, type RawFrame } from './normalize'
import type { SignClassifier } from './SignClassifier'

/** Escolhe o primeiro quadro em ou depois de cada instante k/fps (igual a `landmarks.Resampler`). */
export class Resampler {
  readonly #step: number
  #next = 0
  #started = false
  #origin = 0

  constructor(fps: number) {
    this.#step = 1000 / fps
  }

  take(tMs: number): boolean {
    if (!this.#started) {
      this.#started = true
      this.#origin = tMs
    }
    const t = tMs - this.#origin
    if (t + 1e-3 < this.#next) return false
    while (this.#next <= t + 1e-3) this.#next += this.#step
    return true
  }
}

export interface RecognizerStats {
  /** Janelas classificadas e o tempo da última inferência. */
  windows: number
  lastInferenceMs: number
  /** Janelas puladas porque a anterior ainda estava rodando. */
  skipped: number
}

export class SignRecognizer {
  readonly contract: ModelContract
  readonly #classifier: SignClassifier
  readonly #emit: (event: RecognitionEvent) => void
  readonly #now: () => number
  readonly #decoder: SignDecoder
  readonly #resampler: Resampler
  #normalizer: Normalizer | null = null
  #size = ''
  readonly #buffer: Float32Array[] = []
  #framesSinceWindow = 0
  #busy = false
  #showingCandidate = false
  readonly stats: RecognizerStats = { windows: 0, lastInferenceMs: 0, skipped: 0 }

  constructor(
    contract: ModelContract,
    classifier: SignClassifier,
    emit: (event: RecognitionEvent) => void,
    now: () => number = () => performance.now(),
  ) {
    this.contract = contract
    this.#classifier = classifier
    this.#emit = emit
    this.#now = now
    this.#decoder = new SignDecoder(contract.decoder)
    this.#resampler = new Resampler(contract.input.fps)
  }

  /**
   * Um quadro do MediaPipe. Devolve a promessa da classificação, quando este quadro fechou uma
   * janela (os testes esperam por ela; o app pode ignorar).
   */
  push(frame: RawFrame, timestampMs: number, width: number, height: number): Promise<void> | null {
    if (!this.#resampler.take(timestampMs)) return null
    const size = `${width}x${height}`
    if (!this.#normalizer || size !== this.#size) {
      // Mudou a resolução da câmera: recomeça a sequência.
      this.#normalizer = new Normalizer(width, height)
      this.#size = size
      this.#buffer.length = 0
      this.#framesSinceWindow = 0
    }
    const { windowFrames, strideFrames, featureCount } = this.contract.input
    this.#buffer.push(this.#normalizer.push(frame))
    if (this.#buffer.length > windowFrames) this.#buffer.shift()
    this.#framesSinceWindow++
    if (this.#buffer.length < windowFrames || this.#framesSinceWindow < strideFrames) return null
    this.#framesSinceWindow = 0

    if (this.#busy) {
      this.stats.skipped++
      return null
    }
    const window = new Float32Array(windowFrames * featureCount)
    this.#buffer.forEach((f, i) => window.set(f, i * featureCount))
    return this.#classify(window)
  }

  async #classify(window: Float32Array): Promise<void> {
    this.#busy = true
    const start = this.#now()
    try {
      const probs = await this.#classifier.classify(window)
      this.stats.lastInferenceMs = this.#now() - start
      this.stats.windows++
      this.#handle(this.#decoder.step(probs))
    } finally {
      this.#busy = false
    }
  }

  #handle(events: DecoderEvent[]): void {
    if (events.length === 0 && this.#showingCandidate) {
      this.#showingCandidate = false
      this.#emit({ type: 'sign/none' })
    }
    for (const e of events) {
      if (e.kind === 'candidate') {
        this.#showingCandidate = true
        this.#emit({ type: 'sign/candidate', label: labelToPortuguese(this.contract, e.label) })
      } else if (e.kind === 'recognized') {
        this.#showingCandidate = false
        this.#emit({
          type: 'sign/recognized',
          label: labelToPortuguese(this.contract, e.label),
          code: this.contract.labels[e.label],
        })
      } else {
        this.#showingCandidate = false
        this.#emit({ type: 'sign/rejected' })
      }
    }
  }
}
