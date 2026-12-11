"""Gravações próprias da fase 3 (#52): ler os arquivos do modo de gravação do app (#51) e medir.

Cada arquivo ``traduzlibra-gravacao`` v1 traz as tomadas de uma sessão, com os pontos crus do
MediaPipe (ver ``web/src/recording/Recorder.ts``). A medição roda **o modelo publicado no app**
(``web/public/models/<versão>/model.onnx`` e o ``model.json``, com janela, passo e decodificador) sobre
cada tomada, reamostrada a 15 quadros/s e normalizada como no app:

- **Sequências** (blocos "com-pausa" e "sem-pausa"):
  - *sinais na ordem*: a maior subsequência comum entre os sinais pedidos e os emitidos, dividida pelo
    número de sinais pedidos (meta da fase 3: ≥ 70%);
  - *sequência exata*: saíram exatamente os sinais pedidos, em ordem;
  - *palavra errada*: sinais emitidos que não foram pedidos.
- **Atraso** (meta: < 1,5 s): do fim de um sinal até o fim da janela que o emitiu. O fim do sinal é o
  fim de um trecho com o pulso levantado (``baseline.ACTIVE_WRIST_Y``). Nas tomadas com pausa, cada
  trecho é um sinal quando o número de trechos bate com o de sinais pedidos. Nas tomadas sem pausa, só
  o último sinal tem fim conhecido.
- **Fora do vocabulário e repouso:** fração das tomadas em que algum sinal foi emitido. Deveria ser 0.

Uso::

    uv run python -m traduzlibra_ml.gravacoes medir --saida reports/gravacoes.md   # ml/data/gravacoes/
    uv run python -m traduzlibra_ml.gravacoes simular --pessoa 5 --saida data/gravacoes/SIM05/sim.json

``simular`` monta um arquivo no mesmo formato a partir dos pontos da MINDS-Libras, para testar a
rotina de ponta a ponta. Não serve como medição: a pessoa está no treino e as emendas são montadas.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .baseline import _WRIST_Y, ACTIVE_WRIST_Y, MARGIN
from .decoder import Decoder, DecoderConfig
from .evaluate import _pct
from .landmarks import TARGET_FPS, Resampler, points_path
from .normalize import FEATURES, assign_hands, normalize_sequence
from .paths import DATA_DIR, REPO_ROOT

FORMAT = "traduzlibra-gravacao"
VERSION = 1
RECORDINGS_DIR = DATA_DIR / "gravacoes"
WEB_MODELS = REPO_ROOT / "web" / "public" / "models"
SEQUENCE_BLOCKS = ("com-pausa", "sem-pausa")
SILENT_BLOCKS = ("fora", "repouso")
#: Pausa máxima, em quadros a 15 fps, entre dois trechos levantados que ainda contam como um só.
MERGE_GAP = 3
MIN_SPAN = 4

Classify = Callable[[np.ndarray], np.ndarray]


# --- Leitura -------------------------------------------------------------------------------------------


@dataclass
class Take:
    person: str
    device: str
    item: int
    block: str
    signs: list[str]
    frames: list[dict]


@dataclass
class Recording:
    path: Path
    person: str
    device: str
    consent: dict
    seed: int
    takes: list[Take]


def load_recording(path: Path) -> Recording:
    """Lê um arquivo do modo de gravação. Ignora as tomadas descartadas."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if data.get("format") != FORMAT or data.get("version") != VERSION:
        raise ValueError(f"{path}: formato desconhecido ({data.get('format')} v{data.get('version')})")
    if not data.get("consent", {}).get("measure"):
        raise ValueError(f"{path}: sem consentimento para medir")
    person, device = data["person"], data["device"]
    takes = [
        Take(person, device, t["item"], t["block"], list(t["signs"]), t["frames"])
        for t in data["takes"]
        if t["status"] == "ok"
    ]
    return Recording(Path(path), person, device, data["consent"], int(data["seed"]), takes)


def find_recordings(root: Path = RECORDINGS_DIR) -> list[Path]:
    return sorted(p for p in Path(root).rglob("*.json") if p.is_file())


