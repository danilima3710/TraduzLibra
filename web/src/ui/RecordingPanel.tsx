import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react'
import type { HandFrame, HandTracker } from '../hands/HandTracker'
import { useHandTracking, type FrameScheduler } from '../hands/useHandTracking'
import { MODEL_VERSION } from '../recognition/contract'
import { initialRecognitionState, isCameraLive, recognitionReducer } from '../recognition/recognitionMachine'
import { useCamera, type CameraDevices } from '../recognition/useCamera'
import { saveWithDownload, type SaveFile } from '../recording/download'
import { PERSON_CODE, Recorder, type Device } from '../recording/Recorder'
import { BLOCKS, makeScript, signWord, type ScriptItem } from '../recording/script'
import { CameraIcon, CameraOffIcon, CheckIcon, DownloadIcon, StopIcon } from './icons'

interface RecordingPanelProps {
  devices?: CameraDevices
  handTracker?: HandTracker
  save?: SaveFile
  /** Só para testes. */
  scheduleFrame?: FrameScheduler
  now?: () => number
  seed?: number
}

interface Session {
  recorder: Recorder
  script: ScriptItem[]
}

/**
 * Modo de gravação da fase 3 (#51, [protocolo](../../../docs/gravacao/protocolo.md)). Fica em
 * `#gravar`, fora da navegação. A câmera só liga depois de confirmar o termo de consentimento;
 * cada tomada guarda só os pontos do corpo e o arquivo sai pelo download do navegador
 * (ADR-0011).
 */
export function RecordingPanel({
  devices = navigator.mediaDevices,
  handTracker,
  save = saveWithDownload,
  scheduleFrame,
  now = () => performance.now(),
  seed,
}: RecordingPanelProps) {
  const [session, setSession] = useState<Session | null>(null)
  return session ? (
    <RecordingSession
      session={session}
      devices={devices}
      handTracker={handTracker}
      save={save}
      scheduleFrame={scheduleFrame}
      now={now}
    />
  ) : (
    <ConsentForm
      onStart={(info) => {
        const s = seed ?? Math.floor(Math.random() * 2 ** 31)
        setSession({
          recorder: new Recorder({ ...info, seed: s, appVersion: MODEL_VERSION }),
          script: makeScript(s),
        })
      }}
    />
  )
}

function ConsentForm({
  onStart,
}: {
  onStart: (info: { person: string; device: Device; consent: { measure: boolean; train: boolean; publish: boolean } }) => void
}) {
  const [person, setPerson] = useState('')
  const [device, setDevice] = useState<Device>('webcam')
  const [measure, setMeasure] = useState(false)
  const [train, setTrain] = useState(false)
  const [publish, setPublish] = useState(false)
  const code = person.trim().toUpperCase()
  const valid = PERSON_CODE.test(code) && measure

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (valid) onStart({ person: code, device, consent: { measure, train, publish } })
  }

  return (
    <form className="recording-consent" onSubmit={submit} aria-label="Antes de gravar">
      <p>
        Antes de ligar a câmera, a pessoa precisa ter lido e assinado o{' '}
        <a href="https://github.com/danilima3710/TraduzLibra/blob/main/docs/gravacao/termo-de-consentimento.md">
          termo de consentimento
        </a>
        . Só os pontos do corpo são guardados, nunca o vídeo, e o arquivo fica neste aparelho até você baixá-lo.
      </p>

      <label className="field">
        <span>Código da pessoa (não use o nome)</span>
        <input
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          placeholder="P01"
          autoComplete="off"
          aria-describedby="person-hint"
        />
        <small id="person-hint">P seguido de 2 ou 3 números, como no registro.</small>
      </label>

      <fieldset className="field">
        <legend>Aparelho</legend>
        <label>
          <input type="radio" name="device" checked={device === 'webcam'} onChange={() => setDevice('webcam')} />
          Webcam de computador
        </label>
        <label>
          <input type="radio" name="device" checked={device === 'celular'} onChange={() => setDevice('celular')} />
          Celular
        </label>
      </fieldset>

      <fieldset className="field">
        <legend>O que a pessoa marcou no termo</legend>
        <label>
          <input type="checkbox" checked={measure} onChange={(e) => setMeasure(e.target.checked)} />
          Assinou o termo e autorizou usar os pontos para medir o app (obrigatório)
        </label>
        <label>
          <input type="checkbox" checked={train} onChange={(e) => setTrain(e.target.checked)} />
          Autorizou usar para treinar o modelo
        </label>
        <label>
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
          Autorizou publicar os pontos, sem nome
        </label>
      </fieldset>

      <button type="submit" className="primary-button" disabled={!valid}>
        Começar a sessão
      </button>
    </form>
  )
}

