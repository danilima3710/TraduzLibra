import type { TakeFile } from './takeFile'
import {
  newWordId,
  TeachingError,
  type Invite,
  type Member,
  type Person,
  type RejectReason,
  type ReviewTake,
  type Role,
  type TakeCount,
  type TakeSummary,
  type TeachingApi,
  type TermChoices,
  type Word,
  type WordInput,
} from './TeachingApi'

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
  wordList: Array<Word & { open: boolean }> = FAKE_WORDS.map((w) => ({ ...w }))
  withdrawn = false
  /** Gravações dos outros esperando revisão, com os movimentos de cada uma. */
  queue: ReviewTake[] = []
  files: Record<string, TakeFile> = {}
  reviewed: Array<{ id: string; status: 'aprovada' | 'recusada'; reason?: RejectReason }> = []
  counts: TakeCount[] = []
  inviteList: Invite[] = []
  memberList: Member[] = []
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
    return this.wordList.map((w) => ({ ...w }))
  }

  async openWord(word: Word) {
    this.#check('openWord')
    if (!this.opened.some((w) => w.id === word.id)) this.opened.push(word)
    const found = this.wordList.find((w) => w.id === word.id)
    if (found) found.open = true
    else this.wordList.push({ ...word, open: true })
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
    return JSON.stringify(this.files[id] ?? { id })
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

  async reviewQueue() {
    this.#check('reviewQueue')
    return this.queue.map((t) => ({ ...t }))
  }

  async review(id: string, status: 'aprovada' | 'recusada', reason?: RejectReason) {
    this.#check('review')
    this.reviewed.push({ id, status, reason })
    this.queue = this.queue.filter((t) => t.id !== id)
  }

  async takeCounts() {
    this.#check('takeCounts')
    return [...this.counts]
  }

  async invites() {
    this.#check('invites')
    return this.inviteList.map((i) => ({ ...i }))
  }

  async invite(email: string, role: Role) {
    this.#check('invite')
    const clean = email.trim().toLowerCase()
    if (this.inviteList.some((i) => i.email === clean)) throw new TeachingError('duplicate')
    this.inviteList.push({ email: clean, role, createdAt: '2026-12-14T12:00:00Z' })
  }

  async removeInvite(email: string) {
    this.#check('removeInvite')
    this.inviteList = this.inviteList.filter((i) => i.email !== email)
  }

  async members() {
    this.#check('members')
    return this.memberList.map((m) => ({ ...m }))
  }

  async updateMember(id: string, change: { role?: Role; active?: boolean }) {
    this.#check('updateMember')
    const member = this.memberList.find((m) => m.id === id)
    if (!member || member.code === this.person.code) throw new TeachingError('not-allowed')
    if (change.role) member.role = change.role
    if (change.active !== undefined) member.active = change.active
  }

  async createWord(input: WordInput) {
    this.#check('createWord')
    const same = this.wordList.some(
      (w) => w.kind === 'nova' && w.pt === input.pt.trim() && w.variant === input.variant.trim(),
    )
    if (same) throw new TeachingError('duplicate')
    const word: Word = {
      id: newWordId(input.pt, this.wordList.map((w) => w.id)),
      kind: 'nova',
      pt: input.pt.trim(),
      variant: input.variant.trim(),
      description: input.description.trim(),
    }
    this.wordList.push({ ...word, open: true })
    return word
  }

  async updateWord(id: string, change: { variant?: string; description?: string; open?: boolean }) {
    this.#check('updateWord')
    const word = this.wordList.find((w) => w.id === id)
    if (!word) throw new TeachingError('unavailable')
    if (change.variant !== undefined) word.variant = change.variant.trim()
    if (change.description !== undefined) word.description = change.description.trim()
    if (change.open !== undefined) word.open = change.open
  }

  async deleteWord(id: string) {
    this.#check('deleteWord')
    if (this.counts.some((c) => c.word === id)) throw new TeachingError('in-use')
    this.wordList = this.wordList.filter((w) => w.id !== id)
  }
}
