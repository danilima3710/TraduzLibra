import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeSignAvatar } from './avatar'

const neverCamera = { getUserMedia: () => new Promise<MediaStream>(() => {}) }

function setHash(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

describe('App', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('mostra os dois lados da conversa', () => {
    render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)

    expect(screen.getByRole('heading', { level: 1, name: 'TraduzLibra' })).toBeInTheDocument()

    const signer = screen.getByRole('region', { name: 'Libras → português' })
    expect(within(signer).getByRole('button', { name: 'Ligar a câmera' })).toBeInTheDocument()

    const speaker = screen.getByRole('region', { name: 'Português → Libras' })
    expect(within(speaker).getByRole('textbox', { name: 'Frase em português' })).toBeInTheDocument()
  })

  describe('Sobre e privacidade (R7)', () => {
    it('abre pelo link do cabeçalho e volta para a conversa', async () => {
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)
      expect(screen.getByRole('link', { name: 'Sobre e privacidade' })).toHaveAttribute('href', '#sobre')

      setHash('#sobre')
      const title = screen.getByRole('heading', { level: 2, name: 'Sobre e privacidade' })
      expect(title).toHaveFocus()
      expect(screen.queryByRole('region', { name: 'Libras → português' })).not.toBeInTheDocument()

      setHash('')
      expect(screen.getByRole('region', { name: 'Libras → português' })).toBeInTheDocument()
    })

    it('diz o que fica e o que sai do aparelho', () => {
      window.location.hash = '#sobre'
      render(<App avatar={new FakeSignAvatar()} />)

      const stays = screen.getByRole('region', { name: 'Fica no seu aparelho' })
      expect(stays).toHaveTextContent('Imagem da câmera')
      expect(stays).toHaveTextContent('Não é gravada nem enviada')

      const leaves = screen.getByRole('region', { name: 'Sai do seu aparelho' })
      expect(leaves).toHaveTextContent('VLibras')
      expect(leaves).toHaveTextContent('Sua voz')
    })

    it('credita o VLibras com a licença e o código-fonte', () => {
      window.location.hash = '#sobre'
      render(<App avatar={new FakeSignAvatar()} />)

      expect(screen.getByRole('link', { name: 'LGPL-3.0' })).toHaveAttribute('href', 'https://www.gnu.org/licenses/lgpl-3.0.html')
      expect(screen.getByRole('link', { name: 'Código-fonte do VLibras' })).toHaveAttribute(
        'href',
        'https://github.com/spbgovbr-vlibras',
      )
    })

    it('abrir o Sobre desliga a câmera', async () => {
      const track = { stop: vi.fn() }
      const camera = { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] }) as unknown as MediaStream) }
      render(<App avatar={new FakeSignAvatar()} camera={camera} />)

      await userEvent.setup().click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByRole('button', { name: 'Desligar a câmera' })

      setHash('#sobre')
      expect(track.stop).toHaveBeenCalled()
    })
  })
})
