import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react'
import type { HandFrame, HandTracker } from '../hands/HandTracker'
import { useHandTracking, type FrameScheduler } from '../hands/useHandTracking'
import { MODEL_VERSION } from '../recognition/contract'
import { initialRecognitionState, isCameraLive, recognitionReducer, type CameraError } from '../recognition/recognitionMachine'
import { useCamera, type CameraDevices } from '../recognition/useCamera'
import type { Device } from '../recording/Recorder'
import { CameraIcon, CameraOffIcon, CheckIcon } from '../ui/icons'
import { ERRORS, kindOf } from './errors'
import { makePlan, nextItem, planItem, type PlanItem } from './plan'
import { Puppet } from './Puppet'
import { TakeRecorder, takeProblems, type TakeFile } from './takeFile'
import { typedWord, wordTitle, type TakeSummary, type TeachingApi, type Word, type WordKind } from './TeachingApi'

export interface CaptureProps {
  devices?: CameraDevices
  handTracker?: HandTracker
  /** Só para testes. */
  scheduleFrame?: FrameScheduler
  now?: () => number
  countdownSeconds?: number
}

interface RecordWordProps extends CaptureProps {
  api: TeachingApi
  code: string
  /** Pode digitar uma palavra que ainda não existe; o banco só aceita de administradores. */
  canType: boolean
  words: Word[]
  takes: TakeSummary[]
  onSent: () => Promise<void>
  /** Verdadeiro enquanto há uma gravação que se perderia ao sair da tela. */
  onBusy: (busy: boolean) => void
}

type Phase =
  | { name: 'idle' }
  | { name: 'countdown'; left: number }
  | { name: 'recording' }
  | { name: 'review'; take: TakeFile }

const GROUPS: Array<{ title: string; kinds: WordKind[] }> = [
  { title: 'Palavras novas', kinds: ['nova'] },
  { title: 'Sinais que o app já conhece', kinds: ['atual'] },
  { title: 'Gestos comuns e mãos paradas', kinds: ['gesto', 'repouso'] },
]

const CAMERA_ERRORS: Record<CameraError, string> = {
  'not-allowed': 'Câmera bloqueada. Libere o acesso no navegador.',
  'not-found': 'Nenhuma câmera encontrada.',
  unknown: 'A câmera não abriu. Tente de novo.',
}

const instruction = (word: Word) =>
  word.description || (word.kind === 'nova' || word.kind === 'atual' ? 'Faça o sinal uma vez, do seu jeito.' : '')

const defaultNow = () => performance.now()
const defaultDevice = (): Device => (window.matchMedia?.('(pointer: coarse)').matches ? 'celular' : 'webcam')

/**
 * Gravar uma palavra (ADR-0015): contagem regressiva, tempo fixo (a pessoa está longe do botão),
 * conferência no boneco e envio só com o toque dela.
 */
