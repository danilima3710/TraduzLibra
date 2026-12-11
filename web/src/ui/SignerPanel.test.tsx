import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeHandTracker } from '../hands/FakeHandTracker'
import { FakeSignClassifier } from '../recognition/FakeSignClassifier'
import type { RecognitionEvent } from '../recognition/recognitionMachine'
import { FakeTextToSpeech } from '../speech/FakeTextToSpeech'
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
})
