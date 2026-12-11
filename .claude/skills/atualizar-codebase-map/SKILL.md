---
name: atualizar-codebase-map
description: Gera ou atualiza os três formatos do mapa do codebase do TraduzLibra de uma vez, todos em docs/codebase-map/ — CODEBASE_MAP.md (pelo Cartographer, se instalado, ou por varredura própria), os arquivos por domínio em por-dominio/ (consumidos pela IA via CLAUDE.md) e codebase-map.html (leitura humana), regenerado por um script determinístico. Use quando pedirem "gerar/atualizar o mapa do codebase", "mapa da arquitetura", "atualizar codebase map", "rodar o cartographer", "/cartographer", "sincronizar os mapas", "regenerar o codebase-map.html". Não use para responder dúvidas de arquitetura (leia docs/codebase-map/por-dominio/INDEX.md) nem para registrar uma decisão (isso é um ADR em docs/adr/).
---

# Atualizar Codebase Map

Este repositório mantém o mesmo mapa em três formatos, todos em `docs/codebase-map/`, cada um com um consumidor:

| Arquivo | Consumidor | Quem escreve |
|---|---|---|
| `docs/codebase-map/CODEBASE_MAP.md` | contexto geral; detecção de mudanças por `last_mapped` | Cartographer, ou esta skill (passo 2B) |
| `docs/codebase-map/por-dominio/**` (`INDEX.md` + um arquivo por domínio) | IA, sob demanda, via `CLAUDE.md` | esta skill (passo 4) |
| `docs/codebase-map/codebase-map.html` | humanos, no navegador | `scripts/build_html.py` (passo 6) |

## Pré-requisitos

| Requisito | Por quê | Como obter |
|---|---|---|
| `uv` (recomendado) **ou** Python 3.9+ com `pip install markdown` | Passo 6 roda `scripts/build_html.py` | já usado em `ml/` |
| Git | Passos 1 e 3 usam o histórico como backup e base do diff | — |
| Plugin **Cartographer** (opcional, `cartographer@cartographer-marketplace`) | Passo 2A | `/plugin marketplace add kingbootoshi/cartographer` e `/plugin install cartographer@cartographer-marketplace` |

Se a skill `cartographer:cartographer` aparecer na lista de skills da sessão, use o passo 2A. Se não, use o 2B (varredura própria) e diga ao usuário que o Cartographer não estava instalado.

## Passo 1 — Working tree limpo

```bash
git status --porcelain -- docs/codebase-map docs/CODEBASE_MAP.md CLAUDE.md
```

Se houver saída, **pare** e peça ao usuário para commitar ou descartar essas mudanças antes (o diff do passo 3 misturaria edições dele com as desta execução). `docs/CODEBASE_MAP.md` não deve existir; se existir, é sobra de uma execução interrompida do passo 2A — pergunte antes de mexer.

Na primeira execução (`docs/codebase-map/` ainda não existe), pule o passo 3 e escreva tudo do zero.

## Passo 2A — Com o Cartographer

O Cartographer procura o mapa em `docs/CODEBASE_MAP.md` (caminho fixo) e reescreve a seção "Codebase Overview" do `CLAUDE.md`.

1. `mv docs/codebase-map/CODEBASE_MAP.md docs/CODEBASE_MAP.md` (se existir; sem ele, o Cartographer mapeia do zero).
2. Invoque `cartographer:cartographer` (Skill tool) e deixe-o concluir.
3. **Sempre** devolva o arquivo, mesmo se falhar: `mv docs/CODEBASE_MAP.md docs/codebase-map/CODEBASE_MAP.md`.

Se ele disser que nada mudou desde `last_mapped`, confira se o HTML está em dia comparando conteúdo:

```bash
tmp=$(mktemp)
uv run .claude/skills/atualizar-codebase-map/scripts/build_html.py --output "$tmp"
diff -q --strip-trailing-cr "$tmp" docs/codebase-map/codebase-map.html && echo "HTML em dia" || echo "HTML desatualizado"
rm -f "$tmp"
```

Se estiver desatualizado, pule para o passo 6; senão, encerre. Ignore a mensagem "consider starring" do Cartographer.

## Passo 2B — Sem o Cartographer (varredura própria)

1. Liste o que mudou desde o `last_mapped` do `CODEBASE_MAP.md` (ou todos os arquivos, na primeira vez):
   ```bash
   git ls-files web ml docs .github
   git log --since="<last_mapped>" --name-only --pretty=format: -- web ml docs .github | sort -u
   ```
2. Leia os arquivos de código alterados (docstrings, interfaces exportadas, comentários de cabeçalho — quase todo arquivo deste repo abre com um comentário que diz o papel dele e o ADR). Não leia `package-lock.json`, `uv.lock`, `*.onnx`, imagens nem `fixtures/parity-*.json`.
3. Atualize `docs/codebase-map/CODEBASE_MAP.md` mantendo este formato (o `build_html.py` depende dele):
   - frontmatter com `last_mapped` (UTC ISO 8601), `total_files` (`git ls-files | wc -l`) e `total_tokens` (estimativa: caracteres dos arquivos de texto ÷ 4);
   - título `# Codebase Map — TraduzLibra`;
   - seções `##`: **System Overview** (com diagrama Mermaid), **Directory Structure**, **Module Guide** (um `###` por módulo — vira um bloco recolhível no HTML), **Data Flow** (diagramas Mermaid), **Conventions**, **Gotchas**, **Navigation Guide**.
