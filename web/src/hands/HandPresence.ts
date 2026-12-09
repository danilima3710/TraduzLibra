/**
 * Decide quando as mãos "entraram" ou "saíram" do quadro, com histerese: um quadro sem
 * mãos (piscada do detector, mão passando rápido) não deve fazer o estado piscar na tela.
 */
export interface HandPresenceOptions {
  /** Quadros seguidos com mãos para considerar que entraram. */
  foundAfterFrames?: number
  /** Tempo sem mãos para considerar que saíram. */
  lostAfterMs?: number
}

export type PresenceChange = 'found' | 'lost' | null

export class HandPresence {
  readonly #foundAfterFrames: number
  readonly #lostAfterMs: number
  #present: boolean | null = null
  #framesWithHands = 0
  #lastSeenMs: number | null = null
  #firstMissMs: number | null = null

  constructor(options: HandPresenceOptions = {}) {
    this.#foundAfterFrames = options.foundAfterFrames ?? 2
    this.#lostAfterMs = options.lostAfterMs ?? 500
  }

  get present(): boolean | null {
    return this.#present
  }

  /** Registra um quadro. Devolve a mudança, se houver. O primeiro quadro sem mãos já conta como "saíram" após o prazo. */
  update(handCount: number, timestampMs: number): PresenceChange {
    if (handCount > 0) {
      this.#framesWithHands++
      this.#lastSeenMs = timestampMs
      this.#firstMissMs = null
      if (this.#present !== true && this.#framesWithHands >= this.#foundAfterFrames) {
        this.#present = true
        return 'found'
      }
      return null
    }

    this.#framesWithHands = 0
    this.#firstMissMs ??= timestampMs
    const since = this.#lastSeenMs ?? this.#firstMissMs
    if (this.#present !== false && timestampMs - since >= this.#lostAfterMs) {
      this.#present = false
      return 'lost'
    }
    return null
  }

  reset(): void {
    this.#present = null
    this.#framesWithHands = 0
    this.#lastSeenMs = null
    this.#firstMissMs = null
  }
}
