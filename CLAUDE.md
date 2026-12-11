# TraduzLibra

## Codebase Overview

App web (React + TypeScript em `web/`) para conversa entre Libras e português, com a metade de treino do reconhecimento de sinais em Python (`ml/`). Tudo roda no navegador, sem backend; decisões em `docs/adr/`.

O mapa do codebase (arquitetura, padrões, gotchas e guia de navegação) fica em `docs/codebase-map/`, em três formatos, cada um com um uso:

- [`CODEBASE_MAP.md`](docs/codebase-map/CODEBASE_MAP.md) — contexto geral do projeto em um único arquivo.
- [`por-dominio/`](docs/codebase-map/por-dominio/INDEX.md) — o mesmo conteúdo dividido por domínio, com mais detalhe. Comece pelo `INDEX.md` e carregue só o arquivo do domínio da tarefa — prefira este ao arquivo completo.
- [`codebase-map.html`](docs/codebase-map/codebase-map.html) — visão para humanos, no navegador (gerada a partir do `CODEBASE_MAP.md`; não editar à mão).

Para atualizar os três, use a skill `/atualizar-codebase-map`, não `/cartographer` diretamente.
