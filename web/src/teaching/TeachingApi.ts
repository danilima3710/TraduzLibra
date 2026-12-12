/** Acesso de quem ensina sinais (R10, ADR-0015). As permissões de verdade ficam no banco. */

export type Role = 'gravador' | 'revisor' | 'administrador'

export interface Person {
  /** Código no lugar do nome, como P101. */
  code: string
  role: Role
  /** Aceitou a versão vigente do termo. */
  acceptedTerm: boolean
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
 * - `login-off`: o login do Google ainda não foi ligado no Supabase;
 * - `unavailable`: sem rede, projeto pausado ou erro do servidor.
 */
export type TeachingErrorKind = 'not-invited' | 'disabled' | 'signed-out' | 'outdated' | 'login-off' | 'unavailable'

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
  acceptTerm(version: string, choices: TermChoices): Promise<void>
}
