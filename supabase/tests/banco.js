// Banco de teste: PGlite (padrão) ou o Postgres do Supabase local (DATABASE_URL, já migrado).
import { readFileSync, readdirSync } from 'node:fs'

const raiz = new URL('..', import.meta.url)

async function abrir() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg')
    const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL })
    await cliente.connect()
    return { query: (s, p) => cliente.query(s, p), close: () => cliente.end() }
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const db = await PGlite.create()
  await db.exec(readFileSync(new URL('tests/simula-supabase.sql', raiz), 'utf8'))
  for (const nome of readdirSync(new URL('migrations', raiz)).sort()) {
    await db.exec(readFileSync(new URL(`migrations/${nome}`, raiz), 'utf8'))
  }
  return { query: (s, p) => db.query(s, p), close: () => db.close() }
}

export const db = await abrir()

/** Roda cada teste numa transação desfeita no fim. */
export const isolado = (fn) => async () => {
  await db.query('begin')
  try {
    await fn()
  } finally {
    await db.query('rollback')
  }
}

/**
 * Uma consulta com o papel do banco e a conta dados, como a API do Supabase faz. O savepoint
 * permite continuar depois de um erro esperado.
 */
export async function como({ role = 'authenticated', conta = null }, sql, params = []) {
  await db.query('savepoint consulta')
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      conta ? JSON.stringify({ sub: conta, role }) : '',
    ])
    await db.query(`set local role ${role}`)
    const { rows } = await db.query(sql, params)
    await db.query('reset role')
    await db.query('release savepoint consulta')
    return rows
  } catch (erro) {
    await db.query('rollback to savepoint consulta')
    throw erro
  }
}
