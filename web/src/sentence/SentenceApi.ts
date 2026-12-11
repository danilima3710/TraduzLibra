/**
 * Sinais reconhecidos → frase em português (R8, ADR-0014). O app conhece só esta interface;
 * `HttpSentenceApi` chama o backend do TraduzLibra e `FakeSentenceApi` serve para testes.
 */
export interface SentenceApi {
  /** Acorda o backend, que hiberna sem uso. Não espera resposta nem avisa erro. */
  wake(): void
  /**
   * Frase para os sinais, na ordem (ids do contrato do modelo). Rejeita se não houver frase:
   * erro, sem rede, demora ou frase só literal. Nesse caso o app mostra só os sinais.
   */
  sentence(codes: readonly string[], signal: AbortSignal): Promise<string>
}

/** Máximo de sinais por pedido, igual ao do backend. */
export const MAX_SIGNS_PER_SENTENCE = 8
