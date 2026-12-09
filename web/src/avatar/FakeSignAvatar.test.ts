import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeSignAvatar } from './FakeSignAvatar'
import type { AvatarState } from './SignAvatar'

// Testa a fila e a máquina de estados comuns (QueuedSignAvatar) por meio do avatar falso.
describe('QueuedSignAvatar (via FakeSignAvatar)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** `load()` usa setTimeout, então com relógio falso é preciso avançar o tempo. */
  async function loaded(avatar: FakeSignAvatar) {
    const loading = avatar.load()
    await vi.advanceTimersByTimeAsync(0)
    await loading
    return avatar
  }

  function track(avatar: FakeSignAvatar) {
    const states: AvatarState[] = []
    avatar.onStateChange((s) => states.push(s))
    return states
  }

  it('passa por idle → loading → ready ao carregar', async () => {
    const avatar = new FakeSignAvatar({ loadDelayMs: 100 })
    const states = track(avatar)
    expect(avatar.state).toBe('idle')

    const loading = avatar.load()
    expect(avatar.state).toBe('loading')
    await vi.advanceTimersByTimeAsync(100)
    await loading

    expect(states).toEqual(['loading', 'ready'])
  })

  it('reaproveita o mesmo carregamento em chamadas repetidas', () => {
    const avatar = new FakeSignAvatar()
    expect(avatar.load()).toBe(avatar.load())
  })

  it('sinaliza uma frase de cada vez, na ordem de envio', async () => {
    const avatar = new FakeSignAvatar({ msPerWord: 1000 })
    await loaded(avatar)
    const states = track(avatar)

    const first = avatar.translate('Oi, meu nome é Ana.')
    const second = avatar.translate('Obrigado')

    // 5 palavras × 1000 ms
    await vi.advanceTimersByTimeAsync(4999)
    expect(avatar.signed).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(avatar.signed).toEqual(['Oi, meu nome é Ana.'])
    expect(avatar.state).toBe('signing')

    await vi.advanceTimersByTimeAsync(1000)
    await expect(first).resolves.toBe('signed')
    await expect(second).resolves.toBe('signed')
    expect(avatar.signed).toEqual(['Oi, meu nome é Ana.', 'Obrigado'])

    // Sem piscar "ready" entre as frases da fila.
    expect(states).toEqual(['signing', 'ready'])
  })

  it('guarda frases enviadas antes do carregamento e sinaliza depois', async () => {
    const avatar = new FakeSignAvatar({ loadDelayMs: 500 })
    const result = avatar.translate('Bom dia')
    expect(avatar.signed).toEqual([])

    const loading = avatar.load()
    await vi.advanceTimersByTimeAsync(500)
    await loading
    await vi.advanceTimersByTimeAsync(1)

    await expect(result).resolves.toBe('signed')
    expect(avatar.signed).toEqual(['Bom dia'])
  })

  it('ignora texto vazio', async () => {
    const avatar = new FakeSignAvatar()
    await loaded(avatar)
    await expect(avatar.translate('   ')).resolves.toBe('failed')
    expect(avatar.signed).toEqual([])
  })

  it('cancel() encerra a frase atual e esvazia a fila', async () => {
    const avatar = new FakeSignAvatar({ msPerWord: 1000 })
    await loaded(avatar)

    const current = avatar.translate('uma frase longa aqui')
    const queued = avatar.translate('outra')
    await vi.advanceTimersByTimeAsync(10)

    avatar.cancel()

    await expect(current).resolves.toBe('cancelled')
    await expect(queued).resolves.toBe('cancelled')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(avatar.signed).toEqual([])
    expect(avatar.state).toBe('ready')
  })

  it('aceita novas frases depois de cancelar', async () => {
    const avatar = new FakeSignAvatar({ msPerWord: 100 })
    await loaded(avatar)
    void avatar.translate('primeira')
    avatar.cancel()

    const next = avatar.translate('segunda')
    await vi.advanceTimersByTimeAsync(100)
    await expect(next).resolves.toBe('signed')
    expect(avatar.signed).toEqual(['segunda'])
  })

  it('vai para error se o carregamento falha e permite tentar de novo', async () => {
    const avatar = new FakeSignAvatar({ failLoad: true })
    const first = avatar.load()
    const assertion = expect(first).rejects.toThrow('falha simulada')
    await vi.advanceTimersByTimeAsync(0)
    await assertion
    expect(avatar.state).toBe('error')

    expect(avatar.load()).not.toBe(first)
    expect(avatar.state).toBe('loading')
  })

  it('onStateChange devolve uma função para parar de ouvir', async () => {
    const avatar = new FakeSignAvatar()
    const listener = vi.fn()
    const stop = avatar.onStateChange(listener)
    stop()
    await loaded(avatar)
    expect(listener).not.toHaveBeenCalled()
  })
})
