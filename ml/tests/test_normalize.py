import numpy as np
import pytest

from traduzlibra_ml.normalize import (
    FEATURES,
    HAND_POINTS,
    POSE_INDICES,
    assign_hands,
    normalize_sequence,
)

W, H = 200, 100
NAN = np.nan
HAND0 = 0
HAND1 = HAND_POINTS * 3
POSE0 = 2 * HAND_POINTS * 3


def pose_frame(left_shoulder=(80, 50), right_shoulder=(120, 50)) -> np.ndarray:
    """Pose em coordenadas do MediaPipe (0 a 1), a partir de pixels numa imagem 200×100."""
    p = np.zeros((33, 3))
    p[:, 0], p[:, 1] = 100 / W, 50 / H
    p[11, :2] = left_shoulder[0] / W, left_shoulder[1] / H
    p[12, :2] = right_shoulder[0] / W, right_shoulder[1] / H
    return p


def hand_at(x_px: float, y_px: float, z: float = 0.0) -> np.ndarray:
    h = np.zeros((HAND_POINTS, 3))
    h[:, 0], h[:, 1], h[:, 2] = x_px / W, y_px / H, z
    return h


def no_hand() -> np.ndarray:
    return np.full((HAND_POINTS, 3), NAN)


def test_ponto_conhecido_calculado_a_mao():
    # Ombros em (80,50) e (120,50): centro (100,50), largura 40 px.
    # Ponto em (140,30) com z = 0,1 → z em pixels = 0,1 × 200 = 20.
    hands = np.stack([hand_at(140, 30, 0.1), no_hand()])[None]
    out = normalize_sequence(hands, pose_frame()[None], W, H)
    assert out.shape == (1, FEATURES) == (1, 150)
    np.testing.assert_allclose(out[0, HAND0 : HAND0 + 3], [1.0, -0.5, 0.5], atol=1e-6)
    # ombro esquerdo (pose 11) vira (-0,5, 0); ombro direito (pose 12) vira (0,5, 0)
    i11 = POSE0 + POSE_INDICES.index(11) * 3
    i12 = POSE0 + POSE_INDICES.index(12) * 3
    np.testing.assert_allclose(out[0, i11 : i11 + 2], [-0.5, 0.0], atol=1e-6)
    np.testing.assert_allclose(out[0, i12 : i12 + 2], [0.5, 0.0], atol=1e-6)


def test_mao_ausente_vira_zeros_com_presenca_zero():
    hands = np.stack([hand_at(140, 30), no_hand()])[None]
    out = normalize_sequence(hands, pose_frame()[None], W, H)
    assert out[0, HAND1 : HAND1 + HAND_POINTS * 3].tolist() == [0.0] * (HAND_POINTS * 3)
    assert out[0, -3:].tolist() == [1.0, 0.0, 1.0]


def test_pose_ausente_usa_a_ultima_referencia():
    pose = np.stack([pose_frame(), np.full((33, 3), NAN)])
    hands = np.stack([np.stack([hand_at(140, 30), no_hand()])] * 2)
    out = normalize_sequence(hands, pose, W, H)
    np.testing.assert_allclose(out[1, HAND0 : HAND0 + 2], [1.0, -0.5], atol=1e-6)
    assert out[1, POSE0 : POSE0 + len(POSE_INDICES) * 3].tolist() == [0.0] * 21
    assert out[1, -3:].tolist() == [1.0, 0.0, 0.0]


def test_antes_da_primeira_referencia_o_quadro_e_zero():
    pose = np.stack([np.full((33, 3), NAN), pose_frame()])
    hands = np.stack([np.stack([hand_at(140, 30), no_hand()])] * 2)
    out = normalize_sequence(hands, pose, W, H)
    assert not out[0].any()
    assert out[1, -3] == 1.0


def test_ombros_colados_nao_servem_de_escala():
    pose = np.stack([pose_frame(), pose_frame((100, 50), (100, 50))])
    hands = np.stack([np.stack([hand_at(140, 30), no_hand()])] * 2)
    out = normalize_sequence(hands, pose, W, H)
    np.testing.assert_allclose(out[1, HAND0 : HAND0 + 2], [1.0, -0.5], atol=1e-6)
    assert out[1, -1] == 0.0


def test_mesma_cena_mais_longe_e_deslocada_da_o_mesmo_resultado():
    near = normalize_sequence(
        np.stack([hand_at(140, 30), hand_at(60, 70)])[None], pose_frame((80, 50), (120, 50))[None], W, H
    )
    # Pessoa com metade do tamanho, deslocada 30 px para a esquerda e 10 px para cima.
    far = normalize_sequence(
        np.stack([hand_at(80, 25), hand_at(40, 45)])[None], pose_frame((50, 35), (70, 35))[None], W, H
    )
    np.testing.assert_allclose(near[0, : HAND1 + 2], far[0, : HAND1 + 2], atol=1e-5)


def test_proporcao_da_imagem_nao_muda_o_resultado():
    # A mesma cena em pixels, descrita numa imagem 200×100 e numa 100×200.
    a = normalize_sequence(np.stack([hand_at(140, 30), no_hand()])[None], pose_frame()[None], W, H)
    hands_b = np.stack([hand_at(140, 30), no_hand()])
    pose_b = pose_frame()
    for arr in (hands_b, pose_b):
        arr[..., 0] *= W / 100
        arr[..., 1] *= H / 200
    hands_b[0, :, 2] *= W / 100  # z também está na escala da largura
    b = normalize_sequence(hands_b[None], pose_b[None], 100, 200)
    np.testing.assert_allclose(a, b, atol=1e-5)


def test_forma_errada_e_recusada():
    with pytest.raises(ValueError):
        normalize_sequence(np.zeros((1, 1, 21, 3)), np.zeros((1, 33, 3)), W, H)


def pose_with_wrists(left=(70, 80), right=(130, 80)) -> np.ndarray:
    p = pose_frame()
    p[15, :2] = left[0] / W, left[1] / H
    p[16, :2] = right[0] / W, right[1] / H
    return p


def test_vaga_da_mao_sai_do_pulso_da_pose_e_nao_do_rotulo():
    a, b = hand_at(128, 78), hand_at(72, 82)  # a perto do pulso direito, b do esquerdo
    out = assign_hands([a, b], pose_with_wrists(), ["Left", "Right"], W, H)
    np.testing.assert_allclose(out[0], b, atol=1e-6)
    np.testing.assert_allclose(out[1], a, atol=1e-6)


def test_uma_mao_so_vai_para_o_pulso_mais_proximo():
    out = assign_hands([hand_at(125, 75)], pose_with_wrists(), ["Left"], W, H)
    assert np.isnan(out[0]).all()
    np.testing.assert_allclose(out[1], hand_at(125, 75), atol=1e-6)


def test_sem_pose_usa_o_rotulo_do_mediapipe():
    a, b = hand_at(128, 78), hand_at(72, 82)
    out = assign_hands([a, b], None, ["Right", "Left"], W, H)
    np.testing.assert_allclose(out[1], a, atol=1e-6)
    np.testing.assert_allclose(out[0], b, atol=1e-6)


def test_sem_pose_e_rotulos_iguais_nao_perde_mao():
    a, b = hand_at(128, 78), hand_at(72, 82)
    out = assign_hands([a, b], None, ["Right", "Right"], W, H)
    assert not np.isnan(out).any()


def test_sem_maos():
    assert np.isnan(assign_hands([], pose_with_wrists(), [], W, H)).all()
