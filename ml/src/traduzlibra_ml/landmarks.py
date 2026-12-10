"""Extração dos pontos do corpo dos vídeos da MINDS-Libras (ADR-0005, issue #27).

Roda o Hand Landmarker (2 mãos) e o Pose Landmarker — os mesmos ``.task`` do app — em cada vídeo,
reamostrado para 15 quadros/s, e grava só os pontos crus em ``ml/data/minds-libras/pontos`` (fora do
git). A normalização (:mod:`traduzlibra_ml.normalize`) é aplicada depois, na hora de treinar, para
que uma nova versão dela não exija extrair tudo de novo.

Uso::

    uv run python -m traduzlibra_ml.landmarks extrair              # todos os vídeos (retoma)
    uv run python -m traduzlibra_ml.landmarks extrair --limite 5   # teste rápido
    uv run python -m traduzlibra_ml.landmarks qualidade            # relatório de quadros sem mão

Cada ``.npz`` tem:

- ``t_ms`` (T,): carimbo de tempo de cada quadro usado, em ms, tirado do próprio vídeo;
- ``hands`` (T, 2, 21, 3): mão esquerda e direita **da pessoa** (vaga escolhida pelo pulso da pose,
  ver :func:`traduzlibra_ml.normalize.assign_hands`), NaN quando ausente;
- ``hands_found`` (T,): quantas mãos o MediaPipe achou no quadro;
- ``pose`` (T, 33, 4): x, y, z e visibilidade, NaN quando ausente;
- ``size`` (2,): largura e altura da imagem dada ao MediaPipe.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections import defaultdict
from collections.abc import Iterable, Iterator
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .minds import DATASET_DIR, SIGNERS, Video, list_local
from .normalize import LEFT_WRIST, RIGHT_WRIST, assign_hands

TARGET_FPS = 15
#: Largura da imagem dada ao MediaPipe. Perto dos 640 px da câmera do app, e 1080p seria só mais lento.
FRAME_WIDTH = 640
VIDEOS_DIR = DATASET_DIR / "videos"
POINTS_DIR = DATASET_DIR / "pontos"
#: Menos quadros com mão do que isto (≈ 0,33 s) marca o vídeo como suspeito no relatório.
MIN_HAND_FRAMES = 5


class Resampler:
    """Escolhe os quadros para chegar a ``fps`` quadros/s, pelo carimbo de tempo de cada quadro.

    Fica com o primeiro quadro em ou depois de cada instante k/fps. Os vídeos da base variam de 30,05
    a 30,31 quadros/s, então "um sim, um não" erraria o tempo aos poucos.
    """

    def __init__(self, fps: float = TARGET_FPS) -> None:
        self.step = 1000.0 / fps
        self.next = 0.0

    def take(self, t_ms: float) -> bool:
        if t_ms + 1e-3 < self.next:
            return False
        while self.next <= t_ms + 1e-3:
            self.next += self.step
        return True


def points_path(video: Video, root: Path = POINTS_DIR) -> Path:
    return root / f"Sinalizador{video.signer:02d}" / (Path(video.path).stem + ".npz")


def _frames(path: Path, width: int, fps: float) -> Iterator[tuple[float, np.ndarray]]:
    import cv2

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise OSError(f"não abriu: {path}")
    resampler = Resampler(fps)
    try:
        while cap.grab():
            t_ms = cap.get(cv2.CAP_PROP_POS_MSEC)
            if not resampler.take(t_ms):
                continue
            ok, frame = cap.retrieve()
            if not ok:
                break
            h, w = frame.shape[:2]
            frame = cv2.resize(frame, (width, round(h * width / w)), interpolation=cv2.INTER_AREA)
            yield t_ms, cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    finally:
        cap.release()


def extract(path: Path, width: int = FRAME_WIDTH, fps: float = TARGET_FPS) -> dict[str, np.ndarray]:
    """Roda mãos + pose num vídeo e devolve os arrays descritos no topo do módulo."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    from .assets import HAND_MODEL_URL, POSE_MODEL_URL, model_path

    # Mesmas opções do app (web/src/hands/MediaPipeHandTracker.ts). Um detector novo por vídeo,
    # porque o modo VIDEO guarda o rastreamento do quadro anterior.
    hand_opts = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path(HAND_MODEL_URL))),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2,
        min_hand_detection_confidence=0.5,
        min_hand_presence_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    pose_opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path(POSE_MODEL_URL))),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
    )
    times, hands, found, poses = [], [], [], []
    size = (0, 0)
    with (
        vision.HandLandmarker.create_from_options(hand_opts) as hand,
        vision.PoseLandmarker.create_from_options(pose_opts) as pose,
    ):
        last_ts = -1
        for t_ms, rgb in _frames(path, width, fps):
            size = (rgb.shape[1], rgb.shape[0])
            ts = max(int(round(t_ms)), last_ts + 1)  # o MediaPipe exige tempo crescente
            last_ts = ts
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            hr = hand.detect_for_video(image, ts)
            pr = pose.detect_for_video(image, ts)

            p = np.full((33, 4), np.nan, dtype=np.float32)
            if pr.pose_landmarks:
                p[:] = [(q.x, q.y, q.z, q.visibility or 0.0) for q in pr.pose_landmarks[0]]
            detected = [np.array([(q.x, q.y, q.z) for q in lm], dtype=np.float32) for lm in hr.hand_landmarks]
            labels = [h[0].category_name for h in hr.handedness]
            pose_xyz = None if np.isnan(p).any() else p[:, :3]
            hands.append(assign_hands(detected, pose_xyz, labels, *size))
            found.append(len(detected))
            poses.append(p)
            times.append(t_ms)
    if not times:
        raise OSError(f"nenhum quadro lido: {path}")
    return {
        "t_ms": np.array(times, dtype=np.float32),
        "hands": np.stack(hands).astype(np.float32),
        "hands_found": np.array(found, dtype=np.int8),
        "pose": np.stack(poses),
        "size": np.array(size, dtype=np.int32),
    }


