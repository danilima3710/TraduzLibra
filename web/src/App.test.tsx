import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'
import { FakeSignAvatar } from './avatar'

describe('App', () => {
  it('mostra os dois lados da conversa', () => {
    render(<App avatar={new FakeSignAvatar()} camera={{ getUserMedia: () => new Promise(() => {}) }} />)

    expect(screen.getByRole('heading', { level: 1, name: 'TraduzLibra' })).toBeInTheDocument()

    const signer = screen.getByRole('region', { name: 'Libras → português' })
    expect(within(signer).getByRole('button', { name: 'Ligar a câmera' })).toBeInTheDocument()

    const speaker = screen.getByRole('region', { name: 'Português → Libras' })
    expect(within(speaker).getByRole('textbox', { name: 'Frase em português' })).toBeInTheDocument()
  })
})
