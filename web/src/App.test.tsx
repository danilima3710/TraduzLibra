import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('mostra o nome do projeto e o status atual', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'TraduzLibra' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('fase 1')
  })
})
