/**
 * Contrato entre o treino e o app (ADR-0008): o `model.json` que acompanha cada `model.onnx`.
 * O app recusa um modelo cujo esquema ou normalização ele não conhece, em vez de reconhecer errado
 * sem avisar.
 */
import type { DecoderConfig } from './decoder'
import { FEATURES, HAND_POINTS, NORMALIZATION, POSE_INDICES } from './normalize'

/** Versão do modelo que o app usa. Trocar de modelo é trocar esta constante (e a pasta em public/models). */
export const MODEL_VERSION = '2026.12.1'

export const SUPPORTED_SCHEMA_VERSIONS: ReadonlySet<number> = new Set([1])
export const SUPPORTED_NORMALIZATIONS: ReadonlySet<string> = new Set([NORMALIZATION])

export interface ModelContract {
  schemaVersion: number
  modelVersion: string
  trainedOn: { dataset: string; commit: string; report: string }
  input: {
    fps: number
    windowFrames: number
    strideFrames: number
    featureCount: number
    landmarks: { hands: number; poseIndices: number[] }
    normalization: string
    mediapipe: { package: string; version: string }
  }
  output: { name: string; noneLabel: string }
  labels: string[]
  labelsPt: Record<string, string>
  decoder: DecoderConfig
  credits: { dataset: string; license: string; doi: string; url: string }
}

export class UnsupportedModelError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsupportedModelError'
  }
}

/** Confere o `model.json` contra o que este app sabe fazer. Lança `UnsupportedModelError` se não bater. */
export function parseModelContract(json: unknown): ModelContract {
  const c = json as ModelContract
  const fail = (why: string): never => {
    throw new UnsupportedModelError(`modelo incompatível: ${why}`)
  }
  if (!c || typeof c !== 'object') fail('model.json vazio')
  if (!SUPPORTED_SCHEMA_VERSIONS.has(c.schemaVersion)) fail(`schemaVersion ${String(c.schemaVersion)}`)
  if (!c.input || !SUPPORTED_NORMALIZATIONS.has(c.input.normalization))
    fail(`normalização ${String(c.input?.normalization)}`)
  if (c.input.featureCount !== FEATURES) fail(`${c.input.featureCount} números por quadro`)
  if (c.input.landmarks.hands !== HAND_POINTS) fail('pontos da mão')
  if (c.input.landmarks.poseIndices.join() !== POSE_INDICES.join()) fail('pontos da pose')
  if (!Array.isArray(c.labels) || c.labels[0] !== c.output.noneLabel) fail('rótulos')
  return c
}

/** Palavra em português de um rótulo (o que aparece no cartão e vai para o avatar). */
export function labelToPortuguese(contract: ModelContract, index: number): string {
  const id = contract.labels[index]
  return contract.labelsPt[id] ?? id.toLowerCase()
}