function RecordingSession({
  session,
  devices,
  handTracker,
  save,
  scheduleFrame,
  now,
}: {
  session: Session
  devices: CameraDevices | undefined
  handTracker?: HandTracker
  save: SaveFile
  scheduleFrame?: FrameScheduler
  now: () => number
}) {
  const { recorder, script } = session
  const [state, dispatch] = useReducer(recognitionReducer, initialRecognitionState)
  const camera = useCamera(dispatch, devices)
  const live = isCameraLive(state.status)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [index, setIndex] = useState(0)
  const [recording, setRecording] = useState(false)
  const [done, setDone] = useState<Set<number>>(new Set())
  const [unsaved, setUnsaved] = useState(false)

  const onFrame = (frame: HandFrame, ts: number, width: number, height: number) =>
    recorder.push(frame, ts, width, height)
  const tracking = useHandTracking({
    tracker: handTracker,
    active: live && state.status !== 'starting',
    videoRef: camera.videoRef,
    canvasRef,
    dispatch,
    schedule: scheduleFrame,
    now,
    onFrame,
  })

  // Avisa antes de fechar a página com tomadas que ainda não foram baixadas.
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const item = script[index]
  const ready = live && tracking.status === 'running'

  // Desligar a câmera no meio de uma tomada a abandona.
  const toggleCamera = () => {
    if (!live) return void camera.start()
    recorder.cancel()
    setRecording(false)
    camera.stop()
  }

  const startTake = () => {
    recorder.start(item, now())
    setRecording(true)
  }

  const finishTake = () => {
    recorder.finish(now())
    setRecording(false)
    setDone(recorder.done())
    setUnsaved(true)
    setIndex((i) => Math.min(i + 1, script.length - 1))
  }

  const download = () => {
    save(recorder.fileName(), new Blob([JSON.stringify(recorder.toFile())], { type: 'application/json' }))
    setUnsaved(false)
  }

  const frames = recorder.takes.reduce((n, t) => n + t.frames.length, 0)

  return (
    <div className="recording" data-recording={recording}>
      <p className="recording-meta">
        Pessoa <strong>{recorder.info.person}</strong> · {recorder.info.device} · roteiro {recorder.info.seed}
      </p>

      <div className="camera-frame">
        <video
          ref={camera.videoRef}
          className="camera-video"
          autoPlay
          muted
          playsInline
          hidden={!live}
          aria-label="Imagem da sua câmera"
        />
        <canvas ref={canvasRef} className="hand-overlay" hidden={!live} aria-hidden="true" />
        {!live && (
          <div className="camera-placeholder" aria-hidden="true">
            <CameraOffIcon />
          </div>
        )}
        {recording && (
          <span className="recording-dot" aria-hidden="true">
            Gravando
          </span>
        )}
      </div>

      <p className="recognition-status" role="status">
        {recording
          ? 'Gravando os pontos'
          : !live
            ? 'Câmera desligada'
            : tracking.status === 'running'
              ? 'Pronto para gravar'
              : tracking.status === 'error'
                ? 'O detector de mãos não carregou'
                : 'Carregando o detector'}
      </p>

      <section className="script-item" aria-labelledby="script-item-title">
        <h3 id="script-item-title">
          {index + 1} de {script.length} · {BLOCKS[item.block].title}
          {done.has(item.id) && (
            <span className="script-done">
              <CheckIcon /> gravado
            </span>
          )}
        </h3>
        {item.signs.length > 0 && (
          <ol className="script-signs" aria-label="Sinais pedidos">
            {item.signs.map((id) => (
              <li key={id}>{signWord(id)}</li>
            ))}
          </ol>
        )}
        <p>{item.instruction}</p>
      </section>

      <div className="signer-actions">
        <button
          type="button"
          className={`icon-button${live ? ' icon-button--active' : ''}`}
          onClick={toggleCamera}
          aria-label={live ? 'Desligar a câmera' : 'Ligar a câmera'}
          aria-pressed={live}
        >
          {live ? <CameraOffIcon /> : <CameraIcon />}
        </button>
        {recording ? (
          <button type="button" className="primary-button" onClick={finishTake}>
            <StopIcon /> Terminar
          </button>
        ) : (
          <button type="button" className="primary-button" onClick={startTake} disabled={!ready}>
            {done.has(item.id) ? 'Gravar de novo' : 'Começar'}
          </button>
        )}
        <button type="button" className="secondary-button" onClick={() => setIndex((i) => Math.max(i - 1, 0))} disabled={recording || index === 0}>
          Anterior
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => setIndex((i) => Math.min(i + 1, script.length - 1))}
          disabled={recording || index === script.length - 1}
        >
          Pular
        </button>
      </div>

      <p className="hint">
        {done.size} de {script.length} itens gravados · {frames} quadros.{' '}
        {unsaved ? 'Baixe o arquivo antes de fechar a página.' : ''}
      </p>
      <button type="button" className="primary-button" onClick={download} disabled={recorder.takes.length === 0 || recording}>
        <DownloadIcon /> Baixar arquivo
      </button>
    </div>
  )
}
