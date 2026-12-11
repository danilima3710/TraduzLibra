import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeHandTracker } from '../hands/FakeHandTracker'
import type { RecordingFile } from '../recording/Recorder'
import { makeScript, signWord } from '../recording/script'
import { RecordingPanel } from './RecordingPanel'

function devices() {
  const track = { stop: vi.fn() }
  const stream = { getTracks: () => [track] } as unknown as MediaStream
  return { getUserMedia: vi.fn(() => Promise.resolve(stream)), track }
}

/** Agendador manual: cada `step()` processa um quadro. */
function manualFrames() {
  let pending: (() => void) | null = null
  const schedule = (_video: HTMLVideoElement, cb: () => void) => {
    pending = cb
    return () => {
      pending = null
    }
  }
  const step = (n = 1) =>
    act(() => {
      for (let i = 0; i < n; i++) {
        const cb = pending
        pending = null
        cb?.()
      }
    })
  return { schedule, step }
}

function fakeVideoPlaying() {
  const video = screen.getByLabelText('Imagem da sua câmera') as HTMLVideoElement
  Object.defineProperty(video, 'readyState', { value: 4, configurable: true })
  Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true })
  Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true })
}

let clock = 0
beforeEach(() => {
  clock = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => vi.restoreAllMocks())

async function fillConsent(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Código da pessoa/), 'p07')
  await user.click(screen.getByLabelText('Celular'))
  await user.click(screen.getByLabelText(/autorizou usar os pontos para medir/))
}

describe('RecordingPanel', () => {
  it('não liga a câmera antes do termo, e pede código no lugar do nome', async () => {
    const user = userEvent.setup()
    const cam = devices()
    render(<RecordingPanel devices={cam} seed={1} />)

    const startSession = screen.getByRole('button', { name: 'Começar a sessão' })
    expect(startSession).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Ligar a câmera' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/Código da pessoa/), 'Maria')
    await user.click(screen.getByLabelText(/autorizou usar os pontos para medir/))
    expect(startSession).toBeDisabled()

    await user.clear(screen.getByLabelText(/Código da pessoa/))
    await user.type(screen.getByLabelText(/Código da pessoa/), 'P07')
    expect(startSession).toBeEnabled()
    expect(cam.getUserMedia).not.toHaveBeenCalled()
  })

  it('grava uma tomada só com pontos e baixa o arquivo', async () => {
    const user = userEvent.setup()
    const cam = devices()
    const frames = manualFrames()
    const tracker = new FakeHandTracker()
    tracker.handCount = 1
    const save = vi.fn()
    const script = makeScript(5)
    render(
      <RecordingPanel
        devices={cam}
        handTracker={tracker}
        save={save}
        seed={5}
        scheduleFrame={frames.schedule}
        now={() => (clock += 33)}
      />,
    )

    await fillConsent(user)
    await user.click(screen.getByRole('button', { name: 'Começar a sessão' }))
    expect(screen.getByText(/P07/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /1 de 37 · Repouso/ })).toBeInTheDocument()

    // Pula para a primeira sequência com pausa.
    await user.click(screen.getByRole('button', { name: 'Pular' }))
    const signs = screen.getByRole('list', { name: 'Sinais pedidos' })
    expect(signs).toHaveTextContent(script[1].signs.map(signWord).join(''))

    fakeVideoPlaying()
    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
    expect(cam.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'user' }, audio: false })
    frames.step()
    expect(await screen.findByText('Pronto para gravar')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Começar' }))
    expect(screen.getByRole('status')).toHaveTextContent('Gravando os pontos')
    frames.step(4)
    await user.click(screen.getByRole('button', { name: 'Terminar' }))

    expect(screen.getByRole('heading', { name: /3 de 37/ })).toBeInTheDocument()
    expect(screen.getByText(/1 de 37 itens gravados · 4 quadros/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Baixar arquivo/ }))
    expect(save).toHaveBeenCalledTimes(1)
    const [name, blob] = save.mock.calls[0] as [string, Blob]
    expect(name).toMatch(/^P07-\d{4}-\d{2}-\d{2}-celular\.json$/)
    const file = JSON.parse(await blob.text()) as RecordingFile
    expect(file).toMatchObject({ format: 'traduzlibra-gravacao', person: 'P07', device: 'celular', seed: 5 })
    expect(file.consent).toEqual({ measure: true, train: false, publish: false })
    expect(file.takes).toHaveLength(1)
    expect(file.takes[0]).toMatchObject({ item: 2, signs: script[1].signs, status: 'ok' })
    expect(file.takes[0].frames).toHaveLength(4)
    expect(file.takes[0].frames[0]).toMatchObject({ w: 640, h: 480 })
    expect(Object.keys(file.takes[0].frames[0]).sort()).toEqual(['h', 'handedness', 'hands', 'pose', 't', 'w'].sort())
  })

  it('desligar a câmera no meio abandona a tomada', async () => {
    const user = userEvent.setup()
    const frames = manualFrames()
    const tracker = new FakeHandTracker()
    render(
      <RecordingPanel devices={devices()} handTracker={tracker} seed={5} scheduleFrame={frames.schedule} now={() => (clock += 33)} />,
    )
    await fillConsent(user)
    await user.click(screen.getByRole('button', { name: 'Começar a sessão' }))
    fakeVideoPlaying()
    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }))
    frames.step()
    await user.click(await screen.findByRole('button', { name: 'Começar' }))
    frames.step(2)
    await user.click(screen.getByRole('button', { name: 'Desligar a câmera' }))

    expect(screen.getByText(/0 de 37 itens gravados · 0 quadros/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Baixar arquivo/ })).toBeDisabled()
  })
})
