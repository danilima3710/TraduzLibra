import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useAvatarState, type AvatarState, type SignAvatar } from '../avatar'
import { useDictation, type SpeechErrorKind, type SpeechToText } from '../speech'
import { AlertIcon, HandIcon, LoadingIcon, MicIcon, RepeatIcon, SendIcon, SigningIcon, StopIcon } from './icons'

interface TextToSignProps {
  avatar: SignAvatar
  /** Reconhecimento de fala (R2). Sem ele, ou sem suporte no navegador, o microfone não aparece. */
  speech?: SpeechToText
  /** Falso quando a guia está escondida: para de ouvir o microfone. Padrão: verdadeiro. */
  active?: boolean
}

const SPEECH_ERRORS: Record<SpeechErrorKind, string> = {
  'not-allowed': 'Microfone bloqueado. Libere o acesso no navegador.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.',
  'audio-capture': 'Nenhum microfone encontrado.',
  network: 'Sem conexão para reconhecer a fala.',
  unknown: 'Não foi possível ouvir. Tente de novo.',
}

const STATUS: Record<AvatarState, { icon: ReactNode; label: string }> = {
  idle: { icon: <LoadingIcon />, label: 'Preparando o avatar' },
  loading: { icon: <LoadingIcon />, label: 'Carregando o avatar' },
  ready: { icon: <HandIcon />, label: 'Avatar pronto' },
  signing: { icon: <SigningIcon />, label: 'Sinalizando' },
  error: { icon: <AlertIcon />, label: 'O avatar não carregou' },
}

/**
 * R1 e R2: a pessoa ouvinte digita ou fala uma frase e o avatar a sinaliza (ADR-0003, ADR-0004, ADR-0012).
 * A fala vira texto editável no mesmo campo; nada vai ao avatar sem a pessoa enviar.
 * As ações são ícones com nome acessível; o estado do avatar aparece com ícone + cor + texto.
 */
export function TextToSign({ avatar, speech, active = true }: TextToSignProps) {
  const state = useAvatarState(avatar)
  const [text, setText] = useState('')
  const [lastSent, setLastSent] = useState<string | null>(null)
  const dictation = useDictation(speech, setText)
  const { listening, stop } = dictation

  // Guia escondida: o microfone não fica ligado sem a pessoa ver.
  useEffect(() => {
    if (!active && listening) stop()
  }, [active, listening, stop])

  useEffect(() => {
    avatar.load().catch(() => {
      // O estado "error" já aparece na tela, com o botão de tentar de novo.
    })
  }, [avatar])

  const send = (event: FormEvent) => {
    event.preventDefault()
    const phrase = text.trim()
    if (!phrase) return

    if (dictation.listening) dictation.stop()
    void avatar.translate(phrase)
    setLastSent(phrase)
    setText('')
  }

  const repeat = () => {
    if (lastSent) void avatar.translate(lastSent)
  }

  const retry = () => {
    avatar.load().catch(() => {})
  }

  const status = STATUS[state]

  return (
    <div className="text-to-sign">
      <p className={`avatar-status avatar-status--${state}`} role="status">
        {status.icon}
        <span>{status.label}</span>
        {state === 'error' && (
          <button type="button" className="icon-button" onClick={retry} aria-label="Tentar carregar o avatar de novo">
            <RepeatIcon />
          </button>
        )}
      </p>

      <form className="composer" onSubmit={send}>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={dictation.listening ? 'Ouvindo…' : dictation.supported ? 'Digite ou fale uma frase' : 'Digite uma frase'}
          aria-label="Frase em português"
          enterKeyHint="send"
          autoComplete="off"
        />
        {dictation.supported && (
          <button
            type="button"
            className={`icon-button${dictation.listening ? ' icon-button--listening' : ''}`}
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start(text))}
            aria-label={dictation.listening ? 'Parar de ouvir' : 'Falar a frase'}
            aria-pressed={dictation.listening}
          >
            {dictation.listening ? <StopIcon /> : <MicIcon />}
          </button>
        )}
        <button type="submit" className="icon-button icon-button--primary" aria-label="Enviar para o avatar" disabled={!text.trim()}>
          <SendIcon />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={repeat}
          aria-label="Repetir a última frase"
          disabled={!lastSent}
        >
          <RepeatIcon />
        </button>
      </form>

      {dictation.error && (
        <p className="speech-error" role="alert">
          <AlertIcon />
          <span>{SPEECH_ERRORS[dictation.error]}</span>
        </p>
      )}

      {lastSent && (
        <p className="last-sent">
          <span className="visually-hidden">Última frase enviada: </span>
          {lastSent}
        </p>
      )}
    </div>
  )
}
