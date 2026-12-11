import type { SentenceApi } from './SentenceApi'

interface Pending {
  codes: readonly string[]
  resolve(sentence: string): void
  reject(error: Error): void
  signal: AbortSignal
}

/** Backend de frases controlado pelo teste: cada pedido fica pendente até o teste responder. */
export class FakeSentenceApi implements SentenceApi {
  wakeCalls = 0
  readonly requests: Pending[] = []

  wake(): void {
    this.wakeCalls++
  }

  sentence(codes: readonly string[], signal: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const pending = { codes, resolve, reject, signal }
      signal.addEventListener('abort', () => reject(new DOMException('cancelado', 'AbortError')))
      this.requests.push(pending)
    })
  }

  get last(): Pending | undefined {
    return this.requests.at(-1)
  }
}
