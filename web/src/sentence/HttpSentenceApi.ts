import { MODEL_VERSION } from '../recognition/contract'
import type { SentenceApi } from './SentenceApi'

/** Depois disso, desiste e o app fica só com os sinais (ADR-0014). */
export const SENTENCE_TIMEOUT_MS = 3000

/**
 * Backend da frase natural (`POST /api/frase`). Só envia os ids dos sinais e a versão do modelo:
 * nada de imagem, pontos do corpo ou identificador da pessoa.
 */
export class HttpSentenceApi implements SentenceApi {
  readonly #base: string
  readonly #fetch: typeof fetch

  constructor(baseUrl: string, fetchImpl: typeof fetch = (...args) => fetch(...args)) {
    this.#base = baseUrl.replace(/\/+$/, '')
    this.#fetch = fetchImpl
  }

  wake(): void {
    this.#fetch(`${this.#base}/api/saude`, { method: 'GET' }).catch(() => {})
  }

  async sentence(codes: readonly string[], signal: AbortSignal): Promise<string> {
    const response = await this.#fetch(`${this.#base}/api/frase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelVersion: MODEL_VERSION, sinais: codes }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(SENTENCE_TIMEOUT_MS)]),
    })
    if (!response.ok) throw new Error(`Frase indisponível (${response.status})`)
    const body = (await response.json()) as { frase?: unknown; fonte?: unknown }
    // A frase literal só repete os cartões; sem modelo de linguagem, não há o que sugerir.
    if (body.fonte !== 'modelo' || typeof body.frase !== 'string' || !body.frase.trim()) {
      throw new Error('Sem frase do modelo')
    }
    return body.frase.trim()
  }
}
