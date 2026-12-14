import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeTeachingApi } from './FakeTeachingApi'
import { TeachApp } from './TeachApp'
import { newWordId, type TakeCount } from './TeachingApi'

async function setup() {
  const api = new FakeTeachingApi({ session: true, person: { acceptedTerm: true, role: 'administrador' } })
  api.memberList = [
    { id: 'eu', code: 'P101', role: 'administrador', active: true, email: 'eu@exemplo.test', createdAt: '' },
    { id: 'ela', code: 'P102', role: 'gravador', active: true, email: 'ela@exemplo.test', createdAt: '' },
  ]
  const approved = (person: string, n: number): TakeCount[] =>
    Array.from({ length: n }, () => ({ word: 'OI', person, status: 'aprovada' }))
  api.counts = [...approved('a', 5), ...approved('b', 2), { word: 'OI', person: 'c', status: 'pendente' }]
  render(<TeachApp api={api} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Administrar' }))
  await screen.findByRole('heading', { name: 'Convites' })
  return { api, user }
}

const section = (name: string) => screen.getByRole('region', { name })

describe('Admin', () => {
  it('convida, recusa convite repetido e remove com confirmação', async () => {
    const { api, user } = await setup()
    const invites = section('Convites')
    expect(within(invites).getByText(/preencha no termo o nome e o contato/)).toBeInTheDocument()
    await user.type(within(invites).getByLabelText('E-mail da conta Google'), ' Ana@Exemplo.test ')
    await user.selectOptions(within(invites).getByLabelText('Papel'), 'revisor')
    await user.click(within(invites).getByRole('button', { name: 'Convidar' }))
    expect(await within(invites).findByText('ana@exemplo.test')).toBeInTheDocument()
    expect(api.inviteList).toMatchObject([{ email: 'ana@exemplo.test', role: 'revisor' }])
    expect(within(invites).getByLabelText('E-mail da conta Google')).toHaveValue('')

    await user.type(within(invites).getByLabelText('E-mail da conta Google'), 'ana@exemplo.test')
    await user.click(within(invites).getByRole('button', { name: 'Convidar' }))
    expect(await within(invites).findByRole('alert')).toHaveTextContent('já existe')
    expect(within(invites).getByLabelText('E-mail da conta Google')).toHaveValue('ana@exemplo.test')

    await user.click(within(invites).getByRole('button', { name: 'Remover o convite de ana@exemplo.test' }))
    await user.click(within(invites).getByRole('button', { name: 'Sim, remover' }))
    expect(await within(invites).findByText('Nenhum convite.')).toBeInTheDocument()
  })

  it('muda papel e desativa os outros, nunca a si mesmo', async () => {
    const { api, user } = await setup()
    const members = section('Pessoas')
    expect(within(members).getByLabelText('Papel de P101')).toBeDisabled()
    expect(within(members).getAllByRole('button', { name: /Desativar/ })).toHaveLength(1)
    await user.selectOptions(within(members).getByLabelText('Papel de P102'), 'revisor')
    expect(await within(members).findByText('Papel de P102 mudado.')).toBeInTheDocument()
    await user.click(within(members).getByRole('button', { name: 'Desativar' }))
    expect(await within(members).findByText('Desativada')).toBeInTheDocument()
    expect(api.memberList[1]).toMatchObject({ role: 'revisor', active: false })
  })

  it('cria palavra com variante, mostra a contagem e só apaga sem gravações', async () => {
    const { api, user } = await setup()
    const words = section('Palavras')
    expect(within(words).getByText(/1 de 5 pessoas completas · 7 aprovadas · 1 esperando revisão/)).toBeInTheDocument()
    expect(within(words).queryByRole('button', { name: 'Apagar oi (com a mão aberta)' })).not.toBeInTheDocument()
    // Os sinais atuais, os gestos e o repouso fazem parte do roteiro de todos.
    expect(within(words).queryByRole('button', { name: 'Apagar aluno' })).not.toBeInTheDocument()
    expect(within(words).queryByRole('button', { name: 'Apagar mãos paradas' })).not.toBeInTheDocument()
    expect(within(words).getByRole('button', { name: 'Apagar antiga' })).toBeInTheDocument()

    await user.type(within(words).getByLabelText('Palavra'), 'oi')
    await user.type(within(words).getByLabelText('Variante (opcional)'), 'acenando')
    await user.click(within(words).getByRole('button', { name: 'Criar e abrir' }))
    expect(await within(words).findByText('"oi" criada e aberta.')).toBeInTheDocument()
    expect(api.wordList.at(-1)).toMatchObject({ id: 'OI_2', pt: 'oi', variant: 'acenando', open: true })

    await user.click(within(words).getByRole('button', { name: 'Fechar oi (acenando)' }))
    expect(await within(words).findByText('"oi (acenando)" fechada.')).toBeInTheDocument()
    expect(api.wordList.at(-1)?.open).toBe(false)

    await user.click(within(words).getByRole('button', { name: 'Apagar oi (acenando)' }))
    await user.click(within(words).getByRole('button', { name: 'Sim, apagar' }))
    expect(await within(words).findByText('"oi (acenando)" apagada.')).toBeInTheDocument()
    expect(api.wordList.some((w) => w.id === 'OI_2')).toBe(false)
  })

  it('edita a descrição de uma palavra', async () => {
    const { api, user } = await setup()
    const words = section('Palavras')
    await user.click(within(words).getByText('Editar aluno'))
    const edit = within(words).getByText('Editar aluno').closest('details')!
    await user.type(within(edit as HTMLElement).getByLabelText('Como fazer'), 'Mão em C.')
    await user.click(within(edit as HTMLElement).getByRole('button', { name: 'Salvar' }))
    expect(await within(words).findByText('"aluno" salva.')).toBeInTheDocument()
    expect(api.wordList.find((w) => w.id === 'ALUNO')?.description).toBe('Mão em C.')
  })

  it('o identificador da palavra nova não repete', () => {
    expect(newWordId('bom dia', ['BOM_DIA', 'BOM_DIA_2'])).toBe('BOM_DIA_3')
    expect(newWordId('água', [])).toBe('ÁGUA')
  })
})
