import { describe, expect, it } from 'vitest'
import { countByWord, countOf } from './stats'
import type { TakeCount } from './TeachingApi'

const takes = (word: string, person: string, status: TakeCount['status'], n = 1): TakeCount[] =>
  Array.from({ length: n }, () => ({ word, person, status }))

describe('contagem por palavra', () => {
  it('conta pessoas completas só com 5 aprovadas, sem misturar palavras', () => {
    const counts = countByWord([
      ...takes('OI', 'a', 'aprovada', 5),
      ...takes('OI', 'b', 'aprovada', 4),
      ...takes('OI', 'b', 'recusada'),
      ...takes('OI', 'c', 'pendente', 2),
      ...takes('ÁGUA', 'a', 'aprovada'),
    ])
    expect(countOf(counts, 'OI')).toEqual({ people: 2, complete: 1, approved: 9, pending: 2, rejected: 1 })
    expect(countOf(counts, 'ÁGUA')).toMatchObject({ people: 1, complete: 0, approved: 1 })
    expect(countOf(counts, 'NADA')).toEqual({ people: 0, complete: 0, approved: 0, pending: 0, rejected: 0 })
  })
})
