"""Diagnóstico do ambiente: ``uv run python -m traduzlibra_ml.doctor``.

Confere as versões, baixa os modelos do MediaPipe (uma vez) e roda os detectores de mãos e de pose
numa imagem sintética. Também mede o tempo de um modelo do tamanho previsto no ADR-0006 em PyTorch,
para estimar o custo das 12 rodadas de avaliação (ADR-0010).
"""

import platform
import time

import mediapipe as mp
import numpy as np
import onnxruntime as ort
import sklearn
import torch
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python.vision import (
    HandLandmarker,
    HandLandmarkerOptions,
    PoseLandmarker,
    PoseLandmarkerOptions,
    RunningMode,
)

from .assets import HAND_MODEL_URL, MEDIAPIPE_VERSION, POSE_MODEL_URL, model_path, sha256


def _synthetic_frames(n: int = 30, w: int = 640, h: int = 480) -> list[np.ndarray]:
    rng = np.random.default_rng(0)
    frames = []
    for i in range(n):
        img = np.full((h, w, 3), 60, dtype=np.uint8)
        x = 200 + i * 5
        img[150:310, x : x + 120] = (200, 150, 120)
        img += rng.integers(0, 10, img.shape, dtype=np.uint8)
        frames.append(img)
    return frames


def _check_mediapipe() -> None:
    hand_task = model_path(HAND_MODEL_URL)
    pose_task = model_path(POSE_MODEL_URL)
    print(f"  hand_landmarker.task  {hand_task.stat().st_size / 1e6:.1f} MB  sha256 {sha256(hand_task)[:12]}")
    print(f"  pose_landmarker.task  {pose_task.stat().st_size / 1e6:.1f} MB  sha256 {sha256(pose_task)[:12]}")

    hands = HandLandmarker.create_from_options(
        HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(hand_task)),
            running_mode=RunningMode.VIDEO,
            num_hands=2,
        )
    )
    pose = PoseLandmarker.create_from_options(
        PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(pose_task)),
            running_mode=RunningMode.VIDEO,
        )
    )
    frames = _synthetic_frames()
    t0 = time.perf_counter()
    for i, frame in enumerate(frames):
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame)
        ts = i * 66  # 15 quadros/s
        hands.detect_for_video(image, ts)
        pose.detect_for_video(image, ts)
    per_frame = (time.perf_counter() - t0) / len(frames) * 1000
    hands.close()
    pose.close()
    print(f"  mãos + pose em imagem sintética: {per_frame:.1f} ms por quadro (CPU)")
    print(f"  extrair 1 vídeo de 3 s a 15 quadros/s: ~{per_frame * 45 / 1000:.1f} s")


def _check_torch() -> None:
    # Mesmo formato do modelo fictício do spike #2: entrada [1, 30, 150].
    class Dummy(torch.nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.conv = torch.nn.Sequential(
                torch.nn.Conv1d(150, 128, 5, padding=2),
                torch.nn.ReLU(),
                torch.nn.Conv1d(128, 128, 5, padding=2),
                torch.nn.ReLU(),
            )
            self.gru = torch.nn.GRU(128, 384, batch_first=True, bidirectional=True)
            self.fc = torch.nn.Linear(768, 21)

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            y = self.conv(x.transpose(1, 2)).transpose(1, 2)
            _, h = self.gru(y)
            return self.fc(torch.cat([h[0], h[1]], dim=1))

    torch.manual_seed(0)
    model = Dummy()
    params = sum(p.numel() for p in model.parameters())
    opt = torch.optim.Adam(model.parameters())
    x = torch.randn(64, 30, 150)
    y = torch.randint(0, 21, (64,))
    t0 = time.perf_counter()
    for _ in range(5):
        opt.zero_grad()
        torch.nn.functional.cross_entropy(model(x), y).backward()
        opt.step()
    per_batch = (time.perf_counter() - t0) / 5 * 1000
    print(f"  modelo de {params / 1e6:.2f} M parâmetros: {per_batch:.0f} ms por lote de 64 janelas (treino)")


def main() -> None:
    print("Ambiente")
    print(f"  Python {platform.python_version()} ({platform.system()} {platform.machine()})")
    print(f"  mediapipe {mp.__version__} (esperado {MEDIAPIPE_VERSION})")
    print(
        f"  torch {torch.__version__}, CUDA: {torch.cuda.is_available()}, threads: {torch.get_num_threads()}"
    )
    print(f"  onnxruntime {ort.__version__}, numpy {np.__version__}, scikit-learn {sklearn.__version__}")
    if mp.__version__ != MEDIAPIPE_VERSION:
        raise SystemExit(f"mediapipe {mp.__version__} diferente do app ({MEDIAPIPE_VERSION})")

    print("MediaPipe")
    _check_mediapipe()
    print("PyTorch")
    _check_torch()
    print("Tudo certo.")


if __name__ == "__main__":
    main()
