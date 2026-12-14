import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { after, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { como, db, isolado } from './banco.js'

after(() => db.close())

const NEGADO = { code: '42501' }
const PONTOS = gzipSync('{"format":"traduzlibra-gravacao","version":2}').toString('base64')

async function novaConta(email, { provider = 'google', confirmado = true } = {}) {
  const conta = randomUUID()
  await db.query(
    `insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data)
     values ($1, $2, case when $3::boolean then now() end, $4::jsonb)`,
    [conta, email, confirmado, JSON.stringify({ provider, providers: [provider] })],
  )
  return { conta }
}

const convidar = (email, papel) =>
  db.query('insert into public.convites (email, papel) values ($1, $2)', [email, papel])

const aceitar = (quem, versao = 'ensinar-1', maior = true, treinar = true) =>
  como(quem, 'select public.aceitar_termo($1, $2, $3, false, false)', [versao, maior, treinar])

/** Alguém convidado, com conta e, se pedido, com o termo aceito. */
async function pessoa(papel, { termo = true } = {}) {
  const email = `${papel}-${randomUUID()}@exemplo.test`
  await convidar(email, papel)
  const quem = await novaConta(email)
  const [{ codigo }] = await como(quem, 'select * from public.entrar()')
  if (termo) await aceitar(quem)
  const [{ id }] = (await db.query('select id from public.pessoas where conta = $1', [quem.conta])).rows
  return { ...quem, id, codigo, email }
}

const enviar = async (quem, palavra = 'ALUNO', dados = PONTOS) =>
  (await como(quem, `select public.enviar_tomada($1, 'webcam', 3000, $2) as id`, [palavra, dados]))[0].id

const revisar = (quem, id, situacao, motivo = null) =>
  como(quem, 'select public.revisar_tomada($1, $2, $3)', [id, situacao, motivo])

const TABELAS = [
  'convites', 'pessoas', 'versoes_termo', 'consentimentos', 'palavras', 'tomadas', 'movimentos', 'tomadas_para_treino',
]

// Entrada

test('toda tabela pública tem RLS', isolado(async () => {
  const { rows } = await db.query(
    `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
  )
  assert.deepEqual(rows, [])
}))

test('sem login, nada é lido nem chamado', isolado(async () => {
  for (const t of TABELAS) await assert.rejects(como({ role: 'anon' }, `select 1 from public.${t}`), NEGADO, t)
  const { rows } = await db.query(
    `select p.proname from pg_proc p where p.pronamespace in ('public'::regnamespace, 'privado'::regnamespace)
     and has_function_privilege('anon', p.oid, 'execute')`,
  )
  assert.deepEqual(rows, [])
}))

test('conta sem convite não entra e não vê nada', isolado(async () => {
  const dono = await pessoa('gravador')
  await enviar(dono)
  const intruso = await novaConta('intruso@exemplo.test')
  await assert.rejects(como(intruso, 'select * from public.entrar()'), NEGADO)
  for (const t of ['palavras', 'tomadas', 'movimentos', 'consentimentos', 'convites']) {
    assert.deepEqual(await como(intruso, `select 1 from public.${t}`), [], t)
  }
  assert.deepEqual(await como(intruso, 'select id from public.pessoas'), [])
  await assert.rejects(enviar(intruso), NEGADO)
  await assert.rejects(aceitar(intruso), NEGADO)
}))

test('o convite só vale com e-mail confirmado e login do Google', isolado(async () => {
  await convidar('ana@exemplo.test', 'administrador')
  const semConfirmar = await novaConta('ana@exemplo.test', { confirmado: false })
  await assert.rejects(como(semConfirmar, 'select * from public.entrar()'), NEGADO)
  await db.query('delete from auth.users where id = $1', [semConfirmar.conta])
  const comSenha = await novaConta('ana@exemplo.test', { provider: 'email' })
  await assert.rejects(como(comSenha, 'select * from public.entrar()'), NEGADO)
}))

test('entrar cria a pessoa uma vez só, com o papel do convite', isolado(async () => {
  const p = await pessoa('revisor', { termo: false })
  const [de_novo] = await como(p, 'select * from public.entrar()')
  assert.deepEqual(de_novo, { codigo: p.codigo, papel: 'revisor', aceitou_termo: false })
  assert.match(p.codigo, /^P\d{3}$/)
  await aceitar(p)
  assert.equal((await como(p, 'select * from public.entrar()'))[0].aceitou_termo, true)
}))

test('o gancho de cadastro recusa quem não foi convidado', isolado(async () => {
  await convidar('bia@exemplo.test', 'gravador')
  const gancho = async (email, provider) =>
    (await db.query('select public.hook_so_convidados($1::jsonb) as r', [
      JSON.stringify({ user: { email, app_metadata: { provider } } }),
    ])).rows[0].r
  // O Supabase não deixa assumir o papel do serviço de login; basta ele poder executar a função.
  const { rows } = await db.query(
    `select has_function_privilege('supabase_auth_admin', 'public.hook_so_convidados(jsonb)', 'execute') as pode`,
  )
  assert.equal(rows[0].pode, true)
  assert.deepEqual(await gancho('Bia@exemplo.test', 'google'), {})
  assert.equal((await gancho('bia@exemplo.test', 'email')).error.http_code, 403)
  assert.equal((await gancho('outra@exemplo.test', 'google')).error.http_code, 403)
  const p = await pessoa('administrador')
  await assert.rejects(como(p, `select public.hook_so_convidados('{}')`), NEGADO)
}))

// Termo e envio

test('sem aceitar o termo vigente, o envio é recusado', isolado(async () => {
  const p = await pessoa('gravador', { termo: false })
  await assert.rejects(enviar(p), /sem aceite/)
  await assert.rejects(aceitar(p, 'ensinar-0'), /não vigente/)
  await assert.rejects(aceitar(p, 'ensinar-1', false, true), /escolhas/)
  await assert.rejects(aceitar(p, 'ensinar-1', true, false), /escolhas/)
  await assert.rejects(aceitar(p, 'ensinar-1', null, true), /escolhas/)
  await aceitar(p)
  await enviar(p)
}))

test('versão nova do termo exige novo aceite', isolado(async () => {
  const p = await pessoa('gravador')
  await db.query('update public.versoes_termo set vigente = false')
  await db.query(`insert into public.versoes_termo values ('ensinar-2', true)`)
  await assert.rejects(enviar(p), /sem aceite/)
  await aceitar(p, 'ensinar-2')
  await enviar(p)
}))

test('só aceita palavra aberta e arquivo gzip pequeno', isolado(async () => {
  const p = await pessoa('gravador')
  await db.query(`update public.palavras set aberta = false where id = 'MEDO'`)
  await assert.rejects(enviar(p, 'MEDO'), /fechada/)
  await assert.rejects(enviar(p, 'INVENTADA'), /fechada/)
  await assert.rejects(enviar(p, 'ALUNO', Buffer.from('x'.repeat(50)).toString('base64')), { code: '23514' })
  const grande = Buffer.concat([Buffer.from([0x1f, 0x8b]), Buffer.alloc(1_048_576)]).toString('base64')
  await assert.rejects(enviar(p, 'ALUNO', grande), { code: '23514' })
}))

test('há um limite de gravações por pessoa', isolado(async () => {
  const p = await pessoa('gravador')
  await db.query(
    `insert into public.tomadas (pessoa, palavra, aparelho, duracao_ms)
     select $1, 'ALUNO', 'webcam', 1 from generate_series(1, 1000)`, [p.id])
  await assert.rejects(enviar(p), /limite/)
}))

test('ninguém escreve direto nas tabelas protegidas', isolado(async () => {
  const p = await pessoa('administrador')
  const id = await enviar(p)
  for (const sql of [
    `insert into public.tomadas (pessoa, palavra, aparelho, duracao_ms) values ('${p.id}', 'ALUNO', 'webcam', 1)`,
    `update public.tomadas set situacao = 'aprovada' where id = '${id}'`,
    `update public.movimentos set dados = dados`,
    `delete from public.consentimentos`,
    `update public.consentimentos set publicar = true`,
    `insert into public.versoes_termo values ('falsa', false)`,
    `insert into public.pessoas (papel) values ('administrador')`,
    `update public.pessoas set conta = null`,
    `select conta from public.pessoas`,
    `select * from public.tomadas_para_treino`,
  ]) await assert.rejects(como(p, sql), NEGADO, sql)
}))

// Quem vê e apaga o quê

test('gravador só vê e apaga o que é seu', isolado(async () => {
  const [a, b] = [await pessoa('gravador'), await pessoa('gravador')]
  const [deA, deB] = [await enviar(a), await enviar(b)]
  assert.deepEqual(await como(a, 'select id from public.tomadas'), [{ id: deA }])
  assert.equal((await como(a, 'select 1 from public.movimentos')).length, 1)
  assert.equal((await como(a, 'select public.baixar_tomada($1) as d', [deB]))[0].d, null)
  assert.equal((await como(a, 'select public.baixar_tomada($1) as d', [deA]))[0].d.replace(/\n/g, ''), PONTOS)
  assert.deepEqual(await como(a, 'select codigo from public.pessoas'), [{ codigo: a.codigo }])
  assert.equal((await como(a, 'select 1 from public.consentimentos')).length, 1)
  await como(a, 'delete from public.tomadas')
  const { rows } = await db.query('select tomada from public.movimentos')
  assert.deepEqual(rows, [{ tomada: deB }])
}))

test('revisor vê gravações pelo código, sem e-mail nem aceites, e não apaga as dos outros', isolado(async () => {
  const [a, r] = [await pessoa('gravador'), await pessoa('revisor')]
  const id = await enviar(a)
  const [linha] = await como(r, 'select p.codigo from public.tomadas t join public.pessoas p on p.id = t.pessoa')
  assert.equal(linha.codigo, a.codigo)
  assert.ok((await como(r, 'select public.baixar_tomada($1) as d', [id]))[0].d)
  assert.equal((await como(r, 'select 1 from public.consentimentos where pessoa = $1', [a.id])).length, 0)
  assert.deepEqual(await como(r, 'select * from public.convites'), [])
  await assert.rejects(como(r, 'select * from public.listar_pessoas()'), NEGADO)
  assert.deepEqual(await como(r, 'delete from public.tomadas returning id'), [])
}))

// Revisão

test('as consultas da tela de ensinar funcionam para cada papel e para quem foi desativado', isolado(async () => {
  // As mesmas colunas e filtros de web/src/teaching/SupabaseTeachingApi.ts.
  const suas = (quem) =>
    como(
      quem,
      `select id, palavra, situacao, motivo, duracao_ms, criada_em from public.tomadas
       where pessoa = $1 order by criada_em desc`,
      [quem.id],
    )
  for (const papel of ['gravador', 'revisor', 'administrador']) {
    const p = await pessoa(papel)
    await enviar(p)
    await enviar(p)
    assert.deepEqual(await como(p, 'select id from public.pessoas where codigo = $1', [p.codigo]), [{ id: p.id }])
    const palavras = await como(p, 'select id, tipo, pt, variante, descricao, aberta from public.palavras order by id')
    assert.ok(palavras.length >= 26)
    const escolhas = await como(
      p,
      `select maior_de_idade, treinar, medir, publicar from public.consentimentos
       where pessoa = $1 order by id desc limit 1`,
      [p.id],
    )
    assert.deepEqual(escolhas, [{ maior_de_idade: true, treinar: true, medir: false, publicar: false }])
    assert.equal((await suas(p)).length, 2)

    await db.query('update public.pessoas set ativa = false where id = $1', [p.id])
    assert.deepEqual(await como(p, 'select id from public.pessoas limit 2'), [{ id: p.id }])
    assert.deepEqual(await como(p, 'select id from public.palavras'), [])
    await como(p, 'delete from public.tomadas where pessoa = $1', [p.id])
    assert.deepEqual(await suas(p), [])
  }
}))

test('as consultas das telas de revisar e administrar funcionam para quem pode', isolado(async () => {
  // As mesmas colunas e filtros de web/src/teaching/SupabaseTeachingApi.ts.
  const [g, r, adm] = [await pessoa('gravador'), await pessoa('revisor'), await pessoa('administrador')]
  const [dela, minha] = [await enviar(g), await enviar(r)]
  const fila = (quem) =>
    como(
      quem,
      `select id, pessoa, palavra, aparelho, duracao_ms, criada_em from public.tomadas
       where situacao = 'pendente' and pessoa <> $1 order by criada_em, id`,
      [quem.id],
    )
  assert.deepEqual((await fila(r)).map((t) => t.id), [dela])
  assert.deepEqual((await fila(adm)).map((t) => t.id).sort(), [dela, minha].sort())
  assert.deepEqual(await fila(g), [])
  assert.deepEqual(await como(r, 'select id, codigo from public.pessoas where id = any($1)', [[g.id]]), [
    { id: g.id, codigo: g.codigo },
  ])
  await assert.rejects(como(r, 'select conta from public.pessoas'), NEGADO)
  assert.equal((await como(r, 'select palavra, pessoa, situacao from public.tomadas order by id')).length, 2)
  await revisar(r, dela, 'aprovada')
  assert.deepEqual(await fila(r), [])

  // Convites e palavras, como a tela de administrar.
  await como(adm, `insert into public.convites (email, papel) values ('nova@exemplo.test', 'revisor')`)
  await assert.rejects(como(adm, `insert into public.convites (email, papel) values ('nova@exemplo.test', 'gravador')`), {
    code: '23505',
  })
  await assert.rejects(como(adm, `insert into public.convites (email, papel) values ('sem-arroba', 'gravador')`), {
    code: '23514',
  })
  assert.ok((await como(adm, 'select email, papel, criado_em from public.convites')).length >= 1)
  assert.equal((await como(adm, `delete from public.convites where email = 'nova@exemplo.test' returning email`)).length, 1)
  assert.deepEqual(await como(adm, 'update public.pessoas set ativa = false where id = $1 returning id', [g.id]), [
    { id: g.id },
  ])
  await como(
    adm,
    `insert into public.palavras (id, tipo, pt, variante, descricao, aberta)
     values ('OI', 'nova', 'oi', '', '', true), ('OI_2', 'nova', 'oi', 'acenando', '', true)`,
  )
  await assert.rejects(
    como(adm, `insert into public.palavras (id, tipo, pt, variante) values ('OI_3', 'nova', 'oi', 'acenando')`),
    { code: '23505' },
  )
  await como(adm, `update public.palavras set variante = 'mão aberta', descricao = 'Ao lado da cabeça.' where id = 'OI'`)
  await assert.rejects(como(adm, `delete from public.palavras where id = 'ALUNO'`), { code: '23503' })
  assert.equal((await como(adm, `delete from public.palavras where id = 'OI_2' returning id`)).length, 1)
}))

test('gravador não revisa, e ninguém revisa a própria gravação', isolado(async () => {
  const [a, b] = [await pessoa('gravador'), await pessoa('gravador')]
  await assert.rejects(revisar(b, await enviar(a), 'aprovada'), NEGADO)
  for (const papel of ['revisor', 'administrador']) {
    const p = await pessoa(papel)
    await assert.rejects(revisar(p, await enviar(p), 'aprovada'), /própria/)
  }
}))

test('recusa exige motivo, e aprovação não leva motivo', isolado(async () => {
  const [a, r] = [await pessoa('gravador'), await pessoa('revisor')]
  const id = await enviar(a)
  await assert.rejects(revisar(r, id, 'recusada'), { code: '23514' })
  await assert.rejects(revisar(r, id, 'aprovada', 'captura ruim'), { code: '23514' })
  await assert.rejects(revisar(r, id, 'pendente'), /inválida/)
  await assert.rejects(revisar(r, randomUUID(), 'aprovada'), /não encontrada/)
  await revisar(r, id, 'recusada', 'captura ruim')
  assert.deepEqual(await como(a, 'select situacao, motivo from public.tomadas'), [
    { situacao: 'recusada', motivo: 'captura ruim' },
  ])
}))

// Administração

test('só o administrador convida, muda papéis e cria palavras', isolado(async () => {
  const adm = await pessoa('administrador')
  const nova = `insert into public.palavras (id, pt) values ('OI', 'oi') returning id`
  const convite = `insert into public.convites (email, papel) values ('novo@exemplo.test', 'gravador') returning email`
  for (const papel of ['gravador', 'revisor']) {
    const p = await pessoa(papel)
    await assert.rejects(como(p, nova), NEGADO)
    await assert.rejects(como(p, convite), NEGADO)
    assert.deepEqual(await como(p, `update public.pessoas set papel = 'administrador' returning id`), [])
    assert.deepEqual(await como(p, `update public.palavras set aberta = false returning id`), [])
    assert.deepEqual(await como(p, `delete from public.palavras returning id`), [])
    assert.equal((await como(adm, `update public.pessoas set papel = 'revisor' where id = $1 returning id`, [p.id])).length, 1)
  }
  assert.equal((await como(adm, nova)).length, 1)
  // Como a tela faz com a palavra digitada: cria já aberta, e reabre se já existir.
  await como(adm, `insert into public.palavras (id, tipo, pt, aberta) values ('BOM_DIA', 'nova', 'bom dia', true)`)
  await como(adm, `update public.palavras set aberta = true where id = 'OI'`)
  assert.equal((await como(adm, `select id from public.palavras where aberta and id in ('OI', 'BOM_DIA')`)).length, 2)
  assert.equal((await como(adm, convite)).length, 1)
  assert.deepEqual(await como(adm, `update public.pessoas set papel = 'gravador' where id = $1 returning id`, [adm.id]), [])
  assert.ok((await como(adm, 'select * from public.listar_pessoas()')).some((l) => l.email === adm.email))
}))

test('pessoa desativada perde o acesso, mas ainda vê, apaga e retira o que é seu', isolado(async () => {
  const [adm, p] = [await pessoa('administrador'), await pessoa('revisor')]
  const outra = await pessoa('gravador')
  const [minha, dela] = [await enviar(p), await enviar(outra)]
  await como(adm, 'update public.pessoas set ativa = false where id = $1', [p.id])
  await assert.rejects(como(p, 'select * from public.entrar()'), /desativado/)
  await assert.rejects(enviar(p), NEGADO)
  await assert.rejects(revisar(p, dela, 'aprovada'), NEGADO)
  assert.deepEqual(await como(p, 'select id from public.tomadas'), [{ id: minha }])
  await como(p, 'select public.retirar_consentimento()')
}))

// Retirada e exportação

test('retirar apaga gravações, convite e conta, e deixa o código com as datas', isolado(async () => {
  const [p, outra] = [await pessoa('gravador'), await pessoa('gravador')]
  await enviar(p)
  const ficou = await enviar(outra)
  await como(p, 'select public.retirar_consentimento()')
  const um = async (sql, params) => (await db.query(sql, params)).rows
  assert.deepEqual(await um('select id from public.tomadas'), [{ id: ficou }])
  assert.deepEqual(await um('select tomada as id from public.movimentos'), [{ id: ficou }])
  assert.deepEqual(await um('select 1 from auth.users where id = $1', [p.conta]), [])
  assert.deepEqual(await um('select 1 from public.convites where email = $1', [p.email]), [])
  const [resto] = await um(
    `select p.codigo, p.conta, p.retirada_em is not null as saiu, c.aceito_em is not null as aceite,
       c.retirado_em is not null as retirada
     from public.pessoas p join public.consentimentos c on c.pessoa = p.id where p.id = $1`, [p.id])
  assert.deepEqual(resto, { codigo: p.codigo, conta: null, saiu: true, aceite: true, retirada: true })
  // O token antigo ainda vale por um tempo, mas não abre mais nada.
  await assert.rejects(enviar(p), NEGADO)
  await assert.rejects(como(p, 'select * from public.entrar()'), NEGADO)
}))

test('a exportação traz só aprovadas com consentimento, pelo código', isolado(async () => {
  const [a, b, r] = [await pessoa('gravador'), await pessoa('gravador'), await pessoa('revisor')]
  const [aprovada, recusada, deB] = [await enviar(a), await enviar(a), await enviar(b)]
  await enviar(a)
  await revisar(r, aprovada, 'aprovada')
  await revisar(r, recusada, 'recusada', 'sinal diferente')
  await revisar(r, deB, 'aprovada')
  await como(b, 'select public.retirar_consentimento()')
  const linhas = await como({ role: 'service_role' }, 'select id, codigo, medir from public.tomadas_para_treino')
  assert.deepEqual(linhas, [{ id: aprovada, codigo: a.codigo, medir: false }])
}))

test('os sinais atuais são os do modelo publicado', isolado(async () => {
  const modelos = new URL('../../web/public/models/', import.meta.url)
  const versao = readdirSync(modelos).sort().at(-1)
  const { labelsPt } = JSON.parse(readFileSync(new URL(`${versao}/model.json`, modelos), 'utf8'))
  const { rows } = await db.query(`select id, pt from public.palavras where tipo = 'atual'`)
  const { NENHUM: _, ...sinais } = labelsPt
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.pt])), sinais)
}))
