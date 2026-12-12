import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { TeachingError, type Person, type Role, type TeachingApi, type TermChoices } from './TeachingApi'

interface RpcError {
  code?: string
  message: string
}

/** Erro do banco → o que dizer à pessoa. As mensagens vêm das funções em `supabase/migrations/`. */
export function toTeachingError(error: RpcError, status: number): TeachingError {
  const options = { cause: error }
  if (error.message === 'sem convite') return new TeachingError('not-invited', options)
  if (error.message === 'acesso desativado' || error.message === 'sem acesso') return new TeachingError('disabled', options)
  if (error.message === 'versão do termo não vigente') return new TeachingError('outdated', options)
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

  async #rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error, status } = await this.#client.rpc(name, args)
    if (error) throw toTeachingError(error, status)
    return data as T
  }
}