def take_features(frames: Sequence[dict], fps: float = TARGET_FPS) -> np.ndarray:
    """Quadros crus de uma tomada → (T, 150) a ``fps`` quadros/s, como o ``SignRecognizer`` do app."""
    resampler = Resampler(fps)
    kept = [f for f in frames if resampler.take(float(f["t"]))]
    if not kept:
        return np.zeros((0, FEATURES), dtype=np.float32)
    width, height = int(kept[0]["w"]), int(kept[0]["h"])
    hands, poses = [], []
    for f in kept:
        pose = None if f["pose"] is None else np.asarray(f["pose"], dtype=np.float64)
        found = [np.asarray(h, dtype=np.float32) for h in f["hands"]]
        hands.append(assign_hands(found, pose, list(f["handedness"]), width, height))
        poses.append(np.full((33, 3), np.nan) if pose is None else pose)
    return normalize_sequence(np.stack(hands), np.stack(poses), width, height)


def raised_spans(x: np.ndarray) -> list[tuple[int, int]]:
    """Trechos (início, fim exclusivo) com algum pulso acima de ``ACTIVE_WRIST_Y``, com folga."""
    if not len(x):
        return []
    pose_ok = x[:, FEATURES - 1] > 0
    wrist_y = np.minimum(x[:, _WRIST_Y[0]], x[:, _WRIST_Y[1]])
    active = pose_ok & (wrist_y < ACTIVE_WRIST_Y)
    spans: list[list[int]] = []
    for t in np.flatnonzero(active):
        if spans and t - spans[-1][1] <= MERGE_GAP:
            spans[-1][1] = t + 1
        else:
            spans.append([t, t + 1])
    return [(int(max(0, a - MARGIN)), int(min(len(x), b + MARGIN))) for a, b in spans if b - a >= MIN_SPAN]


# --- Modelo do app ---------------------------------------------------------------------------------------


@dataclass
class AppModel:
    """O que o app usa: contrato (``model.json``) e uma função que classifica janelas."""

    version: str
    labels: list[str]
    window: int
    stride: int
    fps: float
    decoder: DecoderConfig
    classify: Classify

    @classmethod
    def load(cls, version: str | None = None, root: Path = WEB_MODELS) -> AppModel:
        import onnxruntime as ort

        folder = root / version if version else sorted(p for p in root.iterdir() if p.is_dir())[-1]
        meta = json.loads((folder / "model.json").read_text(encoding="utf-8"))
        session = ort.InferenceSession(str(folder / "model.onnx"), providers=["CPUExecutionProvider"])
        name = meta["output"]["name"]

        def classify(windows: np.ndarray) -> np.ndarray:
            return session.run([name], {"points": windows.astype(np.float32)})[0]

        return cls.from_contract(meta, classify)

    @classmethod
    def from_contract(cls, meta: dict, classify: Classify) -> AppModel:
        d = meta["decoder"]
        return cls(
            meta["modelVersion"],
            list(meta["labels"]),
            int(meta["input"]["windowFrames"]),
            int(meta["input"]["strideFrames"]),
            float(meta["input"]["fps"]),
            DecoderConfig(int(d["smoothingWindows"]), int(d["minConsecutive"]), float(d["threshold"])),
            classify,
        )

    def recognize(self, x: np.ndarray) -> list[tuple[int, str]]:
        """(quadro em que a janela termina, rótulo) de cada sinal que o app emitiria."""
        if len(x) < self.window:
            return []
        starts = range(0, len(x) - self.window + 1, self.stride)
        probs = self.classify(np.stack([x[s : s + self.window] for s in starts]))
        events = Decoder(self.decoder).run(probs)
        return [
            (starts[e.window] + self.window, self.labels[e.label]) for e in events if e.kind == "recognized"
        ]


# --- Medidas ----------------------------------------------------------------------------------------------


def lcs(a: Sequence[str], b: Sequence[str]) -> int:
    """Tamanho da maior subsequência comum (sinais certos na ordem certa)."""
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i, x in enumerate(a):
        for j, y in enumerate(b):
            dp[i + 1][j + 1] = dp[i][j] + 1 if x == y else max(dp[i][j + 1], dp[i + 1][j])
    return dp[-1][-1]


@dataclass
class TakeResult:
    person: str
    device: str
    block: str
    expected: list[str]
    recognized: list[str]
    latencies: list[float] = field(default_factory=list)

    @property
    def in_order(self) -> int:
        return lcs(self.expected, self.recognized)

    @property
    def wrong(self) -> int:
        return sum(lb not in self.expected for lb in self.recognized)


