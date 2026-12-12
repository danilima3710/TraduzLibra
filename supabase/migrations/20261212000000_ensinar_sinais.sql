-- Ensinar sinais (ADR-0015, #79): convites, pessoas, consentimento, palavras e gravações.
--
-- Regras do desenho:
-- - Toda tabela tem RLS, e as permissões padrão do Supabase são retiradas: só vale o que está
--   concedido aqui embaixo.
-- - Quem escreve dados sensíveis são funções com as checagens dentro (enviar, revisar, aceitar,
--   retirar). Não há permissão de insert ou update direto nessas tabelas.
-- - Os pontos ficam no banco, não no Storage: apagar uma gravação ou retirar o consentimento é
--   uma transação só, sem arquivo órfão.
-- - Funções "security definer" usam search_path vazio e nomes completos.

create schema privado;
revoke all on schema privado from public;

-- Tabelas -------------------------------------------------------------------------------------

create table public.convites (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  papel text not null check (papel in ('gravador', 'revisor', 'administrador')),
  criado_em timestamptz not null default now()
);

-- Começa em P101: os códigos P01 a P99 são das sessões presenciais (docs/gravacao/protocolo.md).
create sequence privado.codigo_pessoa start 101;

create function privado.novo_codigo() returns text
language sql volatile set search_path = ''
as $$ select 'P' || nextval('privado.codigo_pessoa')::text $$;

-- Sem nome nem e-mail: eles ficam só na conta (auth.users), que some na retirada.
create table public.pessoas (
  id uuid primary key default gen_random_uuid(),
  conta uuid unique references auth.users (id) on delete set null,
  codigo text not null unique default privado.novo_codigo(),
  papel text not null check (papel in ('gravador', 'revisor', 'administrador')),
  ativa boolean not null default true,
  criada_em timestamptz not null default now(),
  retirada_em timestamptz
);

create table public.versoes_termo (
  versao text primary key,
  vigente boolean not null default false
);
create unique index uma_versao_vigente on public.versoes_termo (vigente) where vigente;
-- Mudou o termo? Nova migração com a nova versão vigente; todos aceitam de novo.
insert into public.versoes_termo (versao, vigente) values ('ensinar-1', true);

-- Uma linha por aceite; vale a mais recente. Mudar as escolhas é aceitar de novo.
create table public.consentimentos (
  id bigint generated always as identity primary key,
  pessoa uuid not null references public.pessoas (id) on delete cascade,
  versao text not null references public.versoes_termo (versao),
  maior_de_idade boolean not null check (maior_de_idade),
  treinar boolean not null check (treinar),
  medir boolean not null,
  publicar boolean not null,
  aceito_em timestamptz not null default now(),
  retirado_em timestamptz
);
create index on public.consentimentos (pessoa, id desc);

create table public.palavras (
  id text primary key check (char_length(id) between 1 and 40 and id !~ '[a-z[:space:]]'),
  tipo text not null default 'nova' check (tipo in ('nova', 'atual', 'gesto', 'repouso')),
  pt text not null check (char_length(btrim(pt)) between 1 and 60),
  variante text not null default '' check (char_length(variante) <= 60),
  descricao text not null default '' check (char_length(descricao) <= 500),
  aberta boolean not null default false,
  criada_em timestamptz not null default now(),
  unique (tipo, pt, variante)
);

create table public.tomadas (
  id uuid primary key default gen_random_uuid(),
  pessoa uuid not null references public.pessoas (id) on delete cascade,
  palavra text not null references public.palavras (id),
  aparelho text not null check (aparelho in ('webcam', 'celular')),
  duracao_ms integer not null check (duracao_ms between 1 and 60000),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'recusada')),
  motivo text check (motivo in ('sinal diferente', 'outra variante', 'captura ruim', 'não deu para conferir')),
  revisada_por uuid references public.pessoas (id) on delete set null,
  revisada_em timestamptz,
  criada_em timestamptz not null default now(),
  check ((situacao = 'recusada') = (motivo is not null))
);
create index on public.tomadas (pessoa);
create index on public.tomadas (palavra, situacao);

-- Formato traduzlibra-gravacao v2 em gzip. Em tabela separada para listar sem carregar os pontos.
create table public.movimentos (
  tomada uuid primary key references public.tomadas (id) on delete cascade,
  dados bytea not null check (
    octet_length(dados) between 20 and 1048576 and substring(dados from 1 for 2) = '\x1f8b'::bytea
  )
);
alter table public.movimentos alter column dados set storage external;

