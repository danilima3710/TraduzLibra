import numpy as np
import torch

from traduzlibra_ml.dataset import Sample
from traduzlibra_ml.decoder import Decoder, DecoderConfig, outcome
from traduzlibra_ml.minds import parse_video
from traduzlibra_ml.normalize import FEATURES, HAND_POINTS
from traduzlibra_ml.temporal import (
    CLASSES,
    WINDOW,
    Padded,
    SignNet,
    TrainConfig,
    augment,
    calibrate,
    count_parameters,
    mirror,
    pad_rest,
    validation_signers,
    window_label,
)

N = CLASSES


def p(label: int, conf: float) -> np.ndarray:
    """Probabilidades com ``conf`` na classe ``label`` e o resto dividido entre as outras."""
    v = np.full(N, (1 - conf) / (N - 1))
    v[label] = conf
    return v


REST = p(0, 0.9)
CFG = DecoderConfig(smoothing_windows=1, min_consecutive=2, threshold=0.7)


def kinds(events):
    return [(e.kind, e.label) for e in events]


def test_emite_depois_de_janelas_seguidas():
    ev = Decoder(CFG).run([REST, p(5, 0.9), p(5, 0.9), p(5, 0.9), REST])
    assert kinds(ev) == [("candidate", 5), ("recognized", 5)]


def test_nao_repete_o_mesmo_sinal_sem_passar_pelo_repouso():
    seq = [p(5, 0.9)] * 6 + [REST] + [p(5, 0.9)] * 2
    recognized = [e for e in Decoder(CFG).run(seq) if e.kind == "recognized"]
    assert [e.window for e in recognized] == [1, 8]


def test_outro_sinal_libera_a_repeticao():
    seq = [p(5, 0.9)] * 2 + [p(7, 0.9)] * 2 + [p(5, 0.9)] * 2
    assert [e.label for e in Decoder(CFG).run(seq) if e.kind == "recognized"] == [5, 7, 5]


def test_movimento_sem_confianca_vira_nao_entendi():
    ev = Decoder(CFG).run([REST, p(5, 0.5), p(6, 0.5), p(5, 0.5), REST])
    assert kinds(ev) == [("rejected", 0)]
    assert ev[0].window == 4


def test_movimento_curto_demais_nao_vira_nao_entendi():
    assert Decoder(CFG).run([REST, p(5, 0.5), REST]) == []


def test_suavizacao_segura_um_pico_isolado():
    cfg = DecoderConfig(smoothing_windows=3, min_consecutive=2, threshold=0.7)
    seq = [REST, REST, p(5, 0.99), REST, REST]
    assert [e for e in Decoder(cfg).run(seq) if e.kind == "recognized"] == []


def test_resultado_de_um_video():
    ev = Decoder(CFG).run([REST, p(5, 0.9), p(5, 0.9), REST])
    assert outcome(ev, 5) == "certo"
    assert outcome(ev, 6) == "errado"
    assert outcome([], 5) == "nao_entendi"


def test_calibracao_escolhe_o_menor_limiar_com_poucos_erros():
    # 20 vídeos certos com confiança 0,95; 2 errados com 0,65 → limiar 0,7 corta os erros
    good = [np.array([REST, *[p(3, 0.95)] * 4, REST])] * 20
    bad = [np.array([REST, *[p(9, 0.65)] * 4, REST])] * 2
    threshold, counts = calibrate(good + bad, [2] * 22)  # rótulo 2 = classe 3
    assert threshold == 0.7
    assert counts["certo"] == 20 and counts["nao_entendi"] == 2


def sample(frames=40, signer=1) -> Sample:
    v = parse_video(f"Sinalizador{signer:02d}/Canon/07BancoSinalizador{signer:02d}-1.mp4")
    assert v is not None
    return Sample(v, np.zeros((frames, FEATURES), dtype=np.float32))


def test_repouso_antes_e_depois_e_rotulo_das_janelas():
    s = sample()
    s.x[:, FEATURES - 1] = 1
    s.x[:, 2 * HAND_POINTS * 3 + 5 * 3 + 1] = 1.5  # pulso esquerdo em repouso
    s.x[:, 2 * HAND_POINTS * 3 + 6 * 3 + 1] = 1.5  # pulso direito em repouso
    s.x[10:30, 2 * HAND_POINTS * 3 + 6 * 3 + 1] = 0.0  # levantado do quadro 10 ao 29
    padded = pad_rest(s)
    assert len(padded.x) == 40 + 2 * WINDOW
    assert padded.span == (8 + WINDOW, 32 + WINDOW)  # com 2 quadros de folga
    assert padded.label == 7
    assert window_label(padded, 0) == 0  # só repouso
    assert window_label(padded, padded.span[0]) == 7  # cobre o sinal inteiro
    assert window_label(padded, padded.span[0] - WINDOW + 6) is None  # pegou só o começo


