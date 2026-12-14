import { useCallback, useEffect, useState } from 'react'
import { Admin } from './Admin'
import { ERRORS, kindOf } from './errors'
import { MyData } from './MyData'
import { RecordWord, type CaptureProps } from './RecordWord'
import { Review } from './Review'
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

type Section = 'record' | 'review' | 'admin' | 'data'

const SECTIONS: Array<{ id: Section; label: string; roles: Role[] }> = [
  { id: 'record', label: 'Gravar', roles: ['gravador', 'revisor', 'administrador'] },
  { id: 'review', label: 'Revisar', roles: ['revisor', 'administrador'] },
  { id: 'admin', label: 'Administrar', roles: ['administrador'] },
  { id: 'data', label: 'Meus dados', roles: ['gravador', 'revisor', 'administrador'] },
]

/**
 * Depois do aceite: gravar, revisar e administrar conforme o papel, ou cuidar do que já gravou.
 * Trocar de tela desliga a câmera. Os botões só escondem; quem barra é o banco.
 */
export function TeachHome({ api, person, capture, onBusy, onWithdrawn }: TeachHomeProps) {
  const [section, setSection] = useState<Section>('record')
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
        {SECTIONS.filter((s) => s.roles.includes(person.role)).map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={section === s.id ? 'page' : undefined}
            onClick={s.id === 'record' ? openRecord : () => setSection(s.id)}
            disabled={busy && s.id !== 'record'}
          >
            {s.label}
          </button>
        ))}
        <span className="teach-code">{person.code} · {ROLES[person.role]}</span>
      </nav>

      {section === 'data' && (
        <MyData api={api} code={person.code} role={person.role} accepted onWithdrawn={onWithdrawn} />
      )}
      {section === 'review' && <Review api={api} />}
      {section === 'admin' && <Admin api={api} code={person.code} />}
      {section === 'record' && (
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
