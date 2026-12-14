import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { CheckIcon } from '../ui/icons'
import { ConfirmButton } from './ConfirmButton'
import { ERRORS, kindOf } from './errors'
import { countByWord, countOf, MIN_PEOPLE, MIN_TAKES, type WordCount } from './stats'
import { TERM } from './term'
import {
  wordTitle,
  type Invite,
  type Member,
  type Role,
  type TakeCount,
  type TeachingApi,
  type Word,
  type WordKind,
} from './TeachingApi'

const ROLES: Record<Role, string> = { gravador: 'Gravador', revisor: 'Revisor', administrador: 'Administrador' }

const GROUPS: Array<{ title: string; kinds: WordKind[] }> = [
  { title: 'Palavras novas', kinds: ['nova'] },
  { title: 'Sinais que o app já conhece', kinds: ['atual'] },
  { title: 'Gestos comuns e mãos paradas', kinds: ['gesto', 'repouso'] },
]

/** O termo ainda tem os campos do responsável por preencher (docs/gravacao/termo-ensinar-sinais.md, item 1). */
const TERM_NEEDS_OWNER = TERM.body.includes('preencher antes de convidar')

type Section = 'invites' | 'members' | 'words'

interface Data {
  invites: Invite[]
  members: Member[]
  words: Array<Word & { open: boolean }>
  counts: TakeCount[]
}

