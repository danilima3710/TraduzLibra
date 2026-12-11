import json

import numpy as np
import pytest

from traduzlibra_ml import gravacoes as g
from traduzlibra_ml.baseline import _WRIST_Y
from traduzlibra_ml.normalize import FEATURES

LABELS = ["NENHUM", "BANCO", "MAÇÃ"]
CONTRACT = {
    "modelVersion": "teste",
    "labels": LABELS,
    "input": {"windowFrames": 4, "strideFrames": 2, "fps": 15},
    "decoder": {"smoothingWindows": 1, "minConsecutive": 2, "threshold": 0.7},
}


def frame(t: float, wrist_y: float, hand_x: float = 0.5) -> dict:
    """Pessoa de frente: ombros em y=0,5, pulsos em ``wrist_y``; uma mão perto do pulso direito."""
    pose = [[0.5, 0.4, 0.0] for _ in range(33)]
    pose[11], pose[12] = [0.6, 0.5, 0.0], [0.4, 0.5, 0.0]
    pose[13], pose[14] = [0.62, 0.6, 0.0], [0.38, 0.6, 0.0]
    pose[15], pose[16] = [0.62, wrist_y, 0.0], [0.38, wrist_y, 0.0]
    hand = [[hand_x, wrist_y - 0.01 * i, 0.0] for i in range(21)]
    return {"t": t, "w": 640, "h": 480, "hands": [hand], "handedness": ["Left"], "pose": pose}


def recording(takes: list[dict], consent: bool = True) -> dict:
    return {
        "format": g.FORMAT,
        "version": g.VERSION,
        "person": "P01",
        "device": "webcam",
        "consent": {"measure": consent, "train": False, "publish": False},
        "seed": 1,
        "appVersion": "teste",
        "createdAt": "2027-01-01T00:00:00Z",
        "takes": takes,
    }


def take(block: str, signs: list[str], frames: list[dict], status: str = "ok", item: int = 1) -> dict:
    return {
        "item": item,
        "block": block,
        "signs": signs,
        "status": status,
        "startMs": 0,
        "endMs": 1,
        "frames": frames,
    }


# Ombro em y=0,5 e largura de ombro 0,2 × 640 px = 128 px; y normalizado = (y - 0,5) × 480 / 128.
RAISED, REST = 0.55, 0.95  # 0,19 e 1,69 larguras de ombro abaixo dos ombros


def test_load_recording_ignora_descartadas_e_exige_consentimento(tmp_path):
    path = tmp_path / "a.json"
    path.write_text(
        json.dumps(recording([take("com-pausa", ["BANCO"], [], "descartada"), take("fora", [], [])]))
    )
    rec = g.load_recording(path)
    assert [t.block for t in rec.takes] == ["fora"] and rec.person == "P01"

    path.write_text(json.dumps(recording([], consent=False)))
    with pytest.raises(ValueError, match="consentimento"):
        g.load_recording(path)
    path.write_text(json.dumps({**recording([]), "version": 99}))
    with pytest.raises(ValueError, match="formato"):
        g.load_recording(path)


def test_take_features_reamostra_a_15_qps_e_normaliza():
    frames = [frame(i * 1000 / 30, REST) for i in range(60)]  # 2 s a 30 qps
    x = g.take_features(frames)
    assert x.shape == (30, FEATURES)
    assert x[0, _WRIST_Y[0]] == pytest.approx((REST - 0.5) * 480 / 128, abs=1e-4)
    assert x[0, FEATURES - 1] == 1  # pose encontrada


def test_raised_spans_separa_sinais_pela_altura_do_pulso():
    ys = [REST] * 10 + [RAISED] * 8 + [REST] * 10 + [RAISED] * 6 + [REST] * 2 + [RAISED] * 6 + [REST] * 10
    x = g.take_features([frame(i * 1000 / 15, y) for i, y in enumerate(ys)])
    assert g.raised_spans(x) == [(8, 20), (26, 44)]  # a pausa de 2 quadros não separa


def test_lcs_e_latencias():
    assert g.lcs(["A", "B", "C"], ["A", "C", "B"]) == 2
    events = [(20, "BANCO"), (40, "MAÇÃ")]
    spans = [(10, 18), (28, 36)]
    assert g.latencies(events, ["BANCO", "MAÇÃ"], spans, "com-pausa", 15) == pytest.approx([2 / 15, 4 / 15])
    assert g.latencies(events, ["BANCO", "MAÇÃ"], spans, "sem-pausa", 15) == pytest.approx([4 / 15])


def fake_classify(windows: np.ndarray) -> np.ndarray:
    """BANCO quando o pulso está levantado e a mão está à direita; MAÇÃ à esquerda; senão NENHUM."""
    out = np.zeros((len(windows), 3), dtype=np.float32)
    for i, w in enumerate(windows):
        raised = np.mean(w[:, _WRIST_Y[0]]) < 1.1
        right = np.mean(w[:, 0]) > 0  # x do pulso da mão esquerda, normalizado pelo centro dos ombros
        out[i, (1 if right else 2) if raised else 0] = 1.0
    return out


def test_mede_uma_sequencia_com_pausa_de_ponta_a_ponta(tmp_path):
    ys = (
        [(REST, 0.5)] * 8
        + [(RAISED, 0.55)] * 10
        + [(REST, 0.5)] * 8
        + [(RAISED, 0.45)] * 10
        + [(REST, 0.5)] * 10
    )
    frames = [frame(i * 1000 / 15, y, hx) for i, (y, hx) in enumerate(ys)]
    path = tmp_path / "P01.json"
    path.write_text(
        json.dumps(
            recording([take("com-pausa", ["BANCO", "MAÇÃ"], frames), take("repouso", [], frames[:8], item=2)])
        )
    )
    model = g.AppModel.from_contract(CONTRACT, fake_classify)

    results = g.measure([path], model, log=lambda *_: None)
    seq, rest = results
    assert seq.recognized == ["BANCO", "MAÇÃ"] and seq.in_order == 2 and seq.wrong == 0
    assert len(seq.latencies) == 2 and all(abs(v) < 1 for v in seq.latencies)
    assert rest.recognized == []

    text = g.report(results, model)
    assert "| **Total** | 1 | 100,0% | 100,0% | 0,00 | 0,0% (1) |" in text
    assert "atingida" in text


def test_carrega_o_modelo_publicado_no_app():
    model = g.AppModel.load()
    assert model.labels[0] == "NENHUM" and len(model.labels) == 21
    probs = model.classify(np.zeros((2, model.window, FEATURES), dtype=np.float32))
    assert probs.shape == (2, 21)
    np.testing.assert_allclose(probs.sum(axis=1), 1, atol=1e-5)
    assert model.recognize(np.zeros((model.window - 1, FEATURES), dtype=np.float32)) == []