def test_espelhar_duas_vezes_volta_ao_original_e_troca_as_maos():
    rng = np.random.default_rng(0)
    w = rng.normal(size=(WINDOW, FEATURES)).astype(np.float32)
    w[:, -3:] = [1, 0, 1]
    m = mirror(w)
    np.testing.assert_allclose(mirror(m), w)
    assert m[0, -3:].tolist() == [0, 1, 1]
    np.testing.assert_allclose(m[:, HAND_POINTS * 3], -w[:, 0])  # x do pulso esquerdo vira o direito


def test_aumento_mantem_zeros_de_mao_ausente():
    w = np.ones((WINDOW, FEATURES), dtype=np.float32)
    w[:, HAND_POINTS * 3 : 2 * HAND_POINTS * 3] = 0
    w[:, FEATURES - 2] = 0
    cfg = TrainConfig(mirror_p=0.0, hand_drop_p=0.0)
    out = augment(w, np.random.default_rng(1), cfg)
    assert not out[:, HAND_POINTS * 3 : 2 * HAND_POINTS * 3].any()
    assert out[:, -3:].tolist() == w[:, -3:].tolist()


def test_modelo_pequeno_e_saida_por_classe():
    model = SignNet(TrainConfig())
    assert count_parameters(model) < 2_000_000
    model.eval()
    assert model(torch.zeros(2, WINDOW, FEATURES)).shape == (2, CLASSES)


def test_pessoas_de_validacao_rodam_e_nunca_sao_a_de_teste():
    pool = [p for p in range(1, 13) if p != 12]
    assert validation_signers(pool, 12) == [1, 2]
    assert validation_signers([p for p in range(1, 13) if p != 5], 5) == [6, 7]


def test_padded_e_um_dataclass_simples():
    assert Padded(np.zeros((1, FEATURES)), (0, 1), 3).label == 3


def test_window_can_change_at_runtime():
    from traduzlibra_ml import temporal

    old = temporal.WINDOW
    try:
        temporal.set_window(24)
        assert list(temporal.window_starts(30)) == [0, 3, 6]
        model = temporal.SignNet()
        assert model(torch.zeros(1, 24, FEATURES)).shape == (1, CLASSES)
    finally:
        temporal.set_window(old)
    assert temporal.WINDOW == old == 20


def _padded(label: int, signer: int, value: float) -> Padded:
    """Repouso de WINDOW quadros, sinal de 15 quadros com valor ``value``, repouso de WINDOW quadros."""
    x = np.zeros((2 * WINDOW + 15, FEATURES), dtype=np.float32)
    x[:, -3:] = 1
    x[WINDOW : WINDOW + 15, 0] = value
    return Padded(x, (WINDOW, WINDOW + 15), label, signer)


def test_janela_de_emenda_rotula_pelo_sinal_que_domina():
    from traduzlibra_ml.temporal import seam_window

    rng = np.random.default_rng(0)
    a, b = _padded(3, 1, 1.0), _padded(7, 1, 2.0)
    labels = []
    for _ in range(300):
        got = seam_window(a, b, rng)
        if got is None:
            continue
        w, label = got
        assert w.shape == (WINDOW, FEATURES)
        assert label in (3, 7)
        # O sinal rotulado é o que mais aparece na janela.
        share = {3: np.mean(w[:, 0] == 1.0), 7: np.mean(w[:, 0] == 2.0)}
        assert share[label] > share[10 - label]
        labels.append(label)
    assert {3, 7} <= set(labels)


def test_sample_epoch_com_emendas_so_junta_a_mesma_pessoa():
    from traduzlibra_ml.temporal import sample_epoch

    rng = np.random.default_rng(0)
    padded = [_padded(1, 1, 1.0), _padded(2, 1, 2.0), _padded(3, 2, 3.0)]
    cfg = TrainConfig(positives_per_video=0, nones_per_video=0, seam_windows=4, mirror_p=0, hand_drop_p=0)
    xs, ys = sample_epoch(padded, rng, cfg)
    assert len(xs) == len(ys) > 0
    assert set(ys) <= {1, 2}  # a pessoa 2 tem um sinal só: não há com quem emendar
