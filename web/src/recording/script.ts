/**
 * Roteiro de gravação da fase 3 ([protocolo](../../../docs/gravacao/protocolo.md), #51): sequências
 * de 3 a 5 dos 20 sinais, com e sem pausa, gestos fora do vocabulário e repouso. Sorteado a
 * partir de uma semente, que vai no arquivo, para dar para refazer o mesmo roteiro.
 */

/** Os 20 sinais da MINDS-Libras: o id é o rótulo do `model.json`; `pt`, a palavra mostrada. */
export const SIGNS: ReadonlyArray<{ id: string; pt: string }> = [
  { id: 'ACONTECER', pt: 'acontecer' },
  { id: 'ALUNO', pt: 'aluno' },
  { id: 'AMARELO', pt: 'amarelo' },
  { id: 'AMÉRICA', pt: 'América' },
  { id: 'APROVEITAR', pt: 'aproveitar' },
  { id: 'BALA', pt: 'bala' },
  { id: 'BANCO', pt: 'banco' },
  { id: 'BANHEIRO', pt: 'banheiro' },
  { id: 'BARULHO', pt: 'barulho' },
  { id: 'CINCO', pt: 'cinco' },
  { id: 'CONHECER', pt: 'conhecer' },
  { id: 'ESPELHO', pt: 'espelho' },
  { id: 'ESQUINA', pt: 'esquina' },
  { id: 'FILHO', pt: 'filho' },
  { id: 'MAÇÃ', pt: 'maçã' },
  { id: 'MEDO', pt: 'medo' },
  { id: 'RUIM', pt: 'ruim' },
  { id: 'SAPO', pt: 'sapo' },
  { id: 'VACINA', pt: 'vacina' },
  { id: 'VONTADE', pt: 'vontade' },
]

export type Block = 'repouso' | 'com-pausa' | 'sem-pausa' | 'fora'

export interface ScriptItem {
  /** Posição no roteiro, a partir de 1. */
  id: number
  block: Block
  /** Ids dos sinais pedidos, em ordem (vazio nos blocos sem sinal). */
  signs: string[]
  /** O que a pessoa deve fazer, em português. */
  instruction: string
}

export const BLOCKS: Record<Block, { title: string; count: number }> = {
  repouso: { title: 'Repouso', count: 2 },
  'com-pausa': { title: 'Com pausa', count: 10 },
  'sem-pausa': { title: 'Sem pausa', count: 20 },
  fora: { title: 'Fora do vocabulário', count: 5 },
}

const OUTSIDE = [
  'Coce o rosto e ajeite o cabelo, sem fazer sinais.',
  'Acene para alguém e depois cruze os braços.',
  'Pegue o celular, olhe a tela e guarde.',
  'Gesticule como se explicasse algo falando, sem sinais de Libras.',
  'Ajeite a roupa e apoie o queixo na mão.',
]

const REST = [
  'Fique com as mãos paradas, em repouso, por uns 10 segundos.',
  'Mãos em repouso, olhando para o lado ou falando, por uns 10 segundos.',
]

/** Gerador pseudoaleatório pequeno e determinístico (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Palavra em português de um id de sinal. */
export const signWord = (id: string): string => SIGNS.find((s) => s.id === id)?.pt ?? id

/**
 * Sequências de 3 a 5 sinais sem repetir dentro da sequência. Os sinais saem de um baralho
 * embaralhado, para que todos apareçam quase o mesmo número de vezes.
 */
function sequences(count: number, rand: () => number): string[][] {
  let deck: string[] = []
  const out: string[][] = []
  for (let n = 0; n < count; n++) {
    const length = 3 + Math.floor(rand() * 3)
    const seq: string[] = []
    while (seq.length < length) {
      if (deck.length === 0) deck = shuffled(SIGNS.map((s) => s.id), rand)
      const index = deck.findIndex((id) => !seq.includes(id))
      if (index < 0) {
        deck = shuffled(SIGNS.map((s) => s.id), rand)
        continue
      }
      seq.push(deck.splice(index, 1)[0])
    }
    out.push(seq)
  }
  return out
}

export function makeScript(seed: number): ScriptItem[] {
  const rand = random(seed)
  const items: Omit<ScriptItem, 'id'>[] = []
  items.push({ block: 'repouso', signs: [], instruction: REST[0] })
  for (const seq of sequences(BLOCKS['com-pausa'].count, rand))
    items.push({
      block: 'com-pausa',
      signs: seq,
      instruction: `Faça os sinais baixando as mãos entre um e outro: ${seq.map(signWord).join(', ')}.`,
    })
  for (const seq of sequences(BLOCKS['sem-pausa'].count, rand))
    items.push({
      block: 'sem-pausa',
      signs: seq,
      instruction: `Faça os sinais emendados, como numa conversa: ${seq.map(signWord).join(', ')}.`,
    })
  for (const text of OUTSIDE) items.push({ block: 'fora', signs: [], instruction: text })
  items.push({ block: 'repouso', signs: [], instruction: REST[1] })
  return items.map((item, i) => ({ id: i + 1, ...item }))
}

