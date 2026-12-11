import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FakeSignAvatar } from '../avatar'
import { FakeSpeechToText } from '../speech'
import { TextToSign } from './TextToSign'

function setup(avatar = new FakeSignAvatar(), speech?: FakeSpeechToText) {
  const user = userEvent.setup()
  render(<TextToSign avatar={avatar} speech={speech} />)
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

describe('TextToSign: fala (R2)', () => {
  const mic = () => screen.getByRole('button', { name: 'Falar a frase' })

  it('sem reconhecimento de fala, o microfone não aparece', () => {
    setup(new FakeSignAvatar(), new FakeSpeechToText({ supported: false }))
    expect(screen.queryByRole('button', { name: 'Falar a frase' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Frase em português' })).toBeInTheDocument()
  })

  it('para de ouvir quando a guia fica escondida', async () => {
    const speech = new FakeSpeechToText()
    const avatar = new FakeSignAvatar()
    const { rerender } = render(<TextToSign avatar={avatar} speech={speech} />)

    await userEvent.setup().click(mic())
    expect(speech.listening).toBe(true)

    rerender(<TextToSign avatar={avatar} speech={speech} active={false} />)
    expect(speech.listening).toBe(false)
  })

  it('critério de aceite: a fala vira texto editável e segue para o avatar', async () => {
    const speech = new FakeSpeechToText()
    const { avatar, user, input, send } = setup(new FakeSignAvatar(), speech)

    await user.click(mic())
    expect(speech.listening).toBe(true)
    expect(screen.getByRole('button', { name: 'Parar de ouvir' })).toHaveAttribute('aria-pressed', 'true')

    act(() => speech.partial('onde fica'))
    expect(input).toHaveValue('onde fica')
    act(() => speech.final('onde fica a farmácia'))
    act(() => speech.end())
    expect(input).toHaveValue('onde fica a farmácia')
    expect(mic()).toHaveAttribute('aria-pressed', 'false')

    // Nada vai ao avatar sem a pessoa enviar.
    expect(avatar.signed).toEqual([])

    await user.type(input, '?')
    await user.click(send)
    await waitFor(() => expect(avatar.signed).toEqual(['onde fica a farmácia?']))
  })

  it('acrescenta a fala ao que já estava digitado', async () => {
    const speech = new FakeSpeechToText()
    const { user, input } = setup(new FakeSignAvatar(), speech)

    await user.type(input, 'Olá,')
    await user.click(mic())
    act(() => speech.partial('tudo'))
    expect(input).toHaveValue('Olá, tudo')
    act(() => speech.final('tudo bem'))
    expect(input).toHaveValue('Olá, tudo bem')
  })

  it('o botão de parar encerra o ditado', async () => {
    const speech = new FakeSpeechToText()
    const { user } = setup(new FakeSignAvatar(), speech)

    await user.click(mic())
    await user.click(screen.getByRole('button', { name: 'Parar de ouvir' }))

    expect(speech.stopCalls).toBe(1)
    expect(mic()).toBeInTheDocument()
  })

  it('enviar durante o ditado para de ouvir', async () => {
    const speech = new FakeSpeechToText()
    const { avatar, user, send } = setup(new FakeSignAvatar(), speech)

    await user.click(mic())
    act(() => speech.final('bom dia'))
    await user.click(send)

    expect(speech.listening).toBe(false)
    await waitFor(() => expect(avatar.signed).toEqual(['bom dia']))
  })

  it.each([
    ['not-allowed', 'Microfone bloqueado'],
    ['no-speech', 'Não ouvi nada'],
  ] as const)('mostra o erro "%s"', async (kind, message) => {
    const speech = new FakeSpeechToText()
    const { user } = setup(new FakeSignAvatar(), speech)

    await user.click(mic())
    act(() => {
      speech.error(kind)
      speech.end()
    })

    expect(screen.getByRole('alert')).toHaveTextContent(message)

    // Tentar de novo limpa o erro.
    await user.click(mic())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})