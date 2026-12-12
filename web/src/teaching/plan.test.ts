import { describe, expect, it } from 'vitest'
import { makePlan, nextItem } from './plan'
import type { TakeSummary, Word } from './TeachingApi'

const word = (id: string, kind: Word['kind']): Word => ({ id, kind, pt: id, variant: '', description: '' })
const take = (id: string, status: TakeSummary['status'] = 'pendente'): TakeSummary => ({
  id: crypto.randomUUID(), word: id, status, reason: null, durationMs: 4000, createdAt: '',
})

const SIGNS = Array.from({ length: 20 }, (_, i) => word(`S${String(i).padStart(2, '0')}`, 'atual'))
const WORDS = [word('OI', 'nova'), word('ÁGUA', 'nova'), ...SIGNS, word('ACENO', 'gesto'), word('REPOUSO', 'repouso')]
const signsOf = (code: string) =>
  makePlan(WORDS, [], code).filter((i) => i.word.kind === 'atual').map((i) => i.word.id)

describe('roteiro de quem ensina', () => {
  it('cada pessoa recebe 5 dos 20 sinais atuais, e 4 pessoas cobrem todos', () => {
    const groups = ['P101', 'P102', 'P103', 'P104'].map(signsOf)
    for (const g of groups) expect(g).toHaveLength(5)
    expect(new Set(groups.flat()).size).toBe(20)
    expect(signsOf('P101')).toEqual(signsOf('P101'))
  })

  it('gravação recusada não conta', () => {
    const [oi] = makePlan(WORDS, [take('OI'), take('OI', 'aprovada'), take('OI', 'recusada')], 'P101')
    expect(oi).toMatchObject({ done: 2, target: 5 })
  })

  it('completa tudo intercalando, sem pedir a mesma palavra em seguida', () => {
    const takes: TakeSummary[] = []
    const order: string[] = []
    for (;;) {
      const next = nextItem(makePlan(WORDS, takes, 'P101'), order.at(-1) ?? null, 'P101')
      if (!next) break
      order.push(next.word.id)
      takes.push(take(next.word.id))
    }
    expect(order).toHaveLength(2 * 5 + 5 * 3 + 1 + 2)
    expect(order.filter((id, i) => id === order[i - 1])).toEqual([])
  })

  it('repete a palavra se for a única que falta', () => {
    const plan = makePlan([word('OI', 'nova')], [take('OI')], 'P101')
    expect(nextItem(plan, 'OI', 'P101')?.word.id).toBe('OI')
  })
})
