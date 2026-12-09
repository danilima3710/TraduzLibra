import { describe, expect, it } from 'vitest'
import { HandPresence } from './HandPresence'

describe('HandPresence', () => {
  it('só considera que as mãos entraram depois de 2 quadros seguidos', () => {
    const p = new HandPresence()
    expect(p.update(1, 0)).toBeNull()
    expect(p.update(1, 33)).toBe('found')
    expect(p.update(2, 66)).toBeNull()
    expect(p.present).toBe(true)
  })

  it('não pisca quando o detector perde a mão por pouco tempo', () => {
    const p = new HandPresence()
    p.update(1, 0)
    p.update(1, 33)
    expect(p.update(0, 66)).toBeNull()
    expect(p.update(0, 400)).toBeNull()
    expect(p.update(1, 433)).toBeNull()
    expect(p.present).toBe(true)
  })

  it('considera que as mãos saíram depois de 500 ms sem elas', () => {
    const p = new HandPresence()
    p.update(1, 0)
    p.update(1, 33)
    expect(p.update(0, 66)).toBeNull()
    expect(p.update(0, 533)).toBe('lost')
    expect(p.update(0, 1000)).toBeNull()
  })

  it('sem mãos desde o início também avisa depois do prazo', () => {
    const p = new HandPresence()
    expect(p.update(0, 0)).toBeNull()
    expect(p.update(0, 499)).toBeNull()
    expect(p.update(0, 500)).toBe('lost')
  })

  it('reset volta ao estado desconhecido', () => {
    const p = new HandPresence()
    p.update(1, 0)
    p.update(1, 33)
    p.reset()
    expect(p.present).toBeNull()
    expect(p.update(1, 1000)).toBeNull()
  })
})
