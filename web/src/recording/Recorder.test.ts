import { describe, expect, it } from 'vitest'
import { FAKE_HAND } from '../hands/FakeHandTracker'
import { FORMAT, FORMAT_VERSION, Recorder, type SessionInfo } from './Recorder'
import { makeScript } from './script'

const info: SessionInfo = {
  person: 'P03',
  device: 'webcam',
  consent: { measure: true, train: false, publish: false },
  seed: 7,
  appVersion: 'teste',
}
const script = makeScript(7)
const pose = Array.from({ length: 33 }, (_, i) => ({ x: i / 33, y: 0.123456789, z: -0.5 }))

describe('Recorder', () => {
  it('exige código de pessoa e consentimento para medir', () => {
    expect(() => new Recorder({ ...info, person: 'Maria' })).toThrow()
    expect(() => new Recorder({ ...info, consent: { ...info.consent, measure: false } })).toThrow()
  })

  it('só guarda quadros durante uma tomada, com tempo relativo e 4 casas', () => {
    const rec = new Recorder(info, new Date('2027-01-15T10:00:00Z'))
    rec.push({ hands: [FAKE_HAND] }, 5, 640, 480)
    rec.start(script[1], 100)
    rec.push({ hands: [FAKE_HAND], handedness: ['Right'], pose }, 133.3333, 640, 480)
    rec.push({ hands: [], pose: null }, 166.7, 640, 480)
    const take = rec.finish(200)

    expect(take.frames).toHaveLength(2)
    expect(take.frames[0].t).toBe(33.3333)
    expect(take.frames[0].hands[0]).toHaveLength(21)
    expect(take.frames[0].handedness).toEqual(['Right'])
    expect(take.frames[0].pose?.[0]).toEqual([0, 0.1235, -0.5])
    expect(take.frames[1]).toMatchObject({ hands: [], handedness: [], pose: null, w: 640, h: 480 })
    expect(take).toMatchObject({ item: 2, block: script[1].block, signs: script[1].signs, startMs: 100, endMs: 200 })
  })

  it('gravar de novo descarta a tomada anterior do mesmo item', () => {
    const rec = new Recorder(info)
    rec.start(script[1], 0)
    rec.finish(10)
    rec.start(script[1], 20)
    rec.finish(30)
    rec.start(script[2], 40)
    rec.cancel()

    expect(rec.takes.map((t) => t.status)).toEqual(['descartada', 'ok'])
    expect(rec.done()).toEqual(new Set([2]))
    expect(rec.recording).toBe(false)
  })

  it('gera o arquivo no formato v1, com nome sem dados pessoais', () => {
    const rec = new Recorder(info, new Date('2027-01-15T10:00:00Z'))
    rec.start(script[0], 0)
    rec.finish(1)
    const file = JSON.parse(JSON.stringify(rec.toFile()))

    expect(file).toMatchObject({ format: FORMAT, version: FORMAT_VERSION, person: 'P03', device: 'webcam', seed: 7 })
    expect(file.consent).toEqual(info.consent)
    expect(file.takes).toHaveLength(1)
    expect(rec.fileName()).toBe('P03-2027-01-15-webcam.json')
  })
})
