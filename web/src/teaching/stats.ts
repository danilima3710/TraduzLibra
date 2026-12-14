/** Quanto falta para cada palavra (docs/gravacao/protocolo-palavras-novas.md). */
import type { TakeCount } from './TeachingApi'

/** Mínimo para treinar uma palavra nova: 5 pessoas, cada uma com 5 gravações aprovadas. */
export const MIN_PEOPLE = 5
export const MIN_TAKES = 5

export interface WordCount {
  /** Pessoas com ao menos uma gravação aprovada. */
  people: number
  /** Pessoas com o mínimo de gravações aprovadas. */
  complete: number
  approved: number
  pending: number
  rejected: number
}

const empty = (): WordCount => ({ people: 0, complete: 0, approved: 0, pending: 0, rejected: 0 })

export function countByWord(takes: TakeCount[]): Map<string, WordCount> {
  const approvedBy = new Map<string, Map<string, number>>()
  const counts = new Map<string, WordCount>()
  for (const take of takes) {
    const count = counts.get(take.word) ?? empty()
    counts.set(take.word, count)
    if (take.status === 'pendente') count.pending++
    else if (take.status === 'recusada') count.rejected++
    else {
      count.approved++
      const people = approvedBy.get(take.word) ?? new Map<string, number>()
      approvedBy.set(take.word, people)
      people.set(take.person, (people.get(take.person) ?? 0) + 1)
    }
  }
  for (const [word, people] of approvedBy) {
    const count = counts.get(word)!
    count.people = people.size
    count.complete = [...people.values()].filter((n) => n >= MIN_TAKES).length
  }
  return counts
}

export const countOf = (counts: Map<string, WordCount>, word: string): WordCount => counts.get(word) ?? empty()
