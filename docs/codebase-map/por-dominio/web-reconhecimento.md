---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Libras → português no app — câmera, máquina de estados, normalização, contrato do modelo, ONNX, janelas e decodificador, com testes de paridade.
---

# web/src/recognition — Reconhecimento de sinais

Decisões: [ADR-0006](../../adr/0006-modelo-temporal-e-runtime-onnx.md) (ONNX Runtime Web), [ADR-0007](../../adr/0007-fluidez-janelas-e-rejeicao.md) (janelas, "nenhum sinal", rejeição), [ADR-0008](../../adr/0008-contrato-modelo-web.md) (contrato), [ADR-0012](../../adr/0012-interface-por-icones-e-estados.md) (estados).

| Arquivo | Papel |
|---|---|
| `recognitionMachine.ts` | Redutor puro. Status: `off`, `starting`, `no-hands`, `ready`, `recognizing`, `recognized`, `not-understood`, `error`. Eventos `camera/*`, `hands/*`, `sign/*`, `signs/remove`, `signs/clear`. Eventos `hands/*` e `sign/*` só valem com a câmera ao vivo |
| `useCamera.ts` | `getUserMedia({ video: { facingMode: 'user' } })`; erros mapeados para `not-allowed \| not-found \| unknown`; contador de pedidos descarta respostas atrasadas; desliga ao desmontar |
| `normalize.ts` | `shoulder-center-width-v1`: mãos atribuídas ao pulso da pose mais próximo (`assignHands`), pixels, centro no meio dos ombros, escala pela largura dos ombros. 150 números: 2×21×3 mãos + 7×3 pose (`[0, 11, 12, 13, 14, 15, 16]`) + 3 presenças. Cópia fiel de `ml/.../normalize.py` |
| `contract.ts` | `MODEL_VERSION = '2026.12.1'`; `parseModelContract` valida `schemaVersion`, normalização, `featureCount`, pontos e `labels[0] === noneLabel`; `labelToPortuguese` |
| `SignClassifier.ts` | Interface + `OnnxSignClassifier`: baixa `model.json` e `model.onnx` de `BASE_URL/models/<versão>/`, backend WASM, `numThreads = 1`, entrada `points [1, janela, 150]`, saída `probs` |
| `SignRecognizer.ts` | `Resampler` (15 fps, mesma regra do `landmarks.Resampler`), buffer de `windowFrames` (20), classifica a cada `strideFrames` (3); pula janela se a anterior ainda roda (`stats.skipped`); reinicia se a resolução mudar; traduz eventos do decodificador em `sign/*` |
| `decoder.ts` | `SignDecoder`: média das últimas `smoothingWindows`, líder, `threshold`, `minConsecutive`; emite `candidate`, `recognized`, `rejected`. Cópia fiel de `ml/.../decoder.py` |
| `useSignRecognition.ts` | Carrega o modelo quando a câmera liga; novo `SignRecognizer` por ativação; devolve `status`, `onFrame`, `inferenceMs` |
| `FakeSignClassifier.ts` | Classificador falso |
| `fixtures/parity-<versão>.json` | Gerado por `ml export`: quadros crus, 150 números esperados, probabilidades e eventos |

`web/public/models/2026.12.1/`: `model.onnx` + `model.json` (15 fps, janela 20, passo 3, 21 rótulos com `NENHUM` na posição 0, créditos da MINDS-Libras).

## Gotchas

- Mudou `normalize.py`/`decoder.py` no `ml/` → mude o TS e regenere a fixture; `parity.test.ts` falha se divergir.
- Trocar de modelo: nova pasta em `public/models/` + `MODEL_VERSION`. Um `model.json` incompatível lança `UnsupportedModelError` em vez de reconhecer errado.
- Sem threads no ONNX: o GitHub Pages não tem isolamento de origem.

Testes: `recognitionMachine.test.ts`, `normalize.test.ts`, `decoder.test.ts`, `contract.test.ts`, `SignRecognizer.test.ts`, `parity.test.ts`.
