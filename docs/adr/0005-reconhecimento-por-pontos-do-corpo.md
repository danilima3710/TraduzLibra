# ADR-0005 — Reconhecer sinais a partir de pontos do corpo (MediaPipe), não de pixels

- **Status:** Aceito: meta de quadros/s atingida no iPhone e no PC (spike [#2](https://github.com/danilima3710/TraduzLibra/issues/2)). Falta conferir num Android intermediário, o alvo do P0.
- **Data:** 2026-12-08
- **Requisitos:** R3, R7 · Métrica "acerto com pessoas não vistas"

## Contexto

A base do P0 (MINDS-Libras) tem cerca de 1.155 vídeos de 12 pessoas. É pouco para treinar um modelo sobre pixels que generalize para pessoas fora da base — e R3 exige justamente isso. O modelo precisa rodar em tempo real num celular, no navegador, sem enviar vídeo.

## Decisão

- Converter cada quadro da câmera em **pontos do corpo (landmarks)** com **MediaPipe Tasks Vision** no navegador:
  - **Mãos:** Hand Landmarker, 2 mãos × 21 pontos (x, y, z);
  - **Pose:** Pose Landmarker, só os pontos da parte superior (ombros, cotovelos, pulsos, nariz/olhos como referência);
  - **Rosto:** fora do P0; entra com R11 (expressões gramaticais).
- **O mesmo extrator roda no treino** (MediaPipe em Python sobre os vídeos da base), com a mesma versão e as mesmas configurações, para que treino e app vejam dados equivalentes.
- **Normalização** (aplicada igual no treino e no app, definida no contrato — ADR-0008):
  - centralizar no ponto médio dos ombros e dividir pela largura dos ombros (invariância a posição e distância da câmera);
  - mão ausente → zeros + flag de presença;
  - opcionalmente, coordenadas da mão relativas ao pulso.
- Taxa de processamento alvo: **≥ 15 quadros/s** no celular de teste; o modelo é treinado com os vídeos reamostrados para a mesma taxa.
- Processamento em **Web Worker** (ou `requestVideoFrameCallback` + delegação GPU do MediaPipe) para não travar a interface.

## Alternativas consideradas

- **Modelo sobre pixels (CNN 3D, I3D, VideoMAE):** melhor teto de acerto em bases grandes, mas pesado para o celular e propenso a decorar pessoa, roupa e fundo com 12 sinalizantes.
- **MediaPipe Holistic legado:** API antiga; as Tasks são a linha mantida.
- **Só mãos, sem pose:** perde a posição da mão em relação ao corpo, que distingue vários sinais.

## Consequências

- (+) Entrada pequena (~150 números por quadro) → modelo leve, treino rápido em CPU/GPU modesta.
- (+) Generaliza melhor entre pessoas; vídeo nunca precisa sair do aparelho (R7).
- (+) Pontos podem ser aumentados no treino (rotação, escala, espelhamento para canhotos, ruído) sem regravar vídeos.
- (−) Erros do MediaPipe (mão cortada, oclusão, pouca luz) viram erros do reconhecimento; a interface deve avisar "mãos fora do quadro" (ADR-0012).
- (−) Configuração de mão (formato dos dedos) fina pode ficar ambígua; medir na matriz de confusão (ADR-0010).
- (−) Duas cópias do pré-processamento (Python e TypeScript) precisam ser testadas uma contra a outra — ver teste de paridade no ADR-0008.

## Resultado do spike #2 (parcial)

Página de medição: `web/spikes/mediapipe.html`, publicada em `/TraduzLibra/spikes/mediapipe.html`. Ela usa MediaPipe Tasks Vision 1.3.0 em modo VIDEO, Hand Landmarker (2 mãos, float16) e Pose Landmarker lite, com entrada de 640×480.

| Aparelho | MediaPipe | Quadros/s | Mãos p50 / p95 | Pose p50 / p95 | Quadro inteiro p50 / p95 |
| --- | --- | --- | --- | --- | --- |
| PC Windows, 6 núcleos, Chrome 156 | GPU | 60 (limite do `requestAnimationFrame`) | 6,2 / 7,8 ms | 5,8 / 7,4 ms | 12,0 / 15,3 ms |
| PC Windows, 6 núcleos, Chrome 156 | CPU | 14,9 | 38,7 / 46,9 ms | 21,8 / 26,9 ms | 60,8 / 72,5 ms |
| iPhone, iOS 18.7, Safari 27.2, 4 núcleos, câmera real 480×640 | GPU | **27,5** (todos os quadros da câmera) | 25 / 45 ms | 17 / 24 ms | 41 / 66 ms |
| Android intermediário, Chrome | GPU | **a medir** | | | |

**iPhone (medido em 2026-12-09):** com câmera real e mãos no quadro em 76% dos quadros, todos os quadros entregues pela câmera foram processados (27,5/s, quase o dobro da meta). O Safari arredonda `performance.now()` para 1 ms, então os tempos vêm inteiros. O primeiro carregamento levou **3,6 s** (MediaPipe sem cache, na rede do celular); a tela mostra "Carregando o detector de mãos" nesse intervalo.

**Limite da medição no PC:** feita com um quadro sintético, porque a câmera estava bloqueada no ambiente. Sem mão no quadro, o detector de palma roda em todo quadro, que é o caminho mais caro. Com uma mão sendo rastreada, o tempo tende a cair.

**Conclusões:**

- **Pontos do corpo no navegador são viáveis no celular:** mãos + pose cabem na meta com folga no iPhone, sem Web Worker.
- **GPU é necessária.** Com o delegate GPU, a meta de 15 quadros/s sobra; só com CPU, mãos + pose ficam no limite (14,9). O app tenta GPU e cai para CPU se falhar.
- **Desempenho no app:** com uma câmera simulada por canvas, o app rodou o detector a 30 quadros/s, o ritmo da fonte, sem travar a interface.
- **Web Worker:** não foi necessário no iPhone. Reavaliar se um Android intermediário ficar abaixo da meta.
- **Pose no app:** ainda não entra no app; só no spike.
- **Carregamento:** o WASM do MediaPipe vem do jsDelivr e os modelos (`.task`) do `storage.googleapis.com`, só ao ligar a câmera. O carregamento levou 0,4 a 0,7 s neste PC, com cache.
