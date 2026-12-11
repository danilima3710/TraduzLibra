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

  it('mostra os dois lados da conversa em guias', async () => {
    render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)

    expect(screen.getByRole('heading', { level: 1, name: 'TraduzLibra' })).toBeInTheDocument()

    const tablist = screen.getByRole('tablist', { name: 'Direção da tradução' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Libras → português', 'Português → Libras'])

    const signerTab = screen.getByRole('tab', { name: 'Libras → português' })
    expect(signerTab).toHaveAttribute('aria-selected', 'true')
    const signer = screen.getByRole('tabpanel', { name: 'Libras → português' })
    expect(signerTab).toHaveAttribute('aria-controls', signer.id)
    expect(within(signer).getByRole('button', { name: 'Ligar a câmera' })).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('tab', { name: 'Português → Libras' }))

    const speaker = screen.getByRole('tabpanel', { name: 'Português → Libras' })
    expect(within(speaker).getByRole('textbox', { name: 'Frase em português' })).toBeInTheDocument()
    expect(screen.queryByRole('tabpanel', { name: 'Libras → português' })).not.toBeInTheDocument()
  })

  describe('guias', () => {
    it('só carrega o avatar quando a guia de português abre', async () => {
      const avatar = new FakeSignAvatar()
      const load = vi.spyOn(avatar, 'load')
      render(<App avatar={avatar} camera={neverCamera} />)
      expect(load).not.toHaveBeenCalled()

      await userEvent.setup().click(screen.getByRole('tab', { name: 'Português → Libras' }))
      expect(load).toHaveBeenCalled()
    })

    it('troca de guia pelo teclado: as setas movem o foco e Enter ativa', async () => {
      const user = userEvent.setup()
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)
      const signerTab = screen.getByRole('tab', { name: 'Libras → português' })
      const speakerTab = screen.getByRole('tab', { name: 'Português → Libras' })

      // Só a guia selecionada entra na ordem do Tab.
      expect(signerTab).toHaveAttribute('tabindex', '0')
      expect(speakerTab).toHaveAttribute('tabindex', '-1')

      act(() => signerTab.focus())
      await user.keyboard('{ArrowRight}')
      expect(speakerTab).toHaveFocus()
      expect(signerTab).toHaveAttribute('aria-selected', 'true')

      await user.keyboard('{Enter}')
      expect(speakerTab).toHaveAttribute('aria-selected', 'true')
      expect(speakerTab).toHaveAttribute('tabindex', '0')

      await user.keyboard('{Home}')
      expect(signerTab).toHaveFocus()
      await user.keyboard('{End}')
      expect(speakerTab).toHaveFocus()
      await user.keyboard('{ArrowRight}')
      expect(signerTab).toHaveFocus()
      await user.keyboard(' ')
      expect(signerTab).toHaveAttribute('aria-selected', 'true')
    })

    it('sair da guia de Libras desliga a câmera', async () => {
      const user = userEvent.setup()
      const track = { stop: vi.fn() }
      const camera = { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] }) as unknown as MediaStream) }
      render(<App avatar={new FakeSignAvatar()} camera={camera} />)

      await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
      await screen.findByRole('button', { name: 'Desligar a câmera' })

      await user.click(screen.getByRole('tab', { name: 'Português → Libras' }))
      expect(track.stop).toHaveBeenCalled()

      await user.click(screen.getByRole('tab', { name: 'Libras → português' }))
      expect(screen.getByRole('button', { name: 'Ligar a câmera' })).toBeInTheDocument()
    })

    it('a guia de português guarda a última frase ao trocar de guia', async () => {
      const user = userEvent.setup()
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)

      await user.click(screen.getByRole('tab', { name: 'Português → Libras' }))
      await user.type(screen.getByRole('textbox', { name: 'Frase em português' }), 'Bom dia{Enter}')

      await user.click(screen.getByRole('tab', { name: 'Libras → português' }))
      await user.click(screen.getByRole('tab', { name: 'Português → Libras' }))
      expect(screen.getByRole('button', { name: 'Repetir a última frase' })).toBeEnabled()
      expect(screen.getByText('Bom dia')).toBeInTheDocument()
    })

    it('esconde a janela do avatar fora da guia de português', async () => {
      const user = userEvent.setup()
      const root = document.documentElement
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)
      expect(root).toHaveAttribute('data-avatar-hidden')

      await user.click(screen.getByRole('tab', { name: 'Português → Libras' }))
      expect(root).not.toHaveAttribute('data-avatar-hidden')

      setHash('#sobre')
      expect(root).toHaveAttribute('data-avatar-hidden')
    })
  })

  describe('Sobre e privacidade (R7)', () => {
    it('abre pelo link do cabeçalho e volta para a conversa', async () => {
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)
      expect(screen.getByRole('link', { name: 'Sobre e privacidade' })).toHaveAttribute('href', '#sobre')

      setHash('#sobre')
      const title = screen.getByRole('heading', { level: 2, name: 'Sobre e privacidade' })
      expect(title).toHaveFocus()
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

      setHash('')
      expect(screen.getByRole('tabpanel', { name: 'Libras → português' })).toBeInTheDocument()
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

  describe('Gravar sequências (#51)', () => {
    it('abre só pelo endereço #gravar, fora da navegação, e pede o termo antes da câmera', () => {
      render(<App avatar={new FakeSignAvatar()} camera={neverCamera} />)
      expect(screen.queryByRole('link', { name: /Gravar/ })).not.toBeInTheDocument()

      setHash('#gravar')
      expect(screen.getByRole('heading', { level: 2, name: 'Gravar sequências' })).toHaveFocus()
      expect(screen.getByRole('form', { name: 'Antes de gravar' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Ligar a câmera' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Voltar para a conversa' })).toBeInTheDocument()
    })
  })
})
