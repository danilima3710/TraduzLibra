import type { Person, TeachingApi, TermChoices } from './TeachingApi'

/** Para testes: começa sem sessão, a menos que `session` seja passado. */
export class FakeTeachingApi implements TeachingApi {
  session: boolean
  person: Person
  accepted: Array<{ version: string; choices: TermChoices }> = []
  signIns = 0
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
}