def save(arrays: dict[str, np.ndarray], target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.stem + ".tmp.npz")
    np.savez_compressed(tmp, **arrays)
    tmp.replace(target)


def _quiet_worker() -> None:
    # O MediaPipe/LiteRT escreve dezenas de linhas de log por detector criado. Os erros reais
    # voltam como exceção pelo ProcessPoolExecutor, então o stderr do processo filho pode sumir.
    os.environ.setdefault("GLOG_minloglevel", "2")
    devnull = os.open(os.devnull, os.O_WRONLY)
    os.dup2(devnull, 2)


def _work(video_path: str, target: str) -> tuple[str, int, float]:
    start = time.perf_counter()
    arrays = extract(VIDEOS_DIR / video_path)
    save(arrays, Path(target))
    return video_path, len(arrays["t_ms"]), time.perf_counter() - start


def extract_all(videos: list[Video], workers: int, root: Path = POINTS_DIR) -> int:
    todo = [v for v in videos if not points_path(v, root).exists()]
    print(
        f"{len(videos) - len(todo)} já extraídos, {len(todo)} a extrair com {workers} processos",
        flush=True,
    )
    if not todo:
        return 0
    failures = 0
    start = time.perf_counter()
    with ProcessPoolExecutor(max_workers=workers, initializer=_quiet_worker) as pool:
        futures = {pool.submit(_work, v.path, str(points_path(v, root))): v for v in todo}
        for done, future in enumerate(as_completed(futures), 1):
            video = futures[future]
            try:
                _, frames, _ = future.result()
            except Exception as error:  # noqa: BLE001 (um vídeo ruim não pode parar a base inteira)
                failures += 1
                print(f"  ERRO {video.path}: {error}", flush=True)
                continue
            if done % 25 == 0 or done == len(todo):
                elapsed = time.perf_counter() - start
                left = elapsed / done * (len(todo) - done)
                print(
                    f"  {done}/{len(todo)} ({frames} quadros no último), faltam ~{left / 60:.0f} min",
                    flush=True,
                )
    return failures


# --- Relatório de qualidade ------------------------------------------------------------------------


@dataclass
class VideoQuality:
    video: Video
    frames: int
    no_hand: int  # quadros sem nenhuma mão
    both_hands: int
    no_pose: int
    lost: int  # quadros com um pulso da pose dentro da imagem e a mão dele não encontrada

    @property
    def hand_frames(self) -> int:
        return self.frames - self.no_hand


def measure(video: Video, root: Path = POINTS_DIR) -> VideoQuality:
    with np.load(points_path(video, root)) as data:
        present = ~np.isnan(data["hands"]).any(axis=(2, 3))  # (T, 2)
        pose_ok = ~np.isnan(data["pose"]).any(axis=(1, 2))
        wrists = data["pose"][:, [LEFT_WRIST, RIGHT_WRIST], :2]  # (T, 2, 2), NaN sem pose
    with np.errstate(invalid="ignore"):
        inside = ((wrists >= 0) & (wrists <= 1)).all(axis=2)  # NaN → False
    return VideoQuality(
        video=video,
        frames=len(present),
        no_hand=int((~present.any(axis=1)).sum()),
        both_hands=int(present.all(axis=1).sum()),
        no_pose=int((~pose_ok).sum()),
        lost=int((inside & ~present).any(axis=1).sum()),
    )


def _pct(part: int, whole: int) -> str:
    return f"{100 * part / whole:.1f}%".replace(".", ",") if whole else "—"


