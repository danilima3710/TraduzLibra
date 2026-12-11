import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { About } from './About'

describe('About', () => {
  it('sem backend de frases, não fala em sinais enviados', () => {
    render(<About formsSentences={false} />)
    expect(screen.queryByText('Sinais enviados para formar a frase')).not.toBeInTheDocument()
  })

  it('com backend de frases, explica o que sai do aparelho', () => {
    render(<About formsSentences />)
    expect(screen.getByText('Sinais enviados para formar a frase')).toBeInTheDocument()
    expect(screen.getByText(/sem imagem nem pontos do corpo/)).toBeInTheDocument()
  })
})
