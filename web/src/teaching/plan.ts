/** O que pedir a cada pessoa, e em que ordem (docs/gravacao/protocolo-palavras-novas.md). */
import type { TakeSummary, Word, WordKind } from './TeachingApi'

const REPEATS: Record<WordKind, number> = { nova: 5, atual: 3, gesto: 1, repouso: 2 }
const CURRENT_SIGNS_PER_PERSON = 5

export interface PlanItem {
  word: Word
  /** Gravações que contam: as recusadas não. */
  done: number
  target: number
}

/** Números estáveis para embaralhar sempre igual para a mesma pessoa. */
function hash(text: string): number {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
  return h >>> 0
}

/** 5 sinais atuais por pessoa; códigos seguidos recebem grupos diferentes, e 4 pessoas cobrem os 20. */
function currentSignsFor(words: Word[], code: string): Word[] {
  const signs = words.filter((w) => w.kind === 'atual').sort((a, b) => (a.id < b.id ? -1 : 1))
  const groups = Math.max(1, Math.ceil(signs.length / CURRENT_SIGNS_PER_PERSON))
  const group = (Number.parseInt(code.slice(1), 10) || 0) % groups
  return signs.filter((_, i) => i % groups === group)
}

export function makePlan(words: Word[], takes: TakeSummary[], code: string): PlanItem[] {
  const asked = [
    ...words.filter((w) => w.kind === 'nova'),
    ...currentSignsFor(words, code),
    ...words.filter((w) => w.kind === 'gesto' || w.kind === 'repouso'),
  ]
  return asked.map((word) => planItem(word, takes))
}

export const planItem = (word: Word, takes: TakeSummary[]): PlanItem => ({
  word,
  done: takes.filter((t) => t.word === word.id && t.status !== 'recusada').length,
  target: REPEATS[word.kind],
})

/**
 * O próximo pedido: o que está mais longe da meta, sem repetir a última palavra gravada enquanto
 * houver outra. Assim as repetições ficam intercaladas. Null se tudo foi gravado.
 */
export function nextItem(plan: PlanItem[], last: string | null, code: string): PlanItem | null {
  const missing = plan.filter((i) => i.done < i.target)
  const others = missing.filter((i) => i.word.id !== last)
  const order = (i: PlanItem) => hash(`${code}:${i.word.id}:${i.done}`)
  return (others.length > 0 ? others : missing).reduce<PlanItem | null>((best, item) => {
    if (!best) return item
    const diff = item.done / item.target - best.done / best.target
    return diff < 0 || (diff === 0 && order(item) < order(best)) ? item : best
  }, null)
}
