import { useCallback, useEffect, useState } from 'react'
import { ERRORS, kindOf } from './errors'
import { MyData } from './MyData'
import { RecordWord, type CaptureProps } from './RecordWord'
import type { Person, Role, TakeSummary, TeachingApi, Word } from './TeachingApi'

const ROLES: Record<Role, string> = {
  gravador: 'Gravador',
  revisor: 'Revisor',
  administrador: 'Administrador',
}

interface TeachHomeProps {
  api: TeachingApi
  person: Person
  capture: CaptureProps
  onBusy: (busy: boolean) => void
  onWithdrawn: () => void
}

/** Depois do aceite: gravar, ou cuidar do que já gravou. Trocar de tela desliga a câmera. */
export function TeachHome({ api, person, capture, onBusy, onWithdrawn }: TeachHomeProps) {
  const [section, setSection] = useState<'record' | 'data'>('record')
  const [busy, setBusy] = useState(false)
  const [data, setData] = useState<{ words: Word[]; takes: TakeSummary[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      Promise.all([api.words(), api.takes()]).then(
        ([words, takes]) => {
          setData({ words: words.filter((w) => w.open), takes })
          setError(null)
        },
        (e) => setError(ERRORS[kindOf(e)]),
      ),
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  // Conta de novo: pode ter apagado alguma em "Meus dados".
  const openRecord = () => {
    setSection('record')
    if (section !== 'record') void load()
  }

  const changeBusy = useCallback(
    (next: boolean) => {
      setBusy(next)
      onBusy(next)
    },
    [onBusy],
  )

  return (
    <>
      <nav className="teach-nav" aria-label="Seções">
        <button type="button" aria-current={section === 'record' ? 'page' : undefined} onClick={openRecord}>
          Gravar
        </button>
        <button
          type="button"
          aria-current={section === 'data' ? 'page' : undefined}
          onClick={() => setSection('data')}
          disabled={busy}
        >
          Meus dados
        </button>
        <span className="teach-code">{person.code} · {ROLES[person.role]}</span>
      </nav>

      {section === 'data' ? (
        <MyData api={api} code={person.code} role={person.role} accepted onWithdrawn={onWithdrawn} />
      ) : (
        <>
          {error && (
            <div className="teach-step">
              <p className="teach-error" role="alert">{error}</p>
              <button type="button" className="secondary-button" onClick={load}>Tentar de novo</button>
            </div>
          )}
          {!data && !error && <p role="status">Carregando…</p>}
          {data && (
            <RecordWord
              {...capture}
              api={api}
              code={person.code}
              canType={person.role === 'administrador'}
              words={data.words}
              takes={data.takes}
              onSent={load}
              onBusy={changeBusy}
            />
          )}
        </>
      )}
    </>
  )
}
