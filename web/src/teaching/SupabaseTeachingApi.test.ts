import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SupabaseTeachingApi, returnError, toTeachingError } from './SupabaseTeachingApi'
import type { TakeFile } from './takeFile'

const PAGE = 'https://site.exemplo.test/TraduzLibra/ensinar.html'
const URL_ = 'https://projeto.exemplo.test'
const kind = (promise: Promise<unknown>) => promise.then(() => 'ok', (e) => e.kind)

describe('returnError', () => {
  it('reconhece a recusa do gancho, o cancelamento e outros erros, na busca ou no #', () => {
    expect(returnError(new URL(PAGE))).toBeNull()
    expect(returnError(new URL(`${PAGE}?code=abc`))).toBeNull()
    const hook = 'error=access_denied&error_code=403&error_description=S%C3%B3+pessoas+convidadas+podem+entrar.'
    expect(returnError(new URL(`${PAGE}?${hook}`))?.kind).toBe('not-invited')
    expect(returnError(new URL(`${PAGE}#${hook}`))?.kind).toBe('not-invited')
    expect(returnError(new URL(`${PAGE}?error=access_denied`))?.kind).toBe('signed-out')
    expect(returnError(new URL(`${PAGE}?error=server_error`))?.kind).toBe('unavailable')
  })
})

describe('toTeachingError', () => {
  it('traduz as mensagens do banco', () => {
    expect(toTeachingError({ message: 'sem convite' }, 403).kind).toBe('not-invited')
    expect(toTeachingError({ message: 'acesso desativado' }, 403).kind).toBe('disabled')
    expect(toTeachingError({ message: 'versão do termo não vigente' }, 400).kind).toBe('outdated')
    expect(toTeachingError({ message: 'JWT expired' }, 401).kind).toBe('signed-out')
    expect(toTeachingError({ message: 'fetch failed' }, 0).kind).toBe('unavailable')
    expect(toTeachingError({ message: 'só revisores' }, 403).kind).toBe('not-allowed')
    expect(toTeachingError({ code: '23505', message: 'duplicate key' }, 409).kind).toBe('duplicate')
    expect(toTeachingError({ code: '23503', message: 'foreign key' }, 409).kind).toBe('in-use')
    expect(toTeachingError({ code: '23514', message: 'check' }, 400).kind).toBe('invalid')
  })
})

