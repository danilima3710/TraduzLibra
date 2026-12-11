"""Fluidez do reconhecimento (#44, ADR-0007): quanto o tamanho da janela e o decodificador custam em
atraso e em pausas entre os sinais, medido com pessoas não vistas (ADR-0010).

**Modelos.** Para cada tamanho de janela, 12 rodadas deixando uma pessoa de fora, com a mesma receita do
modelo do app (``temporal.train``, 30 épocas, todas as 11 pessoas de treino). Os pesos de cada rodada
ficam em ``data/fluidez/`` (fora do git), para medir de novo sem treinar.

**Medidas**, sempre na pessoa que ficou de fora:

- *vídeos isolados*: certo, palavra errada e "não entendi" com o decodificador, como em
  ``reports/modelo-temporal.md``, e o **atraso**: do fim do trecho com as mãos levantadas
  (``baseline.active_span``) até o fim da janela que fez o decodificador emitir o sinal certo;
- *sequências*: 3 sinais diferentes da mesma pessoa, cada um cortado no trecho com as mãos levantadas
  e ligados por uma **pausa** de ``g`` quadros (os pontos vão de um sinal ao outro em linha reta).
  A sequência está certa quando o decodificador emite exatamente os 3 sinais, em ordem.

As sequências são montadas, não gravadas: a transição em linha reta é mais simples que a de uma pessoa
emendando sinais. Servem para comparar configurações, não como promessa de acerto em conversa (#12).

Os limiares são uma grade fixa, aplicada a todas as rodadas; escolher o do app continua sendo com as
pessoas de validação (``temporal.calibrate``).

Uso::

    uv run python -m traduzlibra_ml.fluidez treinar --janelas 20,24,30     # ~35 min por janela
    uv run python -m traduzlibra_ml.fluidez medir --janelas 20,24,30 --saida reports/fluidez.md
"""

from __future__ import annotations

import argparse
import itertools
import json
import os
import sys
import time
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import torch

from . import temporal
from .baseline import active_span
from .dataset import Sample, load_samples
from .decoder import Decoder, DecoderConfig, outcome
from .evaluate import _pct
from .paths import DATA_DIR
from .temporal import SignNet, TrainConfig

FPS = 15
OUT_DIR = DATA_DIR / "fluidez"
EPOCHS = 30
#: Variantes das sequências: (corte, pausa). A pausa é em quadros a 15 qps (0,2 s, 0,5 s, 1 s e 2 s).
#: O corte tira essa fração do começo e do fim de cada trecho ativo, onde as mãos sobem e descem:
#: com 0,2 as mãos quase não baixam entre um sinal e outro, como numa frase sem pausa.
VARIANTS = ((0.0, 30), (0.0, 15), (0.0, 8), (0.0, 3), (0.2, 3))
SEQUENCES_PER_SIGNER = 40
SEQUENCE_LENGTH = 3
SMOOTHING = (1, 2, 3)
CONSECUTIVE = (1, 2, 3)
THRESHOLDS = (0.5, 0.6, 0.7, 0.8, 0.85, 0.9)
#: Configuração do app hoje (model.json 2026.12.0).
APP = (30, 3, 2, 0.85)


#: Variantes de treino comparadas com a receita do app (#53): nome → janelas de emenda por vídeo.
VARIANTS_TRAIN = {"": 0, "emendas": 3}


def model_path(window: int, signer: int, variant: str = "") -> Path:
    folder = f"janela{window}" + (f"-{variant}" if variant else "")
    return OUT_DIR / folder / f"pessoa{signer:02d}.pt"


# --- Treino -------------------------------------------------------------------------------------------


