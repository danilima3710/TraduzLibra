# supabase: banco da tela "Ensinar sinais"

Login por convite, termo, palavras e gravações ([ADR-0015](../docs/adr/0015-ensinar-sinais-no-app.md)). Guarda só os movimentos (pontos do corpo), nunca vídeo.

## O que tem aqui

- `migrations/`: tabelas, funções e regras de acesso. Uma migração já aplicada não se edita; crie outra.
- `tests/`: quem pode e quem **não** pode fazer cada coisa.
- `config.toml`: login só com Google e gancho que recusa quem não foi convidado.

| Função | Quem chama | O que faz |
| --- | --- | --- |
| `entrar()` | convidado | Cria a pessoa no primeiro acesso; devolve código, papel e se aceitou o termo |
| `aceitar_termo(...)` | convidado | Registra o aceite ou muda as escolhas |
| `enviar_tomada(...)` | quem aceitou o termo vigente | Grava uma tomada pendente |
| `baixar_tomada(id)` | dono ou revisor | Devolve os pontos em base64 |
| `revisar_tomada(...)` | revisor, menos nas próprias | Aprova ou recusa com motivo |
| `listar_pessoas()` | administrador | Código, papel e e-mail |
| `retirar_consentimento()` | a própria pessoa | Apaga gravações, convite e conta; ficam o código e as datas |

Para apagar uma gravação, abrir palavras ou convidar, o app usa as tabelas direto, e a RLS decide.

## Testar

Sem Docker, com o PGlite (Postgres em WebAssembly):

```powershell
npm ci
npm test
```

O CI roda os mesmos testes também no Postgres do Supabase. Para fazer isso aqui, com Docker: `npx supabase db start`, e `npm test` com `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.

## Publicar

1. Crie o projeto no [Supabase](https://supabase.com/dashboard): plano Free, região **South America (São Paulo)**. Guarde a senha do banco num gerenciador de senhas.
2. Aplique a migração, pelo SQL Editor do painel ou com `npx supabase link` e `npx supabase db push`.
3. Em **Authentication → Hooks**, ligue *Before User Created* com a função `public.hook_so_convidados`.
4. Em **Authentication → Sign In / Providers**, desligue *Email* e ligue *Google* (#80).
5. Convide o primeiro administrador no SQL Editor. O e-mail fica só no banco; não coloque no repositório:

   ```sql
   insert into public.convites (email, papel) values ('seu-email-do-google', 'administrador');
   ```

**Chaves:** só a chave *publishable* vai para o site. A chave *secret* ignora todas as regras: usa-se apenas na exportação (#83), no computador do administrador.

**Pausa e cópia:** o plano Free pausa depois de cerca de 7 dias com pouco uso e não faz backup. Religue pelo painel e exporte depois de cada rodada de gravação.

## Página de ensinar

`web/ensinar.html` (código em `web/src/teaching/`) usa este projeto. O build recebe dois valores públicos, das variáveis do repositório no GitHub:

| No build | Variável no GitHub | Valor |
|---|---|---|
| `VITE_SUPABASE_URL` | `SUPABASE_URL` | endereço do projeto |
| `VITE_SUPABASE_KEY` | `SUPABASE_PUBLISHABLE_KEY` | chave *publishable* (nunca a *secret*) |

Para usar na sua máquina, ponha os dois em `web/.env.local`, que não vai para o Git. Sem eles, a página abre e avisa que o login não está ligado.

### Convidar alguém

Pela própria página, em **Administrar → Convites**, com o e-mail da conta Google e o papel. Antes:

1. Preencha o responsável e o contato no termo (`docs/gravacao/termo-ensinar-sinais.md`, item 1). A página avisa enquanto faltar.
2. Enquanto o app do Google estiver em modo de teste, adicione o mesmo e-mail em **Google Cloud → projeto `traduzlibra` → Público-alvo → Usuários de teste**. Sem isso, o Google recusa o login antes de chegar ao Supabase.

O papel do convite vale na primeira entrada. Depois, mude o papel ou tire o acesso em **Administrar → Pessoas**.
