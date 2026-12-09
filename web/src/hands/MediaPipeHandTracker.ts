import type { HandLandmarker } from '@mediapipe/tasks-vision'
import { HAND_MODEL_URL, MEDIAPIPE_WASM_URL } from './assets'
import type { HandFrame, HandTracker, TrackerSource } from './HandTracker'

export interface MediaPipeHandTrackerOptions {
  /** GPU é mais rápido onde há WebGL2; se falhar, cai para CPU. Padrão: GPU. */
  delegate?: 'GPU' | 'CPU'
  numHands?: number
}

/**
 * Hand Landmarker do MediaPipe Tasks Vision (ADR-0005). O pacote é importado sob demanda,
 * para não pesar no carregamento inicial do app.
 */
export class MediaPipeHandTracker implements HandTracker {
  readonly #options: Required<MediaPipeHandTrackerOptions>
  #landmarker: HandLandmarker | null = null
  #loading: Promise<void> | null = null
  /** Delegate efetivamente usado, depois de carregar. */
  delegate: 'GPU' | 'CPU' | null = null

  constructor(options: MediaPipeHandTrackerOptions = {}) {
    this.#options = { delegate: options.delegate ?? 'GPU', numHands: options.numHands ?? 2 }
  }

  load(): Promise<void> {
    this.#loading ??= this.#create().catch((error: unknown) => {
      this.#loading = null
      throw error
    })
    return this.#loading
  }

  async #create(): Promise<void> {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)

    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: this.#options.numHands,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })

    try {
      this.#landmarker = await create(this.#options.delegate)
      this.delegate = this.#options.delegate
    } catch (error) {
      if (this.#options.delegate === 'CPU') throw error
      this.#landmarker = await create('CPU')
      this.delegate = 'CPU'
    }
  }

  detect(source: TrackerSource, timestampMs: number): HandFrame {
    if (!this.#landmarker) return { hands: [] }
    const result = this.#landmarker.detectForVideo(source, timestampMs)
    return { hands: result.landmarks.map((hand) => hand.map(({ x, y, z }) => ({ x, y, z }))) }
  }

  close(): void {
    this.#landmarker?.close()
    this.#landmarker = null
    this.#loading = null
  }
}
