import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FakeTeachingApi } from './FakeTeachingApi'
import { Markdown } from './Markdown'
import { TeachApp } from './TeachApp'
import { TeachingError } from './TeachingApi'
import { TERM, parseTerm } from './term'

const open = (api?: FakeTeachingApi) => render(<StrictMode><TeachApp api={api} /></StrictMode>)
const accept = () => screen.getByRole('button', { name: 'Aceitar e continuar' })

describe('TeachApp', () => {
  it('sem sessão, só oferece o login do Google', async () => {
    const api = new FakeTeachingApi()
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Entrar com o Google' }))
    expect(api.signIns).toBe(1)
  })

  it('sem o endereço do Supabase no build, avisa e não deixa entrar', () => {
    open()
    expect(screen.getByRole('alert')).toHaveTextContent('login ainda não está ligado')
    expect(screen.getByRole('button', { name: 'Entrar com o Google' })).toBeDisabled()
  })

  it('serviço pausado ao entrar: avisa e deixa tentar de novo', async () => {
    const api = new FakeTeachingApi()
    open(api)
    const button = await screen.findByRole('button', { name: 'Entrar com o Google' })
    api.fail.signIn = new TeachingError('unavailable')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('fora do ar')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar com o Google' }))
    expect(api.signIns).toBe(1)
  })

  it('conta sem convite não vê o termo e pode trocar de conta', async () => {
    const api = new FakeTeachingApi({ session: true })
    api.enter = async () => {
      throw new TeachingError('not-invited')
    }
    open(api)
    expect(await screen.findByRole('alert')).toHaveTextContent('não tem convite')
    expect(screen.queryByText('Termo de consentimento')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Usar outra conta' }))
    expect(api.session).toBe(false)
    expect(await screen.findByRole('button', { name: 'Entrar com o Google' })).toBeEnabled()
  })

  it('mostra o termo, nada vem marcado e só segue com as escolhas necessárias', async () => {
    const api = new FakeTeachingApi({ session: true })
    open(api)
    expect(await screen.findByRole('heading', { name: 'Termo de consentimento' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '6. Seus direitos' })).toBeInTheDocument()
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked()

    await userEvent.click(screen.getByRole('checkbox', { name: /18 anos/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /medir/ }))
    expect(accept()).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /treinar/ }))
    await userEvent.click(accept())

    expect(await screen.findByRole('heading', { name: 'Área de quem ensina' })).toHaveFocus()
    expect(screen.getByText('P101 · Gravador')).toBeInTheDocument()
    expect(api.accepted).toEqual([
      { version: 'ensinar-1', choices: { adult: true, train: true, measure: true, publish: false } },
    ])
  })

  it('se o aceite falhar, continua no termo com o motivo e as escolhas', async () => {
    const api = new FakeTeachingApi({ session: true })
    open(api)
    await userEvent.click(await screen.findByRole('checkbox', { name: /18 anos/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /treinar/ }))
    api.fail.acceptTerm = new TeachingError('outdated')
    await userEvent.click(accept())
    expect(await screen.findByRole('alert')).toHaveTextContent('O termo mudou')
    expect(screen.getByRole('checkbox', { name: /treinar/ })).toBeChecked()
  })

  it('quem já aceitou vai direto para o início e pode sair', async () => {
    const api = new FakeTeachingApi({ session: true, person: { acceptedTerm: true, role: 'administrador' } })
    open(api)
    expect(await screen.findByText('P101 · Administrador')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(api.session).toBe(false)
  })
})

describe('meus dados sem poder gravar', () => {
  it('quem foi desativado ainda vê, apaga e retira', async () => {
    const api = new FakeTeachingApi({ session: true })
    api.saved = [
      { id: 't1', word: 'OI', status: 'pendente', reason: null, durationMs: 4000, createdAt: '2026-12-12T12:00:00Z' },
    ]
    api.enter = async () => {
      throw new TeachingError('disabled')
    }
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver ou apagar meus dados' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Apagar oi/ }))
    expect(api.saved).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    expect(await screen.findByText('Você não tem gravações guardadas.')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Suas escolhas' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Retirar o consentimento' }))
    expect(api.withdrawn).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Sim, apagar tudo e sair' }))
    expect(await screen.findByText(/consentimento foi retirado/)).toBeInTheDocument()
    expect(api.withdrawn).toBe(true)
  })
})

describe('termo', () => {
  it('é o documento publicado, sem as notas internas nem marcação sobrando', () => {
    expect(TERM.body).not.toMatch(/Regras para quem mantém|\[ \]|Antes de convidar/)
    const { container } = render(<Markdown text={TERM.body} />)
    expect(container.textContent).not.toMatch(/\*\*|`|\]\(|\|/)
    expect(container.querySelectorAll('h3')).toHaveLength(7)
    expect(container.querySelectorAll('tbody tr')).toHaveLength(5)
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://github.com/danilima3710/TraduzLibra')
  })

  it('recusa um documento fora do formato', () => {
    expect(() => parseTerm('# Outro texto')).toThrow('formato')
  })

  it('a versão é a vigente no banco', () => {
    const files = import.meta.glob<string>('../../../supabase/migrations/*.sql', {
      query: '?raw', import: 'default', eager: true,
    })
    const sql = Object.keys(files).sort().map((name) => files[name]).join('\n')
    const versions = [...sql.matchAll(/versoes_termo \(versao, vigente\) values \('([^']+)', true\)/g)]
    expect(versions.at(-1)?.[1]).toBe(TERM.version)
  })
})
