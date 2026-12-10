# ml/ — treino e avaliação do reconhecimento de sinais

Metade Python do TraduzLibra (fase 2, épico [#11](https://github.com/danilima3710/TraduzLibra/issues/11)). Ela transforma vídeos de Libras em pontos das mãos e do corpo, treina o modelo, avalia com pessoas não vistas e exporta o modelo para o app.

| Pasta | Conteúdo | No git? |
| --- | --- | --- |
| `src/traduzlibra_ml/` | Código | Sim |
| `tests/` | Testes (pytest) | Sim |
| `configs/` | Hiperparâmetros por experimento | Sim |
| `reports/` | Relatórios de avaliação por versão do modelo ([ADR-0010](../docs/adr/0010-avaliacao-por-pessoa-nao-vista.md)) | Sim |
| `data/` | Vídeos, pontos extraídos e modelos do MediaPipe | **Não** ([ADR-0009](../docs/adr/0009-dados-e-licencas.md)) |

## Ambiente

Gerenciado com [uv](https://docs.astral.sh/uv/). O Python é fixado em 3.12 e as versões das bibliotecas estão travadas no `uv.lock`.

```bash
cd ml
uv sync                                  # cria .venv com as versões travadas
uv run python -m traduzlibra_ml.doctor   # confere o ambiente e mede o desempenho
uv run pytest                            # testes
uv run ruff check . && uv run ruff format --check .
```

O `doctor` baixa uma vez os modelos do MediaPipe para `data/mediapipe/`. São os mesmos arquivos `.task` que o app usa: o [ADR-0005](../docs/adr/0005-reconhecimento-por-pontos-do-corpo.md) exige que treino e app vejam pontos equivalentes, e `tests/test_assets.py` confere a versão e os endereços contra `web/src/hands/assets.ts`.

**Não precisa de GPU.** O modelo previsto tem cerca de 1,4 M parâmetros e treina na CPU.

### Windows: Python do uv

Se `uv sync` falhar com "Missing expected target directory for Python minor version link", aponte para o Python instalado pelo uv:

```powershell
uv venv --python "$env:APPDATA\uv\python\cpython-3.12.16-windows-x86_64-none\python.exe"
uv sync
```

## Medições do ambiente de desenvolvimento

PC Windows, 6 núcleos, só CPU (`doctor`, 2026-12-09):

| Etapa | Tempo | Estimativa para a MINDS-Libras (~1.155 vídeos) |
| --- | --- | --- |
| Mãos + pose por quadro | 23,6 ms | Extrair tudo a 15 quadros/s: ~20 min |
| Treino do modelo de 1,38 M parâmetros | 115 ms por lote de 64 janelas | Dá para fazer as 12 rodadas de avaliação em poucas horas na CPU |
