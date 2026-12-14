import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { decodeTake, encodeTake, type TakeFile } from './takeFile'
import {
  TeachingError,
  newWordId,
  type Invite,
  type Member,
  type Person,
  type RejectReason,
  type ReviewTake,
  type Role,
  type TakeCount,
  type TakeSummary,
  type TeachingApi,
  type TermChoices,
  type Word,
  type WordInput,
  type WordKind,
} from './TeachingApi'

/** Linhas por pedido: o Supabase devolve no máximo 1.000 de cada vez. */
const PAGE = 1000

interface RpcError {
  code?: string
  message: string
}

/** Erro do banco → o que dizer à pessoa. As mensagens vêm das funções em `supabase/migrations/`. */
export function toTeachingError(error: RpcError, status: number): TeachingError {
  const options = { cause: error }
  if (error.message === 'sem convite') return new TeachingError('not-invited', options)
  if (error.message === 'acesso desativado' || error.message === 'sem acesso') return new TeachingError('disabled', options)
  if (error.message === 'palavra fechada ou desconhecida') return new TeachingError('word-closed', options)
  if (error.message === 'limite de gravações atingido') return new TeachingError('limit', options)
  if (error.message === 'só revisores' || error.message === 'só administradores')
    return new TeachingError('not-allowed', options)
  if (error.code === '23505') return new TeachingError('duplicate', options)
  if (error.code === '23503') return new TeachingError('in-use', options)
  if (error.code === '23514' || error.code === '22001') return new TeachingError('invalid', options)
  if (error.message === 'versão do termo não vigente' || error.message === 'sem aceite do termo vigente')
    return new TeachingError('outdated', options)
  if (status === 401) return new TeachingError('signed-out', options)
  return new TeachingError('unavailable', options)
}

/**
 * Erro trazido na URL pela volta do Google, ou null. O texto da URL nunca é mostrado: qualquer um
 * pode montar um link com ele.
 */
export function returnError(url: URL): TeachingError | null {
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
  const get = (name: string) => url.searchParams.get(name) ?? hash.get(name)
  if (!get('error') && !get('error_code')) return null
  // Quem cancela no Google também volta com erro; só o gancho do banco fala em convidados.
  if (/convidad/i.test(get('error_description') ?? '')) return new TeachingError('not-invited')
  return new TeachingError(get('error') === 'access_denied' ? 'signed-out' : 'unavailable')
}

export class SupabaseTeachingApi implements TeachingApi {
  readonly #url: string
  readonly #key: string
  readonly #page: string
  readonly #client: SupabaseClient
  #returnError: TeachingError | null
  /** Código de quem entrou; nulo se a conta está desativada. */
  #code: string | null = null

