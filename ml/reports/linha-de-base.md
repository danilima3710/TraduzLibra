# Linha de base: sinais isolados com pessoa não vista

Gerado em 2026-12-10 com `uv run python -m traduzlibra_ml.baseline` (#28), com scikit-learn 1.9.1, NumPy 2.5.5, semente 0. Leva cerca de 1 min num PC de 6 núcleos.

## Como foi medido

- **Avaliação deixando uma pessoa de fora** ([ADR-0010](../../docs/adr/0010-avaliacao-por-pessoa-nao-vista.md)): 12 rodadas; em cada uma, o modelo treina com 11 pessoas e é testado nos vídeos da 12ª, que ele nunca viu. O acerto é a fração de vídeos da pessoa de teste com o sinal certo.
- **Hiperparâmetro só com as pessoas de treino:** dentro de cada rodada, o C da regressão logística (0,001 a 1) e o k do k-NN (1 a 15) são escolhidos deixando uma das 11 pessoas de treino de fora por vez. A pessoa de teste não participa de nenhuma escolha.
- **Entrada:** os pontos da #27 com `shoulder-center-width-v1`. Cada vídeo vira um resumo de 598 números: média de cada ponto em 3 terços do trecho em que as mãos estão levantadas, desvio de cada ponto e duração do trecho (detalhes em `src/traduzlibra_ml/baseline.py`).
- **Controle:** com os rótulos embaralhados, a mesma rotina deu 6,0% e 5,9% nas pessoas 1 e 3, o acaso para 20 sinais (5%). Ou seja, não há vazamento da pessoa de teste para o treino.

## Resumo

- **A regressão logística acerta 92,3% dos sinais de pessoas não vistas** (desvio de 5,6 pontos entre as rodadas; pior pessoa 81,1%). Já passa da meta de 85% do PRD **nesta tarefa**, que é mais fácil que a do app: um vídeo por sinal, com começo e fim conhecidos, câmera fixa e fundo verde.
- **O k-NN fica em 80,8%**, bem abaixo: a distância entre resumos é dominada por diferenças de estilo entre pessoas.
- **Sinais mais difíceis:** Medo (63,6%), Filho (78,6%), Amarelo (83,6%) e Ruim (85,0%). Medo é confundido com Aluno e Conhecer; os três são feitos perto do rosto, onde o detector de mãos mais falha (#27).
- **A perda de mão pesa pouco no resumo:** as pessoas 6 a 9 perdem a mão em ~80% dos quadros e ainda ficam entre 90% e 96%. As duas piores (4 e 10) são das que mais perdem a mão, mas a pose (pulsos e cotovelos) carrega boa parte da informação.

## Uma correção feita olhando o resultado

A primeira versão definia o trecho ativo pela **presença das mãos**. Deu 87,6% (desvio 13,2 pontos), com as pessoas 3 e 4 em 58,8% e 63,2%. A causa: as pessoas 3, 4, 11 e 12 foram filmadas com as mãos em repouso visíveis, então o "trecho ativo" delas era o vídeo inteiro (96 a 100%, contra 53 a 70% das outras), e os terços e a duração mediam outra coisa. Canhotos foram descartados como causa: nas 12 pessoas a mão direita se move de 3 a 6 vezes mais.

A versão atual usa a **altura do pulso da pose**, que não depende do enquadramento: em repouso o pulso fica 1,35 a 1,58 larguras de ombro abaixo dos ombros, em todas as pessoas; o trecho ativo é onde ele sobe acima de 1,1. Isso levou a 92,3%.

Como a mudança foi decidida depois de ver o resultado das 12 rodadas, os 92,3% são um pouco otimistas. A correção tem motivo físico e um só parâmetro, escolhido pela altura de repouso e não pelo acerto, mas o número confiável vai ser o do conjunto de teste do app (ADR-0010), gravado fora da base.

## O que isso muda para o modelo temporal (#29)

- **A marca a bater é 92,3%** nesta mesma avaliação. O modelo temporal se justifica por outra razão também: o app não recebe vídeos recortados, e sim um fluxo contínuo, onde é preciso achar onde cada sinal começa e termina e rejeitar o que não é sinal. O resumo por vídeo não faz isso.
- **A altura do pulso é um bom detector de "está sinalizando"**: vale testá-la para gerar a classe NENHUM (repouso) e no decodificador do app (#31).
- **Medo, Filho e Amarelo** são os sinais a acompanhar na matriz de confusão.

## Resultado completo

1158 vídeos, normalização `shoulder-center-width-v1`, resumo de 598 números por vídeo (3 terços do trecho ativo + desvio + duração). Hiperparâmetro escolhido em cada rodada só com as 11 pessoas de treino, deixando uma delas de fora por vez (coluna *val* = acerto nessa validação interna).

| Modelo | Acerto médio | Desvio entre rodadas | Pior pessoa |
| --- | --- | --- | --- |
| Regressão logística | **92,3%** | 5,6 pp | 04 (81,1%) |
| k vizinhos mais próximos | **80,8%** | 8,5 pp | 07 (67,0%) |

### Regressão logística

**Acerto médio com pessoa não vista: 92,3%** (desvio entre rodadas 5,6 pp; pior pessoa: 04, com 81,1%). Semente 0.

| Pessoa de teste | Vídeos | Sinais avaliados | Acerto | Escolhido no treino | Mão perdida* | Tempo |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 100 | 20 | 96,0% | C=1.0, val=92,7% | 21,7% | 8 s |
| 02 | 100 | 20 | 99,0% | C=1.0, val=91,7% | 14,7% | 4 s |
| 03 | 85 | 17 | 97,6% | C=0.1, val=92,5% | 12,5% | 4 s |
| 04 | 95 | 19 | 81,1% | C=0.1, val=94,1% | 73,6% | 4 s |
| 05 | 100 | 20 | 90,0% | C=0.1, val=93,1% | 27,1% | 4 s |
| 06 | 100 | 20 | 91,0% | C=1.0, val=91,5% | 81,9% | 4 s |
| 07 | 103 | 20 | 90,3% | C=0.1, val=92,1% | 79,5% | 4 s |
| 08 | 100 | 20 | 94,0% | C=1.0, val=92,0% | 81,0% | 4 s |
| 09 | 75 | 15 | 96,0% | C=0.1, val=92,0% | 78,0% | 4 s |
| 10 | 100 | 20 | 84,0% | C=1.0, val=92,5% | 92,1% | 4 s |
| 11 | 100 | 20 | 98,0% | C=1.0, val=91,1% | 12,4% | 4 s |
| 12 | 100 | 20 | 91,0% | C=0.1, val=91,9% | 17,3% | 4 s |

\* % dos quadros com o pulso na imagem e a mão não encontrada (#27).

| Sinal | Acerto | Mais confundido com |
| --- | --- | --- |
| 01 Acontecer | 100,0% | — |
| 02 Aluno | 96,4% | Amarelo (1), Medo (1) |
| 03 Amarelo | 83,6% | Maçã (3), Medo (2) |
| 04 América | 100,0% | — |
| 05 Aproveitar | 88,3% | Amarelo (2), Bala (2) |
| 06 Bala | 98,3% | Barulho (1) |
| 07 Banco | 100,0% | — |
| 08 Banheiro | 92,7% | Sapo (3), Aluno (1) |
| 09 Barulho | 95,2% | Banco (3) |
| 10 Cinco | 94,5% | Barulho (2), Bala (1) |
| 11 Conhecer | 92,7% | Filho (2), Cinco (1) |
| 12 Espelho | 98,3% | Maçã (1) |
| 13 Esquina | 90,9% | Aluno (4), Sapo (1) |
| 14 Filho | 78,6% | Barulho (4), Medo (4) |
| 15 Maçã | 95,0% | Ruim (2), Conhecer (1) |
| 16 Medo | 63,6% | Aluno (5), Conhecer (4) |
| 17 Ruim | 85,0% | Conhecer (4), Amarelo (2) |
| 18 Sapo | 95,0% | Esquina (3) |
| 19 Vacina | 96,7% | Aluno (2) |
| 20 Vontade | 96,7% | Conhecer (1), Medo (1) |

Matriz de confusão (linhas = sinal feito, colunas = sinal previsto, soma das 12 rodadas):

| | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | **60** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 02 | · | **53** | 1 | · | · | · | · | · | · | · | · | · | · | · | · | 1 | · | · | · | · |
| 03 | · | · | **46** | · | 1 | 1 | · | · | · | · | 1 | · | · | 1 | 3 | 2 | · | · | · | · |
| 04 | · | · | · | **55** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 05 | 1 | · | 2 | · | **53** | 2 | · | · | · | · | · | · | · | 1 | · | · | · | · | · | 1 |
| 06 | · | · | · | · | · | **59** | · | · | 1 | · | · | · | · | · | · | · | · | · | · | · |
| 07 | · | · | · | · | · | · | **60** | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 08 | · | 1 | · | · | · | · | · | **51** | · | · | · | · | · | · | · | · | · | 3 | · | · |
| 09 | · | · | · | · | · | · | 3 | · | **59** | · | · | · | · | · | · | · | · | · | · | · |
| 10 | · | · | · | · | · | 1 | · | · | 2 | **52** | · | · | · | · | · | · | · | · | · | · |
| 11 | · | · | · | · | · | · | · | · | · | 1 | **51** | · | · | 2 | 1 | · | · | · | · | · |
| 12 | · | · | · | · | · | · | · | · | · | · | · | **59** | · | · | 1 | · | · | · | · | · |
| 13 | · | 4 | · | · | · | · | · | · | · | · | · | · | **50** | · | · | · | · | 1 | · | · |
| 14 | · | 2 | · | · | · | · | · | · | 4 | · | · | 1 | · | **44** | · | 4 | · | · | · | 1 |
| 15 | · | · | · | · | · | · | · | · | · | · | 1 | · | · | · | **57** | · | 2 | · | · | · |
| 16 | · | 5 | · | · | 1 | 3 | · | · | · | 3 | 4 | · | · | 4 | · | **35** | · | · | · | · |
| 17 | · | · | 2 | · | 1 | · | · | · | · | · | 4 | · | · | · | · | 2 | **51** | · | · | · |
| 18 | · | · | · | · | · | · | · | · | · | · | · | · | 3 | · | · | · | · | **57** | · | · |
| 19 | · | 2 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | **58** | · |
| 20 | · | · | · | · | · | · | · | · | · | · | 1 | · | · | · | · | 1 | · | · | · | **58** |

### k vizinhos mais próximos

**Acerto médio com pessoa não vista: 80,8%** (desvio entre rodadas 8,5 pp; pior pessoa: 07, com 67,0%). Semente 0.

| Pessoa de teste | Vídeos | Sinais avaliados | Acerto | Escolhido no treino | Mão perdida* | Tempo |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 100 | 20 | 85,0% | n_neighbors=1, val=79,4% | 21,7% | 1 s |
| 02 | 100 | 20 | 95,0% | n_neighbors=1, val=78,2% | 14,7% | 1 s |
| 03 | 85 | 17 | 88,2% | n_neighbors=1, val=80,2% | 12,5% | 1 s |
| 04 | 95 | 19 | 68,4% | n_neighbors=3, val=81,9% | 73,6% | 1 s |
| 05 | 100 | 20 | 78,0% | n_neighbors=1, val=80,6% | 27,1% | 1 s |
| 06 | 100 | 20 | 77,0% | n_neighbors=1, val=80,2% | 81,9% | 1 s |
| 07 | 103 | 20 | 67,0% | n_neighbors=5, val=80,6% | 79,5% | 1 s |
| 08 | 100 | 20 | 88,0% | n_neighbors=5, val=78,9% | 81,0% | 1 s |
| 09 | 75 | 15 | 88,0% | n_neighbors=1, val=80,1% | 78,0% | 1 s |
| 10 | 100 | 20 | 76,0% | n_neighbors=1, val=80,9% | 92,1% | 1 s |
| 11 | 100 | 20 | 83,0% | n_neighbors=3, val=77,9% | 12,4% | 1 s |
| 12 | 100 | 20 | 76,0% | n_neighbors=1, val=79,9% | 17,3% | 1 s |

\* % dos quadros com o pulso na imagem e a mão não encontrada (#27).

| Sinal | Acerto | Mais confundido com |
| --- | --- | --- |
| 01 Acontecer | 96,7% | América (2) |
| 02 Aluno | 85,5% | Medo (2), Vontade (2) |
| 03 Amarelo | 61,8% | Conhecer (5), Bala (4) |
| 04 América | 100,0% | — |
| 05 Aproveitar | 65,0% | Cinco (10), Bala (4) |
| 06 Bala | 81,7% | Banco (4), Barulho (3) |
| 07 Banco | 85,0% | Bala (3), Barulho (2) |
| 08 Banheiro | 92,7% | Sapo (3), Filho (1) |
| 09 Barulho | 77,4% | Banco (8), Cinco (5) |
| 10 Cinco | 63,6% | Barulho (10), Bala (3) |
| 11 Conhecer | 65,5% | Amarelo (4), Ruim (4) |
| 12 Espelho | 80,0% | Cinco (4), Barulho (3) |
| 13 Esquina | 92,7% | Sapo (4) |
| 14 Filho | 73,2% | Aluno (6), Barulho (3) |
| 15 Maçã | 76,7% | Amarelo (4), Ruim (4) |
| 16 Medo | 60,0% | Bala (6), Aluno (4) |
| 17 Ruim | 80,0% | Conhecer (4), Amarelo (3) |
| 18 Sapo | 96,7% | Esquina (2) |
| 19 Vacina | 81,7% | Aluno (6), Medo (3) |
| 20 Vontade | 93,3% | Maçã (2), Bala (1) |

Matriz de confusão (linhas = sinal feito, colunas = sinal previsto, soma das 12 rodadas):

| | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | **58** | · | · | 2 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 02 | · | **47** | · | · | · | · | · | · | · | · | · | · | · | · | 1 | 2 | 1 | 1 | 1 | 2 |
| 03 | · | · | **34** | · | · | 4 | · | · | · | · | 5 | · | · | · | 4 | 2 | 4 | · | · | 2 |
| 04 | · | · | · | **55** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 05 | 3 | · | 2 | · | **39** | 4 | · | · | · | 10 | 1 | · | · | · | · | · | · | · | · | 1 |
| 06 | · | · | · | · | · | **49** | 4 | · | 3 | 2 | · | 1 | · | · | · | · | · | · | · | 1 |
| 07 | · | · | 1 | · | · | 3 | **51** | · | 2 | 2 | · | · | · | · | 1 | · | · | · | · | · |
| 08 | · | · | · | · | · | · | · | **51** | · | · | · | · | · | 1 | · | · | · | 3 | · | · |
| 09 | · | · | · | · | · | · | 8 | · | **48** | 5 | · | 1 | · | · | · | · | · | · | · | · |
| 10 | · | · | · | · | 1 | 3 | 2 | · | 10 | **35** | · | 3 | · | · | · | 1 | · | · | · | · |
| 11 | · | · | 4 | · | 2 | 2 | · | · | · | 3 | **36** | · | · | · | 1 | 2 | 4 | · | · | 1 |
| 12 | · | · | · | · | 1 | 2 | 1 | · | 3 | 4 | · | **48** | · | · | · | · | 1 | · | · | · |
| 13 | · | · | · | · | · | · | · | · | · | · | · | · | **51** | · | · | · | · | 4 | · | · |
| 14 | · | 6 | · | · | 2 | · | · | · | 3 | · | · | · | · | **41** | · | 3 | · | · | · | 1 |
| 15 | · | · | 4 | · | · | 1 | · | · | · | · | 3 | · | · | · | **46** | · | 4 | · | · | 2 |
| 16 | · | 4 | 1 | · | 1 | 6 | 1 | · | · | 3 | · | · | · | 4 | · | **33** | · | · | · | 2 |
| 17 | · | · | 3 | · | 1 | · | · | · | · | · | 4 | · | · | · | 1 | 1 | **48** | 1 | · | 1 |
| 18 | · | · | · | · | · | · | · | · | · | · | · | · | 2 | · | · | · | · | **58** | · | · |
| 19 | · | 6 | · | · | · | · | · | · | · | · | · | · | · | 1 | · | 3 | 1 | · | **49** | · |
| 20 | · | · | · | · | · | 1 | · | · | · | · | · | · | · | · | 2 | 1 | · | · | · | **56** |
