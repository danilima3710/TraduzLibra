import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAKE_HAND, FakeHandTracker } from '../hands/FakeHandTracker'
import { FakeTeachingApi } from './FakeTeachingApi'
import { TeachApp } from './TeachApp'
import { TeachingError, typedWord, type Role } from './TeachingApi'

class Tracker extends FakeHandTracker {
  override detect() {
    return {
      ...super.detect(),
      handedness: Array.from({ length: this.handCount }, () => 'Right'),
      pose: Array.from({ length: 33 }, (_, i) => ({ x: i / 100, y: 0.123456, z: 0 })),
    }
  }
}

let clock = 0
let pending: (() => void) | null = null
/** Processa quadros da câmera, um a cada 50 ms. */
const frames = (n: number) =>
  act(() => {
    for (let i = 0; i < n; i++) {
      clock += 50
      const cb = pending
      pending = null
      cb?.()
    }
  })

beforeEach(() => {
  clock = 0
  pending = null
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => vi.restoreAllMocks())

async function setup(countdownSeconds = 0, role: Role = 'gravador') {
  const api = new FakeTeachingApi({ session: true, person: { acceptedTerm: true, role } })
  const tracker = new Tracker()
  tracker.handCount = 1
  const track = { stop: vi.fn() }
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }) as unknown as MediaStream)
  render(
    <TeachApp
      api={api}
      devices={{ getUserMedia }}
      handTracker={tracker}
      countdownSeconds={countdownSeconds}
      now={() => clock}
      scheduleFrame={(_video, cb) => {
        pending = cb
        return () => {
          pending = null
        }
      }}
    />,
  )
  const user = userEvent.setup()
  await user.click(await screen.findByText('Escolher outra palavra'))
  await user.click(screen.getByRole('button', { name: /^oi/ }))
  return { api, tracker, track, getUserMedia, user }
}

async function cameraOn(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
  const video = screen.getByLabelText('Imagem da sua câmera')
  for (const [key, value] of Object.entries({ readyState: 4, videoWidth: 640, videoHeight: 480 })) {
    Object.defineProperty(video, key, { value, configurable: true })
  }
  await waitFor(() => expect(screen.getByText('Pronto para gravar')).toBeInTheDocument())
}

const recordButton = () => screen.getByRole('button', { name: 'Começar' })

async function record(user: ReturnType<typeof userEvent.setup>, title = /Confira: oi/) {
  await user.click(recordButton())
  await screen.findByText('Gravando os movimentos')
  frames(81)
  await screen.findByRole('heading', { name: title })
}

