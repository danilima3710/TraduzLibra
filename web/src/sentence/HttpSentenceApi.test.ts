import { describe, expect, it, vi } from 'vitest'
import { MODEL_VERSION } from '../recognition/contract'
import { HttpSentenceApi } from './HttpSentenceApi'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

describe('HttpSentenceApi', () => {
  it('envia só a versão do modelo e os ids dos sinais', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { frase: ' O banheiro fica na esquina. ', fonte: 'modelo' }))
    const api = new HttpSentenceApi('https://backend.example/', fetchImpl)
    const frase = await api.sentence(['BANHEIRO', 'ESQUINA'], new AbortController().signal)
    expect(frase).toBe('O banheiro fica na esquina.')
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://backend.example/api/frase')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ modelVersion: MODEL_VERSION, sinais: ['BANHEIRO', 'ESQUINA'] })
  })

  it('rejeita erro do backend e frase só literal', async () => {
    const signal = new AbortController().signal
    await expect(new HttpSentenceApi('https://b', async () => reply(503, { erro: 'x' })).sentence(['A'], signal)).rejects.toThrow()
    await expect(
      new HttpSentenceApi('https://b', async () => reply(200, { frase: 'Banheiro.', fonte: 'literal' })).sentence(['A'], signal),
    ).rejects.toThrow()
  })

  it('acorda o backend sem estourar erro', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('sem rede')
    })
    new HttpSentenceApi('https://backend.example', fetchImpl).wake()
    expect(fetchImpl).toHaveBeenCalledWith('https://backend.example/api/saude', { method: 'GET' })
    await Promise.resolve()
  })
})
