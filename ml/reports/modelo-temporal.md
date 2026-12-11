# Modelo temporal: sinais em fluxo contínuo com pessoa não vista

Gerado em 2026-12-10 com `uv run python -m traduzlibra_ml.temporal avaliar --epocas 30` (#29), com PyTorch 2.15.0 (CPU), NumPy 2.5.5, semente 0. Leva cerca de 80 min num PC de 6 núcleos (12 rodadas de ~6,5 min).

> **Atualização (#48):** este relatório é da janela de 2 s (modelo 2026.12.0). Desde a versão 2026.12.1, o app usa janela de 1,33 s e decodificador sem média, pelo resultado de [`fluidez.md`](fluidez.md), que mediu as duas janelas da mesma forma. Para reproduzir este relatório: `temporal avaliar --janela 30`, com `smoothing_windows = 3` em `decoder.py`.

## Como foi medido

- **Mesma avaliação da linha de base** ([ADR-0010](../../docs/adr/0010-avaliacao-por-pessoa-nao-vista.md)): 12 rodadas, cada uma testando numa pessoa que o modelo nunca viu.
- **Escolhas só com as pessoas de treino:** em cada rodada, 2 das 11 pessoas de treino ficam de validação. O modelo treina com as outras 9, o limiar do decodificador é calibrado nas 2 de validação (o menor limiar que deixa "palavra errada" ≤ 3%), e depois o modelo é treinado de novo com as 11, por 30 épocas. A pessoa de teste não participa de nenhuma escolha.
- **Janelas, não vídeos:** o modelo vê janelas de 30 quadros (2 s a 15 qps), que andam de 3 em 3 quadros, como no app. Cada vídeo ganha 2 s de repouso antes e depois (o primeiro e o último quadro repetidos), para o modelo aprender a classe NENHUM. Uma janela é do sinal se cobre ≥ 60% do trecho com o pulso levantado (o mesmo critério da linha de base), é NENHUM se cobre ≤ 15%, e é ignorada no meio-termo.
- **Duas medidas:**
  - *por vídeo*: a média das probabilidades das janelas, sem NENHUM, comparável aos 92,3% da linha de base;
  - *com o decodificador* ([ADR-0007](../../docs/adr/0007-fluidez-janelas-e-rejeicao.md)): as janelas passam pelo mesmo decodificador do app (média de 3 janelas, 2 seguidas acima do limiar). O resultado é "certo" (só o sinal certo reconhecido), "palavra errada" (algum sinal errado reconhecido) ou "não entendi" (nenhum sinal reconhecido). É o que a pessoa veria.

## Resumo

- **Por vídeo, o modelo temporal acerta 94,9% com pessoa não vista** (desvio de 5,6 pontos; pior pessoa 10, com 83,0%), contra 92,3% da linha de base. A diferença é pequena, mas o modelo temporal faz algo que a linha de base não faz: acha o sinal num fluxo contínuo e rejeita o repouso.
- **Com o decodificador, no total: 89,8% certo, 3,7% palavra errada, 6,5% "não entendi".** A palavra errada passou um pouco da meta de 3% usada na calibração: 2 pessoas de validação são pouco para escolher o limiar, que variou de 0,5 a 0,9 entre as rodadas.
- **O limiar troca erro por silêncio:** com 0,9, as pessoas 3 e 10 ficam com 25% e 32% de "não entendi"; com 0,5 a 0,6, as pessoas 1, 4 e 7 ficam com 6% a 10% de palavra errada. Para o app, "não entendi" é melhor que palavra errada (ADR-0007).
- **Filho e Medo continuam os mais difíceis** (71,4% e 78,2%), e se confundem entre si (15 Filho → Medo, 5 Medo → Filho). Os dois são feitos perto do rosto, onde o detector mais perde a mão (#27). Amarelo, que era 83,6% na linha de base, foi a 100%.
- **A perda de mão pesa pouco:** as pessoas 6, 8 e 9 perdem a mão em ~80% dos quadros e ficam em 100%. A pior (10) é a que mais perde (92%).

## Decisões para o modelo do app

- **Modelo final:** o mesmo, treinado com as 12 pessoas por 30 épocas (`temporal treinar`). Os números acima já são desse jeito (o modelo de teste de cada rodada foi treinado pelas 30 épocas, sem parada antecipada). As épocas com melhor validação, no treino com 9 pessoas, variaram de 7 a 27 sem padrão; por isso não foram usadas.
- **Limiar do app: 0,85**, a mediana dos 12 limiares calibrados. Fica entre os dois extremos: perto de 0,9, onde a palavra errada foi 0% a 5%, sem chegar ao silêncio das pessoas 3 e 10. Vai no contrato do modelo (`model.json`), e o teste com quem sabe Libras (#32) pode ajustar.
- **Janela de 2 s:** o trecho com o pulso levantado dura de 1,6 a 3,7 s em 90% dos vídeos (mediana 2,6 s, incluindo a subida e a descida das mãos). Uma janela de 2 s cobre ≥ 60% desse trecho na maioria dos vídeos, e janelas maiores atrasariam o reconhecimento e juntariam sinais seguidos no app. Com o passo de 3 quadros (0,2 s) e 2 janelas seguidas, o sinal é reconhecido ~0,4 s depois de a janela cobri-lo, dentro da meta de 1,5 s do PRD, se a inferência no celular couber em 0,2 s (#31).
- **Tamanho:** 313 mil parâmetros, 1,2 MB em float32, sem quantizar.

## Limites

- **Ainda é a base, não o app:** fundo verde, câmera fixa, um sinal por vídeo. O número que vale é o do conjunto de teste do app (ADR-0010), gravado fora da base.
- **20 sinais.** Qualquer outro gesto que o modelo nunca viu pode ser reconhecido como um dos 20; o limiar e a classe NENHUM (só repouso) reduzem isso, mas não resolvem.
- **Mão dominante:** o espelhamento no treino (30% das janelas) é a única ajuda para canhotos; a base não tem nenhum.

## Resultado

Normalização `shoulder-center-width-v1`; janela de 30 quadros (2 s), passo de 3. Modelo de 0.31 M parâmetros (1.2 MB em float32). Configuração: `{"epochs": 30, "batch": 128, "lr": 0.002, "weight_decay": 0.01, "channels": 128, "hidden": 96, "dropout": 0.3, "positives_per_video": 6, "nones_per_video": 3, "label_smoothing": 0.05, "mirror_p": 0.3, "hand_drop_p": 0.3}`.

| Modelo | Acerto médio | Desvio entre rodadas | Pior pessoa |
| --- | --- | --- | --- |
| Modelo temporal (Conv1d + GRU) | **94,9%** | 5,6 pp | 10 (83,0%) |

### Com o decodificador (o que o app mostraria)

Para cada vídeo de teste, as janelas passam pelo decodificador (média de 3 janelas, 2 seguidas, limiar calibrado nas 2 pessoas de validação para manter palavra errada ≤ 3,0%).

**No total: 89,8% certo, 3,7% palavra errada, 6,5% "não entendi".**

| Pessoa de teste | Limiar | Certo | Palavra errada | Não entendi |
| --- | --- | --- | --- | --- |
| 01 | 0.5 | 94,0% | 6,0% | 0,0% |
| 02 | 0.6 | 98,0% | 2,0% | 0,0% |
| 03 | 0.9 | 72,9% | 2,4% | 24,7% |
| 04 | 0.6 | 84,2% | 9,5% | 6,3% |
| 05 | 0.8 | 93,0% | 0,0% | 7,0% |
| 06 | 0.9 | 100,0% | 0,0% | 0,0% |
| 07 | 0.5 | 91,3% | 8,7% | 0,0% |
| 08 | 0.9 | 95,0% | 0,0% | 5,0% |
| 09 | 0.9 | 97,3% | 0,0% | 2,7% |
| 10 | 0.9 | 65,0% | 3,0% | 32,0% |
| 11 | 0.9 | 93,0% | 5,0% | 2,0% |
| 12 | 0.7 | 93,0% | 7,0% | 0,0% |

### Acerto por vídeo

**Acerto médio com pessoa não vista: 94,9%** (desvio entre rodadas 5,6 pp; pior pessoa: 10, com 83,0%). Semente 0.

| Pessoa de teste | Vídeos | Sinais avaliados | Acerto | Escolhido no treino | Mão perdida* | Tempo |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 100 | 20 | 100,0% | val=02+03, limiar=0.5 | 21,7% | 432 s |
| 02 | 100 | 20 | 100,0% | val=03+04, limiar=0.6 | 14,7% | 390 s |
| 03 | 85 | 17 | 91,8% | val=04+05, limiar=0.9 | 12,5% | 393 s |
| 04 | 95 | 19 | 87,4% | val=05+06, limiar=0.6 | 73,6% | 386 s |
| 05 | 100 | 20 | 95,0% | val=06+07, limiar=0.8 | 27,1% | 387 s |
| 06 | 100 | 20 | 100,0% | val=07+08, limiar=0.9 | 81,9% | 382 s |
| 07 | 103 | 20 | 93,2% | val=08+09, limiar=0.5 | 79,5% | 384 s |
| 08 | 100 | 20 | 100,0% | val=09+10, limiar=0.9 | 81,0% | 385 s |
| 09 | 75 | 15 | 100,0% | val=10+11, limiar=0.9 | 78,0% | 394 s |
| 10 | 100 | 20 | 83,0% | val=11+12, limiar=0.9 | 92,1% | 387 s |
| 11 | 100 | 20 | 94,0% | val=12+01, limiar=0.9 | 12,4% | 388 s |
| 12 | 100 | 20 | 95,0% | val=01+02, limiar=0.7 | 17,3% | 388 s |

\* % dos quadros com o pulso na imagem e a mão não encontrada (#27).

| Sinal | Acerto | Mais confundido com |
| --- | --- | --- |
| 01 Acontecer | 100,0% | — |
| 02 Aluno | 100,0% | — |
| 03 Amarelo | 100,0% | — |
| 04 América | 100,0% | — |
| 05 Aproveitar | 93,3% | Bala (2), Barulho (1) |
| 06 Bala | 91,7% | Barulho (5) |
| 07 Banco | 93,3% | Aproveitar (2), Maçã (2) |
| 08 Banheiro | 94,5% | Sapo (3) |
| 09 Barulho | 100,0% | — |
| 10 Cinco | 100,0% | — |
| 11 Conhecer | 98,2% | Aluno (1) |
| 12 Espelho | 100,0% | — |
| 13 Esquina | 98,2% | Filho (1) |
| 14 Filho | 71,4% | Medo (15), Aluno (1) |
| 15 Maçã | 95,0% | Vontade (3) |
| 16 Medo | 78,2% | Filho (5), Aluno (4) |
| 17 Ruim | 95,0% | Aproveitar (1), Banheiro (1) |
| 18 Sapo | 93,3% | Banheiro (3), Esquina (1) |
| 19 Vacina | 95,0% | Aluno (3) |
| 20 Vontade | 100,0% | — |

Matriz de confusão (linhas = sinal feito, colunas = sinal previsto, soma das 12 rodadas):

| | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | **60** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 02 | · | **55** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 03 | · | · | **55** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 04 | · | · | · | **55** | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 05 | · | · | · | · | **56** | 2 | · | · | 1 | · | · | · | · | · | · | · | · | · | · | 1 |
| 06 | · | · | · | · | · | **55** | · | · | 5 | · | · | · | · | · | · | · | · | · | · | · |
| 07 | · | · | · | · | 2 | · | **56** | · | · | · | · | · | · | · | 2 | · | · | · | · | · |
| 08 | · | · | · | · | · | · | · | **52** | · | · | · | · | · | · | · | · | · | 3 | · | · |
| 09 | · | · | · | · | · | · | · | · | **62** | · | · | · | · | · | · | · | · | · | · | · |
| 10 | · | · | · | · | · | · | · | · | · | **55** | · | · | · | · | · | · | · | · | · | · |
| 11 | · | 1 | · | · | · | · | · | · | · | · | **54** | · | · | · | · | · | · | · | · | · |
| 12 | · | · | · | · | · | · | · | · | · | · | · | **60** | · | · | · | · | · | · | · | · |
| 13 | · | · | · | · | · | · | · | · | · | · | · | · | **54** | 1 | · | · | · | · | · | · |
| 14 | · | 1 | · | · | · | · | · | · | · | · | · | · | · | **40** | · | 15 | · | · | · | · |
| 15 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | **57** | · | · | · | · | 3 |
| 16 | · | 4 | 1 | · | 2 | · | · | · | · | · | · | · | · | 5 | · | **43** | · | · | · | · |
| 17 | · | · | · | · | 1 | · | · | 1 | · | · | · | · | · | · | 1 | · | **57** | · | · | · |
| 18 | · | · | · | · | · | · | · | 3 | · | · | · | · | 1 | · | · | · | · | **56** | · | · |
| 19 | · | 3 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | **57** | · |
| 20 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | **60** |
