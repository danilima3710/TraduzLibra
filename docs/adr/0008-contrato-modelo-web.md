# ADR-0008 — Contrato versionado entre o treino e o app

- **Status:** Aceito (2026-12-11): implementado no export do `ml/` (#30) e no app (`web/src/recognition/contract.ts`, #31), com teste de paridade no CI do `web/`
- **Data:** 2026-12-08
- **Requisitos:** R3, R4, R5

## Contexto

O treino (Python) e o app (TypeScript) precisam concordar em muitos detalhes: ordem e normalização dos pontos, taxa de quadros, tamanho da janela, rótulos e limiares. Uma divergência silenciosa derruba o acerto no app sem nenhum erro aparente.

## Decisão

Cada modelo publicado é uma pasta `web/public/models/<versão>/` com:

- `model.onnx` — o modelo (ADR-0006);
- `model.json` — o contrato, gerado pelo script de exportação do `ml/`:

```json
{
  "schemaVersion": 1,
  "modelVersion": "2027.03.0",
  "trainedOn": { "dataset": "MINDS-Libras", "commit": "<hash>", "report": "ml/reports/2027.03.0.md" },
  "input": {
    "fps": 15,
    "windowFrames": 18,
    "strideFrames": 3,
    "landmarks": { "hands": 21, "poseIndices": [0, 11, 12, 13, 14, 15, 16] },
    "features": ["x", "y", "z", "presence"],
    "normalization": "shoulder-center-width-v1",
    "mediapipe": { "package": "@mediapipe/tasks-vision", "version": "<fixa>" }
  },
  "labels": ["NENHUM", "ACONTECER", "..."],
  "labelsPt": { "ACONTECER": "acontecer" },
  "decoder": { "smoothingWindows": 3, "minConsecutive": 2, "threshold": 0.7 }
}
```

- O app lê `model.json` e **recusa carregar** se `schemaVersion` não for suportado ou se `normalization` não tiver implementação.
- **Teste de paridade:** o `ml/` exporta um pequeno conjunto de pontos de referência + saídas esperadas; um teste do `web/` aplica a normalização em TS, roda o ONNX e compara com tolerância. Roda no CI do `web/`.
- O app aponta para uma versão específica do modelo (constante ou `models/current.json`), nunca "o último".

## Alternativas consideradas

- **Constantes duplicadas no código das duas metades:** simples no início, mas é exatamente o tipo de divergência que este ADR quer evitar.
- **Embutir metadados dentro do ONNX:** possível, mas menos legível e mais difícil de revisar num PR.

## Consequências

- (+) Trocar de modelo é trocar uma pasta; o histórico de versões mostra a evolução do acerto no portfólio.
- (+) Calibração de limiares sem tocar no código do app.
- (−) Toda mudança de pré-processamento exige nova versão de `normalization` implementada nos dois lados.

## Notas de implementação

**`shoulder-center-width-v1` (#27, 2026-12-10).** Definida em `ml/src/traduzlibra_ml/normalize.py`, que é a referência para a versão TypeScript (#31) e para o teste de paridade (#30):

1. **Vaga de cada mão pelo pulso da pose.** O rótulo "Left"/"Right" do Hand Landmarker troca entre quadros e depende de a imagem estar espelhada. A mão vai para a vaga do pulso da pose (15 = esquerdo, 16 = direito da pessoa) mais próximo do seu ponto 0; com duas mãos, vale a combinação de menor distância total. Sem pose no quadro, usa o rótulo do MediaPipe.
2. **Pixels antes de tudo:** x·largura, y·altura, z·largura. Sem isso, a mesma pose daria números diferentes num vídeo 16:9 e numa câmera de celular 3:4.
3. **Referência:** centro = ponto médio dos ombros (pose 11 e 12); escala = distância entre eles. Pose ausente (ou ombros a menos de 1 px) → vale a última referência válida da sequência; antes da primeira, o quadro todo é zero.
4. **150 números por quadro:** mão esquerda (21 × xyz), mão direita (21 × xyz), pose `[0, 11, 12, 13, 14, 15, 16]` (7 × xyz), e três presenças (mão esquerda, mão direita, pose). Ausente = zeros.

Ajuste ao exemplo acima: a presença é **por mão e pela pose**, não por ponto, então `"features": ["x", "y", "z", "presence"]` vira uma descrição do vetor de 150 na exportação (#30).
