import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'
import { FakeSignAvatar } from './avatar'

describe('App', () => {
  it('mostra o nome do projeto e a entrada de texto para o avatar', () => {
    render(<App avatar={new FakeSignAvatar()} />)

    expect(screen.getByRole('heading', { level: 1, name: 'TraduzLibra' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Frase em português' })).toBeInTheDocument()
  })
})
