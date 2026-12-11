import numpy as np

from traduzlibra_ml import temporal
from traduzlibra_ml.baseline import active_span
from traduzlibra_ml.dataset import Sample
from traduzlibra_ml.decoder import DecoderConfig
from traduzlibra_ml.fluidez import Clip, latency_seconds, measure, sequence_clip, variant_key
from traduzlibra_ml.minds import parse_video
from traduzlibra_ml.normalize import FEATURES, HAND_POINTS

_RIGHT_WRIST_Y = 2 * HAND_POINTS * 3 + 6 * 3 + 1
_LEFT_WRIST_Y = 2 * HAND_POINTS * 3 + 5 * 3 + 1


def sample(sign: int, raised: tuple[int, int], frames: int = 40, value: float = 0.0) -> Sample:
    """Vídeo com o pulso direito levantado em ``raised`` e os pontos valendo ``value`` no resto."""
    v = parse_video(f"Sinalizador01/Canon/{sign:02d}BancoSinalizador01-1.mp4")
    assert v is not None
    x = np.full((frames, FEATURES), value, dtype=np.float32)
    x[:, FEATURES - 3 :] = 1
    x[:, _LEFT_WRIST_Y] = 1.5
    x[:, _RIGHT_WRIST_Y] = 1.5
    x[raised[0] : raised[1], _RIGHT_WRIST_Y] = 0.0
    return Sample(v, x)


def test_sequencia_com_pausa_e_repouso():
    a, b = sample(3, (10, 30), value=0.1), sample(5, (5, 25), value=0.2)
    clip = sequence_clip([a, b], gap=4, window=6)

    len_a = active_span(a.x)[1] - active_span(a.x)[0]
    len_b = active_span(b.x)[1] - active_span(b.x)[0]
    assert clip.spans == [(6, 6 + len_a), (6 + len_a + 4, 6 + len_a + 4 + len_b)]
    assert len(clip.x) == 6 + len_a + 4 + len_b + 6
    assert clip.labels == [a.label + 1, b.label + 1]

    # A pausa vai de um sinal ao outro em linha reta.
    bridge = clip.x[6 + len_a : 6 + len_a + 4, 0]
    assert np.all(np.diff(bridge) > 0) and bridge.min() > 0.1 and bridge.max() < 0.2


def test_corte_tira_a_subida_e_a_descida():
    a = sample(3, (10, 30))
    full = sequence_clip([a, a], gap=3, window=6)
    trimmed = sequence_clip([a, a], gap=3, window=6, trim=0.2)
    width = full.spans[0][1] - full.spans[0][0]
    assert trimmed.spans[0][1] - trimmed.spans[0][0] == width - 2 * round(width * 0.2)


def test_atraso_conta_do_fim_do_sinal_ao_fim_da_janela():
    # Janela 4 começa no quadro 4 × STRIDE e termina 30 quadros depois; o sinal acabou no quadro 30.
    assert latency_seconds(4, 30, 30) == (4 * temporal.STRIDE + 30 - 30) / 15


def one_hot(label: int, n: int = temporal.CLASSES) -> np.ndarray:
    v = np.full(n, 0.01)
    v[label] = 1 - 0.01 * (n - 1)
    return v


def test_mede_videos_isolados_e_sequencias():
    rest = one_hot(0)
    isolated = [(np.array([rest, one_hot(4), one_hot(4), rest]), Clip(np.zeros((1, 1)), [(0, 30)], [4]))]
    key = variant_key(0.0, 3)
    sequences = {
        key: [
            (np.array([rest, one_hot(4), one_hot(4), rest, one_hot(7), one_hot(7)]), Clip(None, [], [4, 7])),
            (np.array([rest, one_hot(4), one_hot(4), rest, one_hot(9), one_hot(9)]), Clip(None, [], [4, 7])),
        ]
    }
    r = measure(isolated, sequences, window=30, config=DecoderConfig(1, 2, 0.8))
    assert (r.certo, r.errado, r.nao_entendi) == (1.0, 0.0, 0.0)
    assert r.latency_median == latency_seconds(2, 30, 30)
    assert r.sequences[key] == 0.5
    assert r.sequence_wrong[key] == 0.5
