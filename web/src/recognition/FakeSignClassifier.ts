import type { ModelContract } from './contract'
import type { SignClassifier } from './SignClassifier'

/** Contrato mínimo com 3 classes, para testes. */
export const FAKE_CONTRACT: ModelContract = {
  schemaVersion: 1,
  modelVersion: 'teste',
  trainedOn: { dataset: 'teste', commit: '-', report: '-' },
  input: {
    fps: 15,
    windowFrames: 4,
    strideFrames: 2,
    featureCount: 150,
    landmarks: { hands: 21, poseIndices: [0, 11, 12, 13, 14, 15, 16] },
    normalization: 'shoulder-center-width-v1',
    mediapipe: { package: '@mediapipe/tasks-vision', version: '1.3.0' },
  },
  output: { name: 'probs', noneLabel: 'NENHUM' },
  labels: ['NENHUM', 'BANCO', 'MAÇÃ'],
  labelsPt: { BANCO: 'banco', MAÇÃ: 'maçã' },
  decoder: { smoothingWindows: 1, minConsecutive: 2, threshold: 0.7 },
  credits: { dataset: 'teste', license: 'CC-BY-4.0', doi: '-', url: '-' },
}

/** Devolve, a cada janela, a próxima resposta da fila (ou "nenhum sinal" quando ela acaba). */
export class FakeSignClassifier implements SignClassifier {
  readonly windows: Float32Array[] = []
  queue: number[][] = []
  #fail: boolean

  constructor(options: { failLoad?: boolean } = {}) {
    this.#fail = options.failLoad ?? false
  }

  load(): Promise<ModelContract> {
    return this.#fail ? Promise.reject(new Error('sem rede')) : Promise.resolve(FAKE_CONTRACT)
  }

  classify(window: Float32Array): Promise<Float32Array> {
    this.windows.push(window)
    return Promise.resolve(Float32Array.from(this.queue.shift() ?? [0.98, 0.01, 0.01]))
  }

  close(): void {}
}
