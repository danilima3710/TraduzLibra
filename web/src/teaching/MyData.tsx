import { useEffect, useState } from 'react'
import { saveWithDownload, type SaveFile } from '../recording/download'
import { ConfirmButton } from './ConfirmButton'
import { ERRORS, kindOf } from './errors'
import { Markdown } from './Markdown'
import { wordTitle, type Role, type TakeSummary, type TeachingApi, type TermChoices, type Word } from './TeachingApi'
import { TERM } from './term'
import { TermForm } from './TermForm'

const STATUS: Record<TakeSummary['status'], string> = {
  pendente: 'Esperando revisão',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
}

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

interface MyDataProps {
  api: TeachingApi
  code?: string
  role?: Role
  /** Já aceitou o termo vigente: pode mudar as escolhas. */
  accepted: boolean
  onWithdrawn: () => void
  save?: SaveFile
}

/**
 * Os direitos do termo (item 6): ver, baixar e apagar as próprias gravações, mudar as escolhas e
 * retirar o consentimento. Vale também para quem foi desativado ou não aceitou o termo novo.
 */
export function MyData({ api, code, role, accepted, onWithdrawn, save = saveWithDownload }: MyDataProps) {
  const [takes, setTakes] = useState<TakeSummary[] | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [choices, setChoices] = useState<TermChoices | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([api.takes(), api.words(), accepted ? api.choices() : null]).then(
      ([t, w, c]) => {
        if (!current) return
        setTakes(t)
        setWords(w)
        setChoices(c)
      },
      (e) => {
        if (current) setError(ERRORS[kindOf(e)])
      },
    )
    return () => {
      current = false
    }
  }, [api, accepted])

  const run = async (action: () => Promise<void>) => {
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(ERRORS[kindOf(e)])
    }
  }

  const name = (id: string) => {
    const word = words.find((w) => w.id === id)
    return word ? wordTitle(word) : id
  }

  const download = (take: TakeSummary) =>
    run(async () => {
      const json = await api.downloadTake(take.id)
      const file = [code, take.word, take.createdAt.slice(0, 19).replaceAll(':', '-')].filter(Boolean).join('-')
      save(`${file}.json`, new Blob([json], { type: 'application/json' }))
    })

  const remove = (action: () => Promise<void>) =>
    run(async () => {
      await action()
      setTakes(await api.takes())
    })

  return (
    <div className="teach-step">
      {error && <p className="teach-error" role="alert">{error}</p>}

      <section className="teach-step" aria-labelledby="takes-title">
        <h2 id="takes-title">Minhas gravações</h2>
        {!takes && !error && <p role="status">Carregando…</p>}
        {takes?.length === 0 && <p>Você não tem gravações guardadas.</p>}
        {takes && takes.length > 0 && (
          <>
            <ul className="take-list">
              {takes.map((take) => (
                <li key={take.id}>
                  <div>
                    <strong>{name(take.word)}</strong>
                    <small>{when(take.createdAt)}</small>
                    <span className={`take-status take-status--${take.status}`}>
                      {STATUS[take.status]}
                      {take.reason && `: ${take.reason}`}
                    </span>
                  </div>
                  <div className="take-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => download(take)}
                      aria-label={`Baixar ${name(take.word)}, ${when(take.createdAt)}`}
                    >
                      Baixar
                    </button>
                    <ConfirmButton
                      label="Apagar"
                      ariaLabel={`Apagar ${name(take.word)}, ${when(take.createdAt)}`}
                      question="Apagar esta gravação? Não dá para desfazer."
                      confirm="Sim, apagar"
                      onConfirm={() => remove(() => api.deleteTake(take.id))}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <ConfirmButton
              label="Apagar todas"
              question={`Apagar todas as suas gravações (${takes.length})? Não dá para desfazer.`}
              confirm="Sim, apagar todas"
              onConfirm={() => remove(() => api.deleteAllTakes())}
            />
          </>
        )}
      </section>

      {choices && (
        <section className="teach-step" aria-labelledby="choices-title">
          <h2 id="choices-title">Termo e escolhas</h2>
          <details className="teach-details">
            <summary>Ler o termo</summary>
            <div className="teach-term">
              <Markdown text={TERM.body} />
            </div>
          </details>
          <TermForm
            initial={choices}
            submitLabel="Salvar escolhas"
            onAccept={(next) => {
              setSaved(false)
              return run(async () => {
                await api.acceptTerm(TERM.version, next)
                setSaved(true)
              })
            }}
          />
          {saved && <p role="status">Escolhas salvas.</p>}
        </section>
      )}

      <section className="teach-step" aria-labelledby="leave-title">
        <h2 id="leave-title">Parar de participar</h2>
        <p>
          Retirar o consentimento apaga na hora todas as suas gravações, seu convite e sua conta. Fica só o registro do
          seu código, com as datas do aceite e da retirada.
        </p>
        <ConfirmButton
          label="Retirar o consentimento"
          question={
            role === 'administrador'
              ? 'Você é administrador: se não houver outro, ninguém mais poderá convidar pessoas pelo app. Apagar tudo e sair? Não dá para desfazer.'
              : 'Apagar tudo e sair? Não dá para desfazer, e para voltar você precisa de um novo convite.'
          }
          confirm="Sim, apagar tudo e sair"
          onConfirm={() =>
            run(async () => {
              await api.withdraw()
              onWithdrawn()
            })
          }
        />
      </section>
    </div>
  )
}