def train_all(samples: Sequence[Sample], window: int, seed: int = 0, variant: str = "") -> None:
    temporal.WINDOW = window
    cfg = TrainConfig(epochs=EPOCHS, seam_windows=VARIANTS_TRAIN[variant])
    for signer in sorted({s.signer for s in samples}):
        target = model_path(window, signer, variant)
        if target.exists():
            print(f"  janela {window}, pessoa {signer:02d}: já treinado", flush=True)
            continue
        start = time.perf_counter()
        model, _ = temporal.train([s for s in samples if s.signer != signer], [], cfg, seed + signer)
        target.parent.mkdir(parents=True, exist_ok=True)
        torch.save({"state_dict": model.state_dict(), "config": asdict(cfg), "window": window}, target)
        print(f"  janela {window}, pessoa {signer:02d}: {time.perf_counter() - start:.0f} s", flush=True)


def load_model(window: int, signer: int, variant: str = "") -> SignNet:
    data = torch.load(model_path(window, signer, variant), map_location="cpu", weights_only=False)
    model = SignNet(TrainConfig(**data["config"]))
    model.load_state_dict(data["state_dict"])
    model.eval()
    return model


# --- Sequências montadas ------------------------------------------------------------------------------


@dataclass
class Clip:
    """Uma sequência (vídeo isolado ou montada): pontos, trechos de cada sinal e rótulos (1..20)."""

    x: np.ndarray
    spans: list[tuple[int, int]]
    labels: list[int]


_bridge = temporal.bridge


def isolated_clip(sample: Sample, window: int) -> Clip:
    p = temporal.pad_rest(sample)
    return Clip(p.x, [p.span], [p.label])


def sequence_clip(parts: Sequence[Sample], gap: int, window: int, trim: float = 0.0) -> Clip:
    """Sinais cortados no trecho ativo (menos ``trim`` de cada ponta), com ``gap`` quadros entre eles e
    repouso no começo e no fim."""
    cuts = []
    for s in parts:
        a, b = active_span(s.x)
        cut = round((b - a) * trim)
        cuts.append(s.x[a + cut : b - cut])
    pieces = [np.repeat(cuts[0][:1], window, axis=0)]
    spans, pos = [], window
    for i, c in enumerate(cuts):
        if i:
            bridge = _bridge(cuts[i - 1][-1], c[0], gap)
            pieces.append(bridge)
            pos += gap
        pieces.append(c)
        spans.append((pos, pos + len(c)))
        pos += len(c)
    pieces.append(np.repeat(cuts[-1][-1:], window, axis=0))
    return Clip(np.concatenate(pieces).astype(np.float32), spans, [s.label + 1 for s in parts])


def make_sequences(test: Sequence[Sample], rng: np.random.Generator) -> list[list[Sample]]:
    by_sign: dict[int, list[Sample]] = {}
    for s in test:
        by_sign.setdefault(s.label, []).append(s)
    signs = sorted(by_sign)
    out = []
    for _ in range(SEQUENCES_PER_SIGNER):
        chosen = rng.choice(signs, size=SEQUENCE_LENGTH, replace=False)
        out.append([by_sign[c][int(rng.integers(len(by_sign[c])))] for c in chosen])
    return out


def clip_probs(model: SignNet, clip: Clip, window: int) -> np.ndarray:
    x = clip.x
    starts = range(0, len(x) - window + 1, temporal.STRIDE)
    windows = np.stack([x[i : i + window] for i in starts])
    with torch.no_grad():
        return torch.softmax(model(torch.from_numpy(windows)), dim=1).numpy()


# --- Medidas ------------------------------------------------------------------------------------------


def recognized(probs: np.ndarray, config: DecoderConfig) -> list[tuple[int, int]]:
    """(janela, rótulo) de cada sinal emitido."""
    return [(e.window, e.label) for e in Decoder(config).run(probs) if e.kind == "recognized"]


def latency_seconds(event_window: int, span_end: int, window: int) -> float:
    """Do fim do sinal ao fim da janela que o emitiu (negativo: antes de a pessoa terminar)."""
    return (event_window * temporal.STRIDE + window - span_end) / FPS


@dataclass
class Result:
    window: int
    smoothing: int
    consecutive: int
    threshold: float
    certo: float
    errado: float
    nao_entendi: float
    latency_median: float
    latency_p90: float
    from_start_median: float  # do começo do sinal ao reconhecimento
    sequences: dict  # variante "corte/pausa" → fração de sequências certas
    sequence_wrong: dict  # variante → fração de sequências com alguma palavra errada

    @property
    def key(self) -> tuple:
        return (self.window, self.smoothing, self.consecutive, self.threshold)


