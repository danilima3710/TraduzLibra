import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckIcon } from '../ui/icons'
import { ERRORS, kindOf } from './errors'
import { Puppet } from './Puppet'
import type { TakeFile } from './takeFile'
import { REJECT_REASONS, wordTitle, type RejectReason, type ReviewTake, type TeachingApi, type Word } from './TeachingApi'

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

const DEVICES: Record<ReviewTake['device'], string> = { webcam: 'webcam', celular: 'celular' }

/**
 * Fila de revisão (ADR-0015): o boneco repete a gravação de outra pessoa, e quem revisa aprova ou
 * recusa com um motivo do protocolo. Aparece só o código da pessoa.
 */
export function Review({ api }: { api: TeachingApi }) {
  const [queue, setQueue] = useState<ReviewTake[] | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [index, setIndex] = useState(0)
  const [take, setTake] = useState<{ id: string; file: TakeFile } | null>(null)
  const [playing, setPlaying] = useState(true)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState<RejectReason | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const load = useCallback(
    () =>
      Promise.all([api.reviewQueue(), api.words()]).then(
        ([q, w]) => {
          setError(null)
          setQueue(q)
          setWords(w)
          setIndex(0)
        },
        (e) => setError(ERRORS[kindOf(e)]),
      ),
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  const current = queue?.[index]
  const currentId = current?.id

  // Baixa os movimentos de cada gravação só quando ela aparece.
  useEffect(() => {
    if (!currentId) return
    let active = true
    api.downloadTake(currentId).then(
      (json) => {
        if (!active) return
        setTake({ id: currentId, file: JSON.parse(json) as TakeFile })
        setPlaying(true)
      },
      (e) => active && setError(ERRORS[kindOf(e)]),
    )
    return () => {
      active = false
    }
  }, [api, currentId])

  const show = (next: number) => {
    setIndex(next)
    setRejecting(false)
    setReason(null)
    heading.current?.focus()
  }

  const decide = async (status: 'aprovada' | 'recusada') => {
    if (!current || !queue) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await api.review(current.id, status, status === 'recusada' ? (reason ?? undefined) : undefined)
      const rest = queue.filter((t) => t.id !== current.id)
      setQueue(rest)
      setNotice(status === 'aprovada' ? 'Gravação aprovada.' : `Gravação recusada: ${reason}.`)
      show(index < rest.length ? index : 0)
    } catch (e) {
      setError(ERRORS[kindOf(e)])
    } finally {
      setSaving(false)
    }
  }

  const word = current && words.find((w) => w.id === current.word)
  const file = take && take.id === currentId ? take.file : null

  return (
    <div className="teach-step review">
      <h2 ref={heading} tabIndex={-1}>Revisar gravações</h2>
      {error && (
        <>
          <p className="teach-error" role="alert">{error}</p>
          <button type="button" className="secondary-button" onClick={load}>Tentar de novo</button>
        </>
      )}
      {notice && (
        <p className="teach-note teach-note--ok" role="status">
          <CheckIcon />
          <span>{notice}</span>
        </p>
      )}
      {!queue && !error && <p role="status">Carregando…</p>}
      {queue?.length === 0 && (
        <p>Nenhuma gravação esperando revisão. As suas não aparecem aqui: outra pessoa revisa.</p>
      )}

      {current && (
        <>
          <section className="script-item" aria-labelledby="review-word">
            <p className="teach-progress">{index + 1} de {queue!.length} esperando revisão</p>
            <h3 id="review-word">{word ? wordTitle(word) : current.word}</h3>
            {word?.description && <p>{word.description}</p>}
            <p className="hint">
              {current.code} · {when(current.createdAt)} · {DEVICES[current.device]}
            </p>
          </section>

          <div className="camera-frame">
            {file ? (
              <Puppet key={currentId} take={file} playing={playing} onEnd={() => setPlaying(false)} />
            ) : (
              <p className="camera-placeholder" role="status">Carregando os movimentos…</p>
            )}
          </div>

          <p className="hint">
            Confira se é o sinal pedido, na variante certa, e se as mãos aparecem do começo ao fim.
          </p>

          {rejecting ? (
            <div className="teach-step">
              <fieldset className="field">
                <legend>Por que recusar?</legend>
                {REJECT_REASONS.map((r) => (
                  <label key={r}>
                    <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />
                    {r[0].toUpperCase() + r.slice(1)}
                  </label>
                ))}
              </fieldset>
              <div className="take-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => decide('recusada')}
                  disabled={!reason || saving}
                >
                  {saving ? 'Salvando…' : 'Confirmar recusa'}
                </button>
                <button type="button" className="secondary-button" onClick={() => setRejecting(false)} disabled={saving}>
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="signer-actions">
              <button type="button" className="primary-button" onClick={() => decide('aprovada')} disabled={saving || !file}>
                {saving ? 'Salvando…' : 'Aprovar'}
              </button>
              <button type="button" className="secondary-button" onClick={() => setRejecting(true)} disabled={saving || !file}>
                Recusar
              </button>
              <button type="button" className="secondary-button" onClick={() => setPlaying(!playing)} disabled={!file}>
                {playing ? 'Pausar' : 'Ver de novo'}
              </button>
              {queue!.length > 1 && (
                <button type="button" className="secondary-button" onClick={() => show((index + 1) % queue!.length)}>
                  Pular
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
