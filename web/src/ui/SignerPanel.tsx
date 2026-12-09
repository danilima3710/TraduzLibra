import { useEffect, useReducer, type ReactNode } from 'react'
import {
  initialRecognitionState,
  isCameraLive,
  recognitionReducer,
  type CameraError,
  type RecognitionEvent,
  type RecognitionStatus,
} from '../recognition/recognitionMachine'
import { useCamera, type CameraDevices } from '../recognition/useCamera'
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
 * O reconhecimento em si entra na fase 2; a máquina de estados já está pronta para ele.
 */
export function SignerPanel({ devices = navigator.mediaDevices }: SignerPanelProps) {
  const [state, dispatch] = useReducer(recognitionReducer, initialRecognitionState)
  const camera = useCamera(dispatch, devices)
  const live = isCameraLive(state.status)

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
  const label = state.status === 'error' && state.error ? CAMERA_ERRORS[state.error] : status.label

  return (
    <div className="signer" data-status={state.status}>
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

      {live && (
        <p className="hint">
          O reconhecimento de sinais chega na fase 2. A imagem fica só neste aparelho: não é gravada nem enviada.
        </p>
      )}
    </div>
  )
}
