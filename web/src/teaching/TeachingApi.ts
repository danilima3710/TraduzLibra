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

/** Motivos de recusa do protocolo (docs/gravacao/protocolo-palavras-novas.md). */
export const REJECT_REASONS = ['sinal diferente', 'outra variante', 'captura ruim', 'não deu para conferir'] as const
export type RejectReason = (typeof REJECT_REASONS)[number]

/** Gravação de outra pessoa esperando revisão. Só o código, nunca nome ou e-mail. */
export interface ReviewTake {
  id: string
  word: string
  code: string
  device: 'webcam' | 'celular'
  durationMs: number
  createdAt: string
}

/** Uma gravação qualquer, só para contar por palavra. `person` é o id interno, não o código. */
export interface TakeCount {
  word: string
  person: string
  status: TakeSummary['status']
}

export interface Invite {
  email: string
  role: Role
  createdAt: string
}

/** Pessoa que já entrou. O e-mail só aparece para administradores. */
export interface Member {
  id: string
  code: string
  role: Role
  active: boolean
  email: string
  createdAt: string
}

export interface WordInput {
  pt: string
  variant: string
  description: string
}

/** Identificador livre para uma palavra nova: o da palavra digitada, com _2, _3… se já existir. */
export function newWordId(pt: string, taken: Iterable<string>): string {
  const base = typedWord(pt).id
  const used = new Set(taken)
  let id = base
  for (let n = 2; used.has(id); n++) id = `${base}_${n}`
  return id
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
 * - `duplicate`: já existe (convite, ou palavra com a mesma variante);
 * - `in-use`: a palavra tem gravações e não pode ser apagada;
 * - `invalid`: algum campo fora do formato aceito pelo banco;
 * - `not-allowed`: o papel mudou e não permite mais isso;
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
  | 'duplicate'
  | 'in-use'
  | 'invalid'
  | 'not-allowed'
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

  // Revisores e administradores

  /** Gravações pendentes dos outros, da mais antiga para a mais nova. */
  reviewQueue(): Promise<ReviewTake[]>
  review(id: string, status: 'aprovada' | 'recusada', reason?: RejectReason): Promise<void>
  /** Todas as gravações, para contar por palavra. */
  takeCounts(): Promise<TakeCount[]>

  // Administradores

  invites(): Promise<Invite[]>
  invite(email: string, role: Role): Promise<void>
  removeInvite(email: string): Promise<void>
  members(): Promise<Member[]>
  /** Ninguém muda o próprio papel nem se desativa: o banco recusa. */
  updateMember(id: string, change: { role?: Role; active?: boolean }): Promise<void>
  /** Cria a palavra nova já aberta. */
  createWord(input: WordInput): Promise<Word>
  updateWord(id: string, change: { variant?: string; description?: string; open?: boolean }): Promise<void>
  /** Só sem gravações; com elas, falha com `in-use`. */
  deleteWord(id: string): Promise<void>
}
