import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useAvatarState, type AvatarState, type SignAvatar } from '../avatar'
import { AlertIcon, HandIcon, LoadingIcon, RepeatIcon, SendIcon, SigningIcon } from './icons'

interface TextToSignProps {
  avatar: SignAvatar
}

const STATUS: Record<AvatarState, { icon: ReactNode; label: string }> = {
  idle: { icon: <LoadingIcon />, label: 'Preparando o avatar' },
  loading: { icon: <LoadingIcon />, label: 'Carregando o avatar' },
  ready: { icon: <HandIcon />, label: 'Avatar pronto' },
  signing: { icon: <SigningIcon />, label: 'Sinalizando' },
  error: { icon: <AlertIcon />, label: 'O avatar não carregou' },
}

/**
 * R1: a pessoa ouvinte digita uma frase e o avatar a sinaliza (ADR-0003, ADR-0012).
 * As ações são ícones com nome acessível; o estado do avatar aparece com ícone + cor + texto.
 */
export function TextToSign({ avatar }: TextToSignProps) {
  const state = useAvatarState(avatar)
  const [text, setText] = useState('')
  const [lastSent, setLastSent] = useState<string | null>(null)

  useEffect(() => {
    avatar.load().catch(() => {
      // O estado "error" já aparece na tela, com o botão de tentar de novo.
    })
  }, [avatar])

  const send = (event: FormEvent) => {
    event.preventDefault()
    const phrase = text.trim()
    if (!phrase) return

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
    <section className="text-to-sign" aria-labelledby="text-to-sign-title">
      <h2 id="text-to-sign-title" className="visually-hidden">
        Português para Libras
      </h2>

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
          placeholder="Digite uma frase"
          aria-label="Frase em português"
          enterKeyHint="send"
          autoComplete="off"
        />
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

      {lastSent && (
        <p className="last-sent">
          <span className="visually-hidden">Última frase enviada: </span>
          {lastSent}
        </p>
      )}
    </section>
  )
}
