"""Caminhos do projeto. Tudo em ``ml/data`` fica fora do git (ADR-0009)."""

from pathlib import Path

ML_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = ML_ROOT.parent
DATA_DIR = ML_ROOT / "data"
MODELS_DIR = DATA_DIR / "mediapipe"
REPORTS_DIR = ML_ROOT / "reports"
WEB_ASSETS_TS = REPO_ROOT / "web" / "src" / "hands" / "assets.ts"
