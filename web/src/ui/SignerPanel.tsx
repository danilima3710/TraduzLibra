import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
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
import type { TextToSpeech } from '../speech/TextToSpeech'
import type { SentenceApi } from '../sentence/SentenceApi'
import { useSentence } from '../sentence/useSentence'
import {
  AlertIcon,
  CameraIcon,
  CameraOffIcon,
  CheckIcon,
  HandIcon,
  LoadingIcon,
  QuestionIcon,
  RepeatIcon,
  SentenceIcon,
  SigningIcon,
  SpeakerIcon,
  SpeakerOffIcon,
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
  /** Voz para falar os sinais reconhecidos (R9). Sem ela, ou sem suporte no navegador, só texto. */
  voice?: TextToSpeech
  /** Backend da frase natural (R8, ADR-0014). Sem ele, só os cartões dos sinais. */
  sentenceApi?: SentenceApi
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

const SENTENCES_KEY = 'traduzlibra.frases'
const NOTICE_KEY = 'traduzlibra.frases.aviso'

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value === '1'
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // Navegação privada pode bloquear; o interruptor vale só nesta visita.
  }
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
  voice,
  sentenceApi,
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

  // R9: fala cada sinal novo. Ligar a voz não fala os sinais que já estavam na lista.
  const canSpeak = voice?.supported ?? false
  const [speaking, setSpeaking] = useState(canSpeak)
  const lastSpoken = useRef(0)
  useEffect(() => {
    const fresh = state.signs.filter((s) => s.id > lastSpoken.current)
    if (!fresh.length) return
    lastSpoken.current = fresh[fresh.length - 1].id
    if (speaking) for (const sign of fresh) voice?.speak(sign.label)
  }, [state.signs, speaking, voice])

  // Para de falar ao desligar a câmera e ao sair da tela.
  useEffect(() => {
    if (!live) voice?.cancel()
  }, [live, voice])
  useEffect(() => () => voice?.cancel(), [voice])

  // R8: frase sugerida acima dos cartões. O interruptor e o aviso ficam guardados no aparelho.
  const [sentencesOn, setSentencesOn] = useState(() => readFlag(SENTENCES_KEY, true))
  const [noticeSeen, setNoticeSeen] = useState(() => readFlag(NOTICE_KEY, false))
  const sentence = useSentence({
    api: sentenceApi,
    signs: state.signs,
    enabled: sentencesOn,
    live,
    busy: state.status === 'recognizing',
  })
  const toggleSentences = () => {
    writeFlag(SENTENCES_KEY, !sentencesOn)
    setSentencesOn(!sentencesOn)
  }
  const acknowledgeNotice = () => {
    writeFlag(NOTICE_KEY, true)
    setNoticeSeen(true)
  }

  // A voz fala a frase quando ela chega (os sinais já foram falados um a um).
  const lastSpokenSentence = useRef('')
  useEffect(() => {
    if (!sentence.sentence) return
    const key = `${sentence.sentence.signIds.join(',')}|${sentence.sentence.text}`
    if (key === lastSpokenSentence.current) return
    lastSpokenSentence.current = key
    if (speaking) voice?.speak(sentence.sentence.text)
  }, [sentence.sentence, speaking, voice])

  const toggleVoice = () => {
    if (speaking) voice?.cancel()
    setSpeaking(!speaking)
  }
  const speakAll = () => {
    voice?.cancel()
    voice?.speak(sentence.sentence?.text ?? state.signs.map((s) => s.label).join(', '))
  }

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
        {canSpeak && (
          <>
            <button
              type="button"
              className={`icon-button${speaking ? ' icon-button--active' : ''}`}
              onClick={toggleVoice}
              aria-label={speaking ? 'Desligar a voz' : 'Ligar a voz'}
              aria-pressed={speaking}
            >
              {speaking ? <SpeakerIcon /> : <SpeakerOffIcon />}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={speakAll}
              aria-label="Ouvir os sinais de novo"
              disabled={state.signs.length === 0}
            >
              <RepeatIcon />
            </button>
          </>
        )}
        {sentenceApi && (
          <button
            type="button"
            className={`icon-button${sentencesOn ? ' icon-button--active' : ''}`}
            onClick={toggleSentences}
            aria-label={sentencesOn ? 'Desligar formar frases' : 'Ligar formar frases'}
            aria-pressed={sentencesOn}
          >
            <SentenceIcon />
          </button>
        )}
      </div>

      {sentenceApi && sentencesOn && state.signs.length > 0 && (
        <div className="sentence-area" aria-live="polite">
          {sentence.sentence ? (
            <>
              <div className="sentence">
                <span className="sentence-label">Frase sugerida</span>
                <p className="sentence-text">{sentence.sentence.text}</p>
                <button
                  type="button"
                  className="sentence-dismiss"
                  onClick={sentence.dismiss}
                  aria-label="Descartar a frase sugerida"
                >
                  <XIcon />
                </button>
              </div>
              {!noticeSeen && (
                <p className="hint sentence-notice">
                  Para montar a frase, só a lista de sinais vai para o servidor do TraduzLibra, sem imagem. Dá para
                  desligar no botão de frases.{' '}
                  <button type="button" className="link-button" onClick={acknowledgeNotice}>
                    Entendi
                  </button>
                </p>
              )}
            </>
          ) : sentence.loading ? (
            <p className="hint">
              <LoadingIcon /> Formando a frase…
            </p>
          ) : (
            sentence.canRequest && (
              <button type="button" className="secondary-button sentence-request" onClick={sentence.request}>
                <SentenceIcon /> Formar frase
              </button>
            )
          )}
        </div>
      )}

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
