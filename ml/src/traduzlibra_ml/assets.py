"""Modelos do MediaPipe usados no treino.

Precisam ser os mesmos arquivos ``.task`` que o app baixa (``web/src/hands/assets.ts``), para que
treino e app vejam pontos equivalentes (ADR-0005). ``tests/test_assets.py`` confere.
"""

import hashlib
import urllib.request
from pathlib import Path

from .paths import MODELS_DIR

MEDIAPIPE_VERSION = "1.3.0"

_MODELS = "https://storage.googleapis.com/mediapipe-models"
HAND_MODEL_URL = f"{_MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
POSE_MODEL_URL = f"{_MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"


def model_path(url: str, models_dir: Path = MODELS_DIR) -> Path:
    """Baixa o modelo uma vez para ``ml/data/mediapipe`` e devolve o caminho local."""
    target = models_dir / url.rsplit("/", 1)[-1]
    if not target.exists():
        models_dir.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(".part")
        urllib.request.urlretrieve(url, tmp)  # noqa: S310 (URL fixa acima)
        tmp.replace(target)
    return target


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()