-- Quem está pedindo -----------------------------------------------------------------------------

-- A pessoa desta conta, mesmo desativada: ela sempre pode ver e apagar o que é seu.
create function privado.eu() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.pessoas where conta = auth.uid() and retirada_em is null $$;

-- O papel desta conta; nulo sem convite, desativada ou retirada.
create function privado.papel() returns text
language sql stable security definer set search_path = ''
as $$ select papel from public.pessoas where conta = auth.uid() and retirada_em is null and ativa $$;

-- O último aceite da pessoa é da versão vigente e não foi retirado.
create function privado.tem_consentimento(p uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select c.retirado_em is null and v.vigente
    from public.consentimentos c join public.versoes_termo v using (versao)
    where c.pessoa = p order by c.id desc limit 1
  ), false)
$$;

-- Entrada -----------------------------------------------------------------------------------------

-- Gancho "before user created" do Supabase Auth: só cria conta com convite e pelo Google.
create function public.hook_so_convidados(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if event->'user'->'app_metadata'->>'provider' = 'google'
     and exists (select 1 from public.convites where email = lower(event->'user'->>'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Só pessoas convidadas podem entrar.'));
end $$;

-- O app chama ao entrar. Confere o convite de novo, para o acesso não depender só do gancho.
create function public.entrar() returns table (codigo text, papel text, aceitou_termo boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_papel text;
begin
  if privado.eu() is null then
    select c.papel into v_papel
    from auth.users u join public.convites c on c.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and u.raw_app_meta_data->>'provider' = 'google';
    if v_papel is null then
      raise exception 'sem convite' using errcode = '42501';
    end if;
    insert into public.pessoas (conta, papel) values (auth.uid(), v_papel) on conflict (conta) do nothing;
  end if;
  if privado.papel() is null then
    raise exception 'acesso desativado' using errcode = '42501';
  end if;
  return query select p.codigo, p.papel, privado.tem_consentimento(p.id)
    from public.pessoas p where p.id = privado.eu();
end $$;

-- Termo ------------------------------------------------------------------------------------------

create function public.aceitar_termo(
  versao text, maior_de_idade boolean, treinar boolean, medir boolean, publicar boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if privado.papel() is null then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if not exists (select 1 from public.versoes_termo v where v.versao = aceitar_termo.versao and v.vigente) then
    raise exception 'versão do termo não vigente' using errcode = '22023';
  end if;
  if maior_de_idade is not true or treinar is not true then
    raise exception 'faltam escolhas necessárias' using errcode = '22023';
  end if;
  insert into public.consentimentos (pessoa, versao, maior_de_idade, treinar, medir, publicar)
  values (privado.eu(), versao, true, true, coalesce(medir, false), coalesce(publicar, false));
end $$;

-- Apaga gravações, convite e conta. Ficam o código e as datas do aceite e da retirada.
create function public.retirar_consentimento() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_eu uuid := privado.eu();
begin
  if v_eu is null then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  delete from public.tomadas where pessoa = v_eu;
  update public.consentimentos set retirado_em = now() where pessoa = v_eu and retirado_em is null;
  update public.pessoas set retirada_em = now(), ativa = false where id = v_eu;
  delete from public.convites where email = (select lower(u.email) from auth.users u where u.id = auth.uid());
  delete from auth.users where id = auth.uid();
end $$;

-- Gravações --------------------------------------------------------------------------------------

create function public.enviar_tomada(
  palavra text, aparelho text, duracao_ms integer, dados_base64 text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_eu uuid := privado.eu();
  v_id uuid;
begin
  if privado.papel() is null then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if not privado.tem_consentimento(v_eu) then
    raise exception 'sem aceite do termo vigente' using errcode = '42501';
  end if;
  if not exists (select 1 from public.palavras p where p.id = enviar_tomada.palavra and p.aberta) then
    raise exception 'palavra fechada ou desconhecida' using errcode = '22023';
  end if;
  -- Trava por pessoa: sem ela, envios simultâneos passariam do limite.
  perform 1 from public.pessoas where id = v_eu for update;
  if (select count(*) from public.tomadas t where t.pessoa = v_eu) >= 1000 then
    raise exception 'limite de gravações atingido' using errcode = '54000';
  end if;
  insert into public.tomadas (pessoa, palavra, aparelho, duracao_ms)
  values (v_eu, enviar_tomada.palavra, enviar_tomada.aparelho, enviar_tomada.duracao_ms)
  returning id into v_id;
  insert into public.movimentos (tomada, dados) values (v_id, decode(dados_base64, 'base64'));
  return v_id;
end $$;

-- Os pontos de uma gravação, em base64. Sem "security definer": valem as regras de leitura.
create function public.baixar_tomada(id uuid) returns text
language sql stable set search_path = ''
as $$ select encode(m.dados, 'base64') from public.movimentos m where m.tomada = baixar_tomada.id $$;

create function public.revisar_tomada(id uuid, situacao text, motivo text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_dono uuid;
begin
  if privado.papel() is null or privado.papel() not in ('revisor', 'administrador') then
    raise exception 'só revisores' using errcode = '42501';
  end if;
  if situacao is null or situacao not in ('aprovada', 'recusada') then
    raise exception 'situação inválida' using errcode = '22023';
  end if;
  select t.pessoa into v_dono from public.tomadas t where t.id = revisar_tomada.id for update;
  if v_dono is null then
    raise exception 'gravação não encontrada' using errcode = 'P0002';
  end if;
  if v_dono = privado.eu() then
    raise exception 'ninguém revisa a própria gravação' using errcode = '42501';
  end if;
  update public.tomadas t
  set situacao = revisar_tomada.situacao, motivo = revisar_tomada.motivo,
      revisada_por = privado.eu(), revisada_em = now()
  where t.id = revisar_tomada.id;
end $$;

-- Administração ------------------------------------------------------------------------------------

-- Único lugar em que o e-mail aparece ligado ao código.
create function public.listar_pessoas() returns table (
  id uuid, codigo text, papel text, ativa boolean, email text, criada_em timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if privado.papel() is distinct from 'administrador' then
    raise exception 'só administradores' using errcode = '42501';
  end if;
  return query select p.id, p.codigo, p.papel, p.ativa, u.email::text, p.criada_em
    from public.pessoas p join auth.users u on u.id = p.conta order by p.criada_em;
end $$;

-- Exportação para o ml/ (#83): só a chave secreta lê. O que não está aqui deve sair da cópia local.
create view public.tomadas_para_treino with (security_invoker = true) as
select t.id, p.codigo, t.palavra, w.tipo, t.aparelho, t.duracao_ms, t.criada_em, c.medir, c.publicar, m.dados
from public.tomadas t
join public.pessoas p on p.id = t.pessoa and p.retirada_em is null
join public.palavras w on w.id = t.palavra
join public.movimentos m on m.tomada = t.id
join lateral (
  select * from public.consentimentos c where c.pessoa = p.id order by c.id desc limit 1
) c on c.retirado_em is null and c.treinar
where t.situacao = 'aprovada';

-- Permissões -----------------------------------------------------------------------------------------

alter table public.convites enable row level security;
alter table public.pessoas enable row level security;
alter table public.versoes_termo enable row level security;
alter table public.consentimentos enable row level security;
alter table public.palavras enable row level security;
alter table public.tomadas enable row level security;
alter table public.movimentos enable row level security;

-- O Supabase concede tudo a anon e authenticated por padrão; aqui começa do zero.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema privado from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

grant usage on schema privado to authenticated;
grant execute on function privado.eu(), privado.papel() to authenticated;

grant execute on function
  public.entrar(),
  public.aceitar_termo(text, boolean, boolean, boolean, boolean),
  public.retirar_consentimento(),
  public.enviar_tomada(text, text, integer, text),
  public.baixar_tomada(uuid),
  public.revisar_tomada(uuid, text, text),
  public.listar_pessoas()
to authenticated;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_so_convidados(jsonb) to supabase_auth_admin;

-- Convites: só administradores.
grant select, insert, update, delete on public.convites to authenticated;
create policy "administrador cuida dos convites" on public.convites for all to authenticated
  using ((select privado.papel()) = 'administrador')
  with check ((select privado.papel()) = 'administrador');

-- Pessoas: a coluna "conta" não é concedida a ninguém.
grant select (id, codigo, papel, ativa, criada_em, retirada_em) on public.pessoas to authenticated;
grant update (papel, ativa) on public.pessoas to authenticated;
create policy "ver a si ou, quem revisa, os códigos" on public.pessoas for select to authenticated
  using (id = (select privado.eu()) or (select privado.papel()) in ('revisor', 'administrador'));
-- Ninguém muda o próprio papel: evita ficar sem administrador por engano.
create policy "administrador muda papel e acesso dos outros" on public.pessoas for update to authenticated
  using ((select privado.papel()) = 'administrador' and id <> (select privado.eu()) and retirada_em is null)
  with check ((select privado.papel()) = 'administrador' and id <> (select privado.eu()));

grant select on public.versoes_termo to authenticated;
create policy "todos que entraram leem as versões" on public.versoes_termo for select to authenticated
  using (true);

grant select on public.consentimentos to authenticated;
create policy "ver os próprios aceites; administrador, todos" on public.consentimentos for select to authenticated
  using (pessoa = (select privado.eu()) or (select privado.papel()) = 'administrador');

grant select, insert, update, delete on public.palavras to authenticated;
create policy "quem tem papel lê as palavras" on public.palavras for select to authenticated
  using ((select privado.papel()) is not null);
create policy "administrador cria palavras" on public.palavras for insert to authenticated
  with check ((select privado.papel()) = 'administrador');
create policy "administrador muda palavras" on public.palavras for update to authenticated
  using ((select privado.papel()) = 'administrador') with check ((select privado.papel()) = 'administrador');
create policy "administrador apaga palavras sem gravação" on public.palavras for delete to authenticated
  using ((select privado.papel()) = 'administrador');

grant select (id, pessoa, palavra, aparelho, duracao_ms, situacao, motivo, revisada_em, criada_em)
  on public.tomadas to authenticated;
grant delete on public.tomadas to authenticated;
create policy "ver as próprias gravações; quem revisa, todas" on public.tomadas for select to authenticated
  using (pessoa = (select privado.eu()) or (select privado.papel()) in ('revisor', 'administrador'));
create policy "apagar as próprias gravações" on public.tomadas for delete to authenticated
  using (pessoa = (select privado.eu()));

grant select on public.movimentos to authenticated;
create policy "ver os pontos de quem pode ver a gravação" on public.movimentos for select to authenticated
  using (exists (select 1 from public.tomadas t where t.id = tomada));

-- Exportação com a chave secreta (ignora RLS, mas precisa das permissões).
grant usage on schema public to service_role;
grant select on all tables in schema public to service_role;

-- Palavras iniciais ---------------------------------------------------------------------------------

-- Os 20 sinais do modelo atual: todo gravador repete alguns (protocolo-palavras-novas.md).
insert into public.palavras (id, tipo, pt, aberta) values
  ('ACONTECER', 'atual', 'acontecer', true), ('ALUNO', 'atual', 'aluno', true),
  ('AMARELO', 'atual', 'amarelo', true), ('AMÉRICA', 'atual', 'América', true),
  ('APROVEITAR', 'atual', 'aproveitar', true), ('BALA', 'atual', 'bala', true),
  ('BANCO', 'atual', 'banco', true), ('BANHEIRO', 'atual', 'banheiro', true),
  ('BARULHO', 'atual', 'barulho', true), ('CINCO', 'atual', 'cinco', true),
  ('CONHECER', 'atual', 'conhecer', true), ('ESPELHO', 'atual', 'espelho', true),
  ('ESQUINA', 'atual', 'esquina', true), ('FILHO', 'atual', 'filho', true),
  ('MAÇÃ', 'atual', 'maçã', true), ('MEDO', 'atual', 'medo', true),
  ('RUIM', 'atual', 'ruim', true), ('SAPO', 'atual', 'sapo', true),
  ('VACINA', 'atual', 'vacina', true), ('VONTADE', 'atual', 'vontade', true);

insert into public.palavras (id, tipo, pt, descricao, aberta) values
  ('GESTO_ROSTO', 'gesto', 'coçar o rosto', 'Coce o rosto e ajeite o cabelo, sem fazer sinais.', true),
  ('GESTO_ACENO', 'gesto', 'acenar', 'Acene para alguém e depois cruze os braços.', true),
  ('GESTO_CELULAR', 'gesto', 'pegar o celular', 'Pegue o celular, olhe a tela e guarde.', true),
  ('GESTO_FALA', 'gesto', 'gesticular falando', 'Gesticule como se explicasse algo falando, sem sinais de Libras.', true),
  ('GESTO_ROUPA', 'gesto', 'ajeitar a roupa', 'Ajeite a roupa e apoie o queixo na mão.', true),
  ('REPOUSO', 'repouso', 'mãos paradas', 'Fique com as mãos paradas, em repouso, por uns 10 segundos.', true);
