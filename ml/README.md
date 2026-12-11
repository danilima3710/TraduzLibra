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

## Dados: MINDS-Libras

Única base de treino ([ADR-0009](../docs/adr/0009-dados-e-licencas.md)): CC BY 4.0, licença e crédito em [`data/LICENSES.md`](data/LICENSES.md). São 1.158 vídeos de 12 pessoas e 20 sinais, em 12 zips com **64,8 GB** no total. Inventário em [`reports/minds-libras-inventario.md`](reports/minds-libras-inventario.md).

```bash
uv run python -m traduzlibra_ml.minds conferir              # licença, tamanhos e MD5 iguais aos do Zenodo?
uv run python -m traduzlibra_ml.minds inventario --remoto   # lê só o índice dos zips (poucos KB)
uv run python -m traduzlibra_ml.minds baixar --pessoas 7    # uma pessoa (2,5 GB), para testar
uv run python -m traduzlibra_ml.minds baixar                # todas (64,8 GB)
uv run python -m traduzlibra_ml.minds inventario            # conta os vídeos baixados
```

**Pelo navegador:** o Zenodo limita a velocidade (cerca de 1,7 MB/s, ~11 h para tudo), então pode ser mais prático baixar os zips pela [página do registro](https://zenodo.org/records/2667329). Salve em `ml/data/minds-libras/zips/` com o nome original (`Sinalizador01.zip`…) e rode `baixar`: ele não baixa de novo, só confere o MD5 de cada zip, extrai e apaga o zip.

O `baixar` retoma downloads interrompidos (arquivo `.part`), confere o MD5 de cada zip, extrai só os vídeos para `data/minds-libras/videos/` e apaga o zip (use `--manter-zip` para guardar). Espaço necessário: cerca de 65 GB para os vídeos, mais o maior zip (8,4 GB) durante a extração.

## Pontos do corpo

A extração roda mãos + pose (os mesmos `.task` do app) em cada vídeo, a 15 quadros/s, e grava só os pontos crus em `data/minds-libras/pontos/` (59 MB). A normalização `shoulder-center-width-v1` ([`normalize.py`](src/traduzlibra_ml/normalize.py), definida no [ADR-0008](../docs/adr/0008-contrato-modelo-web.md)) é aplicada na hora de treinar, para que uma versão nova dela não exija extrair tudo de novo.

```bash
uv run python -m traduzlibra_ml.landmarks extrair --limite 5   # teste rápido
uv run python -m traduzlibra_ml.landmarks extrair              # todos (~35 min com 5 processos; retoma)
uv run python -m traduzlibra_ml.landmarks qualidade            # quadros sem mão, por pessoa e por sinal
```

Qualidade e o que ela muda no modelo: [`reports/minds-libras-pontos.md`](reports/minds-libras-pontos.md).

## Avaliação

Toda avaliação deixa uma pessoa inteira de fora por rodada (12 rodadas, [ADR-0010](../docs/adr/0010-avaliacao-por-pessoa-nao-vista.md)), com hiperparâmetros escolhidos só com as pessoas de treino. A rotina (`evaluate.py`) recebe uma função `fit(treino, semente)` e serve para qualquer modelo.

```bash
uv run python -m traduzlibra_ml.baseline --saida reports/linha-de-base.md   # ~1 min
uv run python -m traduzlibra_ml.temporal avaliar --saida reports/modelo-temporal.md   # ~80 min; o relatório atual é da janela 30 com média 3
uv run python -m traduzlibra_ml.temporal treinar --epocas 30 --limiar 0.85 --saida data/modelos/2026.12.1.pt   # o do app
uv run python -m traduzlibra_ml.export --modelo data/modelos/2026.12.1.pt --versao 2026.12.1
uv run python -m traduzlibra_ml.fluidez treinar --janelas 20,24,30   # ~2 h, 36 modelos em data/fluidez/
uv run python -m traduzlibra_ml.fluidez medir --janelas 20,24,30 --saida reports/fluidez.md
```

| Modelo | Acerto com pessoa não vista | Pior pessoa | Relatório |
| --- | --- | --- | --- |
| Linha de base: resumo do vídeo + regressão logística | 92,3% (± 5,6 pp) | 81,1% | [`reports/linha-de-base.md`](reports/linha-de-base.md) |
| Modelo temporal: janelas de 2 s, Conv1d + GRU | 94,9% (± 5,6 pp) | 83,0% | [`reports/modelo-temporal.md`](reports/modelo-temporal.md) |

São vídeos de um sinal só, com começo e fim conhecidos: mais fácil que o fluxo contínuo do app. O modelo temporal também é medido como o app o usa, janela a janela com o decodificador: 89,8% certo, 3,7% palavra errada e 6,5% "não entendi".

Fluidez: janela de 1,33 s sem média emite o sinal ~0,5 s mais cedo e acerta 72% das sequências emendadas sem baixar as mãos, contra 55% com a janela de 2 s, com 2,9% de palavra errada. Detalhes em [`reports/fluidez.md`](reports/fluidez.md). **Por isso o modelo do app, desde a versão 2026.12.1 (#48), usa janela de 20 quadros (1,33 s) e decodificador sem média** (padrão de `temporal.py` e `decoder.py`; o relatório do modelo temporal usou `--janela 30` e média de 3 janelas).

Emendas sintéticas no treino (#53, `fluidez treinar --variante emendas`): +0,8 ponto nas sequências sem baixar as mãos na configuração do app, dentro da variação. O modelo do app não mudou. Detalhes em [`reports/emendas.md`](reports/emendas.md).

## Gravações próprias (fase 3)

O modo de gravação do app (`#gravar`, #51) baixa um `.json` por sessão, só com pontos do corpo. Guarde em `data/gravacoes/<código>/`, que fica fora do git, seguindo o [protocolo](../docs/gravacao/protocolo.md) e o [termo](../docs/gravacao/termo-de-consentimento.md).

```bash
uv run python -m traduzlibra_ml.gravacoes medir --saida reports/gravacoes.md     # modelo publicado no app
uv run python -m traduzlibra_ml.gravacoes simular --pessoa 5 --saida data/gravacoes/SIM05/sim.json   # só para testar
```

A medição roda o mesmo `model.onnx` e o mesmo `model.json` do app sobre cada tomada e mede:
- **sinais na ordem** (meta ≥ 70%);
- **sequência exata** e **palavras erradas**;
- **atraso** após o fim do sinal (meta < 1,5 s), achado pela altura do pulso;
- sinais emitidos sem querer nos trechos **fora do vocabulário** e de **repouso**.

A simulação junta vídeos da MINDS-Libras de uma pessoa que está no treino, então o número dela não vale como medição.

## Medições do ambiente de desenvolvimento

PC Windows, 6 núcleos, só CPU (`doctor`, 2026-12-09):

| Etapa | Tempo | Estimativa para a MINDS-Libras (1.158 vídeos) |
| --- | --- | --- |
| Mãos + pose por quadro | 23,6 ms (imagem sintética 640×480); 35 ms nos vídeos reais reduzidos para 640×360, com a decodificação | Extração da base inteira: cerca de 35 min com 5 processos (#27) |
| Treino do modelo de 1,38 M parâmetros | 115 ms por lote de 64 janelas | Dá para fazer as 12 rodadas de avaliação em poucas horas na CPU |
