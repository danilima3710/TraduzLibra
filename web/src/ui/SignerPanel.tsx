import { useEffect, useReducer, useRef, type ReactNode } from 'react'
import type { HandTracker } from '../hands/HandTracker'
import { useHandTracking, type FrameScheduler } from '../hands/useHandTracking'
import {
  initialRecognitionState,
  isCameraLive,
  recognitionReducer,
  type CameraError,
  type RecognitionEvent,
  type RecognitionStatus,
} from '../recognition/recognitionMachine'
import type { SignClassifier } from '../recognition/SignClassifier'
import { useCamera, type CameraDevices } from '../recognition/useCamera'
import { useSignRecognition } from '../recognition/useSignRecognition'
import {
  AlertIcon,
  CameraIcon,
  CameraOffIcon,
  CheckIcon,
  HandIcon,
  LoadingIcon,
  QuestionIcon,
  SigningIcon,
  TrashIcon,
  XIcon,
} from './icons'

interface SignerPanelProps {
  /** Acesso à câmera. Padrão: `navigator.mediaDevices`. */
  devices?: CameraDevices
  /** Detector de mãos. Sem ele, a câmera liga mas nada é analisado. */
  handTracker?: HandTracker
  /** Modelo de sinais. Sem ele, o app só encontra as mãos. */
  signClassifier?: SignClassifier
  /** Só para testes: controla quando cada quadro é processado. */
  scheduleFrame?: FrameScheduler
}

const STATUS: Record<RecognitionStatus, { icon: ReactNode; label: string }> = {
  off: { icon: <CameraOffIcon />, label: 'Câmera desligada' },
  starting: { icon: <LoadingIcon />, label: 'Abrindo a câmera' },
  'no-hands': { icon: <HandIcon />, label: 'Mostre as mãos para a câmera' },
  ready: { icon: <HandIcon />, label: 'Pronto' },
  recognizing: { icon: <SigningIcon />, label: 'Reconhecendo' },
  recognized: { icon: <CheckIcon />, label: 'Sinal reconhecido' },
  'not-understood': { icon: <QuestionIcon />, label: 'Não entendi. Repita o sinal.' },
  error: { icon: <AlertIcon />, label: 'A câmera não abriu' },
}

const CAMERA_ERRORS: Record<CameraError, string> = {
  'not-allowed': 'Câmera bloqueada. Libere o acesso no navegador.',
  'not-found': 'Nenhuma câmera encontrada.',
  unknown: 'A câmera não abriu. Tente de novo.',
}

declare global {
  interface Window {
    /** Só em desenvolvimento: dispara eventos na máquina de estados pelo console. */
    __recognition?: (event: RecognitionEvent) => void
  }
}

/**
 * Lado da pessoa surda (Libras → português): câmera, estado do reconhecimento
 * (ícone + cor + forma + texto, ADR-0012) e cartões com os sinais reconhecidos.
 * As mãos já são detectadas (MediaPipe, #2); o reconhecimento dos sinais entra na fase 2.
 */
export function SignerPanel({
  devices = navigator.mediaDevices,
  handTracker,
  signClassifier,
  scheduleFrame,
}: SignerPanelProps) {
  const [state, dispatch] = useReducer(recognitionReducer, initialRecognitionState)
  const camera = useCamera(dispatch, devices)
  const live = isCameraLive(state.status)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const recognition = useSignRecognition({
    classifier: signClassifier,
    active: live && state.status !== 'starting',
    dispatch,
  })
  const tracking = useHandTracking({
    tracker: handTracker,
    active: live && state.status !== 'starting',
    videoRef: camera.videoRef,
    canvasRef,
    dispatch,
    schedule: scheduleFrame,
    onFrame: recognition.onFrame,
  })

  // R5: avisar também pelo toque quando não entendeu.
  useEffect(() => {
    if (state.status === 'not-understood') navigator.vibrate?.(200)
  }, [state.status])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    window.__recognition = dispatch
    return () => {
      delete window.__recognition
    }
  }, [])

  const status = STATUS[state.status]
  let label = status.label
  if (state.status === 'error' && state.error) label = CAMERA_ERRORS[state.error]
  else if (state.status === 'ready' && (tracking.status === 'loading' || recognition.status === 'loading'))
    label = tracking.status === 'loading' ? 'Carregando o detector de mãos' : 'Carregando o reconhecimento de sinais'
  else if (state.status === 'ready' && tracking.status === 'running')
    label = tracking.handsVisible ? 'Mãos no quadro' : 'Procurando as mãos'

  return (
    <div
      className="signer"
      data-status={state.status}
      data-tracking={tracking.status}
      data-model={recognition.status}
      data-fps={tracking.fps}
      data-inference-ms={recognition.inferenceMs}
    >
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
        {state.candidate && (
          <span className="candidate" aria-hidden="true">
            {state.candidate}
          </span>
        )}
      </div>

      <p className={`recognition-status recognition-status--${state.status}`} role="status">
        {status.icon}
        <span>{label}</span>
      </p>

      <div className="signer-actions">
        <button
          type="button"
          className={`icon-button${live ? ' icon-button--active' : ''}`}
          onClick={() => (live ? camera.stop() : void camera.start())}
          aria-label={live ? 'Desligar a câmera' : 'Ligar a câmera'}
          aria-pressed={live}
        >
          {live ? <CameraOffIcon /> : <CameraIcon />}
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => dispatch({ type: 'signs/clear' })}
          aria-label="Limpar os sinais reconhecidos"
          disabled={state.signs.length === 0}
        >
          <TrashIcon />
        </button>
      </div>

      {state.signs.length > 0 ? (
        <ol className="sign-cards" aria-label="Sinais reconhecidos">
          {state.signs.map((sign) => (
            <li key={sign.id}>
              <button
                type="button"
                className="sign-card"
                onClick={() => dispatch({ type: 'signs/remove', id: sign.id })}
                aria-label={`Remover ${sign.label}`}
              >
                <span>{sign.label}</span>
                <XIcon />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">Os sinais reconhecidos aparecem aqui, em ordem.</p>
      )}

      {tracking.status === 'error' && (
        <p className="hint hint--error" role="alert">
          Não foi possível carregar o detector de mãos. Verifique a conexão e ligue a câmera de novo.
        </p>
      )}

      {recognition.status === 'error' && (
        <p className="hint hint--error" role="alert">
          Não foi possível carregar o reconhecimento de sinais. Verifique a conexão e ligue a câmera de novo.
        </p>
      )}

      {live && (
        <p className="hint">
          {signClassifier
            ? 'Reconhece 20 sinais por enquanto. Faça um sinal de cada vez, com as mãos e os ombros no quadro.'
            : 'Por enquanto o app só encontra as mãos.'}{' '}
          A imagem fica só neste aparelho: não é gravada nem enviada.
        </p>
      )}
    </div>
  )
}
