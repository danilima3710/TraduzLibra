import { describe, expect, it } from 'vitest'
import { SignDecoder, type DecoderConfig, type DecoderEvent } from './decoder'

const N = 21
const p = (label: number, conf: number) => {
  const v = new Array<number>(N).fill((1 - conf) / (N - 1))
  v[label] = conf
  return v
}
const REST = p(0, 0.9)
const CFG: DecoderConfig = { smoothingWindows: 1, minConsecutive: 2, threshold: 0.7 }

const run = (seq: number[][], cfg = CFG): DecoderEvent[] => {
  const d = new SignDecoder(cfg)
  return seq.flatMap((probs) => d.step(probs))
}
const kinds = (events: DecoderEvent[]) => events.map((e) => [e.kind, e.label])

// Mesmos casos de ml/tests/test_temporal.py.
describe('SignDecoder', () => {
  it('emite depois de janelas seguidas', () => {
    expect(kinds(run([REST, p(5, 0.9), p(5, 0.9), p(5, 0.9), REST]))).toEqual([
      ['candidate', 5],
      ['recognized', 5],
    ])
  })

  it('não repete o mesmo sinal sem passar pelo repouso', () => {
    const seq = [...Array<number[]>(6).fill(p(5, 0.9)), REST, p(5, 0.9), p(5, 0.9)]
    expect(run(seq).filter((e) => e.kind === 'recognized').map((e) => e.window)).toEqual([1, 8])
  })

  it('outro sinal libera a repetição', () => {
    const seq = [p(5, 0.9), p(5, 0.9), p(7, 0.9), p(7, 0.9), p(5, 0.9), p(5, 0.9)]
    expect(run(seq).filter((e) => e.kind === 'recognized').map((e) => e.label)).toEqual([5, 7, 5])
  })

  it('movimento sem confiança vira "não entendi"', () => {
    const events = run([REST, p(5, 0.5), p(6, 0.5), p(5, 0.5), REST])
    expect(kinds(events)).toEqual([['rejected', 0]])
    expect(events[0].window).toBe(4)
  })

  it('movimento curto demais não vira "não entendi"', () => {
    expect(run([REST, p(5, 0.5), REST])).toEqual([])
  })

  it('a suavização segura um pico isolado', () => {
    const cfg = { smoothingWindows: 3, minConsecutive: 2, threshold: 0.7 }
    expect(run([REST, REST, p(5, 0.99), REST, REST], cfg).filter((e) => e.kind === 'recognized')).toEqual([])
  })

  it('reset recomeça do zero', () => {
    const d = new SignDecoder(CFG)
    d.step(p(5, 0.9))
    d.reset()
    expect(d.step(p(5, 0.9))).toEqual([{ kind: 'candidate', window: 0, label: 5, confidence: 0.9 }])
  })
})