def latencies(
    events: Sequence[tuple[int, str]],
    expected: Sequence[str],
    spans: Sequence[tuple[int, int]],
    block: str,
    fps: float,
) -> list[float]:
    """Atraso de cada sinal com fim conhecido (ver o topo do módulo), em segundos."""
    if not spans or not expected:
        return []
    if block == "com-pausa" and len(spans) == len(expected):
        pairs = list(zip(expected, spans, strict=True))
    else:
        pairs = [(expected[-1], spans[-1])]
    out = []
    for label, (start, end) in pairs:
        hit = next((frame for frame, lb in events if lb == label and frame > start), None)
        if hit is not None:
            out.append((hit - end) / fps)
    return out


def measure_take(take: Take, model: AppModel) -> TakeResult:
    x = take_features(take.frames, model.fps)
    events = model.recognize(x)
    lat = latencies(events, take.signs, raised_spans(x), take.block, model.fps) if take.signs else []
    return TakeResult(take.person, take.device, take.block, take.signs, [lb for _, lb in events], lat)


@dataclass
class Summary:
    name: str
    sequences: int
    exact: float
    in_order: float
    wrong_per_sequence: float
    silent_takes: int
    silent_false: float
    latency_median: float
    latency_p90: float


def summarize(name: str, results: Sequence[TakeResult]) -> Summary:
    seqs = [r for r in results if r.block in SEQUENCE_BLOCKS]
    silent = [r for r in results if r.block in SILENT_BLOCKS]
    lat = (
        np.array([v for r in seqs for v in r.latencies])
        if any(r.latencies for r in seqs)
        else np.array([np.nan])
    )
    expected = sum(len(r.expected) for r in seqs)
    return Summary(
        name,
        len(seqs),
        float(np.mean([r.recognized == r.expected for r in seqs])) if seqs else np.nan,
        sum(r.in_order for r in seqs) / expected if expected else np.nan,
        float(np.mean([r.wrong for r in seqs])) if seqs else np.nan,
        len(silent),
        float(np.mean([bool(r.recognized) for r in silent])) if silent else np.nan,
        float(np.median(lat)),
        float(np.percentile(lat, 90)),
    )


def _p(v: float) -> str:
    return "—" if np.isnan(v) else _pct(v)


def _n(v: float) -> str:
    return "—" if np.isnan(v) else f"{v:.2f}".replace(".", ",")


def _s(v: float) -> str:
    return "—" if np.isnan(v) else f"{v:.2f} s".replace(".", ",")


