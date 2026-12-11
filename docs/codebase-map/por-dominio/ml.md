---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Metade Python — download da MINDS-Libras, extração de pontos, normalização, modelos, avaliação por pessoa não vista, fluidez, exportação e medição das gravações.
---

# ml/ — Treino, avaliação e exportação

Decisões: [ADR-0005](../../adr/0005-reconhecimento-por-pontos-do-corpo.md) a [ADR-0010](../../adr/0010-avaliacao-por-pessoa-nao-vista.md). Instruções: [`ml/README.md`](../../../ml/README.md).

Ambiente: Python 3.12, uv, `torch` só CPU (índice `pytorch-cpu`), `mediapipe==1.3.0` (igual ao app), ruff (linha 110). Dados em `ml/data/` (fora do git). CLIs: `uv run python -m traduzlibra_ml.<módulo> <subcomando>`.

| Módulo | Papel | Subcomandos |
|---|---|---|
| `minds.py` | MINDS-Libras: manifesto fixado (12 zips, 64,8 GB, CC BY 4.0), MD5, download com retomada, extração | `conferir`, `inventario [--remoto]`, `baixar [--pessoas]` |
| `landmarks.py` | Mãos + pose a 15 fps com os mesmos `.task` do app; pontos crus em `data/minds-libras/pontos/`; `Resampler` | `extrair [--limite]`, `qualidade` |
| `normalize.py` | `shoulder-center-width-v1` (referência do TS) | — |
| `dataset.py` | `Sample`, `load_samples` (normalizados, um por vídeo) | — |
| `evaluate.py` | `leave_one_signer_out(fit)`: 12 rodadas; `fit(treino, semente)` nunca vê a pessoa de teste | — |
| `baseline.py` | Resumo do trecho ativo + regressão logística (92,3%) | — |
| `temporal.py` | `SignNet` Conv1d + GRU (~1,4 M parâmetros), janelas com repouso, classe "nenhum sinal", aumento de dados, calibração do limiar (94,9%) | `avaliar`, `treinar` |
| `decoder.py` | Decodificador temporal (referência do TS) | — |
| `fluidez.py` | Atraso e sequências emendadas por tamanho de janela; levou à janela de 20 quadros | `treinar`, `medir` |
| `export.py` | `model.onnx` (com softmax) + `model.json` em `web/public/models/<versão>/` e a fixture de paridade | `--modelo --versao` |
| `gravacoes.py` | Lê arquivos `traduzlibra-gravacao` do app e mede o modelo publicado: sinais na ordem (meta ≥ 70%), sequência exata, palavra errada, atraso (meta < 1,5 s), fora do vocabulário | `medir`, `simular` |
| `assets.py` | Caminho e sha256 dos `.task` | — |
| `paths.py` | Caminhos de `ml/data` | — |
| `doctor.py` | Confere versões, baixa os `.task`, mede tempos | — |

Relatórios versionados em `ml/reports/`: `linha-de-base.md`, `modelo-temporal.md`, `fluidez.md`, `minds-libras-inventario.md`, `minds-libras-pontos.md`.

## Gotchas

- Mudou `normalize.py` ou `decoder.py` → atualize as cópias em `web/src/recognition/` e rode `export` para regenerar a fixture.
- Escolha de hiperparâmetros só dentro do `fit` (ADR-0010).
- `simular` usa pessoas do treino: serve para testar a rotina, não como medição.
- Windows: se `uv sync` falhar, crie o venv com o Python do uv (ver `ml/README.md`).

Testes: `ml/tests/test_*.py` (assets, evaluate, export, fluidez, gravacoes, landmarks, minds, normalize, temporal).
