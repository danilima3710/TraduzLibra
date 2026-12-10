/**
 * Normalização `shoulder-center-width-v1` (ADR-0008), cópia fiel de `ml/src/traduzlibra_ml/normalize.py`.
 * O teste de paridade (`normalize.test.ts`) compara as duas com pontos reais da MINDS-Libras.
 *
 * Por quadro: mãos na vaga do pulso da pose mais próximo, coordenadas em pixels, centro no ponto médio
 * dos ombros e escala pela largura deles. Saída: 150 números (mão esquerda 21×xyz, mão direita 21×xyz,
 * pose [0, 11, 12, 13, 14, 15, 16] 7×xyz e três presenças).
 */
import type { Point } from '../hands/HandTracker'

export const NORMALIZATION = 'shoulder-center-width-v1'
export const HAND_POINTS = 21
export const POSE_INDICES = [0, 11, 12, 13, 14, 15, 16] as const
export const FEATURES = 2 * HAND_POINTS * 3 + POSE_INDICES.length * 3 + 3 // 150
const LEFT_SHOULDER = 11
const RIGHT_SHOULDER = 12
const LEFT_WRIST = 15
const RIGHT_WRIST = 16
const MIN_SHOULDER_WIDTH_PX = 1

/** Um quadro como o MediaPipe entrega: mãos na ordem em que foram achadas, rótulo de cada uma e a pose. */
export interface RawFrame {
  hands: Point[][]
  handedness: string[]
  /** 33 pontos do Pose Landmarker, ou null sem pose. */
  pose: Point[] | null
}

/** Mão esquerda e direita da pessoa (null = não encontrada). */
export type AssignedHands = [Point[] | null, Point[] | null]

/**
 * Põe cada mão na vaga do pulso da pose mais próximo do ponto 0 dela (em pixels). Com duas mãos, a
 * combinação de menor distância total. Sem pose, usa o rótulo "Left"/"Right" do MediaPipe.
 */
export function assignHands(
  hands: Point[][],
  pose: Point[] | null,
  labels: string[],
  width: number,
  height: number,
): AssignedHands {
  const out: AssignedHands = [null, null]
  if (hands.length === 0) return out
  const two = hands.slice(0, 2)

  if (!pose) {
    two.forEach((hand, i) => {
      const slot = labels[i] === 'Left' ? 0 : 1
      if (out[slot] === null) out[slot] = hand
      else out[1 - slot] = hand
    })
    return out
  }

  const wrists = [pose[LEFT_WRIST], pose[RIGHT_WRIST]]
  const dist = two.map((h) =>
    wrists.map((w) => Math.hypot((h[0].x - w.x) * width, (h[0].y - w.y) * height)),
  )
  if (two.length === 1) {
    out[dist[0][0] <= dist[0][1] ? 0 : 1] = two[0]
  } else if (dist[0][0] + dist[1][1] <= dist[0][1] + dist[1][0]) {
    out[0] = two[0]
    out[1] = two[1]
  } else {
    out[0] = two[1]
    out[1] = two[0]
  }
  return out
}

/**
 * Guarda a última referência válida (centro e largura dos ombros), então use um por sequência
 * (uma sessão de câmera). Antes da primeira referência, o quadro inteiro é zero.
 */
export class Normalizer {
  #cx = 0
  #cy = 0
  #scale = 0
  #hasReference = false
  readonly #width: number
  readonly #height: number

  constructor(width: number, height: number) {
    this.#width = width
    this.#height = height
  }

  push(frame: RawFrame): Float32Array {
    const w = this.#width
    const h = this.#height
    const out = new Float32Array(FEATURES)
    const pose = frame.pose
    let poseOk = false

    if (pose) {
      const ls = pose[LEFT_SHOULDER]
      const rs = pose[RIGHT_SHOULDER]
      const width = Math.hypot((ls.x - rs.x) * w, (ls.y - rs.y) * h)
      if (width >= MIN_SHOULDER_WIDTH_PX) {
        this.#cx = ((ls.x + rs.x) * w) / 2
        this.#cy = ((ls.y + rs.y) * h) / 2
        this.#scale = width
        this.#hasReference = true
        poseOk = true
      }
    }
    if (!this.#hasReference) return out

    const put = (offset: number, p: Point) => {
      out[offset] = (p.x * w - this.#cx) / this.#scale
      out[offset + 1] = (p.y * h - this.#cy) / this.#scale
      out[offset + 2] = (p.z * w) / this.#scale
    }

    const hands = assignHands(frame.hands, pose, frame.handedness, w, h)
    hands.forEach((hand, slot) => {
      if (!hand) return
      const start = slot * HAND_POINTS * 3
      hand.forEach((p, i) => put(start + i * 3, p))
      out[FEATURES - 3 + slot] = 1
    })
    if (poseOk && pose) {
      const start = 2 * HAND_POINTS * 3
      POSE_INDICES.forEach((idx, i) => put(start + i * 3, pose[idx]))
      out[FEATURES - 1] = 1
    }
    return out
  }
}
