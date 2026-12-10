# Pontos do corpo da MINDS-Libras: qualidade

Gerado em 2026-12-10 com `uv run python -m traduzlibra_ml.landmarks extrair` e `qualidade` (#27). Mãos (Hand Landmarker, 2 mãos) e pose (Pose Landmarker lite), os mesmos `.task` do app, em imagens de 640×360, a 15 quadros/s pelo carimbo de tempo de cada quadro. Os pontos crus ficam em `ml/data/minds-libras/pontos/` (59 MB, fora do git); a normalização `shoulder-center-width-v1` é aplicada na hora de treinar.

**Tempo:** cerca de 35 min para os 1.158 vídeos, com 5 processos num PC de 6 núcleos só com CPU (cerca de 35 ms por quadro em cada processo). Nenhum vídeo falhou.

## Como ler

- **Sem nenhuma mão:** nenhuma das duas mãos encontrada no quadro. Inclui o repouso antes e depois do sinal, quando as mãos estão abaixo da imagem.
- **Mão perdida com o pulso na imagem:** a pose põe um pulso dentro da imagem, mas a mão dele não foi encontrada. Separa erro do detector de mão em repouso fora do quadro. Inclui também a mão em repouso cortada na borda de baixo.
- **Suspeito:** menos de 5 quadros com mão no vídeo inteiro.

## O que os números mostram

- **A pose nunca falha** (0,0% dos quadros), então ombros, cotovelos e pulsos estão sempre disponíveis. É a razão de a pose estar no vetor de entrada.
- **O detector de mãos falha muito em parte das pessoas.** As pessoas 3, 11 e 12 têm as duas mãos em 83 a 88% dos quadros; as pessoas 4 e 6 a 10 perdem a mão em 74 a 92% dos quadros em que o pulso está na imagem. Olhando os quadros, os casos são: mão na frente do rosto (ex.: Maçã da pessoa 10), mangas compridas escuras e mão em repouso cortada na borda da imagem. A resolução não é a causa: com 1280 e 1920 px de largura a detecção ficou igual ou pior.
- **Nenhum vídeo é suspeito**: o pior ainda tem 6 quadros com mão. Nenhum vídeo precisa ser descartado.
- **Os vídeos têm de 36 a 117 quadros** (mediana 69, ou 4,6 s). A janela de 18 quadros do ADR-0008 (1,2 s) cabe em todos.

## Consequências para o modelo (#29)

- **A presença da mão é informação, não falha rara:** o modelo vai ver muitas janelas com uma mão só ou nenhuma. Treinar com a máscara de presença e, como aumento de dados, apagar mãos de propósito.
- **Medir com e sem os pontos da mão da pose** (17 a 22: mindinho, indicador e polegar). Eles existem quando o detector de mão falha e podem cobrir parte das perdas. Se ajudarem, isso vira `shoulder-center-width-v2`.
- **A avaliação deixando uma pessoa de fora (#28) vai variar muito por pessoa:** quem tem mais perda de mão deve ter acerto menor. O relatório deve cruzar o acerto de cada rodada com esta tabela.
- **No app, a mesma perda vai acontecer:** a mão na frente do rosto é comum em Libras. O aviso de "mãos fora do quadro" (ADR-0012) não cobre esse caso; o decodificador precisa tolerar quadros sem mão.

## Tabelas

**1158 vídeos** com pontos, 81014 quadros a 15 quadros/s (90 min de sinais).

| Pessoa | Vídeos | Quadros | Sem nenhuma mão | Mão perdida com o pulso na imagem | Com as duas mãos | Sem pose | Vídeos suspeitos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | 100 | 6919 | 47,7% | 21,7% | 11,5% | 0,0% | — |
| 02 | 100 | 7292 | 55,0% | 14,7% | 10,7% | 0,0% | — |
| 03 | 85 | 5771 | 0,7% | 12,5% | 87,5% | 0,0% | — |
| 04 | 95 | 8208 | 20,1% | 73,6% | 26,4% | 0,0% | — |
| 05 | 100 | 6634 | 55,7% | 27,1% | 10,8% | 0,0% | — |
| 06 | 100 | 7138 | 43,3% | 81,9% | 17,8% | 0,0% | — |
| 07 | 103 | 6743 | 45,5% | 79,5% | 11,9% | 0,0% | — |
| 08 | 100 | 5880 | 42,2% | 81,0% | 16,3% | 0,0% | — |
| 09 | 75 | 5393 | 42,1% | 78,0% | 12,9% | 0,0% | — |
| 10 | 100 | 5395 | 60,6% | 92,1% | 7,9% | 0,0% | — |
| 11 | 100 | 7424 | 0,7% | 12,4% | 87,6% | 0,0% | — |
| 12 | 100 | 8217 | 1,8% | 17,3% | 82,7% | 0,0% | — |
| **Total** | 1158 | 81014 | 33,4% | 47,7% | 33,3% | 0,0% | — |

| Sinal | Sem nenhuma mão | Mão perdida com o pulso na imagem | Com as duas mãos |
| --- | --- | --- | --- |
| 01 Acontecer | 38,5% | 45,8% | 41,7% |
| 02 Aluno | 34,0% | 63,5% | 24,3% |
| 03 Amarelo | 29,2% | 41,3% | 36,3% |
| 04 América | 29,4% | 29,6% | 59,4% |
| 05 Aproveitar | 38,6% | 55,0% | 22,8% |
| 06 Bala | 29,5% | 41,8% | 34,3% |
| 07 Banco | 38,7% | 53,1% | 23,7% |
| 08 Banheiro | 28,9% | 39,5% | 47,4% |
| 09 Barulho | 32,4% | 50,3% | 23,5% |
| 10 Cinco | 36,6% | 55,3% | 18,7% |
| 11 Conhecer | 36,5% | 49,3% | 28,9% |
| 12 Espelho | 32,7% | 43,2% | 28,2% |
| 13 Esquina | 28,2% | 38,3% | 52,0% |
| 14 Filho | 36,3% | 46,3% | 30,5% |
| 15 Maçã | 35,9% | 53,1% | 24,5% |
| 16 Medo | 34,0% | 47,3% | 32,2% |
| 17 Ruim | 31,7% | 51,0% | 29,7% |
| 18 Sapo | 30,4% | 40,5% | 49,3% |
| 19 Vacina | 36,6% | 55,8% | 31,0% |
| 20 Vontade | 32,5% | 53,6% | 26,2% |

Vídeos com menos quadros com mão (suspeito = menos de 5 quadros com mão):

| Vídeo | Quadros | Com mão | Mão perdida com o pulso na imagem | Sem pose |
| --- | --- | --- | --- | --- |
| `11ConhecerSinalizador05-5.mp4` | 58 | 6 (10,3%) | 39 | 0 |
| `05AproveitarSinalizador05-5.mp4` | 63 | 9 (14,3%) | 9 | 0 |
| `05AproveitarSinalizador05-4.mp4` | 54 | 8 (14,8%) | 17 | 0 |
| `15MacaSinalizador10-2.mp4` | 60 | 9 (15,0%) | 60 | 0 |
| `15MacaSinalizador10-3.mp4` | 57 | 11 (19,3%) | 57 | 0 |
| `05AproveitarSinalizador05-3.mp4` | 54 | 11 (20,4%) | 9 | 0 |
| `15MacaSinalizador10-5.mp4` | 61 | 13 (21,3%) | 61 | 0 |
| `02AlunoSinalizador10-4.mp4` | 53 | 12 (22,6%) | 53 | 0 |
| `02AlunoSinalizador10-1.mp4` | 51 | 12 (23,5%) | 51 | 0 |
| `14FilhoSinalizador10-1.mp4` | 45 | 11 (24,4%) | 44 | 0 |
| `05AproveitarSinalizador05-2.mp4` | 44 | 11 (25,0%) | 11 | 0 |
| `05AproveitarSinalizador10-3.mp4` | 51 | 13 (25,5%) | 50 | 0 |
| `05AproveitarSinalizador02-5.mp4` | 89 | 23 (25,8%) | 4 | 0 |
| `11ConhecerSinalizador05-1.mp4` | 54 | 14 (25,9%) | 15 | 0 |
| `01AcontecerSinalizador10-3.mp4` | 65 | 17 (26,2%) | 58 | 0 |

Quadros por vídeo: mínimo 36, 5% 49, mediana 69, 95% 93, máximo 117.
