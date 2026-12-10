import { describe, expect, it } from 'vitest'
import type { Point } from '../hands/HandTracker'
import { FEATURES, HAND_POINTS, Normalizer, POSE_INDICES, assignHands, type RawFrame } from './normalize'

// Mesmos casos calculados à mão de ml/tests/test_normalize.py: imagem 200×100.
const W = 200
const H = 100
const POSE0 = 2 * HAND_POINTS * 3

function pose(ls: [number, number] = [80, 50], rs: [number, number] = [120, 50], lw = [70, 80], rw = [130, 80]): Point[] {
  const pts = Array.from({ length: 33 }, () => ({ x: 100 / W, y: 50 / H, z: 0 }))
  pts[11] = { x: ls[0] / W, y: ls[1] / H, z: 0 }
  pts[12] = { x: rs[0] / W, y: rs[1] / H, z: 0 }
  pts[15] = { x: lw[0] / W, y: lw[1] / H, z: 0 }
  pts[16] = { x: rw[0] / W, y: rw[1] / H, z: 0 }
  return pts
}
const hand = (x: number, y: number, z = 0): Point[] => Array.from({ length: HAND_POINTS }, () => ({ x: x / W, y: y / H, z }))
const frame = (hands: Point[][], p: Point[] | null, handedness: string[] = hands.map(() => 'Left')): RawFrame => ({
  hands,
  handedness,
  pose: p,
})

describe('Normalizer (shoulder-center-width-v1)', () => {
  it('ponto conhecido calculado à mão', () => {
    // Ombros (80,50) e (120,50): centro (100,50), largura 40. Ponto (140,30), z 0,1 → z 20 px.
    const out = new Normalizer(W, H).push(frame([hand(140, 30, 0.1)], pose([80, 50], [120, 50], [140, 30])))
    expect(out).toHaveLength(FEATURES)
    expect(out[0]).toBeCloseTo(1.0, 5)
    expect(out[1]).toBeCloseTo(-0.5, 5)
    expect(out[2]).toBeCloseTo(0.5, 5)
    const i11 = POSE0 + POSE_INDICES.indexOf(11) * 3
    expect(out[i11]).toBeCloseTo(-0.5, 5)
    expect(Array.from(out.slice(-3))).toEqual([1, 0, 1])
  })

  it('pose ausente usa a última referência; antes dela, tudo zero', () => {
    const n = new Normalizer(W, H)
    expect(n.push(frame([hand(140, 30)], null)).every((v) => v === 0)).toBe(true)
    n.push(frame([], pose()))
    const out = n.push(frame([hand(140, 30)], null))
    expect(out[0]).toBeCloseTo(1.0, 5)
    expect(Array.from(out.slice(-3))).toEqual([1, 0, 0])
  })
})

describe('assignHands', () => {
  it('vaga pelo pulso da pose, não pelo rótulo', () => {
    const a = hand(128, 78)
    const b = hand(72, 82)
    const [left, right] = assignHands([a, b], pose(), ['Left', 'Right'], W, H)
    expect(left).toBe(b)
    expect(right).toBe(a)
  })

  it('sem pose usa o rótulo; rótulos iguais não perdem mão', () => {
    const a = hand(128, 78)
    const b = hand(72, 82)
    expect(assignHands([a, b], null, ['Right', 'Left'], W, H)).toEqual([b, a])
    expect(assignHands([a, b], null, ['Right', 'Right'], W, H)).toEqual([b, a])
  })

  it('uma mão só vai para o pulso mais próximo', () => {
    expect(assignHands([hand(125, 75)], pose(), ['Left'], W, H)[0]).toBeNull()
  })
})