describe('SupabaseTeachingApi', () => {
  const fetchMock = vi.fn<typeof fetch>()
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  beforeEach(() => vi.stubGlobal('fetch', fetchMock))
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('antes de ir ao Google, confere se o serviço responde e se o login está ligado', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock.mockRejectedValueOnce(new TypeError('sem rede'))
    expect(await kind(api.signIn())).toBe('unavailable')
    fetchMock.mockResolvedValueOnce(new Response('pausado', { status: 540 }))
    expect(await kind(api.signIn())).toBe('unavailable')
    fetchMock.mockResolvedValueOnce(json({ external: { google: false } }))
    expect(await kind(api.signIn())).toBe('login-off')
  })

  it('usa as funções do banco com os nomes e campos certos', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock.mockResolvedValueOnce(json([{ codigo: 'P101', papel: 'revisor', aceitou_termo: true }]))
    expect(await api.enter()).toEqual({ code: 'P101', role: 'revisor', acceptedTerm: true })
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${URL_}/rest/v1/rpc/entrar`)

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await api.acceptTerm('ensinar-1', { adult: true, train: true, measure: false, publish: true })
    const [url, init] = fetchMock.mock.calls[1]
    expect(String(url)).toBe(`${URL_}/rest/v1/rpc/aceitar_termo`)
    expect(JSON.parse(String(init?.body))).toEqual({
      versao: 'ensinar-1', maior_de_idade: true, treinar: true, medir: false, publicar: true,
    })
  })

  it('envia a gravação comprimida e lê de volta, mesmo com o base64 quebrado em linhas', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    const take: TakeFile = {
      format: 'traduzlibra-gravacao', version: 2, word: 'MAÇÃ', device: 'celular', appVersion: 'x',
      durationMs: 4000, poseIndices: [0, 11, 12, 13, 14, 15, 16], frames: [],
    }
    fetchMock.mockResolvedValueOnce(json('id'))
    await api.sendTake(take)
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body).toMatchObject({ palavra: 'MAÇÃ', aparelho: 'celular', duracao_ms: 4000 })
    expect(atob(body.dados_base64).startsWith('\x1f\x8b')).toBe(true)

    fetchMock.mockResolvedValueOnce(json(body.dados_base64.replace(/(.{76})/g, '$1\n')))
    expect(JSON.parse(await api.downloadTake('id'))).toEqual(take)
  })

  it('lista e apaga só as próprias gravações, mesmo para quem revisa as dos outros', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock.mockResolvedValueOnce(json([{ codigo: 'P102', papel: 'revisor', aceitou_termo: true }]))
    await api.enter()
    const url = (i: number) => new URL(String(fetchMock.mock.calls[i][0]))

    fetchMock.mockResolvedValueOnce(json([{ id: 'eu' }])).mockResolvedValueOnce(json([]))
    expect(await api.takes()).toEqual([])
    expect(url(1).searchParams.get('codigo')).toBe('eq.P102')
    expect(url(2).searchParams.get('pessoa')).toBe('eq.eu')

    fetchMock.mockResolvedValueOnce(json([{ id: 'eu' }])).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await api.deleteAllTakes()
    expect(fetchMock.mock.calls[4][1]?.method).toBe('DELETE')
    expect(url(4).searchParams.get('pessoa')).toBe('eq.eu')
  })

  it('a fila de revisão traz só as pendentes dos outros, com o código e nunca o e-mail', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock.mockResolvedValueOnce(json([{ codigo: 'P101', papel: 'revisor', aceitou_termo: true }]))
    await api.enter()
    const row = { id: 't', pessoa: 'p2', palavra: 'OI', aparelho: 'celular', duracao_ms: 4000, criada_em: 'x' }
    fetchMock
      .mockResolvedValueOnce(json([{ id: 'eu' }]))
      .mockResolvedValueOnce(json([row]))
      .mockResolvedValueOnce(json([{ id: 'p2', codigo: 'P102' }]))
    expect(await api.reviewQueue()).toEqual([
      { id: 't', word: 'OI', code: 'P102', device: 'celular', durationMs: 4000, createdAt: 'x' },
    ])
    const queue = new URL(String(fetchMock.mock.calls[2][0]))
    expect(queue.searchParams.get('situacao')).toBe('eq.pendente')
    expect(queue.searchParams.get('pessoa')).toBe('neq.eu')
    expect(queue.searchParams.get('select')).not.toMatch(/email/)
    expect(new URL(String(fetchMock.mock.calls[3][0])).searchParams.get('id')).toBe('in.(p2)')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await api.review('t', 'aprovada', 'captura ruim')
    expect(JSON.parse(String(fetchMock.mock.calls[4][1]?.body))).toEqual({ id: 't', situacao: 'aprovada', motivo: null })
  })

  it('lê todas as gravações para contar, de mil em mil', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    const rows = (n: number) => Array.from({ length: n }, () => ({ palavra: 'OI', pessoa: 'a', situacao: 'aprovada' }))
    fetchMock.mockResolvedValueOnce(json(rows(1000))).mockResolvedValueOnce(json(rows(3)))
    expect(await api.takeCounts()).toHaveLength(1003)
    const page = (i: number) => {
      const params = new URL(String(fetchMock.mock.calls[i][0])).searchParams
      return [params.get('offset'), params.get('limit')]
    }
    expect([page(0), page(1)]).toEqual([['0', '1000'], ['1000', '1000']])
  })

  it('cria a palavra nova aberta, com um identificador livre', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock
      .mockResolvedValueOnce(json([{ id: 'OI', tipo: 'nova', pt: 'oi', variante: '', descricao: '', aberta: true }]))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
    const word = await api.createWord({ pt: ' oi ', variant: 'acenando ', description: '' })
    expect(word).toEqual({ id: 'OI_2', kind: 'nova', pt: 'oi', variant: 'acenando', description: '' })
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      id: 'OI_2', tipo: 'nova', pt: 'oi', variante: 'acenando', descricao: '', aberta: true,
    })
  })

  it('mudança de pessoa que o banco ignorou vira erro', async () => {
    const api = new SupabaseTeachingApi(URL_, 'chave', PAGE)
    fetchMock.mockResolvedValueOnce(json([]))
    expect(await kind(api.updateMember('eu', { active: false }))).toBe('not-allowed')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ ativa: false })
  })

  it('não deixa a sessão no localStorage, que a página da conversa divide', async () => {
    const session = {
      access_token: 'a', refresh_token: 'r', token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u' },
    }
    localStorage.setItem('traduzlibra.ensinar', JSON.stringify(session))
    expect(await new SupabaseTeachingApi(URL_, 'chave', PAGE).hasSession()).toBe(false)
    localStorage.clear()
    sessionStorage.setItem('traduzlibra.ensinar', JSON.stringify(session))
    expect(await new SupabaseTeachingApi(URL_, 'chave', PAGE).hasSession()).toBe(true)
    expect(localStorage).toHaveLength(0)
  })
})
