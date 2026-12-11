import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeHandTracker } from '../hands/FakeHandTracker'
import { FakeSignClassifier } from '../recognition/FakeSignClassifier'
import type { RecognitionEvent } from '../recognition/recognitionMachine'
import { FakeTextToSpeech } from '../speech/FakeTextToSpeech'
import { FakeSentenceApi } from '../sentence/FakeSentenceApi'
import { SignerPanel } from './SignerPanel'

function fakeStream() {
  const track = { stop: vi.fn() }
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track }
}

function devicesResolving(stream: MediaStream) {
  return { getUserMedia: vi.fn(() => Promise.resolve(stream)) }
}

/** Dispara eventos do reconhecedor como a fase 2 fará (o painel expõe isso só em DEV). */
const emit = (...events: RecognitionEvent[]) =>
  act(() => {
    for (const event of events) window.__recognition?.(event)
  })

describe('SignerPanel', () => {
  it('começa com a câmera desligada (R7)', () => {
    const devices = devicesResolving(fakeStream().stream)
    render(<SignerPanel devices={devices} />)

    expect(screen.getByRole('status')).toHaveTextContent('Câmera desligada')
    expect(screen.getByRole('button', { name: 'Ligar a câmera' })).toHaveAttribute('aria-pressed', 'false')
    expect(devices.getUserMedia).not.toHaveBeenCalled()
  })

  it('liga a câmera frontal, sem áudio, e desliga parando as trilhas', async () => {
    const user = userEvent.setup()
    const { stream, track } = fakeStream()
    const devices = devicesResolving(stream)
    render(<SignerPanel devices={devices} />)

    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))

    expect(devices.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'user' }, audio: false })
    expect(await screen.findByRole('status')).toHaveTextContent('Pronto')
    expect(screen.getByLabelText('Imagem da sua câmera')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Desligar a câmera' }))
    expect(track.stop).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Câmera desligada')
  })

  it('explica quando a câmera é bloqueada e deixa tentar de novo', async () => {
    const user = userEvent.setup()
    const devices = {
      getUserMedia: vi.fn(() => Promise.reject(new DOMException('negado', 'NotAllowedError'))),
    }
    render(<SignerPanel devices={devices} />)

    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
    expect(await screen.findByText('Câmera bloqueada. Libere o acesso no navegador.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ligar a câmera' })).toBeEnabled()
  })

  it('avisa quando não há câmera', async () => {
    const user = userEvent.setup()
    render(<SignerPanel devices={undefined} />)

    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
    expect(await screen.findByText('Nenhuma câmera encontrada.')).toBeInTheDocument()
  })

  it('para a câmera se o painel sair da tela', async () => {
    const user = userEvent.setup()
    const { stream, track } = fakeStream()
    const { unmount } = render(<SignerPanel devices={devicesResolving(stream)} />)

    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
    await screen.findByText('Pronto')
    unmount()

    expect(track.stop).toHaveBeenCalled()
  })

  describe('detector de mãos (#2)', () => {
    /** Agendador manual: cada `step()` processa um quadro, como se a câmera entregasse um novo. */
    function manualFrames() {
      let pending: (() => void) | null = null
      const schedule = (_video: HTMLVideoElement, cb: () => void) => {
        pending = cb
        return () => {
          pending = null
        }
      }
      const step = (n = 1) =>
        act(() => {
          for (let i = 0; i < n; i++) {
            const cb = pending
            pending = null
            cb?.()
          }
        })
      return { schedule, step, hasPending: () => pending !== null }
    }

    /** No jsdom o vídeo nunca tem imagem; simulamos um vídeo tocando em 640×480. */
    function fakeVideoPlaying() {
      const video = screen.getByLabelText('Imagem da sua câmera') as HTMLVideoElement
      Object.defineProperty(video, 'readyState', { value: 4, configurable: true })
      Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true })
      Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true })
    }

    let clock = 0
    beforeEach(() => {
      clock = 0
      vi.spyOn(performance, 'now').mockImplementation(() => clock)
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    })
    afterEach(() => vi.restoreAllMocks())

    async function liveWithTracker(tracker: FakeHandTracker) {
      const user = userEvent.setup()
      const frames = manualFrames()
      render(<SignerPanel devices={devicesResolving(fakeStream().stream)} handTracker={tracker} scheduleFrame={frames.schedule} />)
      fakeVideoPlaying()
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      return { user, frames }
    }

    it('só carrega o detector quando a câmera liga', async () => {
      const tracker = new FakeHandTracker()
      const load = vi.spyOn(tracker, 'load')
      render(<SignerPanel devices={devicesResolving(fakeStream().stream)} handTracker={tracker} />)
      expect(load).not.toHaveBeenCalled()

      await userEvent.setup().click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      expect(load).toHaveBeenCalledOnce()
    })

    it('mostra "carregando" enquanto o modelo baixa', async () => {
      const tracker = new FakeHandTracker({ manualLoad: true })
      await liveWithTracker(tracker)
      expect(await screen.findByText('Carregando o detector de mãos')).toBeInTheDocument()

      await act(async () => tracker.finishLoad())
      expect(screen.getByRole('status')).toHaveTextContent('Procurando as mãos')
    })

    it('sem mãos por meio segundo pede para mostrar as mãos; com mãos, volta', async () => {
      const tracker = new FakeHandTracker()
      const { frames } = await liveWithTracker(tracker)
      await screen.findByText('Procurando as mãos')

      // O primeiro quadro é processado ao terminar de carregar (t≈0). Mais quadros a cada 100 ms.
      // Sem mãos por menos de meio segundo, ainda não mostra o aviso.
      for (let t = 100; t <= 400; t += 100) {
        clock = t
        frames.step()
      }
      expect(screen.getByRole('status')).toHaveTextContent('Procurando as mãos')

      clock = 600
      frames.step()
      expect(screen.getByRole('status')).toHaveTextContent('Mostre as mãos para a câmera')

      tracker.handCount = 1
      clock = 700
      frames.step()
      clock = 800
      frames.step()
      expect(screen.getByRole('status')).toHaveTextContent('Mãos no quadro')
      expect(tracker.detectCalls).toBe(8)
    })

    it('desligar a câmera para de processar quadros', async () => {
      const tracker = new FakeHandTracker()
      const { user, frames } = await liveWithTracker(tracker)
      await screen.findByText('Procurando as mãos')
      expect(frames.hasPending()).toBe(true)

      await user.click(screen.getByRole('button', { name: 'Desligar a câmera' }))
      expect(frames.hasPending()).toBe(false)
    })

    it('com o modelo de sinais, o sinal reconhecido vira um cartão em português (#31)', async () => {
      const tracker = new FakeHandTracker()
      tracker.handCount = 1
      const classifier = new FakeSignClassifier()
      classifier.queue = [
        [0.05, 0.9, 0.05],
        [0.05, 0.9, 0.05],
      ]
      const user = userEvent.setup()
      const frames = manualFrames()
      render(
        <SignerPanel
          devices={devicesResolving(fakeStream().stream)}
          handTracker={tracker}
          signClassifier={classifier}
          scheduleFrame={frames.schedule}
        />,
      )
      fakeVideoPlaying()
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByText('Procurando as mãos') // detector e modelo carregados

      // Janela de 4 quadros e passo de 2 (FAKE_CONTRACT): classifica nos quadros 4 e 6.
      for (let t = 100; t <= 700; t += 100) {
        clock = t
        frames.step()
        await act(async () => {})
      }
      expect(classifier.windows.length).toBeGreaterThanOrEqual(2)
      expect(await screen.findByRole('button', { name: 'Remover banco' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Sinal reconhecido')
    })

    it('avisa se o modelo de sinais não carregar', async () => {
      const user = userEvent.setup()
      render(
        <SignerPanel
          devices={devicesResolving(fakeStream().stream)}
          handTracker={new FakeHandTracker()}
          signClassifier={new FakeSignClassifier({ failLoad: true })}
          scheduleFrame={manualFrames().schedule}
        />,
      )
      fakeVideoPlaying()
      vi.spyOn(console, 'error').mockImplementation(() => {})
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o reconhecimento de sinais')
    })

    it('avisa se o detector não carregar, e a câmera continua ligada', async () => {
      await liveWithTracker(new FakeHandTracker({ failLoad: true }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o detector de mãos')
      expect(screen.getByRole('button', { name: 'Desligar a câmera' })).toBeInTheDocument()
    })
  })

  describe('estados do reconhecimento (ADR-0012)', () => {
    async function live() {
      const user = userEvent.setup()
      render(<SignerPanel devices={devicesResolving(fakeStream().stream)} />)
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByText('Pronto')
      return user
    }

    it('mostra cada estado com texto, não só cor', async () => {
      await live()
      const status = () => screen.getByRole('status')

      emit({ type: 'hands/lost' })
      expect(status()).toHaveTextContent('Mostre as mãos para a câmera')

      emit({ type: 'hands/found' }, { type: 'sign/candidate', label: 'OI' })
      expect(status()).toHaveTextContent('Reconhecendo')

      emit({ type: 'sign/recognized', label: 'OI' })
      expect(status()).toHaveTextContent('Sinal reconhecido')
    })

    it('R5: "não entendi" aparece sem acrescentar palavra e vibra', async () => {
      const vibrate = vi.fn(() => true)
      Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
      await live()

      emit({ type: 'sign/candidate', label: 'CASA' }, { type: 'sign/rejected' })

      expect(screen.getByRole('status')).toHaveTextContent('Não entendi. Repita o sinal.')
      expect(screen.queryByRole('list', { name: 'Sinais reconhecidos' })).not.toBeInTheDocument()
      expect(vibrate).toHaveBeenCalledWith(200)
    })

    it('mostra os sinais em cartões, em ordem, e remove um errado com um toque', async () => {
      const user = await live()
      emit(
        { type: 'sign/recognized', label: 'OI' },
        { type: 'sign/recognized', label: 'CASA' },
        { type: 'sign/recognized', label: 'TCHAU' },
      )

      const cards = () => screen.getAllByRole('button', { name: /^Remover / }).map((b) => b.textContent)
      expect(cards()).toEqual(['OI', 'CASA', 'TCHAU'])

      await user.click(screen.getByRole('button', { name: 'Remover CASA' }))
      expect(cards()).toEqual(['OI', 'TCHAU'])

      await user.click(screen.getByRole('button', { name: 'Limpar os sinais reconhecidos' }))
      expect(screen.queryByRole('list', { name: 'Sinais reconhecidos' })).not.toBeInTheDocument()
    })
  })

  describe('voz dos sinais (R9)', () => {
    async function liveWithVoice(voice: FakeTextToSpeech) {
      const user = userEvent.setup()
      const { track, stream } = fakeStream()
      render(<SignerPanel devices={devicesResolving(stream)} voice={voice} />)
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByText('Pronto')
      return { user, track }
    }

    it('fala cada sinal reconhecido, uma vez', async () => {
      const voice = new FakeTextToSpeech()
      await liveWithVoice(voice)
      expect(screen.getByRole('button', { name: 'Desligar a voz' })).toHaveAttribute('aria-pressed', 'true')

      emit({ type: 'sign/recognized', label: 'banco' }, { type: 'sign/recognized', label: 'maçã' })
      expect(voice.spoken).toEqual(['banco', 'maçã'])
    })

    it('com a voz desligada não fala, e ligar de novo não fala os sinais antigos', async () => {
      const voice = new FakeTextToSpeech()
      const { user } = await liveWithVoice(voice)
      await user.click(screen.getByRole('button', { name: 'Desligar a voz' }))
      emit({ type: 'sign/recognized', label: 'banco' })
      expect(voice.spoken).toEqual([])

      await user.click(screen.getByRole('button', { name: 'Ligar a voz' }))
      expect(voice.spoken).toEqual([])
      emit({ type: 'sign/recognized', label: 'sapo' })
      expect(voice.spoken).toEqual(['sapo'])
    })

    it('ouve a lista de novo e para de falar ao desligar a câmera', async () => {
      const voice = new FakeTextToSpeech()
      const { user } = await liveWithVoice(voice)
      const again = screen.getByRole('button', { name: 'Ouvir os sinais de novo' })
      expect(again).toBeDisabled()

      emit({ type: 'sign/recognized', label: 'banco' }, { type: 'sign/recognized', label: 'sapo' })
      await user.click(again)
      expect(voice.spoken.at(-1)).toBe('banco, sapo')

      const cancels = voice.cancelCalls
      await user.click(screen.getByRole('button', { name: 'Desligar a câmera' }))
      expect(voice.cancelCalls).toBeGreaterThan(cancels)
    })

    it('sem voz no navegador, os botões de voz não aparecem', async () => {
      await liveWithVoice(new FakeTextToSpeech({ supported: false }))
      expect(screen.queryByRole('button', { name: /voz/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Ouvir os sinais de novo' })).not.toBeInTheDocument()
    })
  })

  describe('frase sugerida (R8)', () => {
    beforeEach(() => localStorage.clear())
    afterEach(() => vi.useRealTimers())

    async function liveWithSentences(api: FakeSentenceApi, voice?: FakeTextToSpeech) {
      const user = userEvent.setup()
      const { stream } = fakeStream()
      render(<SignerPanel devices={devicesResolving(stream)} sentenceApi={api} voice={voice} />)
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByText('Pronto')
      return user
    }

    const recognized = (label: string, code: string) => ({ type: 'sign/recognized', label, code }) as const

    it('acorda o backend ao ligar a câmera e pede a frase depois de uma pausa', async () => {
      const api = new FakeSentenceApi()
      const voice = new FakeTextToSpeech()
      await liveWithSentences(api, voice)
      expect(api.wakeCalls).toBe(1)

      vi.useFakeTimers()
      emit(recognized('banheiro', 'BANHEIRO'), recognized('esquina', 'ESQUINA'))
      act(() => vi.advanceTimersByTime(1400))
      expect(api.requests).toHaveLength(0)
      act(() => vi.advanceTimersByTime(200))
      expect(api.last?.codes).toEqual(['BANHEIRO', 'ESQUINA'])
      expect(screen.getByText(/Formando a frase/)).toBeInTheDocument()

      await act(async () => api.last?.resolve('O banheiro fica na esquina.'))
      expect(screen.getByText('O banheiro fica na esquina.')).toBeInTheDocument()
      // Os cartões continuam ao lado da frase.
      expect(screen.getByRole('button', { name: 'Remover banheiro' })).toBeInTheDocument()
      expect(voice.spoken.at(-1)).toBe('O banheiro fica na esquina.')
      expect(screen.getByText(/só a lista de sinais vai para o servidor/)).toBeInTheDocument()
    })

    it('não pede enquanto um sinal está sendo feito, e um sinal novo esconde a frase antiga', async () => {
      const api = new FakeSentenceApi()
      await liveWithSentences(api)
      vi.useFakeTimers()
      emit(recognized('banco', 'BANCO'), { type: 'sign/candidate', label: 'esquina' })
      act(() => vi.advanceTimersByTime(3000))
      expect(api.requests).toHaveLength(0)

      emit(recognized('esquina', 'ESQUINA'))
      act(() => vi.advanceTimersByTime(1500))
      await act(async () => api.last?.resolve('O banco fica na esquina.'))
      expect(screen.getByText('O banco fica na esquina.')).toBeInTheDocument()

      emit(recognized('sapo', 'SAPO'))
      expect(screen.queryByText('O banco fica na esquina.')).not.toBeInTheDocument()
    })

    it('sem resposta, fica só com os sinais e oferece "Formar frase"', async () => {
      const api = new FakeSentenceApi()
      const user = await liveWithSentences(api)
      emit(recognized('banco', 'BANCO'))
      await user.click(screen.getByRole('button', { name: 'Formar frase' }))
      await act(async () => api.last?.reject(new Error('503')))
      expect(screen.queryByText('Frase sugerida')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remover banco' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Formar frase' })).toBeInTheDocument()
    })

    it('descarta a frase com um toque, e o aviso some depois de "Entendi"', async () => {
      const api = new FakeSentenceApi()
      const user = await liveWithSentences(api)
      emit(recognized('sapo', 'SAPO'), recognized('amarelo', 'AMARELO'))
      await user.click(screen.getByRole('button', { name: 'Formar frase' }))
      await act(async () => api.last?.resolve('Sapo amarelo.'))

      await user.click(screen.getByRole('button', { name: 'Entendi' }))
      expect(screen.queryByText(/só a lista de sinais vai para o servidor/)).not.toBeInTheDocument()
      expect(localStorage.getItem('traduzlibra.frases.aviso')).toBe('1')

      await user.click(screen.getByRole('button', { name: 'Descartar a frase sugerida' }))
      expect(screen.queryByText('Sapo amarelo.')).not.toBeInTheDocument()
    })

    it('o interruptor desliga as frases e fica guardado', async () => {
      const api = new FakeSentenceApi()
      const user = await liveWithSentences(api)
      await user.click(screen.getByRole('button', { name: 'Desligar formar frases' }))
      expect(localStorage.getItem('traduzlibra.frases')).toBe('0')

      vi.useFakeTimers()
      emit(recognized('banco', 'BANCO'))
      act(() => vi.advanceTimersByTime(3000))
      expect(api.requests).toHaveLength(0)
      expect(screen.queryByRole('button', { name: 'Formar frase' })).not.toBeInTheDocument()
    })

    it('sem backend, nada de frases', async () => {
      const user = userEvent.setup()
      render(<SignerPanel devices={devicesResolving(fakeStream().stream)} />)
      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      emit(recognized('banco', 'BANCO'))
      expect(screen.queryByRole('button', { name: /formar frases/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Formar frase' })).not.toBeInTheDocument()
    })
  })
})
