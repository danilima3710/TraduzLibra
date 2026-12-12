import type { TakeFile } from './takeFile'
import type { Person, TakeSummary, TeachingApi, TermChoices, Word } from './TeachingApi'

export const FAKE_WORDS: Array<Word & { open: boolean }> = [
  { id: 'OI', kind: 'nova', pt: 'oi', variant: 'com a mão aberta', description: 'Mão aberta ao lado da cabeça.', open: true },
  { id: 'ALUNO', kind: 'atual', pt: 'aluno', variant: '', description: '', open: true },
  { id: 'REPOUSO', kind: 'repouso', pt: 'mãos paradas', variant: '', description: 'Fique com as mãos paradas.', open: true },
  { id: 'ANTIGA', kind: 'nova', pt: 'antiga', variant: '', description: '', open: false },
]

/** Para testes: começa sem sessão, a menos que `session` seja passado. */
export class FakeTeachingApi implements TeachingApi {
  session: boolean
  person: Person
  accepted: Array<{ version: string; choices: TermChoices }> = []
  signIns = 0
  sent: TakeFile[] = []
  saved: TakeSummary[] = []
  opened: Word[] = []
  withdrawn = false
  /** Erro da próxima chamada de cada método. */
  fail: Partial<Record<keyof TeachingApi, Error>> = {}

  constructor({ session = false, person = {} }: { session?: boolean; person?: Partial<Person> } = {}) {
    this.session = session
    this.person = { code: 'P101', role: 'gravador', acceptedTerm: false, ...person }
  }

  #check(method: keyof TeachingApi): void {
    const error = this.fail[method]
    delete this.fail[method]
    if (error) throw error
  }

  async hasSession() {
    this.#check('hasSession')
    return this.session
  }

  async signIn() {
    this.#check('signIn')
    this.signIns++
  }

  async signOut() {
    this.session = false
  }

  async enter() {
    this.#check('enter')
    return { ...this.person }
  }

  async acceptTerm(version: string, choices: TermChoices) {
    this.#check('acceptTerm')
    this.accepted.push({ version, choices })
    this.person.acceptedTerm = true
  }

  async choices() {
    this.#check('choices')
    return this.accepted.at(-1)?.choices ?? { adult: true, train: true, measure: false, publish: false }
  }

  async words() {
    this.#check('words')
    return [...FAKE_WORDS, ...this.opened.map((w) => ({ ...w, open: true }))]
  }

  async openWord(word: Word) {
    this.#check('openWord')
    if (!this.opened.some((w) => w.id === word.id)) this.opened.push(word)
  }

  async takes() {
    this.#check('takes')
    return [...this.saved]
  }

  async sendTake(take: TakeFile) {
    this.#check('sendTake')
    this.sent.push(take)
    this.saved.unshift({
      id: `t${this.sent.length}`, word: take.word, status: 'pendente', reason: null,
      durationMs: take.durationMs, createdAt: '2026-12-12T12:00:00Z',
    })
  }

  async downloadTake(id: string) {
    this.#check('downloadTake')
    return JSON.stringify({ id })
  }

  async deleteTake(id: string) {
    this.#check('deleteTake')
    this.saved = this.saved.filter((t) => t.id !== id)
  }

  async deleteAllTakes() {
    this.#check('deleteAllTakes')
    this.saved = []
  }

  async withdraw() {
    this.#check('withdraw')
    this.withdrawn = true
    this.session = false
  }
}
