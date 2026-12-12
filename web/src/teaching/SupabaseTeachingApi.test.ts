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
