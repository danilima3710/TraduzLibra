---
last_mapped: 2026-12-11T18:10:00Z
total_files: 151
total_tokens: 244000
part_of: docs/codebase-map/CODEBASE_MAP.md
summary: Ponto de entrada do mapa por domínio — visão geral, estrutura, convenções, build/CSP/CI e qual arquivo ler para cada tarefa.
---

# Mapa por domínio — índice

Carregue **só** o arquivo do domínio da tarefa. Visão completa num arquivo só: [`../CODEBASE_MAP.md`](../CODEBASE_MAP.md).

| Domínio | Arquivo | Pastas |
|---|---|---|
| Avatar (português → Libras) | [web-avatar.md](web-avatar.md) | `web/src/avatar/` |
| Fala → texto | [web-fala.md](web-fala.md) | `web/src/speech/` |
| Mãos e pose (MediaPipe) | [web-maos.md](web-maos.md) | `web/src/hands/` |
| Reconhecimento de sinais | [web-reconhecimento.md](web-reconhecimento.md) | `web/src/recognition/`, `web/public/models/` |
| Gravação de sequências (fase 3) | [web-gravacao.md](web-gravacao.md) | `web/src/recording/`, `docs/gravacao/` |
| Telas, App e spikes | [web-ui.md](web-ui.md) | `web/src/ui/`, `App.tsx`, `main.tsx`, `web/spikes/` |
| Treino, avaliação e exportação | [ml.md](ml.md) | `ml/` |

## Visão geral

App web estático (GitHub Pages, `/TraduzLibra/`), sem backend ([ADR-0001](../../adr/0001-app-web-sem-backend-no-p0.md)). Monorepo `web/` (React 19 + TS + Vite) e `ml/` (Python 3.12 + uv + PyTorch CPU), ligados pelo contrato `model.onnx` + `model.json` ([ADR-0008](../../adr/0008-contrato-modelo-web.md)). A câmera nunca sai do aparelho ([ADR-0011](../../adr/0011-privacidade-no-aparelho.md)).

## Build, CSP e CI

- `web/vite.config.ts`: `base: '/TraduzLibra/'`; plugin `traduzlibra-csp` (`apply: 'build'`) injeta a `<meta>` CSP depois de `<meta charset>`; entradas `index.html` e `spikes/mediapipe.html`; Vitest com jsdom e `src/setupTests.ts`.
- `web/csp.ts`: `CSP_DIRECTIVES`, `buildCsp()`, `injectCspMeta()` (lança erro se não houver `<meta charset>`). Domínios: `vlibras.gov.br`, `traducao2.vlibras.gov.br`, `cdn.jsdelivr.net`, `storage.googleapis.com`. `'wasm-unsafe-eval'` só para WebAssembly. Testado em `web/src/csp.test.ts`.
- `.github/workflows/web.yml`: `npm ci`, `lint`, `test`, `build`; na `main`, publica `web/dist` no Pages.
- `.github/workflows/ml.yml`: `uv sync --locked`, `ruff check`, `ruff format --check`, `pytest`. Também dispara quando `web/src/hands/assets.ts` muda.
- `.claude/launch.json`: `web` (dev, 5173) e `web-preview` (preview do build, 4173).

## Convenções

- Interface + implementação real + Fake para cada integração externa; `main.tsx` injeta as reais no `App`.
- Carregamento sob demanda e `load()` idempotente com nova tentativa após erro.
- Redutores puros para estado; estados sempre com ícone e texto ([ADR-0012](../../adr/0012-interface-por-icones-e-estados.md)).
- Python é referência; TS copia normalização, decodificador e reamostragem, com testes de paridade.
- Português em comentários, identificadores de domínio, CLIs e mensagens. Cada arquivo abre com comentário de papel + ADR/issue.
- Decisões em `docs/adr/` (não se edita ADR aceito; cria-se outro que o substitui).

## Gotchas gerais

1. `npm run dev` não tem CSP; para testar rede, `npm run build && npm run preview`.
2. Versão do MediaPipe fixada em três lugares: `web/package.json`, `web/src/hands/assets.ts`, `ml/pyproject.toml`.
3. Mudou normalização/decodificador no Python → mude o TS e regenere a fixture com `ml export`.
4. Node ≥ 26 (`web/.nvmrc`); Python 3.12 exato (`ml/.python-version`).

## Navegação

| Para… | Leia |
|---|---|
| Uma decisão de arquitetura | `docs/adr/README.md` |
| Requisitos R1–R12 e fases | `PRD Tradutor de Libras.md` |
| Rodar localmente | `README.md`, `ml/README.md` |
