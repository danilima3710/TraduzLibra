import numpy as np
import pytest

from traduzlibra_ml.baseline import _WRIST_Y, ACTIVE_WRIST_Y, SUMMARY_SIZE, active_span, summarize
from traduzlibra_ml.dataset import Sample
from traduzlibra_ml.evaluate import leave_one_signer_out
from traduzlibra_ml.minds import SIGNS, parse_video
from traduzlibra_ml.normalize import FEATURES


def sample(signer: int, sign: int, take: int = 1, frames: int = 10) -> Sample:
    name = SIGNS[sign - 1].replace("ç", "c").replace("ã", "a").replace("é", "e")
    v = parse_video(f"Sinalizador{signer:02d}/Canon/{sign:02d}{name}Sinalizador{signer:02d}-{take}.mp4")
    assert v is not None
    return Sample(v, np.zeros((frames, FEATURES), dtype=np.float32))


def toy_base() -> list[Sample]:
    return [sample(p, s, t) for p in (1, 2, 3) for s in (1, 2, 3) for t in (1, 2)]


def test_a_pessoa_de_teste_nunca_chega_ao_treino():
    seen = []

    def fit(train, seed):
        seen.append({s.signer for s in train})
        return (lambda test: np.array([s.label for s in test])), {}

    ev = leave_one_signer_out(toy_base(), fit, "perfeito")
    assert [f.signer for f in ev.folds] == [1, 2, 3]
    assert seen == [{2, 3}, {1, 3}, {1, 2}]
    assert ev.mean == 1.0 and ev.std == 0.0


def test_acerto_por_rodada_matriz_e_sinal_sem_video():
    def fit(train, seed):
        # erra o sinal 2 (índice 1) da pessoa 2, chutando o sinal 1
        def predict(test):
            return np.array([0 if (s.signer == 2 and s.label == 1) else s.label for s in test])

        return predict, {"C": 1}

    ev = leave_one_signer_out(toy_base(), fit, "toy", seed=7)
    np.testing.assert_allclose(ev.accuracies, [1.0, 4 / 6, 1.0])
    assert ev.worst.signer == 2
    m = ev.confusion()
    assert m.sum() == 18 and m[1, 0] == 2 and m[1, 1] == 4
    recall = ev.per_sign()
    assert recall[0] == 1.0 and recall[1] == pytest.approx(4 / 6)
    assert np.isnan(recall[5])  # sinal sem nenhum vídeo: sem acerto, não 0%
    text = ev.to_markdown({1: 0.1, 2: 0.5, 3: 0.2})
    assert "Acerto médio com pessoa não vista: 88,9%" in text
    assert "| 02 | 6 | 3 | 66,7% | C=1 | 50,0% |" in text
    assert "Semente 7" in text


def test_so_algumas_rodadas():
    def fit(train, seed):
        return (lambda test: np.zeros(len(test), dtype=int)), {}

    ev = leave_one_signer_out(toy_base(), fit, "parcial", signers=[3])
    assert [f.signer for f in ev.folds] == [3]
    with pytest.raises(ValueError):
        leave_one_signer_out(toy_base(), fit, "x", signers=[9])


def with_wrist(heights: list[float]) -> np.ndarray:
    x = np.zeros((len(heights), FEATURES), dtype=np.float32)
    x[:, FEATURES - 1] = 1.0  # pose presente
    x[:, _WRIST_Y[0]] = 1.5  # mão esquerda em repouso
    x[:, _WRIST_Y[1]] = heights
    return x


def test_trecho_ativo_vem_da_altura_do_pulso_com_folga():
    rest, up = 1.5, ACTIVE_WRIST_Y - 0.5
    x = with_wrist([rest] * 5 + [up] * 4 + [rest] * 6)
    assert active_span(x) == (3, 11)


def test_sem_pulso_levantado_vale_o_video_todo():
    assert active_span(with_wrist([1.5] * 7)) == (0, 7)


def test_resumo_ignora_mao_ausente():
    x = with_wrist([0.0] * 6)
    x[:3, 0] = 9.0  # x do pulso da mão esquerda, presente só nos 3 primeiros quadros
    x[:3, FEATURES - 3] = 1.0
    x[3:, 0] = 0.0
    v = summarize(x)
    assert v.shape == (SUMMARY_SIZE,)
    # 1º terço (quadros 0–1): mão presente com x = 9; 3º terço (4–5): mão ausente → 0 e presença 0
    assert v[0] == 9.0
    assert v[2 * FEATURES] == 0.0 and v[2 * FEATURES + FEATURES - 3] == 0.0
    assert v[-1] == pytest.approx(6 / 15)