describe('RecordWord', () => {
  it('a câmera só liga com o toque, e só mostra palavras abertas', async () => {
    const { getUserMedia } = await setup()
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(recordButton()).toBeDisabled()
    expect(screen.getByText('Mão aberta ao lado da cabeça.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /antiga/ })).not.toBeInTheDocument()
    expect(screen.getByText(/não ensina o app na hora/)).toBeInTheDocument()
  })

  it('grava pelo tempo certo e só envia depois do toque, só com os pontos combinados', async () => {
    const { api, user } = await setup()
    await cameraOn(user)
    await record(user)
    expect(api.sent).toEqual([])
    expect(screen.getByRole('button', { name: 'Sair' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Meus dados' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/Gravação enviada/)).toBeInTheDocument()
    const [take] = api.sent
    expect(take).toMatchObject({ format: 'traduzlibra-gravacao', version: 2, word: 'OI', device: 'webcam' })
    expect(take.poseIndices).toEqual([0, 11, 12, 13, 14, 15, 16])
    expect(take.durationMs).toBeGreaterThanOrEqual(4000)
    expect(take.durationMs).toBeLessThan(4100)
    const [frame] = take.frames
    expect(Object.keys(frame).sort()).toEqual(['h', 'handedness', 'hands', 'pose', 't', 'w'])
    expect(frame.hands[0]).toHaveLength(FAKE_HAND.length)
    expect(frame.pose?.map((p) => p[0])).toEqual([0, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16])
    expect(frame.pose?.[0][1]).toBe(0.1235)
    // Conta a nova e pede outra palavra, para intercalar.
    expect(screen.getByRole('heading', { level: 2, name: /^(aluno|mãos paradas)/ })).toBeInTheDocument()
  })

  it('se o envio falhar, guarda a gravação para tentar de novo', async () => {
    const { api, user } = await setup()
    await cameraOn(user)
    await record(user)
    api.fail.sendTake = new TeachingError('unavailable')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi enviada.*fora do ar/)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/Gravação enviada/)).toBeInTheDocument()
    expect(api.sent).toHaveLength(1)
  })

  it('descartar não envia nada, e avisa quando as mãos não apareceram', async () => {
    const { api, tracker, user } = await setup()
    tracker.handCount = 0
    await cameraOn(user)
    await record(user)
    expect(screen.getByText(/mãos quase não apareceram/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(screen.getByText('Pronto para gravar')).toBeInTheDocument()
    expect(api.sent).toEqual([])
  })

  it('desligar a câmera no meio cancela a gravação', async () => {
    const { track, user } = await setup()
    await cameraOn(user)
    await user.click(recordButton())
    await screen.findByText('Gravando os movimentos')
    await user.click(screen.getByRole('button', { name: 'Desligar a câmera' }))
    expect(track.stop).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Enviar' })).not.toBeInTheDocument()
    expect(screen.getByText('Câmera desligada')).toBeInTheDocument()
  })

  it('a contagem regressiva vem antes e pode ser cancelada; nada é guardado nela', async () => {
    const { user } = await setup(2)
    await cameraOn(user)
    await user.click(recordButton())
    expect(screen.getByRole('timer')).toHaveTextContent('2')
    frames(5)
    await waitFor(() => expect(screen.getByRole('timer')).toHaveTextContent('1'), { timeout: 2000 })
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.getByText('Pronto para gravar')).toBeInTheDocument()
  })

  it('administrador digita uma palavra nova; ela só é criada com o envio e continua na tela', async () => {
    const { api, user } = await setup(0, 'administrador')
    await cameraOn(user)
    await user.type(screen.getByLabelText(/Escreva a palavra/), '  bom   dia ')
    await user.click(screen.getByRole('button', { name: 'Usar esta palavra' }))
    expect(screen.getByRole('heading', { level: 2, name: 'bom dia' })).toBeInTheDocument()
    await record(user, /Confira: bom dia/)
    expect(api.opened).toEqual([])
    api.fail.sendTake = new TeachingError('unavailable')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/Gravação enviada/)).toBeInTheDocument()
    expect(api.opened.map((w) => w.id)).toEqual(['BOM_DIA'])
    expect(api.sent.map((t) => t.word)).toEqual(['BOM_DIA'])
    expect(screen.getByRole('heading', { level: 2, name: 'bom dia' })).toBeInTheDocument()
  })

  it('digitar uma palavra que já existe usa a que existe', async () => {
    const { api, user } = await setup(0, 'administrador')
    await cameraOn(user)
    await user.type(screen.getByLabelText(/Escreva a palavra/), 'Aluno{Enter}')
    await record(user, /Confira: aluno/)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(/Gravação enviada/)).toBeInTheDocument()
    expect(api.opened).toEqual([])
    expect(api.sent[0].word).toBe('ALUNO')
  })

  it('quem não é administrador não digita palavras', async () => {
    await setup()
    expect(screen.queryByLabelText(/Escreva a palavra/)).not.toBeInTheDocument()
  })

  it('o identificador da palavra digitada segue a regra do banco', () => {
    expect(typedWord('água').id).toBe('ÁGUA')
    expect(typedWord('tudo bem').id).toBe('TUDO_BEM')
    expect(typedWord('repouso').id).toBe('SINAL_REPOUSO')
  })

  it('ir para "Meus dados" desliga a câmera; lá dá para mudar as escolhas', async () => {
    const { api, track, user } = await setup()
    await cameraOn(user)
    await user.click(screen.getByRole('button', { name: 'Meus dados' }))
    expect(track.stop).toHaveBeenCalled()
    const publish = await screen.findByRole('checkbox', { name: /publicar/ })
    expect(publish).not.toBeChecked()
    await user.click(publish)
    await user.click(screen.getByRole('button', { name: 'Salvar escolhas' }))
    expect(await screen.findByText('Escolhas salvas.')).toBeInTheDocument()
    expect(api.accepted.at(-1)?.choices).toEqual({ adult: true, train: true, measure: false, publish: true })
  })
})
