from pathlib import Path

import numpy as np

from traduzlibra_ml.landmarks import (
    Resampler,
    VideoQuality,
    measure,
    points_path,
    quality_markdown,
    save,
)
from traduzlibra_ml.minds import parse_video


def take_all(timestamps, fps=15):
    r = Resampler(fps)
    return [t for t in timestamps if r.take(t)]


def test_reamostra_30_quadros_por_segundo_para_15():
    ts = [i * 1000 / 30 for i in range(30)]
    assert take_all(ts) == ts[::2]


def test_reamostra_pelo_carimbo_e_nao_por_contagem():
    # 30,3 quadros/s: em 10 s, "um sim, um não" daria 152 quadros; pelo tempo são 150.
    ts = [i * 1000 / 30.3 for i in range(303)]
    kept = take_all(ts)
    assert len(kept) == 150
    gaps = np.diff(kept)
    frame = 1000 / 30.3
    assert gaps.min() > frame and gaps.max() <= 3 * frame + 1e-6  # no máximo 2 quadros pulados


def test_video_mais_lento_que_15_usa_todos_os_quadros():
    ts = [i * 100 for i in range(10)]  # 10 quadros/s
    assert take_all(ts) == ts


def video(name="Sinalizador03/Canon/07BancoSinalizador03-2.mp4"):
    v = parse_video(name)
    assert v is not None
    return v


def fake_points(frames: int, hand_frames: range, wrist_y: float = 0.5) -> dict[str, np.ndarray]:
    hands = np.full((frames, 2, 21, 3), np.nan, dtype=np.float32)
    hands[hand_frames.start : hand_frames.stop, 1] = 0.5
    pose = np.full((frames, 33, 4), 0.5, dtype=np.float32)
    pose[:, [15, 16], 1] = wrist_y
    return {
        "t_ms": np.arange(frames, dtype=np.float32) * 66.7,
        "hands": hands,
        "hands_found": (~np.isnan(hands).any(axis=(2, 3))).sum(axis=1).astype(np.int8),
        "pose": pose,
        "size": np.array([640, 360], dtype=np.int32),
    }


def test_pontos_vao_para_a_pasta_da_pessoa(tmp_path: Path):
    target = points_path(video(), tmp_path)
    assert target == tmp_path / "Sinalizador03" / "07BancoSinalizador03-2.npz"


def test_medicao_separa_mao_fora_da_imagem_de_mao_perdida(tmp_path: Path):
    v = video()
    save(fake_points(10, range(2, 6)), points_path(v, tmp_path))
    q = measure(v, tmp_path)
    assert (q.frames, q.no_hand, q.both_hands, q.no_pose) == (10, 6, 0, 0)
    # os dois pulsos estão dentro da imagem: a mão esquerda falta nos 10 quadros, a direita em 6
    assert q.lost == 10

    v2 = video("Sinalizador03/Canon/07BancoSinalizador03-3.mp4")
    save(fake_points(10, range(2, 6), wrist_y=1.2), points_path(v2, tmp_path))
    assert measure(v2, tmp_path).lost == 0  # pulsos abaixo da imagem: mão em repouso, não perdida
    assert not list(tmp_path.rglob("*.tmp.npz"))


def test_relatorio_marca_video_suspeito():
    rows = [
        VideoQuality(video(), frames=60, no_hand=20, both_hands=30, no_pose=0, lost=5),
        VideoQuality(video("Sinalizador03/Canon/08BanheiroSinalizador03-1.mp4"), 50, 48, 0, 1, 40),
    ]
    text = quality_markdown(rows, missing=3)
    assert "**2 vídeos** com pontos, 110 quadros" in text
    assert "**3 vídeos sem pontos.**" in text
    assert "| 03 | 2 | 110 | 61,8% | 40,9% | 27,3% | 0,9% | 1 |" in text
    # o pior vídeo aparece primeiro na lista
    worst = text.index("`08BanheiroSinalizador03-1.mp4`")
    assert worst < text.index("`07BancoSinalizador03-2.mp4`")
