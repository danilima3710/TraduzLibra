import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeTeachingApi } from './FakeTeachingApi'
import type { TakeFile } from './takeFile'
import { TeachApp } from './TeachApp'
import { TeachingError, type Role } from './TeachingApi'

const file = (word: string): TakeFile => ({
  format: 'traduzlibra-gravacao', version: 2, word, device: 'webcam', appVersion: 'x', durationMs: 100,
  poseIndices: [0, 11, 12, 13, 14, 15, 16],
  frames: [{ t: 0, w: 640, h: 480, hands: [], handedness: [], pose: null }],
})

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => vi.restoreAllMocks())

async function setup(role: Role = 'revisor') {
  const api = new FakeTeachingApi({ session: true, person: { acceptedTerm: true, role } })
  api.queue = [
    { id: 'a', word: 'OI', code: 'P102', device: 'celular', durationMs: 4000, createdAt: '2026-12-13T10:00:00Z' },
    { id: 'b', word: 'ALUNO', code: 'P103', device: 'webcam', durationMs: 4000, createdAt: '2026-12-13T11:00:00Z' },
  ]
  api.files = { a: file('OI'), b: file('ALUNO') }
  render(<TeachApp api={api} />)
  const user = userEvent.setup()
  return { api, user }
}

const open = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: 'Revisar' }))

describe('Review', () => {
  it('gravador não vê revisar nem administrar', async () => {
    await setup('gravador')
    await screen.findByRole('button', { name: 'Meus dados' })
    expect(screen.queryByRole('button', { name: 'Revisar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Administrar' })).not.toBeInTheDocument()
  })

  it('mostra o código e o boneco, nunca e-mail; aprovar passa para a próxima', async () => {
    const { api, user } = await setup()
    expect(screen.queryByRole('button', { name: 'Administrar' })).not.toBeInTheDocument()
    await open(user)
    expect(await screen.findByText('1 de 2 esperando revisão')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'oi (com a mão aberta)' })).toBeInTheDocument()
    expect(screen.getByText(/P102 · .* · celular/)).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: /Boneco/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(await screen.findByText('Gravação aprovada.')).toBeInTheDocument()
    expect(api.reviewed).toEqual([{ id: 'a', status: 'aprovada', reason: undefined }])
    expect(screen.getByRole('heading', { name: 'aluno' })).toBeInTheDocument()
    expect(screen.getByText('1 de 1 esperando revisão')).toBeInTheDocument()
  })

  it('recusar exige um motivo do protocolo', async () => {
    const { api, user } = await setup()
    await open(user)
    await screen.findByRole('img', { name: /Boneco/ })
    await user.click(screen.getByRole('button', { name: 'Recusar' }))
    const confirm = screen.getByRole('button', { name: 'Confirmar recusa' })
    expect(confirm).toBeDisabled()
    const reasons = within(screen.getByRole('group', { name: 'Por que recusar?' })).getAllByRole('radio')
    expect(reasons).toHaveLength(4)
    await user.click(screen.getByRole('radio', { name: 'Captura ruim' }))
    await user.click(confirm)
    expect(await screen.findByText('Gravação recusada: captura ruim.')).toBeInTheDocument()
    expect(api.reviewed).toEqual([{ id: 'a', status: 'recusada', reason: 'captura ruim' }])
  })

  it('pular mostra a próxima sem decidir; erro do banco aparece e nada some da fila', async () => {
    const { api, user } = await setup()
    await open(user)
    await screen.findByRole('img', { name: /Boneco/ })
    await user.click(screen.getByRole('button', { name: 'Pular' }))
    expect(screen.getByRole('heading', { name: 'aluno' })).toBeInTheDocument()
    await screen.findByRole('img', { name: /Boneco/ })
    api.fail.review = new TeachingError('not-allowed')
    await user.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/papel não permite/)
    expect(screen.getByText('2 de 2 esperando revisão')).toBeInTheDocument()
    expect(api.reviewed).toEqual([])
  })

  it('fila vazia explica que as próprias gravações não aparecem', async () => {
    const { api, user } = await setup()
    api.queue = []
    await open(user)
    expect(await screen.findByText(/Nenhuma gravação esperando revisão/)).toBeInTheDocument()
  })
})
