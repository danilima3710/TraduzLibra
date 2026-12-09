/**
 * Avatar que sinaliza em Libras frases em português (ADR-0003).
 *
 * O resto do app conhece só esta interface; a implementação VLibras fica isolada
 * em `vlibras/`, e `FakeSignAvatar` serve para testes e para a interface sem rede.
 */

/** `idle`: ainda não carregado · `loading` · `ready`: pronto e parado · `signing` · `error`: falhou ao carregar. */
export type AvatarState = 'idle' | 'loading' | 'ready' | 'signing' | 'error'

/** Resultado de uma frase: sinalizada, cancelada antes de terminar ou falhou (ex.: o avatar não respondeu). */
export type SignResult = 'signed' | 'cancelled' | 'failed'

export interface SignAvatar {
  readonly state: AvatarState

  /** Carrega o avatar. Chamadas repetidas reaproveitam o mesmo carregamento; depois de um erro, tenta de novo. */
  load(): Promise<void>

  /**
   * Coloca a frase na fila. As frases são sinalizadas uma de cada vez, na ordem de envio.
   * A promessa resolve quando ESTA frase termina (ou é cancelada / falha); nunca rejeita.
   * Frases enviadas antes de `load()` terminar esperam na fila.
   */
  translate(text: string): Promise<SignResult>

  /** Esvazia a fila e encerra a frase atual com `cancelled`. */
  cancel(): void

  /** Assina mudanças de estado. Retorna a função para cancelar a assinatura. */
  onStateChange(listener: (state: AvatarState) => void): () => void
}
