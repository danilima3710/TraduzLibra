"""Exporta o modelo para o app: ``model.onnx`` + ``model.json`` (ADR-0008, issue #30).

Gera ``web/public/models/<versão>/`` e os casos do teste de paridade em
``web/src/recognition/fixtures/parity-<versão>.json``: quadros crus no formato que o MediaPipe entrega
ao app, os 150 números esperados por quadro, as probabilidades esperadas de cada janela e os eventos
esperados do decodificador. O teste do ``web/`` refaz tudo em TypeScript e compara.

Uso::

    uv run python -m traduzlibra_ml.export --modelo data/modelos/2026.12.1.pt --versao 2026.12.1

A janela e o decodificador vêm do checkpoint (``temporal treinar``).
"""

from __future__ import annotations

import argparse
import json
import subprocess
from collections.abc import Iterable
from dataclasses import asdict
from pathlib import Path

import numpy as np
import torch
from torch import nn

from . import temporal
from .assets import MEDIAPIPE_VERSION
from .dataset import load_sample
from .decoder import Decoder, DecoderConfig
from .landmarks import TARGET_FPS, points_path
from .minds import CITATION, DOI, LICENSE, RECORD_URL, list_local
from .normalize import NAME as NORMALIZATION
from .normalize import POSE_INDICES, assign_hands, normalize_sequence
from .paths import REPO_ROOT
from .temporal import LABELS, STRIDE, load_checkpoint, pad_rest, window_starts

SCHEMA_VERSION = 1
OPSET = 17
WEB_MODELS = REPO_ROOT / "web" / "public" / "models"
WEB_FIXTURES = REPO_ROOT / "web" / "src" / "recognition" / "fixtures"

#: Como cada sinal aparece em português no app (e vai para o avatar).
LABELS_PT = {
    "NENHUM": "",
    "Acontecer": "acontecer",
    "Aluno": "aluno",
    "Amarelo": "amarelo",
    "América": "América",
    "Aproveitar": "aproveitar",
    "Bala": "bala",
    "Banco": "banco",
    "Banheiro": "banheiro",
    "Barulho": "barulho",
    "Cinco": "cinco",
    "Conhecer": "conhecer",
    "Espelho": "espelho",
    "Esquina": "esquina",
    "Filho": "filho",
    "Maçã": "maçã",
    "Medo": "medo",
    "Ruim": "ruim",
    "Sapo": "sapo",
    "Vacina": "vacina",
    "Vontade": "vontade",
}


def label_ids() -> list[str]:
    return [name.upper() for name in LABELS]


class WithSoftmax(nn.Module):
    def __init__(self, model: nn.Module) -> None:
        super().__init__()
        self.model = model

    def forward(self, points: torch.Tensor) -> torch.Tensor:
        return torch.softmax(self.model(points), dim=-1)


