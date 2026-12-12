import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BackIcon, CheckIcon, HandIcon, ShieldIcon } from '../ui/icons'
import { Markdown } from './Markdown'
import { TeachingError, type Person, type Role, type TeachingApi, type TeachingErrorKind, type TermChoices } from './TeachingApi'
import { TERM } from './term'

type View =
  | { name: 'loading' }
  | { name: 'signed-out'; error?: TeachingErrorKind }
  /** Com sessão, mas sem poder seguir. */
  | { name: 'blocked'; error: TeachingErrorKind }
  | { name: 'term'; person: Person; error?: TeachingErrorKind }
  | { name: 'home'; person: Person }

const ERRORS: Record<TeachingErrorKind, string> = {
  'not-invited':
    'Esta conta não tem convite. Se você foi convidado, entre com o mesmo e-mail do convite ou fale com o responsável.',
  disabled: 'Seu acesso foi desativado. Fale com o responsável pelo projeto.',
  'signed-out': 'Sua entrada não foi concluída ou terminou. Entre de novo.',
  outdated: 'O termo mudou. Recarregue a página para ler a versão nova.',
  'login-off': 'O login ainda não está ligado. Fale com o responsável pelo projeto.',
  unavailable: 'O serviço está fora do ar. Tente de novo em alguns minutos; se continuar, avise o responsável.',
}

const ROLES: Record<Role, string> = {
  gravador: 'Gravador',
  revisor: 'Revisor',
  administrador: 'Administrador',
}

const kindOf = (error: unknown): TeachingErrorKind => (error instanceof TeachingError ? error.kind : 'unavailable')

/**
 * Página "Ensinar sinais" (R10, ADR-0015): entrar com o Google, conferir o convite e aceitar o
 * termo. Nada de câmera antes do aceite. `api` ausente: este build não tem o endereço do Supabase.
 */
export function TeachApp({ api }: { api?: TeachingApi }) {
  const [view, setView] = useState<View>(api ? { name: 'loading' } : { name: 'signed-out', error: 'login-off' })
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(view.name)

  const load = useCallback(async (): Promise<View> => {
    if (!api) return { name: 'signed-out', error: 'login-off' }
    try {
      if (!(await api.hasSession())) return { name: 'signed-out' }
    } catch (error) {
      return { name: 'signed-out', error: kindOf(error) }
    }
    try {
      const person = await api.enter()
      return { name: person.acceptedTerm ? 'home' : 'term', person }
    } catch (error) {
      const kind = kindOf(error)
      return kind === 'signed-out' ? { name: 'signed-out', error: kind } : { name: 'blocked', error: kind }
    }
  }, [api])

  useEffect(() => {
    let current = true
    void load().then((next) => current && setView(next))
    return () => {
      current = false
    }
  }, [load])

  // Ao trocar de etapa, leva o foco para o título (leitores de tela anunciam a mudança).
  useEffect(() => {
    if (shown.current !== view.name && shown.current !== 'loading') heading.current?.focus()
    shown.current = view.name
  }, [view.name])

  const signIn = async () => {
    if (!api) return
    setView({ name: 'loading' })
    try {
      await api.signIn()
    } catch (error) {
      setView({ name: 'signed-out', error: kindOf(error) })
    }
  }

  const signOut = async () => {
    await api?.signOut().catch(() => {})
    setView({ name: 'signed-out' })
  }

  const retry = async () => {
    setView({ name: 'loading' })
    setView(await load())
  }

  const accept = async (person: Person, choices: TermChoices) => {
    if (!api) return
    try {
      await api.acceptTerm(TERM.version, choices)
      setView({ name: 'home', person: { ...person, acceptedTerm: true } })
    } catch (error) {
      setView({ name: 'term', person, error: kindOf(error) })
    }
  }

  const signedIn = view.name === 'term' || view.name === 'home' || view.name === 'blocked'

  return (
    <div className="app teach">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <HandIcon />
          </span>
          <div>
            <h1>Ensinar sinais</h1>
            <p>TraduzLibra · só para convidados</p>
          </div>
        </div>
        {signedIn ? (
          <button type="button" className="header-link" onClick={signOut}>
            Sair
          </button>
        ) : (
          // Outra aba, sem ligação com esta: a sessão daqui não passa para a página da conversa.
          <a className="header-link" href="./" target="_blank" rel="noopener">
            <BackIcon />
            <span>Abrir o app</span>
          </a>
        )}
      </header>

      <main className="panel" aria-busy={view.name === 'loading'}>
        {view.name === 'loading' && <p role="status">Carregando…</p>}

        {view.name === 'signed-out' && (
          <div className="teach-step">
            <h2 ref={heading} tabIndex={-1}>Entrar</h2>
            <p>Aqui, pessoas convidadas ensinam palavras novas em Libras para o app.</p>
            <p className="teach-note">
              <ShieldIcon />
              <span>Só os movimentos são guardados, nunca vídeo. Você lê e aceita o termo antes de ligar a câmera.</span>
            </p>
            {view.error && <p className="teach-error" role="alert">{ERRORS[view.error]}</p>}
            <button type="button" className="primary-button" onClick={signIn} disabled={!api}>
              Entrar com o Google
            </button>
          </div>
        )}

        {view.name === 'blocked' && (
          <div className="teach-step">
            <h2 ref={heading} tabIndex={-1}>Não deu para entrar</h2>
            <p className="teach-error" role="alert">{ERRORS[view.error]}</p>
            <button
              type="button"
              className="primary-button"
              onClick={view.error === 'not-invited' ? signOut : retry}
            >
              {view.error === 'not-invited' ? 'Usar outra conta' : 'Tentar de novo'}
            </button>
          </div>
        )}

        {view.name === 'term' && (
          <div className="teach-step">
            <h2 ref={heading} tabIndex={-1}>Termo de consentimento</h2>
            <div className="teach-term">
              <Markdown text={TERM.body} />
            </div>
            <TermForm
              error={view.error && ERRORS[view.error]}
              onAccept={(choices) => accept(view.person, choices)}
            />
          </div>
        )}

        {view.name === 'home' && (
          <div className="teach-step">
            <h2 ref={heading} tabIndex={-1}>Tudo pronto</h2>
            <p className="teach-note teach-note--ok">
              <CheckIcon />
              <span>Termo aceito.</span>
            </p>
            <dl className="teach-facts">
              <div><dt>Seu código</dt><dd>{view.person.code}</dd></div>
              <div><dt>Seu papel</dt><dd>{ROLES[view.person.role]}</dd></div>
            </dl>
            <p>A gravação de sinais ainda está sendo construída. Volte em breve.</p>
          </div>
        )}
      </main>
    </div>
  )
}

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

function TermForm({ onAccept, error }: { onAccept: (choices: TermChoices) => Promise<void>; error?: string }) {
  // Nada vem marcado (termo, item 7).
  const [choices, setChoices] = useState<TermChoices>({ adult: false, train: false, measure: false, publish: false })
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
        {sending ? 'Enviando…' : 'Aceitar e continuar'}
      </button>
      <p className="teach-version">Versão do termo: {TERM.version}</p>
    </form>
  )
}
