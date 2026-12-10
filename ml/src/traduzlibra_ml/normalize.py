"""Normalização ``shoulder-center-width-v1`` (ADR-0005, ADR-0008, issue #27).

Transforma os pontos crus do MediaPipe em 150 números por quadro, iguais no treino e no app.
O app (TypeScript) precisa repetir exatamente estes passos; o teste de paridade (#30) confere.

Entrada por quadro, em coordenadas do MediaPipe (x e y de 0 a 1 em relação à imagem):

- ``hands``: (2, 21, 3), na ordem **mão esquerda, mão direita da pessoa** (ver :func:`assign_hands`),
  NaN quando a mão não foi encontrada;
- ``pose``: (33, 3), NaN quando a pose não foi encontrada;
- ``width`` e ``height`` da imagem dada ao MediaPipe.

Passos:

1. **Pixels.** x·largura, y·altura, z·largura (o z do MediaPipe usa a escala do x). Assim a conta não
   depende da proporção da imagem (vídeo 16:9 no treino, câmera 3:4 no celular).
2. **Referência.** Centro = ponto médio dos ombros (pose 11 e 12, só x e y); escala = distância entre
   eles. Se a pose faltar no quadro, vale a última referência válida da sequência. Antes da primeira
   referência válida, o quadro inteiro vira zeros.
3. **Pontos.** (x − centro) / escala, (y − centro) / escala, z / escala.
4. **Vetor de 150**: mão esquerda (21 × xyz), mão direita (21 × xyz), pose ``POSE_INDICES`` (7 × xyz),
   presença da mão esquerda, da mão direita e da pose (0 ou 1). Mão ou pose ausente = zeros.
"""

from __future__ import annotations

import numpy as np

NAME = "shoulder-center-width-v1"

HAND_POINTS = 21
#: Nariz, ombros, cotovelos e pulsos (índices do Pose Landmarker).
POSE_INDICES = (0, 11, 12, 13, 14, 15, 16)
LEFT_SHOULDER, RIGHT_SHOULDER = 11, 12
LEFT_WRIST, RIGHT_WRIST = 15, 16
FEATURES = 2 * HAND_POINTS * 3 + len(POSE_INDICES) * 3 + 3  # 150

#: Ombros mais próximos que isto (em pixels) não servem de escala.
MIN_SHOULDER_WIDTH_PX = 1.0


def assign_hands(
    hands: list[np.ndarray], pose: np.ndarray | None, labels: list[str], width: int, height: int
) -> np.ndarray:
    """Põe cada mão detectada na vaga da mão esquerda (0) ou direita (1) da pessoa.

    O rótulo "Left"/"Right" do Hand Landmarker troca de um quadro para outro e depende de a imagem
    estar espelhada. Por isso a vaga sai do **pulso da pose mais próximo** do pulso da mão (ponto 0),
    medido em pixels. Com duas mãos, escolhe a combinação de menor distância total. Sem pose, usa o
    rótulo do MediaPipe como está.

    Devolve (2, 21, 3) com NaN na vaga vazia.
    """
    out = np.full((2, HAND_POINTS, 3), np.nan, dtype=np.float32)
    if not hands:
        return out
    scale = np.array([width, height], dtype=np.float64)
    wrists = None
    if pose is not None and not np.isnan(pose[[LEFT_WRIST, RIGHT_WRIST], :2]).any():
        wrists = pose[[LEFT_WRIST, RIGHT_WRIST], :2] * scale

    if wrists is None:
        for hand, label in zip(hands[:2], labels[:2], strict=True):
            slot = 0 if label == "Left" else 1
            if np.isnan(out[slot]).all():
                out[slot] = hand
            else:
                out[1 - slot] = hand
        return out

    dist = np.array([[np.linalg.norm(h[0, :2] * scale - w) for w in wrists] for h in hands[:2]])
    if len(dist) == 1:
        out[int(np.argmin(dist[0]))] = hands[0]
    elif dist[0, 0] + dist[1, 1] <= dist[0, 1] + dist[1, 0]:
        out[0], out[1] = hands[0], hands[1]
    else:
        out[0], out[1] = hands[1], hands[0]
    return out


def normalize_sequence(hands: np.ndarray, pose: np.ndarray, width: int, height: int) -> np.ndarray:
    """Aplica ``shoulder-center-width-v1`` a uma sequência.

    ``hands``: (T, 2, 21, 3); ``pose``: (T, 33, 3) ou (T, 33, 4) (a 4ª coluna, visibilidade, é
    ignorada). Devolve (T, 150) em float32.
    """
    hands = np.asarray(hands, dtype=np.float64)
    pose = np.asarray(pose, dtype=np.float64)[..., :3]
    if hands.shape[1:] != (2, HAND_POINTS, 3) or pose.shape[1:] != (33, 3) or len(hands) != len(pose):
        raise ValueError(f"formas inesperadas: hands {hands.shape}, pose {pose.shape}")
    px = np.array([width, height, width], dtype=np.float64)

    out = np.zeros((len(hands), FEATURES), dtype=np.float32)
    center: np.ndarray | None = None
    scale = 0.0
    for t in range(len(hands)):
        p = pose[t] * px
        shoulders = p[[LEFT_SHOULDER, RIGHT_SHOULDER], :2]
        pose_ok = not np.isnan(p[list(POSE_INDICES)]).any()
        if not np.isnan(shoulders).any():
            width_px = float(np.linalg.norm(shoulders[0] - shoulders[1]))
            if width_px >= MIN_SHOULDER_WIDTH_PX:
                center, scale = shoulders.mean(axis=0), width_px
            else:
                pose_ok = False
        else:
            pose_ok = False
        if center is None:
            continue

        def norm(points: np.ndarray, c: np.ndarray = center, s: float = scale) -> np.ndarray:
            q = points.copy()
            q[:, :2] -= c
            return q / s

        row = out[t]
        for slot in (0, 1):
            h = hands[t, slot] * px
            if not np.isnan(h).any():
                start = slot * HAND_POINTS * 3
                row[start : start + HAND_POINTS * 3] = norm(h).ravel()
                row[FEATURES - 3 + slot] = 1.0
        if pose_ok:
            start = 2 * HAND_POINTS * 3
            row[start : start + len(POSE_INDICES) * 3] = norm(p[list(POSE_INDICES)]).ravel()
            row[FEATURES - 1] = 1.0
    return out
