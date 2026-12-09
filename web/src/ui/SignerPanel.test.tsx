import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RecognitionEvent } from '../recognition/recognitionMachine'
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
})