def quality_markdown(rows: list[VideoQuality], missing: int = 0) -> str:
    frames = sum(r.frames for r in rows)
    lines = [
        f"**{len(rows)} vídeos** com pontos, {frames} quadros a {TARGET_FPS} quadros/s "
        f"({frames / TARGET_FPS / 60:.0f} min de sinais)."
        + (f" **{missing} vídeos sem pontos.**" if missing else ""),
        "",
        "| Pessoa | Vídeos | Quadros | Sem nenhuma mão | Mão perdida com o pulso na imagem "
        "| Com as duas mãos | Sem pose | Vídeos suspeitos |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    by_signer: dict[int, list[VideoQuality]] = defaultdict(list)
    for r in rows:
        by_signer[r.video.signer].append(r)
    for signer in SIGNERS:
        group = by_signer.get(signer, [])
        f = sum(r.frames for r in group)
        suspicious = sum(r.hand_frames < MIN_HAND_FRAMES for r in group)
        lines.append(
            f"| {signer:02d} | {len(group)} | {f} | {_pct(sum(r.no_hand for r in group), f)} "
            f"| {_pct(sum(r.lost for r in group), f)} "
            f"| {_pct(sum(r.both_hands for r in group), f)} | {_pct(sum(r.no_pose for r in group), f)} "
            f"| {suspicious or '—'} |"
        )
    lines.append(
        f"| **Total** | {len(rows)} | {frames} | {_pct(sum(r.no_hand for r in rows), frames)} "
        f"| {_pct(sum(r.lost for r in rows), frames)} "
        f"| {_pct(sum(r.both_hands for r in rows), frames)} | {_pct(sum(r.no_pose for r in rows), frames)} "
        f"| {sum(r.hand_frames < MIN_HAND_FRAMES for r in rows) or '—'} |"
    )

    lines += [
        "",
        "| Sinal | Sem nenhuma mão | Mão perdida com o pulso na imagem | Com as duas mãos |",
        "| --- | --- | --- | --- |",
    ]
    by_sign: dict[int, list[VideoQuality]] = defaultdict(list)
    for r in rows:
        by_sign[r.video.sign_index].append(r)
    for index in sorted(by_sign):
        group = by_sign[index]
        f = sum(r.frames for r in group)
        lines.append(
            f"| {index:02d} {group[0].video.sign} | {_pct(sum(r.no_hand for r in group), f)} "
            f"| {_pct(sum(r.lost for r in group), f)} "
            f"| {_pct(sum(r.both_hands for r in group), f)} |"
        )

    worst = sorted(rows, key=lambda r: (r.hand_frames / r.frames, r.video.path))[:15]
    lines += [
        "",
        f"Vídeos com menos quadros com mão (suspeito = menos de {MIN_HAND_FRAMES} quadros com mão):",
        "",
        "| Vídeo | Quadros | Com mão | Mão perdida com o pulso na imagem | Sem pose |",
        "| --- | --- | --- | --- | --- |",
    ]
    for r in worst:
        lines.append(
            f"| `{Path(r.video.path).name}` | {r.frames} | {r.hand_frames} ({_pct(r.hand_frames, r.frames)}) "
            f"| {r.lost} | {r.no_pose} |"
        )
    lengths = np.array([r.frames for r in rows])
    if len(lengths):
        p5, p50, p95 = np.percentile(lengths, [5, 50, 95])
        lines += [
            "",
            f"Quadros por vídeo: mínimo {lengths.min()}, 5% {p5:.0f}, mediana {p50:.0f}, "
            f"95% {p95:.0f}, máximo {lengths.max()}.",
        ]
    return "\n".join(lines)


def _parse_signers(text: str | None) -> set[int]:
    return {int(x) for x in text.split(",")} if text else set(SIGNERS)


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.landmarks", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("extrair", help="roda mãos + pose em cada vídeo e grava os pontos (retoma)")
    ex.add_argument("--pessoas", help="ex.: 7 ou 1,2,3 (padrão: todas)")
    ex.add_argument("--limite", type=int, help="extrai só os N primeiros vídeos (teste)")
    ex.add_argument("--processos", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    q = sub.add_parser("qualidade", help="relatório de quadros sem mão e sem pose")
    q.add_argument("--saida", type=Path, help="grava o relatório em Markdown neste arquivo")
    args = parser.parse_args(list(argv) if argv is not None else None)

    videos = list_local(VIDEOS_DIR)
    if not videos:
        print(
            "Nenhum vídeo em ml/data/minds-libras/videos (rode traduzlibra_ml.minds baixar).", file=sys.stderr
        )
        return 1

    if args.cmd == "extrair":
        signers = _parse_signers(args.pessoas)
        chosen = [v for v in videos if v.signer in signers][: args.limite]
        return 1 if extract_all(chosen, args.processos) else 0

    done = [v for v in videos if points_path(v).exists()]
    text = quality_markdown([measure(v) for v in done], missing=len(videos) - len(done))
    if args.saida:
        args.saida.write_text(text + "\n", encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
