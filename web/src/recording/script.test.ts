// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODEL_VERSION } from '../recognition/contract'
import { BLOCKS, makeScript, SIGNS, signWord } from './script'

describe('roteiro de gravação', () => {
  const script = makeScript(42)

  it('tem os blocos do protocolo, numerados em ordem', () => {
    const count = (block: string) => script.filter((i) => i.block === block).length
    for (const [block, { count: n }] of Object.entries(BLOCKS)) expect(count(block)).toBe(n)
    expect(script.map((i) => i.id)).toEqual(script.map((_, i) => i + 1))
    expect(script[0].block).toBe('repouso')
    expect(script.at(-1)?.block).toBe('repouso')
  })

  it('sequências de 3 a 5 sinais, sem repetir dentro da sequência', () => {
    for (const item of script.filter((i) => i.signs.length > 0)) {
      expect(item.signs.length).toBeGreaterThanOrEqual(3)
      expect(item.signs.length).toBeLessThanOrEqual(5)
      expect(new Set(item.signs).size).toBe(item.signs.length)
      for (const id of item.signs) expect(item.instruction).toContain(signWord(id))
    }
  })

  it('usa todos os sinais quase o mesmo número de vezes', () => {
    const uses = new Map<string, number>()
    for (const id of script.flatMap((i) => i.signs)) uses.set(id, (uses.get(id) ?? 0) + 1)
    expect(uses.size).toBe(SIGNS.length)
    expect(Math.max(...uses.values()) - Math.min(...uses.values())).toBeLessThanOrEqual(3)
  })

  it('a mesma semente dá o mesmo roteiro; outra semente, outro', () => {
    expect(makeScript(42)).toEqual(script)
    expect(makeScript(43)).not.toEqual(script)
  })

  it('os sinais são os rótulos do modelo publicado', () => {
    const path = join(process.cwd(), 'public', 'models', MODEL_VERSION, 'model.json')
    const model = JSON.parse(readFileSync(path, 'utf8')) as { labels: string[]; labelsPt: Record<string, string> }
    expect(SIGNS.map((s) => s.id)).toEqual(model.labels.slice(1))
    for (const s of SIGNS) expect(model.labelsPt[s.id]).toBe(s.pt)
  })
})
