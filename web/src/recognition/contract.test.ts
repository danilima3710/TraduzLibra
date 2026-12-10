// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { labelToPortuguese, MODEL_VERSION, parseModelContract, UnsupportedModelError } from './contract'

/** O `model.json` publicado com o app, como o `ml/` o exportou. */
function published(): Record<string, unknown> {
  const path = join(__dirname, '../../public/models', MODEL_VERSION, 'model.json')
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
}

function withInput(patch: Record<string, unknown>): Record<string, unknown> {
  const json = published()
  return { ...json, input: { ...(json.input as object), ...patch } }
}

describe('contrato do modelo', () => {
  it('aceita o modelo publicado, com crédito da MINDS-Libras', () => {
    const contract = parseModelContract(published())
    expect(contract.modelVersion).toBe(MODEL_VERSION)
    expect(contract.labels[0]).toBe(contract.output.noneLabel)
    expect(contract.credits.doi).toBe('10.5281/zenodo.2667329')
    expect(contract.credits.license).toBe('CC-BY-4.0')
    expect(contract.decoder.threshold).toBeGreaterThan(0)
  })

  it('traduz os rótulos para português', () => {
    const contract = parseModelContract(published())
    const words = contract.labels.slice(1).map((_, i) => labelToPortuguese(contract, i + 1))
    expect(words).toContain('maçã')
    expect(words).toHaveLength(20)
  })

  it('recusa um schemaVersion desconhecido', () => {
    expect(() => parseModelContract({ ...published(), schemaVersion: 2 })).toThrow(UnsupportedModelError)
  })

  it('recusa uma normalização desconhecida', () => {
    expect(() => parseModelContract(withInput({ normalization: 'wrist-center-v2' }))).toThrow(/normalização/)
  })

  it('recusa outra quantidade de números por quadro ou outros pontos da pose', () => {
    expect(() => parseModelContract(withInput({ featureCount: 126 }))).toThrow(UnsupportedModelError)
    expect(() =>
      parseModelContract(withInput({ landmarks: { hands: 21, poseIndices: [0, 11, 12] } })),
    ).toThrow(/pose/)
  })

  it('recusa um model.json vazio', () => {
    expect(() => parseModelContract(null)).toThrow(UnsupportedModelError)
  })
})
