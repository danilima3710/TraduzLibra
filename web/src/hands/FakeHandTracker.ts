import type { HandFrame, HandTracker, Point } from './HandTracker'

/** Mão parada no meio do quadro: 21 pontos. */
export const FAKE_HAND: Point[] = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.005, y: 0.5, z: 0 }))

/** Detector controlado pelo teste: `handCount` define quantas mãos o próximo quadro terá. */
export class FakeHandTracker implements HandTracker {
  handCount = 0
  detectCalls = 0
  closed = false
  #fail: boolean
  #resolveLoad: (() => void) | null = null
  readonly #manualLoad: boolean

  constructor(options: { failLoad?: boolean; manualLoad?: boolean } = {}) {
    this.#fail = options.failLoad ?? false
    this.#manualLoad = options.manualLoad ?? false
  }

  load(): Promise<void> {
    if (this.#fail) return Promise.reject(new Error('sem rede'))
    if (!this.#manualLoad) return Promise.resolve()
    return new Promise((resolve) => {
      this.#resolveLoad = resolve
    })
  }

  /** Com `manualLoad`, termina o carregamento. */
  finishLoad(): void {
    this.#resolveLoad?.()
  }

  detect(): HandFrame {
    this.detectCalls++
    return { hands: Array.from({ length: this.handCount }, () => FAKE_HAND) }
  }

  close(): void {
    this.closed = true
  }
}
