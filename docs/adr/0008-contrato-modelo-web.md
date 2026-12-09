# ADR-0008 — Contrato versionado entre o treino e o app

- **Status:** Proposto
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
