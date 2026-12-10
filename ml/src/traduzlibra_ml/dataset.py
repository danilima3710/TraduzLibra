"""Carrega os pontos extraídos (#27) já normalizados, um exemplo por vídeo."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .landmarks import POINTS_DIR, VIDEOS_DIR, points_path
from .minds import SIGNS, Video, list_local
from .normalize import NAME as NORMALIZATION
from .normalize import normalize_sequence


@dataclass
class Sample:
    video: Video
    x: np.ndarray  # (T, 150), shoulder-center-width-v1

    @property
    def label(self) -> int:
        return self.video.sign_index - 1

    @property
    def signer(self) -> int:
        return self.video.signer


def load_sample(video: Video, root: Path = POINTS_DIR) -> Sample:
    with np.load(points_path(video, root)) as data:
        width, height = (int(v) for v in data["size"])
        x = normalize_sequence(data["hands"], data["pose"], width, height)
    return Sample(video, x)


def load_samples(root: Path = POINTS_DIR, videos_dir: Path = VIDEOS_DIR) -> list[Sample]:
    """Todos os vídeos com pontos, na ordem do disco (determinística)."""
    videos = [v for v in list_local(videos_dir) if points_path(v, root).exists()]
    if not videos:
        raise FileNotFoundError("nenhum ponto extraído: rode traduzlibra_ml.landmarks extrair")
    return [load_sample(v, root) for v in videos]


__all__ = ["NORMALIZATION", "SIGNS", "Sample", "load_sample", "load_samples"]
