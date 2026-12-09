# ADR-0005 — Reconhecer sinais a partir de pontos do corpo (MediaPipe), não de pixels

- **Status:** Proposto (validar FPS no spike da semana 1)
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
