# Treino com sinais emendados (#53)

Gerado em 2026-12-11 com:

```bash
uv run python -m traduzlibra_ml.fluidez treinar --janelas 20 --variante emendas   # ~45 min
uv run python -m traduzlibra_ml.fluidez medir --janelas 20 --variante emendas --json data/fluidez/resultados-emendas.json
```

A comparação é com os modelos de janela 20 da medição de fluidez (#44, [`fluidez.md`](fluidez.md)): mesma receita e mesmas sequências montadas, com avaliação por pessoa não vista (12 rodadas).

## O que muda no treino

A MINDS-Libras só tem sinais isolados: o modelo nunca vê a passagem de um sinal para o outro sem baixar as mãos. Com `TrainConfig.seam_windows = 3`, cada vídeo de treino ganha, a cada época, 3 janelas tiradas de uma **emenda sintética**:
- **Montagem:** outro sinal da mesma pessoa é sorteado. Corta-se até 25% do fim do primeiro e do começo do segundo, e os dois são ligados por 0 a 4 quadros em linha reta.
- **Janelas:** sorteadas perto da emenda.
- **Rótulo:** o sinal que cobre ≥ 60% da janela, se o outro cobrir ≤ 15%. As janelas que ficam no meio-termo são descartadas.

## Resultado

Com o decodificador do app (sem média, 2 janelas seguidas, limiar 0,85):

| | Modelo atual (2026.12.1) | Com emendas |
| --- | --- | --- |
| Vídeos isolados: certo / errado / não entendi | 92,5% / 2,9% / 4,6% | 93,3% / 2,9% / 3,8% |
| Sinal emitido após o começo (mediana) | 1,07 s | 1,07 s |
| Sequências com pausa de 0,2 s | 79,0% | 78,3% |
| **Sequências sem baixar as mãos** | **72,3%** | **73,1%** |
| Sequências sem baixar as mãos com palavra errada | 10,2% | 11,2% |

Em decodificadores mais exigentes, a diferença é maior:

| Decodificador | Sem baixar as mãos: atual → emendas | Palavra errada (isolados): atual → emendas |
| --- | --- | --- |
| 2 seguidas, limiar 0,9 | 67,1% → 71,2% | 2,2% → 2,0% |
| 3 seguidas, limiar 0,85 | 66,9% → 72,1% | 2,2% → 2,2% |

## Decisão

**O modelo do app não muda.** Na configuração do app, o ganho (0,8 ponto em 480 sequências) está dentro da variação esperada.

As emendas ajudam mais quando o decodificador é exigente. Com 3 janelas seguidas, elas mantêm as sequências emendadas no nível de hoje (72%) com menos palavra errada (2,2% contra 2,9%), mas o sinal sai cerca de 0,13 s mais tarde. Vale reavaliar essa troca com as gravações reais (#54), em que as emendas são de verdade e não montadas.

A opção fica no código, desligada por padrão (`seam_windows = 0`), com a variante `emendas` em `fluidez.py`.

## Limites

As sequências de teste também são montadas juntando vídeos isolados, com a mesma ideia de corte usada no treino. Uma transição real entre sinais é diferente, então só as gravações com pessoas fora da base dizem se as emendas sintéticas ajudam de verdade.