4. Não invente: todo fato precisa vir do código, de um README ou de um ADR. Cite o ADR quando o código citar.

## Passo 3 — Descobrir o que mudou

```bash
git diff --word-diff=plain -- docs/codebase-map/CODEBASE_MAP.md
```

Liste as seções (`##`/`###`) com mudança. Ignore mudanças só em `last_mapped`/`total_*`.

## Passo 4 — Propagar para os arquivos por domínio

| Seção do `CODEBASE_MAP.md` / caminho alterado | Arquivo em `docs/codebase-map/por-dominio/` |
|---|---|
| System Overview, Directory Structure, Conventions, Gotchas gerais, Navigation Guide, CI/deploy, `web/csp.ts`, `web/vite.config.ts` | `INDEX.md` |
| `web/src/avatar/**` | `web-avatar.md` |
| `web/src/speech/**` | `web-fala.md` |
| `web/src/hands/**` | `web-maos.md` |
| `web/src/recognition/**`, `web/public/models/**`, Data Flow › Reconhecimento | `web-reconhecimento.md` |
| `web/src/recording/**`, `docs/gravacao/**`, Data Flow › Gravação | `web-gravacao.md` |
| `web/src/ui/**`, `web/src/App.tsx`, `main.tsx`, `useHashView.ts`, `index.css`, `web/spikes/**` | `web-ui.md` |
| `ml/**`, Data Flow › Treino → app | `ml.md` |
| Gotcha específico de um módulo | arquivo daquele módulo |

Regras de edição:

- **Edite só o fato que mudou**, com `Edit`. Os arquivos por domínio têm mais detalhe que o `CODEBASE_MAP.md` — nunca substitua uma seção inteira pelo texto do monolito.
- Só crie arquivo por domínio novo quando surgir uma pasta de módulo nova (ex.: um `backend/` no P1); registre-o na tabela acima e no `INDEX.md`.
- Mantenha o frontmatter (`last_mapped`, `part_of`, `summary`) de cada arquivo; atualize `summary` se o escopo mudou.

## Passo 5 — Sincronizar metadados e o CLAUDE.md

1. Copie `last_mapped` (e `total_files`/`total_tokens`) do `CODEBASE_MAP.md` para o frontmatter de `por-dominio/INDEX.md` e de cada arquivo por domínio editado.
2. Garanta que o `CLAUDE.md` da raiz tenha uma seção "Codebase Overview" terminando exatamente com o bloco abaixo (o Cartographer, se usado, reescreve essa seção apontando só para `docs/CODEBASE_MAP.md`). Se o `CLAUDE.md` não existir, crie-o só com essa seção. Não toque em outras seções.

   ```markdown
   O mapa do codebase (arquitetura, padrões, gotchas e guia de navegação) fica em `docs/codebase-map/`, em três formatos, cada um com um uso:

   - [`CODEBASE_MAP.md`](docs/codebase-map/CODEBASE_MAP.md) — contexto geral do projeto em um único arquivo.
   - [`por-dominio/`](docs/codebase-map/por-dominio/INDEX.md) — o mesmo conteúdo dividido por domínio, com mais detalhe. Comece pelo `INDEX.md` e carregue só o arquivo do domínio da tarefa — prefira este ao arquivo completo.
   - [`codebase-map.html`](docs/codebase-map/codebase-map.html) — visão para humanos, no navegador (gerada a partir do `CODEBASE_MAP.md`; não editar à mão).

   Para atualizar os três, use a skill `/atualizar-codebase-map`, não `/cartographer` diretamente.
   ```

## Passo 6 — Regenerar o HTML

A partir da raiz do repositório:

```bash
uv run .claude/skills/atualizar-codebase-map/scripts/build_html.py
```

Sem `uv`: `pip install markdown` e `python .claude/skills/atualizar-codebase-map/scripts/build_html.py`.

O script é determinístico: lê `docs/codebase-map/CODEBASE_MAP.md` e injeta em `assets/template.html` (tema claro/escuro, sumário lateral dos `##`/`###`, itens do Module Guide recolhíveis, zoom nos diagramas Mermaid). **Não edite o HTML à mão.** Para mudar o visual, edite `assets/template.html`.

O HTML carrega o Mermaid do jsDelivr; é um arquivo de documentação, fora do site publicado e da CSP de `web/csp.ts`.

## Passo 7 — Verificar e relatar

1. O número de blocos Mermaid bate:
   ```bash
   grep -c '```mermaid' docs/codebase-map/CODEBASE_MAP.md; grep -c '<pre class="mermaid">' docs/codebase-map/codebase-map.html
   ```
2. Todo link relativo em `docs/codebase-map/**/*.md` aponta para um arquivo existente, e `docs/CODEBASE_MAP.md` não ficou para trás.
3. Relate em pt-BR: seções alteradas, arquivos por domínio editados (uma linha cada), se o `CLAUDE.md` foi criado ou restaurado e se o Cartographer foi usado. Lembre que tudo fica só no working tree para revisão com `git diff`. Não faça commit.
