import type { TakeFile } from './takeFile'

/** Acesso de quem ensina sinais (R10, ADR-0015). As permissões de verdade ficam no banco. */

export type Role = 'gravador' | 'revisor' | 'administrador'

export interface Person {
  /** Código no lugar do nome, como P101. */
  code: string
  role: Role
  /** Aceitou a versão vigente do termo. */
  acceptedTerm: boolean
}

/** Palavra nova, sinal que o modelo já conhece, gesto comum ou mãos paradas. */
export type WordKind = 'nova' | 'atual' | 'gesto' | 'repouso'

export interface Word {
  id: string
  kind: WordKind
  pt: string
  /** Distingue sinais diferentes para a mesma palavra. */
  variant: string
  description: string
}

/** A palavra como aparece na tela, com a variante se houver. */
export const wordTitle = (word: Word): string => (word.variant ? `${word.pt} (${word.variant})` : word.pt)

/** Palavra digitada na tela. O identificador segue a regra do banco: maiúsculas e sem espaços. */
export function typedWord(text: string): Word {
  const pt = text.normalize('NFC').trim().replace(/\s+/g, ' ')
  const id = pt.toLocaleUpperCase('pt-BR').replace(/ /g, '_')
  // "Repouso" e os gestos comuns já usam estes identificadores para outra coisa.
  const reserved = id === 'REPOUSO' || id.startsWith('GESTO_')
  return { id: reserved ? `SINAL_${id}` : id, kind: 'nova', pt, variant: '', description: '' }
}

export interface TakeSummary {
  id: string
  word: string
  status: 'pendente' | 'aprovada' | 'recusada'
  /** Motivo da recusa. */
  reason: string | null
  durationMs: number
  createdAt: string
}

export interface TermChoices {
  adult: boolean
  train: boolean
  measure: boolean
  publish: boolean
}

/**
 * - `not-invited`: a conta não tem convite;
 * - `disabled`: o administrador desativou a pessoa;
 * - `signed-out`: a sessão acabou;
 * - `outdated`: o termo mudou desde que a página abriu;
 * - `word-closed`: a palavra foi fechada;
 * - `limit`: a pessoa chegou ao limite de gravações;
 * - `login-off`: o login do Google ainda não foi ligado no Supabase;
 * - `unavailable`: sem rede, projeto pausado ou erro do servidor.
 */
export type TeachingErrorKind =
  | 'not-invited'
  | 'disabled'
  | 'signed-out'
  | 'outdated'
  | 'word-closed'
  | 'limit'
  | 'login-off'
  | 'unavailable'

export class TeachingError extends Error {
  readonly kind: TeachingErrorKind
  constructor(kind: TeachingErrorKind, options?: ErrorOptions) {
    super(kind, options)
    this.name = 'TeachingError'
    this.kind = kind
  }
}

export interface TeachingApi {
  /** Há sessão nesta aba? Também conclui a volta do Google. Falha com `not-invited` se o cadastro foi recusado. */
  hasSession(): Promise<boolean>
  /** Vai para o login do Google; a página é trocada. */
  signIn(): Promise<void>
  signOut(): Promise<void>
  /** Confere o convite e devolve quem é. */
  enter(): Promise<Person>
  /** Aceitar de novo é o jeito de mudar as escolhas. */
  acceptTerm(version: string, choices: TermChoices): Promise<void>
  /** As escolhas do último aceite. */
  choices(): Promise<TermChoices>
  /** Todas as palavras; `open` diz quais podem ser gravadas. */
  words(): Promise<Array<Word & { open: boolean }>>
  /** Cria a palavra já aberta, ou reabre a que existe. Só administradores. */
  openWord(word: Word): Promise<void>
  /** As próprias gravações, da mais nova para a mais antiga. Vale também para conta desativada. */
  takes(): Promise<TakeSummary[]>
  sendTake(take: TakeFile): Promise<void>
  /** O conteúdo da gravação, em JSON. */
  downloadTake(id: string): Promise<string>
  deleteTake(id: string): Promise<void>
  deleteAllTakes(): Promise<void>
  /** Apaga gravações, convite e conta, e encerra a sessão. */
  withdraw(): Promise<void>
}
