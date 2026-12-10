"""O treino precisa usar os mesmos modelos e a mesma versão do MediaPipe que o app (ADR-0005)."""

import re

from traduzlibra_ml.assets import HAND_MODEL_URL, MEDIAPIPE_VERSION, POSE_MODEL_URL
from traduzlibra_ml.paths import WEB_ASSETS_TS


def _web_constants() -> dict[str, str]:
    source = WEB_ASSETS_TS.read_text(encoding="utf-8")
    values = dict(re.findall(r"export const (\w+) = '([^']*)'", source))
    models = re.search(r"const MODELS = '([^']*)'", source)
    assert models, "MODELS não encontrado em assets.ts"
    for name, template in re.findall(r"export const (\w+) = `([^`]*)`", source):
        values[name] = template.replace("${MODELS}", models.group(1)).replace(
            "${MEDIAPIPE_VERSION}", values.get("MEDIAPIPE_VERSION", "")
        )
    return values


def test_mesma_versao_do_mediapipe_que_o_app():
    assert _web_constants()["MEDIAPIPE_VERSION"] == MEDIAPIPE_VERSION


def test_mesmos_modelos_que_o_app():
    web = _web_constants()
    assert web["HAND_MODEL_URL"] == HAND_MODEL_URL
    assert web["POSE_MODEL_URL"] == POSE_MODEL_URL


def test_versao_instalada_e_a_fixada():
    import mediapipe

    assert mediapipe.__version__ == MEDIAPIPE_VERSION