def export_onnx(model: nn.Module, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    wrapped = WithSoftmax(model).eval()
    torch.onnx.export(
        wrapped,
        (torch.zeros(1, temporal.WINDOW, 150),),
        str(target),
        input_names=["points"],
        output_names=["probs"],
        dynamic_axes={"points": {0: "batch"}, "probs": {0: "batch"}},
        opset_version=OPSET,
        dynamo=False,
    )


def onnx_probs(path: Path, windows: np.ndarray) -> np.ndarray:
    import onnxruntime as ort

    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    return session.run(["probs"], {"points": windows.astype(np.float32)})[0]


def git_commit() -> str:
    try:
        return subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"], cwd=REPO_ROOT, capture_output=True, text=True, check=True
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "desconhecido"


def decoder_config(meta: dict) -> DecoderConfig:
    """O decodificador com que o modelo foi calibrado; checkpoints antigos (2026.12.0) usavam média de 3."""
    saved = meta.get("decoder", {"smoothing_windows": 3, "min_consecutive": 2})
    return DecoderConfig(**saved, threshold=meta["threshold"])


def contract(version: str, meta: dict) -> dict:
    ids = label_ids()
    return {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": version,
        "trainedOn": {
            "dataset": "MINDS-Libras",
            "commit": git_commit(),
            "report": "ml/reports/fluidez.md",  # janela e decodificador do app (#44, #48)
        },
        "input": {
            "fps": TARGET_FPS,
            "windowFrames": temporal.WINDOW,
            "strideFrames": STRIDE,
            "featureCount": 150,
            "landmarks": {"hands": 21, "poseIndices": list(POSE_INDICES)},
            "normalization": NORMALIZATION,
            "mediapipe": {"package": "@mediapipe/tasks-vision", "version": MEDIAPIPE_VERSION},
        },
        "output": {"name": "probs", "noneLabel": ids[0]},
        "labels": ids,
        "labelsPt": {i: LABELS_PT[name] for i, name in zip(ids, LABELS, strict=True) if LABELS_PT[name]},
        "decoder": {
            "smoothingWindows": decoder_config(meta).smoothing_windows,
            "minConsecutive": decoder_config(meta).min_consecutive,
            "threshold": meta["threshold"],
        },
        "credits": {"dataset": CITATION, "license": LICENSE.upper(), "doi": DOI, "url": RECORD_URL},
    }


def parity_case(video, rng: np.random.Generator, frames: int) -> dict:
    """Um vídeo da base no formato cru do app, embaralhando a ordem e o rótulo das mãos."""
    with np.load(points_path(video)) as data:
        hands, pose, (width, height) = data["hands"][:frames], data["pose"][:frames, :, :3], data["size"]
    raw = []
    for t in range(len(hands)):
        found = [hands[t, i] for i in range(2) if not np.isnan(hands[t, i]).any()]
        order = rng.permutation(len(found))
        detected = [found[i] for i in order]
        labels = [str(rng.choice(["Left", "Right"])) for _ in detected]
        pose_t = None if np.isnan(pose[t]).any() else pose[t]
        raw.append(
            {
                "hands": [np.round(h, 5).tolist() for h in detected],
                "handedness": labels,
                "pose": None if pose_t is None else np.round(pose_t, 5).tolist(),
            }
        )
    # A paridade usa os pontos arredondados que vão no JSON.
    rounded = [
        assign_hands(
            [np.array(h, dtype=np.float32) for h in f["hands"]],
            None if f["pose"] is None else np.array(f["pose"]),
            f["handedness"],
            int(width),
            int(height),
        )
        for f in raw
    ]
    pose_arr = np.stack([np.full((33, 3), np.nan) if f["pose"] is None else np.array(f["pose"]) for f in raw])
    features = normalize_sequence(np.stack(rounded), pose_arr, int(width), int(height))
    return {
        "video": Path(video.path).name,
        "width": int(width),
        "height": int(height),
        "frames": raw,
        "features": np.round(features, 5).tolist(),
    }


def build_fixtures(onnx_path: Path, meta: dict, version: str, frames: int = 36) -> dict:
    rng = np.random.default_rng(0)
    videos = list_local()
    chosen = [videos[i] for i in (5, len(videos) // 2)]
    cases = []
    cfg = decoder_config(meta)
    window = temporal.WINDOW
    for v in chosen:
        case = parity_case(v, rng, frames)
        x = np.array(case["features"], dtype=np.float32)
        starts = list(range(0, len(x) - window + 1, STRIDE))
        probs = onnx_probs(onnx_path, np.stack([x[s : s + window] for s in starts]))
        probs = np.round(probs, 5)  # o JSON leva 5 casas; os eventos saem delas
        events = Decoder(cfg).run(probs)
        case["windowStarts"] = starts
        case["probs"] = probs.tolist()
        case["events"] = [asdict(e) | {"confidence": round(e.confidence, 6)} for e in events]
        cases.append(case)
    # Decodificador: vídeos inteiros com repouso antes e depois, como na câmera.
    decoder_cases = []
    for v in [videos[i] for i in (40, 300, 700, 1000)]:
        x = pad_rest(load_sample(v)).x
        probs = onnx_probs(onnx_path, np.stack([x[s : s + window] for s in window_starts(len(x))]))
        probs = np.round(probs, 5)  # o JSON leva 5 casas; os eventos saem delas
        decoder_cases.append(
            {
                "video": Path(v.path).name,
                "probs": probs.tolist(),
                "events": [
                    asdict(e) | {"confidence": round(e.confidence, 5)} for e in Decoder(cfg).run(probs)
                ],
            }
        )
    return {
        "modelVersion": version,
        "normalization": NORMALIZATION,
        "decoder": asdict(cfg),
        "cases": cases,
        "decoderCases": decoder_cases,
    }


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.export", description=__doc__.split("\n")[0])
    parser.add_argument("--modelo", type=Path, required=True, help="checkpoint de temporal treinar")
    parser.add_argument("--versao", required=True, help="ex.: 2026.12.0")
    args = parser.parse_args(list(argv) if argv is not None else None)

    model, meta = load_checkpoint(args.modelo)
    temporal.set_window(meta["window"])
    out = WEB_MODELS / args.versao
    onnx_path = out / "model.onnx"
    export_onnx(model, onnx_path)

    # Confere o ONNX contra o PyTorch antes de publicar.
    x = torch.randn(4, temporal.WINDOW, 150)
    with torch.no_grad():
        expected = torch.softmax(model(x), dim=-1).numpy()
    diff = float(np.abs(onnx_probs(onnx_path, x.numpy()) - expected).max())
    if diff > 1e-4:
        raise SystemExit(f"ONNX difere do PyTorch: {diff}")

    (out / "model.json").write_text(
        json.dumps(contract(args.versao, meta), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    WEB_FIXTURES.mkdir(parents=True, exist_ok=True)
    fixtures = build_fixtures(onnx_path, meta, args.versao)
    (WEB_FIXTURES / f"parity-{args.versao}.json").write_text(
        json.dumps(fixtures, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    size = onnx_path.stat().st_size / 2**20
    print(
        f"{out}: model.onnx ({size:.1f} MB, ONNX = PyTorch até {diff:.1e}), model.json; "
        f"paridade em {WEB_FIXTURES}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
