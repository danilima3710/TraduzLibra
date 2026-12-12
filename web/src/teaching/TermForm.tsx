import { useState, type FormEvent } from 'react'
import type { TermChoices } from './TeachingApi'
import { TERM } from './term'

const OPTIONS: Array<{ id: keyof TermChoices; label: string; required: boolean }> = [
  { id: 'adult', label: 'Tenho 18 anos ou mais.', required: true },
  { id: 'train', label: 'Autorizo usar meus movimentos para treinar o modelo, que será publicado.', required: true },
  { id: 'measure', label: 'Autorizo usar meus movimentos para medir o app.', required: false },
  {
    id: 'publish',
    label: 'Autorizo publicar meus movimentos, sem nome, para outras pessoas reproduzirem os resultados.',
    required: false,
  },
]

// Nada vem marcado no primeiro aceite (termo, item 7).
const NONE: TermChoices = { adult: false, train: false, measure: false, publish: false }

interface TermFormProps {
  onAccept: (choices: TermChoices) => Promise<void>
  error?: string
  /** Para mudar escolhas já feitas. */
  initial?: TermChoices
  submitLabel?: string
}

export function TermForm({ onAccept, error, initial = NONE, submitLabel = 'Aceitar e continuar' }: TermFormProps) {
  const [choices, setChoices] = useState(initial)
  const [sending, setSending] = useState(false)
  const valid = OPTIONS.every((o) => !o.required || choices[o.id])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!valid || sending) return
    setSending(true)
    await onAccept(choices)
    setSending(false)
  }

  return (
    <form className="recording-consent" onSubmit={submit} aria-label="Suas escolhas">
      <fieldset className="field">
        <legend>Suas escolhas</legend>
        {OPTIONS.map(({ id, label, required }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={choices[id]}
              onChange={(e) => setChoices({ ...choices, [id]: e.target.checked })}
            />
            <span>{label} <small>({required ? 'necessário' : 'opcional'})</small></span>
          </label>
        ))}
      </fieldset>
      {error && <p className="teach-error" role="alert">{error}</p>}
      <button type="submit" className="primary-button" disabled={!valid || sending}>
        {sending ? 'Enviando…' : submitLabel}
      </button>
      <p className="teach-version">Versão do termo: {TERM.version}</p>
    </form>
  )
}
