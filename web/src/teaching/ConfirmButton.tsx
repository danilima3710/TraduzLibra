import { useEffect, useRef, useState } from 'react'

interface ConfirmButtonProps {
  label: string
  ariaLabel?: string
  question: string
  confirm: string
  onConfirm: () => Promise<void>
}

/** Botão para o que não tem volta: o primeiro toque só mostra a pergunta. */
export function ConfirmButton({ label, ariaLabel, question, confirm, onConfirm }: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false)
  const [running, setRunning] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (asking) cancel.current?.focus()
  }, [asking])

  if (!asking) {
    return (
      <button type="button" className="secondary-button danger-button" aria-label={ariaLabel} onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  }

  const run = async () => {
    setRunning(true)
    await onConfirm()
    setRunning(false)
    setAsking(false)
  }

  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <button ref={cancel} type="button" className="secondary-button" onClick={() => setAsking(false)} disabled={running}>
        Cancelar
      </button>
      <button type="button" className="secondary-button danger-button" onClick={run} disabled={running}>
        {running ? 'Apagando…' : confirm}
      </button>
    </div>
  )
}
