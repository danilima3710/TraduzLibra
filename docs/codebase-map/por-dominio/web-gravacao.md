---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Modo de gravação da fase 3 (#51) — roteiro por semente, formato traduzlibra-gravacao v1 e saída só por download.
---

# web/src/recording — Gravação de sequências

Contexto: fase 3 (sequências sem pausa). Protocolo em [`docs/gravacao/protocolo.md`](../../gravacao/protocolo.md) e termo em [`docs/gravacao/termo-de-consentimento.md`](../../gravacao/termo-de-consentimento.md). A tela é `ui/RecordingPanel.tsx`, em `#gravar` (fora da navegação).

| Arquivo | Papel |
|---|---|
| `script.ts` | `SIGNS` (os 20 sinais, id = rótulo do `model.json`), `BLOCKS` e `makeScript(seed)`: sequências de 3 a 5 sinais com e sem pausa, gestos fora do vocabulário e repouso |
| `Recorder.ts` | Formato `traduzlibra-gravacao` v1: `person`, `device` (`webcam \| celular`), `consent` (`measure`, `train`, `publish`), `seed`, `createdAt`, `appVersion` e `takes[]` (item, bloco, sinais, `status` `ok \| descartada`, começo/fim, quadros `t/w/h/hands/handedness/pose`, 4 casas) |
| `download.ts` | `saveWithDownload`: único jeito de a gravação sair do aparelho |

## Fluxo

Termo de consentimento → câmera liga → para cada item do roteiro, uma ou mais tomadas → `Recorder` recebe os quadros de `useHandTracking.onFrame` → download do JSON → copiar para `ml/data/gravacoes/` → `uv run python -m traduzlibra_ml.gravacoes medir` (ver [ml.md](ml.md)).

## Gotchas

- Nunca grava imagem, só pontos ([ADR-0011](../../adr/0011-privacidade-no-aparelho.md)).
- O formato é lido por `ml/src/traduzlibra_ml/gravacoes.py`; mudar campos exige subir a versão e atualizar o leitor.

Testes: `Recorder.test.ts`, `script.test.ts`, `ui/RecordingPanel.test.tsx`.
