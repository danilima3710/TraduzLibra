/**
 * Classificador de janelas (ADR-0006): recebe `windowFrames × 150` números e devolve as
 * probabilidades de cada classe. O app depende só desta interface; os testes usam uma falsa.
 */
import { ONNXRUNTIME_WASM_URL } from '../hands/assets'
import { MODEL_VERSION, parseModelContract, type ModelContract } from './contract'

export interface SignClassifier {
  /** Baixa o contrato e o modelo. Pode ser chamado mais de uma vez. */
  load(): Promise<ModelContract>
  /** Uma janela achatada (quadros × 150). */
  classify(window: Float32Array): Promise<Float32Array>
  close(): void
}

/** Pasta do modelo publicado junto com o site (`web/public/models/<versão>/`). */
export function modelBaseUrl(version: string = MODEL_VERSION): string {
  return `${import.meta.env.BASE_URL}models/${version}/`
}

type Ort = typeof import('onnxruntime-web/wasm')

/**
 * ONNX Runtime Web, backend WASM sem threads (o GitHub Pages não tem isolamento de origem).
 * O pacote e o modelo só são baixados ao ligar a câmera.
 */
export class OnnxSignClassifier implements SignClassifier {
  readonly #baseUrl: string
  #loading: Promise<ModelContract> | null = null
  #ort: Ort | null = null
  #session: import('onnxruntime-web/wasm').InferenceSession | null = null
  #contract: ModelContract | null = null

  constructor(baseUrl: string = modelBaseUrl()) {
    this.#baseUrl = baseUrl
  }

  load(): Promise<ModelContract> {
    this.#loading ??= this.#create().catch((error: unknown) => {
      this.#loading = null
      throw error
    })
    return this.#loading
  }

  async #create(): Promise<ModelContract> {
    const response = await fetch(`${this.#baseUrl}model.json`)
    if (!response.ok) throw new Error(`model.json: HTTP ${response.status}`)
    const contract = parseModelContract(await response.json())
    const ort = await import('onnxruntime-web/wasm')
    ort.env.wasm.wasmPaths = ONNXRUNTIME_WASM_URL
    ort.env.wasm.numThreads = 1
    this.#session = await ort.InferenceSession.create(`${this.#baseUrl}model.onnx`, {
      executionProviders: ['wasm'],
    })
    this.#ort = ort
    this.#contract = contract
    return contract
  }

  async classify(window: Float32Array): Promise<Float32Array> {
    if (!this.#session || !this.#ort || !this.#contract) throw new Error('classificador não carregado')
    const { windowFrames, featureCount } = this.#contract.input
    const input = new this.#ort.Tensor('float32', window, [1, windowFrames, featureCount])
    const output = await this.#session.run({ points: input })
    return output[this.#contract.output.name].data as Float32Array
  }

  close(): void {
    void this.#session?.release()
    this.#session = null
    this.#loading = null
  }
}