export function RecordWord({
  api,
  code,
  canType,
  words,
  takes,
  onSent,
  onBusy,
  devices = navigator.mediaDevices,
  handTracker,
  scheduleFrame,
  now = defaultNow,
  countdownSeconds = 5,
}: RecordWordProps) {
  const [state, dispatch] = useReducer(recognitionReducer, initialRecognitionState)
  const camera = useCamera(dispatch, devices)
  const live = isCameraLive(state.status)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const recorder = useRef<{ take: TakeRecorder; endMs: number } | null>(null)

  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const [chosen, setChosen] = useState<string | null>(null)
  // Só vai para o banco junto com a primeira gravação: um erro de digitação não vira palavra.
  const [typed, setTyped] = useState<Word | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const [device, setDevice] = useState<Device>(defaultDevice)
  const [signSeconds, setSignSeconds] = useState(4)
  const [playing, setPlaying] = useState(false)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const plan = makePlan(words, takes, code)
  // A palavra digitada pode estar fora do roteiro: nova, ou um sinal atual pedido a outra pessoa.
  const typedItem = typed && typed.id === chosen ? planItem(typed, takes) : null
  const item = plan.find((i) => i.word.id === chosen) ?? typedItem ?? nextItem(plan, last, code)
  const word = item?.word
  const isSign = word?.kind === 'nova' || word?.kind === 'atual'
  const seconds = isSign ? signSeconds : word?.kind === 'repouso' ? 10 : 5

  const finish = () => {
    const current = recorder.current
    recorder.current = null
    if (current && word) {
      setPlaying(true)
      setPhase({ name: 'review', take: current.take.finish({ word: word.id, device, appVersion: MODEL_VERSION }) })
    }
  }

  const cancel = (text?: string) => {
    recorder.current = null
    setPhase({ name: 'idle' })
    setMessage(text ? { text, error: true } : null)
  }

  const onFrame = (frame: HandFrame, ts: number, width: number, height: number) => {
    const current = recorder.current
    if (!current) return
    current.take.push(frame, ts, width, height)
    if (ts >= current.endMs) finish()
  }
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
  const ready = live && tracking.status === 'running'
  const capturing = phase.name === 'countdown' || phase.name === 'recording'
  const busy = phase.name !== 'idle'

  // Os efeitos abaixo chamam sempre a versão atual destas funções, sem reiniciar a cada quadro.
  const actions = useRef({ finish, cancel })
  useEffect(() => {
    actions.current = { finish, cancel }
  })

  const left = phase.name === 'countdown' ? phase.left : null
  useEffect(() => {
    if (left === null) return
    const id = setTimeout(
      () => {
        if (left > 1) return setPhase({ name: 'countdown', left: left - 1 })
        const start = now()
        recorder.current = { take: new TakeRecorder(start), endMs: start + seconds * 1000 }
        setPhase({ name: 'recording' })
      },
      left === 0 ? 0 : 1000,
    )
    return () => clearTimeout(id)
  }, [left, now, seconds])

  // Se a câmera parar de entregar imagens, a gravação termina assim mesmo.
  useEffect(() => {
    if (phase.name !== 'recording') return
    const id = setTimeout(() => actions.current.finish(), seconds * 1000 + 1500)
    return () => clearTimeout(id)
  }, [phase.name, seconds])

  useEffect(() => {
    if (!capturing) return
    const onHide = () => {
      if (document.hidden) actions.current.cancel('Gravação cancelada: a página saiu da tela.')
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [capturing])

  useEffect(() => {
    onBusy(busy)
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy, onBusy])

  const reviewing = phase.name === 'review'
  useEffect(() => {
    if (reviewing) heading.current?.focus()
  }, [reviewing])

  const toggleCamera = () => {
    if (!live) {
      setMessage(null)
      return void camera.start()
    }
    if (capturing) cancel()
    camera.stop()
  }

  const start = () => {
    setMessage(null)
    setPhase({ name: 'countdown', left: countdownSeconds })
  }

  const chooseTyped = (text: string) => {
    const next = typedWord(text)
    if (!next.pt) return
    const same = (w: Word) =>
      (w.kind === 'nova' || w.kind === 'atual') &&
      (w.id === next.id || w.pt.toLocaleUpperCase('pt-BR') === next.pt.toLocaleUpperCase('pt-BR'))
    const found = words.find(same) ?? next
    setTyped(found)
    setChosen(found.id)
    setMessage(null)
    heading.current?.focus()
  }

  const send = async (take: TakeFile) => {
    setSending(true)
    setMessage(null)
    try {
      if (word && typedItem && !words.some((w) => w.id === word.id)) await api.openWord(word)
      await api.sendTake(take)
      setLast(take.word)
      // A palavra digitada continua na tela até completar as repetições.
      if (!item || typed?.id !== take.word || item.done + 1 >= item.target) setChosen(null)
      setPhase({ name: 'idle' })
      setMessage({ text: 'Gravação enviada. Obrigado!', error: false })
      await onSent()
      heading.current?.focus()
    } catch (error) {
      setMessage({ text: `Não foi enviada. ${ERRORS[kindOf(error)]}`, error: true })
    } finally {
      setSending(false)
    }
  }

  const problems = phase.name === 'review' ? takeProblems(phase.take, word?.kind !== 'repouso') : []

  let status = 'Câmera desligada'
  if (state.status === 'error' && state.error) status = CAMERA_ERRORS[state.error]
  else if (phase.name === 'countdown') status = 'Prepare-se, com as mãos em repouso'
  else if (phase.name === 'recording') status = 'Gravando os movimentos'
  else if (reviewing) status = live ? 'Câmera ligada, sem gravar' : 'Câmera desligada'
  else if (live && tracking.status === 'error') status = 'O detector de mãos não carregou. Recarregue a página.'
  else if (live && tracking.status === 'loading') status = 'Carregando o detector de mãos'
  else if (ready) status = 'Pronto para gravar'
  else if (live) status = 'Abrindo a câmera'

  const total = plan.reduce((n, i) => n + i.target, 0)
  const done = plan.reduce((n, i) => n + Math.min(i.done, i.target), 0)

  return (
    <div className="recording" data-recording={phase.name === 'recording'}>
      {canType && !busy && <TypeWord onChoose={chooseTyped} />}

      <section className="script-item" aria-labelledby="request-title">
        <p className="teach-progress">
          {done} de {total} gravações{item && item.done >= item.target && ' · esta já está completa'}
        </p>
        <h2 id="request-title" ref={heading} tabIndex={-1}>
          {word ? `${reviewing ? 'Confira: ' : ''}${wordTitle(word)}` : 'Você gravou tudo. Obrigado!'}
        </h2>
        {reviewing ? (
          <p>O boneco mostra tudo o que será enviado. O movimento está completo e as mãos aparecem bem?</p>
        ) : (
          word && <p>{instruction(word)}</p>
        )}
      </section>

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
        {!live && !reviewing && (
          <div className="camera-placeholder" aria-hidden="true">
            <CameraOffIcon />
          </div>
        )}
        {phase.name === 'countdown' && phase.left > 0 && (
          <span className="countdown" role="timer" aria-live="assertive">{phase.left}</span>
        )}
        {phase.name === 'recording' && (
          <>
            <span className="recording-dot" aria-hidden="true">Gravando</span>
            <span className="recording-progress" style={{ animationDuration: `${seconds}s` }} aria-hidden="true" />
          </>
        )}
        {phase.name === 'review' && <Puppet take={phase.take} playing={playing} onEnd={() => setPlaying(false)} />}
      </div>

      <p className="recognition-status" role="status">{status}</p>
      {problems.map((p) => (
        <p key={p} className="hint hint--error">{p} Melhor gravar de novo.</p>
      ))}
      {message && (
        <p className={message.error ? 'teach-error' : 'teach-note teach-note--ok'} role={message.error ? 'alert' : 'status'}>
          {!message.error && <CheckIcon />}
          <span>{message.text}</span>
        </p>
      )}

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
        {phase.name === 'review' ? (
          <>
            <button
              type="button"
              className="primary-button"
              onClick={() => send(phase.take)}
              disabled={sending || phase.take.frames.length < 2}
            >
              {sending ? 'Enviando…' : 'Enviar'}
            </button>
            <button type="button" className="secondary-button" onClick={() => cancel()} disabled={sending}>
              Descartar
            </button>
            {/* Fora do quadro, para não cobrir as mãos do boneco. */}
            <button type="button" className="secondary-button" onClick={() => setPlaying(!playing)}>
              {playing ? 'Pausar' : 'Ver de novo'}
            </button>
          </>
        ) : capturing ? (
          <button type="button" className="secondary-button" onClick={() => cancel()}>
            Cancelar
          </button>
        ) : (
          <button type="button" className="primary-button" onClick={start} disabled={!ready || !word}>
            Começar
          </button>
        )}
      </div>

      {!busy && (
        <>
          <p className="hint">
            Fique a cerca de 1,5 m, aparecendo da cintura para cima, com luz de frente. Comece e termine com as mãos em
            repouso. <strong>Gravar não ensina o app na hora:</strong> as gravações são revisadas e só entram numa
            versão futura.
          </p>

          <details className="teach-details">
            <summary>Escolher outra palavra</summary>
            {GROUPS.map(({ title, kinds }) => (
              <WordGroup
                key={title}
                title={title}
                items={plan.filter((i) => kinds.includes(i.word.kind))}
                current={word?.id}
                onChoose={setChosen}
              />
            ))}
          </details>

          <details className="teach-details">
            <summary>Ajustes</summary>
            <fieldset className="field">
              <legend>Aparelho</legend>
              {(['webcam', 'celular'] as const).map((d) => (
                <label key={d}>
                  <input type="radio" name="device" checked={device === d} onChange={() => setDevice(d)} />
                  {d === 'webcam' ? 'Webcam de computador' : 'Celular'}
                </label>
              ))}
            </fieldset>
            <fieldset className="field">
              <legend>Tempo para cada sinal</legend>
              {[3, 4, 6, 8].map((s) => (
                <label key={s}>
                  <input type="radio" name="seconds" checked={signSeconds === s} onChange={() => setSignSeconds(s)} />
                  {s} segundos
                </label>
              ))}
            </fieldset>
          </details>
        </>
      )}
    </div>
  )
}

function TypeWord({ onChoose }: { onChoose: (text: string) => void }) {
  const [text, setText] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onChoose(text)
    setText('')
  }
  return (
    <form className="type-word" onSubmit={submit}>
      <label className="field">
        <span>Escreva a palavra que você vai sinalizar</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={30} autoComplete="off" />
      </label>
      <button type="submit" className="secondary-button" disabled={!text.trim()}>Usar esta palavra</button>
    </form>
  )
}

interface WordGroupProps {
  title: string
  items: PlanItem[]
  current?: string
  onChoose: (id: string) => void
}

function WordGroup({ title, items, current, onChoose }: WordGroupProps) {
  return (
    <section className="word-group">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="hint">Nenhuma aberta no momento.</p>
      ) : (
        <ul>
          {items.map(({ word, done, target }) => (
            <li key={word.id}>
              <button
                type="button"
                className="word-button"
                aria-pressed={word.id === current}
                onClick={() => onChoose(word.id)}
              >
                {wordTitle(word)} <small>{done} de {target}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