def report(results: Sequence[TakeResult], model: AppModel) -> str:
    groups: dict[str, list[TakeResult]] = {}
    for r in results:
        groups.setdefault(f"{r.person} · {r.device}", []).append(r)
    rows = [summarize(k, v) for k, v in sorted(groups.items())]
    blocks = [summarize(b, [r for r in results if r.block == b]) for b in SEQUENCE_BLOCKS]
    total = summarize("**Total**", results)
    lines = [
        "## Resultado",
        "",
        f"Modelo do app **{model.version}**: janela de {model.window} quadros, passo {model.stride}, "
        f"decodificador com média de {model.decoder.smoothing_windows}, {model.decoder.min_consecutive} "
        f"janelas seguidas e limiar {str(model.decoder.threshold).replace('.', ',')}.",
        "",
        "| Pessoa · aparelho | Sequências | Sinais na ordem | Sequência exata "
        "| Palavras erradas por sequência | Fora do vocabulário com palavra | Atraso mediano | Atraso p90 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for s in [*rows, total]:
        lines.append(
            f"| {s.name} | {s.sequences} | {_p(s.in_order)} | {_p(s.exact)} | "
            f"{_n(s.wrong_per_sequence)} | {_p(s.silent_false)} ({s.silent_takes}) | "
            f"{_s(s.latency_median)} | {_s(s.latency_p90)} |"
        )
    lines += [
        "",
        "| Bloco | Sequências | Sinais na ordem | Sequência exata | Atraso mediano |",
        "| --- | --- | --- | --- | --- |",
    ]
    for s in blocks:
        lines.append(
            f"| {s.name} | {s.sequences} | {_p(s.in_order)} | {_p(s.exact)} | {_s(s.latency_median)} |"
        )
    met = (total.in_order >= 0.7, total.latency_median < 1.5)
    lines += [
        "",
        f"Metas da fase 3: sinais na ordem ≥ 70% ({'atingida' if met[0] else 'não atingida'}); "
        f"atraso < 1,5 s ({'atingida' if met[1] else 'não atingida'}, pela mediana).",
    ]
    return "\n".join(lines) + "\n"


def measure(paths: Sequence[Path], model: AppModel, log=print) -> list[TakeResult]:
    results = []
    for path in paths:
        rec = load_recording(path)
        for take in rec.takes:
            results.append(measure_take(take, model))
        log(f"  {path.name}: {len(rec.takes)} tomadas")
    return results


# --- Simulação com a MINDS-Libras ----------------------------------------------------------------------


def _raw_frames(video) -> tuple[list[dict], int, int]:
    with np.load(points_path(video)) as data:
        hands, pose, (w, h) = data["hands"], data["pose"][:, :, :3], data["size"]
    frames = []
    for t in range(len(hands)):
        found = [(i, hands[t, i]) for i in range(2) if not np.isnan(hands[t, i]).any()]
        frames.append(
            {
                "hands": [np.round(hd, 4).tolist() for _, hd in found],
                "handedness": ["Left" if i == 0 else "Right" for i, _ in found],
                "pose": None if np.isnan(pose[t]).any() else np.round(pose[t], 4).tolist(),
                "w": int(w),
                "h": int(h),
            }
        )
    return frames, int(w), int(h)


def simulate(signer: int, rng: np.random.Generator, sequences: int = 10) -> dict:
    """Arquivo no formato do app com sequências de 3 a 5 sinais da MINDS-Libras de uma pessoa."""
    from .minds import list_local
    from .temporal import LABELS

    videos = [v for v in list_local() if v.signer == signer and points_path(v).exists()]
    if not videos:
        raise FileNotFoundError(f"sem pontos da pessoa {signer}")
    by_sign: dict[int, list] = {}
    for v in videos:
        by_sign.setdefault(v.sign_index, []).append(v)
    step = 1000.0 / TARGET_FPS
    takes = []
    for n in range(sequences):
        block = SEQUENCE_BLOCKS[n % 2]
        chosen = rng.choice(sorted(by_sign), size=int(rng.integers(3, 6)), replace=False)
        frames: list[dict] = []
        for idx in chosen:
            clip, _, _ = _raw_frames(by_sign[int(idx)][int(rng.integers(len(by_sign[int(idx)])))])
            x = take_features([{**f, "t": i * step} for i, f in enumerate(clip)])
            spans = raised_spans(x)
            a, b = (spans[0][0], spans[-1][1]) if spans else (0, len(clip))
            if block == "sem-pausa":
                cut = int(0.2 * (b - a))
                a, b = a + cut, b - cut
            rest = [clip[0]] * (10 if block == "com-pausa" or not frames else 0)
            frames += rest + clip[a:b]
        frames = [frames[0]] * 15 + frames + [frames[-1]] * 15
        takes.append(
            {
                "item": n + 1,
                "block": block,
                "signs": [LABELS[int(i)].upper() for i in chosen],
                "status": "ok",
                "startMs": 0,
                "endMs": len(frames) * step,
                "frames": [{**f, "t": round(i * step, 4)} for i, f in enumerate(frames)],
            }
        )
    return {
        "format": FORMAT,
        "version": VERSION,
        "person": f"SIM{signer:02d}",
        "device": "webcam",
        "consent": {"measure": True, "train": False, "publish": False},
        "seed": 0,
        "appVersion": "simulado",
        "createdAt": "2026-12-11T00:00:00.000Z",
        "takes": takes,
    }


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.gravacoes", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    me = sub.add_parser("medir", help="mede as gravações com o modelo do app")
    me.add_argument("--pasta", type=Path, default=RECORDINGS_DIR)
    me.add_argument("--modelo", help="versão em web/public/models (padrão: a mais nova)")
    me.add_argument("--saida", type=Path)
    si = sub.add_parser("simular", help="monta uma gravação a partir da MINDS-Libras (só para testar)")
    si.add_argument("--pessoa", type=int, required=True)
    si.add_argument("--sequencias", type=int, default=10)
    si.add_argument("--saida", type=Path, required=True)
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.cmd == "simular":
        data = simulate(args.pessoa, np.random.default_rng(args.pessoa), args.sequencias)
        args.saida.parent.mkdir(parents=True, exist_ok=True)
        args.saida.write_text(json.dumps(data), encoding="utf-8")
        print(f"{args.saida}: {len(data['takes'])} tomadas")
        return 0

    paths = find_recordings(args.pasta)
    if not paths:
        print(f"nenhuma gravação em {args.pasta}", file=sys.stderr)
        return 1
    model = AppModel.load(args.modelo)
    text = report(measure(paths, model), model)
    if args.saida:
        args.saida.write_text(text, encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