def measure(
    isolated: list[tuple[np.ndarray, Clip]],
    sequences: dict[str, list[tuple[np.ndarray, Clip]]],
    window: int,
    config: DecoderConfig,
) -> Result:
    counts: Counter = Counter()
    latencies, from_start = [], []
    for probs, clip in isolated:
        events = recognized(probs, config)
        label = clip.labels[0]
        counts[outcome([_event(w, lb) for w, lb in events], label)] += 1
        first = next((w for w, lb in events if lb == label), None)
        if first is not None:
            latencies.append(latency_seconds(first, clip.spans[0][1], window))
            from_start.append(latency_seconds(first, clip.spans[0][0], window))
    n = sum(counts.values())
    seq_ok, seq_wrong = {}, {}
    for gap, items in sequences.items():
        ok = wrong = 0
        for probs, clip in items:
            labels = [lb for _, lb in recognized(probs, config)]
            ok += labels == clip.labels
            wrong += any(lb not in clip.labels for lb in labels)
        seq_ok[gap] = ok / len(items)
        seq_wrong[gap] = wrong / len(items)
    lat = np.array(latencies) if latencies else np.array([np.nan])
    fs = np.array(from_start) if from_start else np.array([np.nan])
    return Result(
        window,
        config.smoothing_windows,
        config.min_consecutive,
        config.threshold,
        counts["certo"] / n,
        counts["errado"] / n,
        counts["nao_entendi"] / n,
        float(np.median(lat)),
        float(np.percentile(lat, 90)),
        float(np.median(fs)),
        seq_ok,
        seq_wrong,
    )


def _event(window: int, label: int):
    from .decoder import Event

    return Event("recognized", window, label)


def variant_key(trim: float, gap: int) -> str:
    return f"{trim}/{gap}"


def variant_label(trim: float, gap: int) -> str:
    text = f"pausa {gap / FPS:.1f} s".replace(".", ",")
    return text + (", sem baixar as mãos" if trim else "")


def probs_for_window(samples: Sequence[Sample], window: int, seed: int = 0, variant: str = ""):
    """Probabilidades de cada vídeo isolado e de cada sequência montada, com o modelo da rodada."""
    temporal.WINDOW = window
    isolated: list[tuple[np.ndarray, Clip]] = []
    sequences: dict[str, list[tuple[np.ndarray, Clip]]] = {variant_key(*v): [] for v in VARIANTS}
    for signer in sorted({s.signer for s in samples}):
        model = load_model(window, signer, variant)
        test = [s for s in samples if s.signer == signer]
        for s in test:
            clip = isolated_clip(s, window)
            isolated.append((clip_probs(model, clip, window), clip))
        # Mesmas sequências para todas as janelas: a semente depende só da pessoa.
        for parts in make_sequences(test, np.random.default_rng(seed * 1000 + signer)):
            for trim, gap in VARIANTS:
                clip = sequence_clip(parts, gap, window, trim)
                sequences[variant_key(trim, gap)].append((clip_probs(model, clip, window), clip))
    return isolated, sequences


def sweep(samples: Sequence[Sample], windows: Sequence[int], variant: str = "") -> list[Result]:
    results = []
    for window in windows:
        start = time.perf_counter()
        isolated, sequences = probs_for_window(samples, window, variant=variant)
        for k, n, t in itertools.product(SMOOTHING, CONSECUTIVE, THRESHOLDS):
            results.append(measure(isolated, sequences, window, DecoderConfig(k, n, t)))
        print(f"  janela {window}: {len(isolated)} vídeos, {time.perf_counter() - start:.0f} s", flush=True)
    return results


# --- Relatório ----------------------------------------------------------------------------------------


def _s(x: float) -> str:
    return "—" if np.isnan(x) else f"{x:+.2f} s".replace(".", ",")


