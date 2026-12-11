---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Detector de mãos e pose — interface HandTracker, MediaPipe sob demanda, assets fixados, histerese de presença e loop de quadros.
---

# web/src/hands — Mãos e pose

Decisão: [ADR-0005](../../adr/0005-reconhecimento-por-pontos-do-corpo.md) (pontos do corpo, não pixels). Medido: 27,5 fps no iPhone, 60 fps no desktop com GPU.

| Arquivo | Papel |
|---|---|
| `HandTracker.ts` | Tipos `Point`, `HandFrame` (`hands` 21 pontos por mão, `handedness`, `pose` 33 pontos ou null) e interface `load/detect/close`. `HAND_CONNECTIONS` para o esqueleto |
| `MediaPipeHandTracker.ts` | `import('@mediapipe/tasks-vision')` sob demanda; Hand Landmarker (2 mãos, confianças 0,5) em modo VIDEO; tenta GPU, cai para CPU; Pose Landmarker lite quando `withPose` (o app usa `true`). Mesmas opções de `ml/.../landmarks.py` |
| `assets.ts` | `MEDIAPIPE_VERSION = 1.3.0`, `ONNXRUNTIME_VERSION = 1.31.1` e URLs do WASM (jsDelivr) e dos `.task` (storage.googleapis.com). Conferido por `assets.test.ts` (contra o `package.json`) e `ml/tests/test_assets.py` |
| `HandPresence.ts` | Histerese: 2 quadros com mãos → `found`; 500 ms sem mãos → `lost` |
| `useHandTracking.ts` | Loop por `requestVideoFrameCallback` (ou `requestAnimationFrame`); chama `detect`, desenha, despacha `hands/found`/`hands/lost` e repassa o quadro a `onFrame(frame, t, w, h)`. Scheduler e relógio injetáveis nos testes |
| `drawHands.ts` | Desenha o esqueleto num `<canvas>` sobre o vídeo |
| `FakeHandTracker.ts` | Versão falsa |
| `index.ts` | Reexporta |

## Gotchas

- `timestampMs` precisa crescer a cada `detect` (modo VIDEO).
- ~15 MB de download na primeira vez que a câmera liga.
- Mudar a versão do MediaPipe exige mudar `package.json`, `assets.ts` e `ml/pyproject.toml` juntos (CI do `ml/` dispara com `assets.ts`).
- A CSP bloqueia a telemetria que o MediaPipe tenta mandar ao Google.

Testes: `HandPresence.test.ts`, `assets.test.ts`.
