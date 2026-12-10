// @vitest-environment node
/// <reference types="node" />
/**
 * Teste de paridade Python × TypeScript (ADR-0008, #30). Os casos vêm de `ml/` (traduzlibra_ml.export):
 * quadros reais da MINDS-Libras no formato do MediaPipe, com os números que o Python calculou. Aqui a
 * mesma conta é refeita em TypeScript, com o mesmo `model.onnx` que o app publica.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ort from 'onnxruntime-web'
import { describe, expect, it } from 'vitest'
import type { Point } from '../hands/HandTracker'
import { MODEL_VERSION, parseModelContract } from './contract'
import { SignDecoder, type DecoderEvent } from './decoder'
import { FEATURES, Normalizer } from './normalize'
import { SignRecognizer } from './SignRecognizer'

interface Fixture {
  modelVersion: string
  decoder: { smoothing_windows: number; min_consecutive: number; threshold: number }
  cases: Array<{
    video: string
    width: number
    height: number
    frames: Array<{ hands: number[][][]; handedness: string[]; pose: number[][] | null }>
    features: number[][]
    windowStarts: number[]
    probs: number[][]
    events: Array<{ kind: string; window: number; label: number; confidence: number }>
  }>
  decoderCases: Array<{ video: string; probs: number[][]; events: Fixture['cases'][number]['events'] }>
}

const root = process.cwd() // o vitest roda a partir de web/
const modelDir = join(root, 'public', 'models', MODEL_VERSION)
const fixture = JSON.parse(
  readFileSync(join(root, 'src', 'recognition', 'fixtures', `parity-${MODEL_VERSION}.json`), 'utf8'),
) as Fixture
const contract = parseModelContract(JSON.parse(readFileSync(join(modelDir, 'model.json'), 'utf8')))

const toPoints = (rows: number[][]): Point[] => rows.map(([x, y, z]) => ({ x, y, z }))
const simplify = (events: DecoderEvent[]) => events.map((e) => [e.kind, e.window, e.label])

describe(`paridade com o treino (modelo ${MODEL_VERSION})`, () => {
  it('model.json bate com o app e com os casos', () => {
    expect(contract.modelVersion).toBe(MODEL_VERSION)
    expect(fixture.modelVersion).toBe(MODEL_VERSION)
    expect(contract.decoder.threshold).toBe(fixture.decoder.threshold)
    expect(contract.credits.dataset).toContain('MINDS-Libras')
  })

  for (const c of fixture.cases) {
    it(`normalização igual ao Python (${c.video})`, () => {
      const n = new Normalizer(c.width, c.height)
      c.frames.forEach((f, t) => {
        const out = n.push({ hands: f.hands.map(toPoints), handedness: f.handedness, pose: f.pose && toPoints(f.pose) })
        const expected = c.features[t]
        expect(out).toHaveLength(FEATURES)
        for (let i = 0; i < FEATURES; i++) expect(Math.abs(out[i] - expected[i])).toBeLessThan(1e-4)
      })
    })
  }

  it('o model.onnx dá as mesmas probabilidades no ONNX Runtime Web', async () => {
    ort.env.wasm.numThreads = 1
    const session = await ort.InferenceSession.create(readFileSync(join(modelDir, 'model.onnx')))
    const { windowFrames, featureCount } = contract.input
    for (const c of fixture.cases) {
      const features = c.features
      for (const [w, start] of c.windowStarts.entries()) {
        const input = new Float32Array(windowFrames * featureCount)
        for (let f = 0; f < windowFrames; f++) input.set(features[start + f], f * featureCount)
        const out = await session.run({ points: new ort.Tensor('float32', input, [1, windowFrames, featureCount]) })
        const probs = out[contract.output.name].data as Float32Array
        c.probs[w].forEach((p, i) => expect(Math.abs(probs[i] - p)).toBeLessThan(1e-4))
      }
    }
    await session.release()
  })

  it('pontos gravados passam pelo SignRecognizer e chegam às mesmas janelas', async () => {
    ort.env.wasm.numThreads = 1
    const session = await ort.InferenceSession.create(readFileSync(join(modelDir, 'model.onnx')))
    const { windowFrames, featureCount, fps } = contract.input
    for (const c of fixture.cases) {
      const seen: Float32Array[] = []
      const classifier = {
        load: () => Promise.resolve(contract),
        classify: async (window: Float32Array) => {
          const out = await session.run({ points: new ort.Tensor('float32', window, [1, windowFrames, featureCount]) })
          const probs = out[contract.output.name].data as Float32Array
          seen.push(probs)
          return probs
        },
        close: () => {},
      }
      const recognizer = new SignRecognizer(contract, classifier, () => {})
      for (const [t, f] of c.frames.entries()) {
        const frame = { hands: f.hands.map(toPoints), handedness: f.handedness, pose: f.pose && toPoints(f.pose) }
        await recognizer.push(frame, (t * 1000) / fps, c.width, c.height)
      }
      expect(seen).toHaveLength(c.windowStarts.length)
      seen.forEach((probs, w) => c.probs[w].forEach((p, i) => expect(Math.abs(probs[i] - p)).toBeLessThan(1e-4)))
    }
    await session.release()
  })

  it('decodificador emite os mesmos eventos', () => {
    const cases = [...fixture.cases, ...fixture.decoderCases]
    expect(cases.some((c) => c.events.some((e) => e.kind === 'recognized'))).toBe(true)
    for (const c of cases) {
      const d = new SignDecoder(contract.decoder)
      const events = c.probs.flatMap((p) => d.step(p))
      expect(simplify(events)).toEqual(c.events.map((e) => [e.kind, e.window, e.label]))
    }
  })
})