  constructor(url: string, key: string, page: string = `${location.origin}${location.pathname}`) {
    this.#url = url
    this.#key = key
    this.#page = page
    this.#returnError = returnError(new URL(location.href))
    if (this.#returnError) history.replaceState(null, '', location.pathname)
    this.#client = createClient(url, key, {
      auth: {
        flowType: 'pkce',
        // Só nesta aba: a página da conversa tem a mesma origem e carrega o script do VLibras (ADR-0015).
        storage: window.sessionStorage,
        storageKey: 'traduzlibra.ensinar',
      },
    })
  }

  async hasSession(): Promise<boolean> {
    // Vale até a pessoa tentar de novo: o React pode chamar isto mais de uma vez ao abrir.
    if (this.#returnError) throw this.#returnError
    const { data, error } = await this.#client.auth.getSession()
    if (error) throw new TeachingError('signed-out', { cause: error })
    return data.session !== null
  }

  async signIn(): Promise<void> {
    this.#returnError = null
    // Pergunta antes: com o projeto pausado, a pessoa cairia numa página de erro do Supabase.
    let settings: { external?: { google?: boolean } }
    try {
      const response = await fetch(`${this.#url}/auth/v1/settings`, {
        headers: { apikey: this.#key },
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`status ${response.status}`)
      settings = await response.json()
    } catch (cause) {
      throw new TeachingError('unavailable', { cause })
    }
    if (!settings.external?.google) throw new TeachingError('login-off')
    const { error } = await this.#client.auth.signInWithOAuth({
      provider: 'google',
      // Sempre pergunta a conta: o aparelho pode ser de outra pessoa.
      options: { redirectTo: this.#page, queryParams: { prompt: 'select_account' } },
    })
    if (error) throw new TeachingError('unavailable', { cause: error })
  }

  async signOut(): Promise<void> {
    // Só este aparelho. Mesmo sem rede, o cliente apaga a sessão da aba.
    await this.#client.auth.signOut({ scope: 'local' })
  }

  async enter(): Promise<Person> {
    const rows = await this.#rpc<Array<{ codigo: string; papel: Role; aceitou_termo: boolean }>>('entrar')
    const [row] = rows
    if (!row) throw new TeachingError('unavailable')
    this.#code = row.codigo
    return { code: row.codigo, role: row.papel, acceptedTerm: row.aceitou_termo }
  }

  async acceptTerm(version: string, choices: TermChoices): Promise<void> {
    await this.#rpc('aceitar_termo', {
      versao: version,
      maior_de_idade: choices.adult,
      treinar: choices.train,
      medir: choices.measure,
      publicar: choices.publish,
    })
  }

  async choices(): Promise<TermChoices> {
    const rows = await this.#run<Array<{ maior_de_idade: boolean; treinar: boolean; medir: boolean; publicar: boolean }>>(
      this.#client
        .from('consentimentos')
        .select('maior_de_idade,treinar,medir,publicar')
        .eq('pessoa', await this.#me())
        .order('id', { ascending: false })
        .limit(1),
    )
    const [row] = rows
    if (!row) throw new TeachingError('outdated')
    return { adult: row.maior_de_idade, train: row.treinar, measure: row.medir, publish: row.publicar }
  }

  async words(): Promise<Array<Word & { open: boolean }>> {
    const rows = await this.#run<
      Array<{ id: string; tipo: WordKind; pt: string; variante: string; descricao: string; aberta: boolean }>
    >(this.#client.from('palavras').select('id,tipo,pt,variante,descricao,aberta').order('id'))
    return rows.map((r) => ({
      id: r.id, kind: r.tipo, pt: r.pt, variant: r.variante, description: r.descricao, open: r.aberta,
    }))
  }

  async openWord(word: Word): Promise<void> {
    const { error, status } = await this.#client
      .from('palavras')
      .insert({ id: word.id, tipo: word.kind, pt: word.pt, aberta: true })
    if (!error) return
    // 23505: já existe, talvez fechada ou criada numa tentativa anterior de envio.
    if (error.code !== '23505') throw toTeachingError(error, status)
    await this.#run(this.#client.from('palavras').update({ aberta: true }).eq('id', word.id))
  }

  async takes(): Promise<TakeSummary[]> {
    const rows = await this.#run<
      Array<{
        id: string
        palavra: string
        situacao: TakeSummary['status']
        motivo: string | null
        duracao_ms: number
        criada_em: string
      }>
    >(
      this.#client
        .from('tomadas')
        .select('id,palavra,situacao,motivo,duracao_ms,criada_em')
        // Quem revisa também lê as dos outros; aqui só entram as próprias.
        .eq('pessoa', await this.#me())
        .order('criada_em', { ascending: false }),
    )
    return rows.map((r) => ({
      id: r.id, word: r.palavra, status: r.situacao, reason: r.motivo, durationMs: r.duracao_ms, createdAt: r.criada_em,
    }))
  }

  async sendTake(take: TakeFile): Promise<void> {
    await this.#rpc('enviar_tomada', {
      palavra: take.word,
      aparelho: take.device,
      duracao_ms: take.durationMs,
      dados_base64: await encodeTake(take),
    })
  }

  async downloadTake(id: string): Promise<string> {
    const data = await this.#rpc<string | null>('baixar_tomada', { id })
    if (!data) throw new TeachingError('unavailable')
    return decodeTake(data)
  }

  async deleteTake(id: string): Promise<void> {
    await this.#run(this.#client.from('tomadas').delete().eq('id', id))
  }

  async deleteAllTakes(): Promise<void> {
    await this.#run(this.#client.from('tomadas').delete().eq('pessoa', await this.#me()))
  }

  async withdraw(): Promise<void> {
    await this.#rpc('retirar_consentimento')
    // A conta já não existe: o servidor recusa o "sair", mas a sessão desta aba é apagada.
    await this.signOut().catch(() => {})
  }

  async reviewQueue(): Promise<ReviewTake[]> {
    const me = await this.#me()
    const rows = await this.#all<{
      id: string
      pessoa: string
      palavra: string
      aparelho: ReviewTake['device']
      duracao_ms: number
      criada_em: string
    }>((from, to) =>
      this.#client
        .from('tomadas')
        .select('id,pessoa,palavra,aparelho,duracao_ms,criada_em')
        .eq('situacao', 'pendente')
        .neq('pessoa', me)
        .order('criada_em')
        .order('id')
        .range(from, to),
    )
    const ids = [...new Set(rows.map((r) => r.pessoa))]
    const people =
      ids.length === 0
        ? []
        : await this.#run<Array<{ id: string; codigo: string }>>(
            this.#client.from('pessoas').select('id,codigo').in('id', ids),
          )
    const code = new Map(people.map((p) => [p.id, p.codigo]))
    return rows.map((r) => ({
      id: r.id, word: r.palavra, code: code.get(r.pessoa) ?? '?', device: r.aparelho,
      durationMs: r.duracao_ms, createdAt: r.criada_em,
    }))
  }

  async review(id: string, status: 'aprovada' | 'recusada', reason?: RejectReason): Promise<void> {
    await this.#rpc('revisar_tomada', { id, situacao: status, motivo: status === 'recusada' ? reason : null })
  }

  async takeCounts(): Promise<TakeCount[]> {
    const rows = await this.#all<{ palavra: string; pessoa: string; situacao: TakeCount['status'] }>((from, to) =>
      this.#client.from('tomadas').select('palavra,pessoa,situacao').order('id').range(from, to),
    )
    return rows.map((r) => ({ word: r.palavra, person: r.pessoa, status: r.situacao }))
  }

  async invites(): Promise<Invite[]> {
    const rows = await this.#run<Array<{ email: string; papel: Role; criado_em: string }>>(
      this.#client.from('convites').select('email,papel,criado_em').order('criado_em'),
    )
    return rows.map((r) => ({ email: r.email, role: r.papel, createdAt: r.criado_em }))
  }

  async invite(email: string, role: Role): Promise<void> {
    await this.#run(this.#client.from('convites').insert({ email: email.trim().toLowerCase(), papel: role }))
  }

  async removeInvite(email: string): Promise<void> {
    await this.#run(this.#client.from('convites').delete().eq('email', email))
  }

  async members(): Promise<Member[]> {
    const rows = await this.#rpc<
      Array<{ id: string; codigo: string; papel: Role; ativa: boolean; email: string; criada_em: string }>
    >('listar_pessoas')
    return rows.map((r) => ({
      id: r.id, code: r.codigo, role: r.papel, active: r.ativa, email: r.email, createdAt: r.criada_em,
    }))
  }

  async updateMember(id: string, change: { role?: Role; active?: boolean }): Promise<void> {
    const rows = await this.#run<unknown[]>(
      this.#client.from('pessoas').update({ papel: change.role, ativa: change.active }).eq('id', id).select('id'),
    )
    // As regras do banco não dão erro: só não mudam nada.
    if (rows.length !== 1) throw new TeachingError('not-allowed')
  }

  async createWord(input: WordInput): Promise<Word> {
    const words = await this.words()
    const word: Word = {
      id: newWordId(input.pt, words.map((w) => w.id)),
      kind: 'nova',
      pt: input.pt.trim(),
      variant: input.variant.trim(),
      description: input.description.trim(),
    }
    await this.#run(
      this.#client.from('palavras').insert({
        id: word.id, tipo: 'nova', pt: word.pt, variante: word.variant, descricao: word.description, aberta: true,
      }),
    )
    return word
  }

  async updateWord(id: string, change: { variant?: string; description?: string; open?: boolean }): Promise<void> {
    await this.#run(
      this.#client
        .from('palavras')
        .update({ variante: change.variant?.trim(), descricao: change.description?.trim(), aberta: change.open })
        .eq('id', id),
    )
  }

  async deleteWord(id: string): Promise<void> {
    await this.#run(this.#client.from('palavras').delete().eq('id', id))
  }

  /** Todas as linhas, de mil em mil. */
  async #all<T>(
    page: (from: number, to: number) => PromiseLike<{ data: unknown; error: RpcError | null; status: number }>,
  ): Promise<T[]> {
    const rows: T[] = []
    for (let from = 0; ; from += PAGE) {
      const batch = await this.#run<T[]>(page(from, from + PAGE - 1))
      rows.push(...batch)
      if (batch.length < PAGE) return rows
    }
  }

  /** O id de quem entrou. Conta desativada não tem código aqui, mas só enxerga a própria linha. */
  async #me(): Promise<string> {
    const query = this.#client.from('pessoas').select('id')
    const rows = await this.#run<Array<{ id: string }>>(this.#code ? query.eq('codigo', this.#code) : query.limit(2))
    if (rows.length !== 1) throw new TeachingError('unavailable')
    return rows[0].id
  }

  async #run<T>(query: PromiseLike<{ data: unknown; error: RpcError | null; status: number }>): Promise<T> {
    const { data, error, status } = await query
    if (error) throw toTeachingError(error, status)
    return data as T
  }

  async #rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    return this.#run<T>(this.#client.rpc(name, args))
  }
}