def _row(r: Result, mark: str = "") -> str:
    seq = " | ".join(_pct(r.sequences[variant_key(*v)]) for v in VARIANTS)
    seconds = f"{r.window / FPS:.1f} s".replace(".", ",")
    return (
        f"| {mark}{r.window} ({seconds}){mark} | {r.smoothing} | {r.consecutive} | {r.threshold} "
        f"| {_pct(r.certo)} | {_pct(r.errado)} | {_pct(r.nao_entendi)} "
        f"| {_s(r.from_start_median)} | {_s(r.latency_median)} | {_s(r.latency_p90)} | {seq} |"
    )


HEADER = (
    "| Janela | Média | Seguidas | Limiar | Certo | Palavra errada | Não entendi | Desde o início (mediana) "
    "| Após o fim (mediana) | Após o fim (p90) | "
    + " | ".join(f"Seq., {variant_label(*v)}" for v in VARIANTS)
    + " |\n"
    + "| --- " * (10 + len(VARIANTS))
    + "|"
)


def pareto(results: Sequence[Result], max_wrong: float) -> list[Result]:
    """Por janela, a configuração com mais sequências certas na menor pausa entre as que têm
    palavra errada (vídeos isolados) ≤ ``max_wrong``; empate: menor atraso."""
    best = []
    for window in sorted({r.window for r in results}):
        ok = [r for r in results if r.window == window and r.errado <= max_wrong]
        if ok:
            hard = [variant_key(*v) for v in reversed(VARIANTS)]
            best.append(max(ok, key=lambda r: (*(r.sequences[k] for k in hard), -r.latency_median)))
    return best


def report(results: Sequence[Result]) -> str:
    by_key = {r.key: r for r in results}
    app = by_key.get(APP)
    lines = ["## Resultado", ""]
    if app:
        lines += [
            "### O app hoje",
            "",
            f"Janela de {APP[0]} quadros, média de {APP[1]}, {APP[2]} seguidas, limiar {APP[3]}.",
            "",
            HEADER,
            _row(app),
            "",
        ]
    for max_wrong in (0.03, 0.05):
        lines += [
            f"### Melhor por janela com palavra errada ≤ {_pct(max_wrong)}",
            "",
            "Mais sequências certas sem baixar as mãos, depois com as pausas menores; empate, menor atraso.",
            "",
            HEADER,
            *(_row(r) for r in pareto(results, max_wrong)),
            "",
        ]
    lines += ["### Efeito de cada parâmetro (limiar 0,85)", "", HEADER]
    for r in sorted(results, key=lambda r: r.key):
        if r.threshold == 0.85:
            lines.append(_row(r, "**" if r.key == APP else ""))
    lines += ["", "<details><summary>Todas as configurações</summary>", "", HEADER]
    lines += [_row(r) for r in sorted(results, key=lambda r: r.key)]
    lines += ["", "</details>"]
    return "\n".join(lines)


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.fluidez", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    tr = sub.add_parser("treinar", help="modelos das 12 rodadas para cada janela")
    me = sub.add_parser("medir", help="varre o decodificador e mede atraso e sequências")
    for p in (tr, me):
        p.add_argument("--janelas", default="20,24,30")
        p.add_argument(
            "--variante", default="", choices=sorted(VARIANTS_TRAIN), help="receita de treino (#53)"
        )
    me.add_argument("--saida", type=Path)
    me.add_argument("--json", type=Path, help="grava todas as configurações (JSON)")
    args = parser.parse_args(list(argv) if argv is not None else None)

    torch.set_num_threads(os.cpu_count() or 1)
    windows = [int(w) for w in args.janelas.split(",")]
    samples = load_samples()
    print(f"{len(samples)} vídeos", file=sys.stderr)
    if args.cmd == "treinar":
        for w in windows:
            train_all(samples, w, variant=args.variante)
        return 0
    results = sweep(samples, windows, args.variante)
    text = report(results)
    if args.saida:
        args.saida.write_text(text + "\n", encoding="utf-8")
    if args.json:
        args.json.write_text(json.dumps([asdict(r) for r in results]), encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
