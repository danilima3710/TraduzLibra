import { describe, expect, it } from 'vitest'
import type { Point } from '../hands/HandTracker'
import { FAKE_CONTRACT, FakeSignClassifier } from './FakeSignClassifier'
import type { RawFrame } from './normalize'
import type { RecognitionEvent } from './recognitionMachine'
import { Resampler, SignRecognizer } from './SignRecognizer'

const pose: Point[] = Array.from({ length: 33 }, (_, i) => ({
  x: i === 11 ? 0.4 : i === 12 ? 0.6 : 0.5,
  y: 0.5,
  z: 0,
}))
const FRAME: RawFrame = { hands: [], handedness: [], pose }
const STEP = 1000 / 15

function setup() {
  const classifier = new FakeSignClassifier()
  const events: RecognitionEvent[] = []
  const recognizer = new SignRecognizer(FAKE_CONTRACT, classifier, (e) => events.push(e))
  /** Passa `n` quadros a 15/s e espera as classificações. */
  const feed = async (n: number, from = 0) => {
    for (let i = from; i < from + n; i++) await recognizer.push(FRAME, i * STEP, 640, 480)
  }
  return { classifier, events, recognizer, feed }
}

describe('Resampler', () => {
  it('30 quadros/s viram 15', () => {
    const r = new Resampler(15)
    const kept = Array.from({ length: 30 }, (_, i) => 1000 + (i * 1000) / 30).filter((t) => r.take(t))
    expect(kept).toHaveLength(15)
  })
})

describe('SignRecognizer', () => {
  it('classifica a cada strideFrames quadros depois de encher a janela', async () => {
    const { classifier, feed } = setup()
    await feed(9) // janela de 4, passo de 2: janelas nos quadros 4, 6 e 8
    expect(classifier.windows).toHaveLength(3)
    expect(classifier.windows[0]).toHaveLength(4 * 150)
  })

  it('emite candidato, sinal reconhecido em português e volta ao normal', async () => {
    const { classifier, events, feed } = setup()
    classifier.queue = [
      [0.05, 0.9, 0.05],
      [0.05, 0.9, 0.05],
    ]
    await feed(9)
    expect(events).toEqual([
      { type: 'sign/candidate', label: 'banco' },
      { type: 'sign/recognized', label: 'banco', code: 'BANCO' },
    ])
  })

  it('candidato que some avisa "nenhum sinal"', async () => {
    const { classifier, events, feed } = setup()
    classifier.queue = [[0.05, 0.05, 0.9]]
    await feed(7)
    expect(events).toEqual([{ type: 'sign/candidate', label: 'maçã' }, { type: 'sign/none' }])
  })

  it('movimento sem confiança vira "não entendi"', async () => {
    const { classifier, events, feed } = setup()
    classifier.queue = [
      [0.4, 0.5, 0.1],
      [0.4, 0.5, 0.1],
    ]
    await feed(9)
    expect(events).toEqual([{ type: 'sign/rejected' }])
  })

  it('quadros a 30/s usam só metade', async () => {
    const { classifier, recognizer } = setup()
    for (let i = 0; i < 18; i++) await recognizer.push(FRAME, (i * 1000) / 30, 640, 480)
    expect(classifier.windows).toHaveLength(3)
  })

  it('pula a janela se a anterior ainda está rodando', async () => {
    const { recognizer, classifier } = setup()
    let release: () => void = () => {}
    classifier.classify = () => new Promise((resolve) => (release = () => resolve(Float32Array.from([1, 0, 0]))))
    const pending: Array<Promise<void> | null> = []
    for (let i = 0; i < 9; i++) pending.push(recognizer.push(FRAME, i * STEP, 640, 480))
    expect(recognizer.stats.skipped).toBe(2)
    release()
    await Promise.all(pending)
    expect(recognizer.stats.windows).toBe(1)
  })

  it('trocar a resolução recomeça a sequência', async () => {
    const { classifier, recognizer } = setup()
    for (let i = 0; i < 4; i++) await recognizer.push(FRAME, i * STEP, 640, 480)
    expect(classifier.windows).toHaveLength(1)
    for (let i = 4; i < 7; i++) await recognizer.push(FRAME, i * STEP, 480, 640)
    expect(classifier.windows).toHaveLength(1)
  })
})