/** Convites, pessoas e palavras. As regras de verdade ficam no banco; aqui só o que ajuda a não errar. */
export function Admin({ api, code }: { api: TeachingApi; code: string }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<{ at: Section | 'load'; text: string } | null>(null)
  const [notice, setNotice] = useState<{ at: Section; text: string } | null>(null)

  const load = useCallback(
    () =>
      Promise.all([api.invites(), api.members(), api.words(), api.takeCounts()]).then(
        ([invites, members, words, counts]) => setData({ invites, members, words, counts }),
        (e) => setError({ at: 'load', text: ERRORS[kindOf(e)] }),
      ),
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  /** Faz, recarrega e avisa na própria seção. Devolve se deu certo. */
  const run = async (at: Section, action: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setError(null)
    setNotice(null)
    try {
      await action()
      await load()
      if (done) setNotice({ at, text: done })
      return true
    } catch (e) {
      setError({ at, text: ERRORS[kindOf(e)] })
      return false
    }
  }

  const feedback = (at: Section) => (
    <>
      {error?.at === at && <p className="teach-error" role="alert">{error.text}</p>}
      {notice?.at === at && (
        <p className="teach-note teach-note--ok" role="status">
          <CheckIcon />
          <span>{notice.text}</span>
        </p>
      )}
    </>
  )

  if (!data) {
    return error ? (
      <div className="teach-step">
        <p className="teach-error" role="alert">{error.text}</p>
        <button type="button" className="secondary-button" onClick={load}>Tentar de novo</button>
      </div>
    ) : (
      <p role="status">Carregando…</p>
    )
  }

  const counts = countByWord(data.counts)

  return (
    <div className="teach-step admin">
      <section className="teach-step" aria-labelledby="invites-title">
        <h2 id="invites-title">Convites</h2>
        {TERM_NEEDS_OWNER && (
          <p className="teach-error">
            Antes de convidar alguém, preencha no termo o nome e o contato do responsável (item 1).
          </p>
        )}
        <p className="hint">
          Enquanto o login do Google estiver em modo de teste, adicione o e-mail também como usuário de teste no Google
          Cloud. Se a pessoa for surda, ofereça o termo em Libras, em vídeo ou com intérprete.
        </p>
        <InviteForm onInvite={(email, role) => run('invites', () => api.invite(email, role), `Convite para ${email} criado.`)} />
        {feedback('invites')}
        {data.invites.length === 0 ? (
          <p>Nenhum convite.</p>
        ) : (
          <ul className="take-list">
            {data.invites.map((invite) => (
              <li key={invite.email}>
                <div>
                  <strong>{invite.email}</strong>
                  <small>{ROLES[invite.role]}</small>
                </div>
                <ConfirmButton
                  label="Remover"
                  ariaLabel={`Remover o convite de ${invite.email}`}
                  question="Remover este convite? Quem já entrou continua com acesso: para tirar, desative a pessoa em Pessoas."
                  confirm="Sim, remover"
                  onConfirm={() => run('invites', () => api.removeInvite(invite.email)).then(() => {})}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="teach-step" aria-labelledby="members-title">
        <h2 id="members-title">Pessoas</h2>
        <p className="hint">
          Quem já entrou. O papel do convite só vale na primeira entrada; depois, mude aqui. Desativar tira o acesso,
          mas a pessoa ainda pode ver e apagar o que é seu.
        </p>
        {feedback('members')}
        <ul className="take-list">
          {data.members.map((member) => {
            const self = member.code === code
            return (
              <li key={member.id}>
                <div>
                  <strong>
                    {member.code}
                    {self && ' (você)'}
                  </strong>
                  <small>{member.email}</small>
                  {!member.active && <span className="take-status take-status--recusada">Desativada</span>}
                </div>
                <div className="take-actions">
                  <label className="field field--inline">
                    <span className="visually-hidden">Papel de {member.code}</span>
                    <select
                      value={member.role}
                      disabled={self}
                      onChange={(e) =>
                        run('members', () => api.updateMember(member.id, { role: e.target.value as Role }), `Papel de ${member.code} mudado.`)
                      }
                    >
                      {Object.entries(ROLES).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                  {!self && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() =>
                        run(
                          'members',
                          () => api.updateMember(member.id, { active: !member.active }),
                          `${member.code} ${member.active ? 'desativada' : 'reativada'}.`,
                        )
                      }
                    >
                      {member.active ? 'Desativar' : 'Reativar'}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="teach-step" aria-labelledby="words-title">
        <h2 id="words-title">Palavras</h2>
        <p className="hint">
          Para treinar uma palavra nova, é preciso ter {MIN_PEOPLE} pessoas com {MIN_TAKES} gravações aprovadas cada.
          Abrir é deixar gravar; fechar não apaga nada.
        </p>
        <WordForm
          onCreate={(input) => run('words', () => api.createWord(input), `"${input.pt.trim()}" criada e aberta.`)}
        />
        {feedback('words')}
        {GROUPS.map(({ title, kinds }) => {
          const words = data.words.filter((w) => kinds.includes(w.kind))
          return (
            <section key={title} className="word-group">
              <h3>{title}</h3>
              {words.length === 0 ? (
                <p className="hint">Nenhuma ainda.</p>
              ) : (
                <ul className="take-list">
                  {words.map((word) => (
                    <WordRow
                      key={word.id}
                      word={word}
                      count={countOf(counts, word.id)}
                      onToggle={() =>
                        run('words', () => api.updateWord(word.id, { open: !word.open }), `"${wordTitle(word)}" ${word.open ? 'fechada' : 'aberta'}.`)
                      }
                      onSave={(change) => run('words', () => api.updateWord(word.id, change), `"${word.pt}" salva.`)}
                      onDelete={() => run('words', () => api.deleteWord(word.id), `"${wordTitle(word)}" apagada.`).then(() => {})}
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </section>
    </div>
  )
}

function InviteForm({ onInvite }: { onInvite: (email: string, role: Role) => Promise<boolean> }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('gravador')
  const [sending, setSending] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSending(true)
    if (await onInvite(email.trim(), role)) setEmail('')
    setSending(false)
  }
  return (
    <form className="admin-form" onSubmit={submit}>
      <label className="field">
        <span>E-mail da conta Google</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
      </label>
      <label className="field">
        <span>Papel</span>
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {Object.entries(ROLES).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <button type="submit" className="primary-button" disabled={sending || !email.trim()}>
        Convidar
      </button>
    </form>
  )
}

function WordForm({ onCreate }: { onCreate: (input: { pt: string; variant: string; description: string }) => Promise<boolean> }) {
  const [pt, setPt] = useState('')
  const [variant, setVariant] = useState('')
  const [description, setDescription] = useState('')
  const id = useId()
  const [sending, setSending] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSending(true)
    if (await onCreate({ pt, variant, description })) {
      setPt('')
      setVariant('')
      setDescription('')
    }
    setSending(false)
  }
  return (
    <form className="admin-form" onSubmit={submit}>
      <label className="field">
        <span>Palavra</span>
        <input value={pt} onChange={(e) => setPt(e.target.value)} maxLength={30} required autoComplete="off" />
      </label>
      <div className="field">
        <label htmlFor={`${id}-variant`}>Variante (opcional)</label>
        <input
          id={`${id}-variant`}
          value={variant}
          onChange={(e) => setVariant(e.target.value)}
          maxLength={60}
          autoComplete="off"
          aria-describedby={`${id}-variant-hint`}
        />
        <small id={`${id}-variant-hint`}>Só se houver mais de um sinal para a mesma palavra, como "com a mão aberta".</small>
      </div>
      <div className="field field--wide">
        <label htmlFor={`${id}-how`}>Como fazer (opcional)</label>
        <textarea
          id={`${id}-how`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          rows={2}
          aria-describedby={`${id}-how-hint`}
        />
        <small id={`${id}-how-hint`}>Aparece para quem grava e para quem revisa.</small>
      </div>
      <button type="submit" className="primary-button" disabled={sending || !pt.trim()}>
        Criar e abrir
      </button>
    </form>
  )
}

interface WordRowProps {
  word: Word & { open: boolean }
  count: WordCount
  onToggle: () => void
  onSave: (change: { variant: string; description: string }) => Promise<boolean>
  onDelete: () => Promise<void>
}

function WordRow({ word, count, onToggle, onSave, onDelete }: WordRowProps) {
  const [variant, setVariant] = useState(word.variant)
  const [description, setDescription] = useState(word.description)
  const total = count.approved + count.pending + count.rejected
  const ready = count.complete >= MIN_PEOPLE
  const save = (event: FormEvent) => {
    event.preventDefault()
    void onSave({ variant, description })
  }
  return (
    <li>
      <div>
        <strong>{wordTitle(word)}</strong>
        <small>
          {word.kind === 'nova' && `${count.complete} de ${MIN_PEOPLE} pessoas completas · `}
          {count.approved} aprovadas · {count.pending} esperando revisão
          {count.rejected > 0 && ` · ${count.rejected} recusadas`}
        </small>
        <span className={`take-status${word.open ? '' : ' take-status--recusada'}`}>
          {word.open ? 'Aberta' : 'Fechada'}
          {word.kind === 'nova' && ready && ' · pronta para treinar'}
        </span>
      </div>
      <div className="take-actions">
        <button type="button" className="secondary-button" onClick={onToggle} aria-label={`${word.open ? 'Fechar' : 'Abrir'} ${wordTitle(word)}`}>
          {word.open ? 'Fechar' : 'Abrir'}
        </button>
        {word.kind === 'nova' && total === 0 && (
          <ConfirmButton
            label="Apagar"
            ariaLabel={`Apagar ${wordTitle(word)}`}
            question="Apagar esta palavra? Ela ainda não tem gravações."
            confirm="Sim, apagar"
            onConfirm={onDelete}
          />
        )}
      </div>
      <details className="teach-details word-edit">
        <summary>Editar {wordTitle(word)}</summary>
        <form className="admin-form" onSubmit={save}>
          <label className="field">
            <span>Variante</span>
            <input value={variant} onChange={(e) => setVariant(e.target.value)} maxLength={60} autoComplete="off" />
          </label>
          <label className="field field--wide">
            <span>Como fazer</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} />
          </label>
          {total > 0 && <p className="hint">Ela já tem gravações: mudar a variante muda o que elas querem dizer.</p>}
          <button type="submit" className="secondary-button">Salvar</button>
        </form>
      </details>
    </li>
  )
}
