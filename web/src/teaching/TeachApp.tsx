import { useCallback, useEffect, useRef, useState } from 'react'
import { BackIcon, HandIcon, ShieldIcon } from '../ui/icons'
import { ERRORS, kindOf } from './errors'
import { Markdown } from './Markdown'
import { MyData } from './MyData'
import type { CaptureProps } from './RecordWord'
import { TeachHome } from './TeachHome'
import type { Person, TeachingApi, TeachingErrorKind, TermChoices } from './TeachingApi'
import { TERM } from './term'
import { TermForm } from './TermForm'

type View =
  | { name: 'loading' }
  | { name: 'signed-out'; error?: TeachingErrorKind; withdrawn?: boolean }
  /** Com sessão, mas sem poder seguir. */
  | { name: 'blocked'; error: TeachingErrorKind }
  | { name: 'term'; person: Person; error?: TeachingErrorKind }
  | { name: 'home'; person: Person }

/**
 * Página "Ensinar sinais" (R10, ADR-0015): entrar com o Google, conferir o convite e aceitar o
 * termo; depois, gravar e cuidar das próprias gravações. Nada de câmera antes do aceite. `api` ausente: este build não tem o endereço do Supabase.
 */
export function TeachApp({ api, ...capture }: { api?: TeachingApi } & CaptureProps) {
  const [view, setView] = useState<View>(api ? { name: 'loading' } : { name: 'signed-out', error: 'login-off' })
  // Quem não aceitou o termo ou foi desativado ainda pode apagar o que é seu.
  const [showData, setShowData] = useState(false)
  const [busy, setBusy] = useState(false)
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
    setShowData(false)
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

  const withdrawn = () => {
    setShowData(false)
    setView({ name: 'signed-out', withdrawn: true })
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
          <button type="button" className="header-link" onClick={signOut} disabled={busy}>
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
            {view.withdrawn && (
              <p role="status">Seu consentimento foi retirado. Suas gravações e sua conta foram apagadas.</p>
            )}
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

        {view.name === 'home' && api && (
          <>
            <h2 ref={heading} tabIndex={-1} className="visually-hidden">Área de quem ensina</h2>
            <TeachHome api={api} person={view.person} capture={capture} onBusy={setBusy} onWithdrawn={withdrawn} />
          </>
        )}

        {api &&
          (view.name === 'term' || (view.name === 'blocked' && view.error === 'disabled')) &&
          (showData ? (
            <MyData
              api={api}
              code={view.name === 'term' ? view.person.code : undefined}
              role={view.name === 'term' ? view.person.role : undefined}
              accepted={false}
              onWithdrawn={withdrawn}
            />
          ) : (
            <button type="button" className="secondary-button teach-data-link" onClick={() => setShowData(true)}>
              Ver ou apagar meus dados
            </button>
          ))}
      </main>
    </div>
  )
}
