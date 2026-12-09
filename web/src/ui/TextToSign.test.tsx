import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FakeSignAvatar } from '../avatar'
import { TextToSign } from './TextToSign'

function setup(avatar = new FakeSignAvatar()) {
  const user = userEvent.setup()
  render(<TextToSign avatar={avatar} />)
  return {
    avatar,
    user,
    input: screen.getByRole('textbox', { name: 'Frase em português' }),
    send: screen.getByRole('button', { name: 'Enviar para o avatar' }),
    repeat: screen.getByRole('button', { name: 'Repetir a última frase' }),
    status: screen.getByRole('status'),
  }
}

describe('TextToSign (R1)', () => {
  it('carrega o avatar ao abrir e mostra quando está pronto', async () => {
    const { avatar, status } = setup()
    await waitFor(() => expect(status).toHaveTextContent('Avatar pronto'))
    expect(avatar.state).toBe('ready')
  })

  it('critério de aceite: dada uma frase digitada, ao enviar, o avatar a sinaliza', async () => {
    const { avatar, user, input, send } = setup()

    await user.type(input, 'Bom dia, tudo bem?')
    await user.click(send)

    await waitFor(() => expect(avatar.signed).toEqual(['Bom dia, tudo bem?']))
  })

  it('envia com Enter e limpa o campo', async () => {
    const { avatar, user, input } = setup()

    await user.type(input, 'Obrigado{Enter}')

    expect(input).toHaveValue('')
    await waitFor(() => expect(avatar.signed).toEqual(['Obrigado']))
    expect(screen.getByText('Obrigado')).toBeInTheDocument()
  })

  it('não envia frase vazia', async () => {
    const avatar = new FakeSignAvatar()
    const translate = vi.spyOn(avatar, 'translate')
    const { user, input, send } = setup(avatar)

    expect(send).toBeDisabled()
    await user.type(input, '   {Enter}')
    expect(translate).not.toHaveBeenCalled()
  })

  it('repete a última frase', async () => {
    const { avatar, user, input, repeat } = setup()
    expect(repeat).toBeDisabled()

    await user.type(input, 'Até logo{Enter}')
    await waitFor(() => expect(avatar.signed).toEqual(['Até logo']))

    await user.click(repeat)
    await waitFor(() => expect(avatar.signed).toEqual(['Até logo', 'Até logo']))
  })

  it('mostra "Sinalizando" enquanto o avatar trabalha', async () => {
    const { user, input, status } = setup(new FakeSignAvatar({ msPerWord: 200 }))
    await waitFor(() => expect(status).toHaveTextContent('Avatar pronto'))

    await user.type(input, 'Uma frase{Enter}')

    await waitFor(() => expect(status).toHaveTextContent('Sinalizando'))
    await waitFor(() => expect(status).toHaveTextContent('Avatar pronto'))
  })

  it('mostra erro e permite tentar carregar de novo', async () => {
    const avatar = new FakeSignAvatar({ failLoad: true })
    const load = vi.spyOn(avatar, 'load')
    const { user, status } = setup(avatar)

    await waitFor(() => expect(status).toHaveTextContent('O avatar não carregou'))
    const callsBefore = load.mock.calls.length

    await user.click(screen.getByRole('button', { name: 'Tentar carregar o avatar de novo' }))
    expect(load.mock.calls.length).toBe(callsBefore + 1)
  })
})
