"""Modelo temporal (Conv1d + GRU) com classe "nenhum sinal" e rejeição calibrada (ADR-0006, ADR-0007, #29).

**Janelas.** O app classifica, a cada ``STRIDE`` quadros (200 ms), a janela dos últimos ``WINDOW``
quadros (1,33 s a 15 quadros/s). Era 2 s no modelo 2026.12.0; a medida de fluidez (#44,
``reports/fluidez.md``) mostrou que a janela curta reconhece ~0,5 s mais cedo e mistura menos dois sinais
emendados, com o mesmo acerto. ``--janela`` troca o tamanho no treino e na avaliação.

**Rótulos das janelas de treino.** Cada vídeo ganha ``WINDOW`` quadros de repouso antes e depois
(repetindo o primeiro e o último quadro, com um pouco de ruído), como na câmera do app, onde a pessoa
fica parada entre um sinal e outro. Sendo ``S`` o trecho com o pulso levantado (:func:`baseline.active_span`)
e ``c = sobreposição(janela, S) / min(|S|, WINDOW)``:

- ``c ≥ POSITIVE_COVER`` → o sinal do vídeo;
- ``c ≤ NONE_COVER`` → "nenhum sinal" (classe 0);
- entre os dois → fora do treino (a janela viu só parte do sinal).

**Avaliação** (mesma da linha de base, ADR-0010): 12 rodadas deixando uma pessoa de fora. Em cada
rodada, 2 das 11 pessoas de treino ficam de validação e escolhem o limiar do decodificador; depois o
modelo é treinado de novo com as 11, pelo número fixo de épocas. Duas medidas por vídeo de teste:

- **acerto por vídeo:** o sinal com maior probabilidade em alguma janela, comparável à linha de base;
- **com o decodificador:** o que o app mostraria — certo, palavra errada ou "não entendi".

Uso::

    uv run python -m traduzlibra_ml.temporal avaliar --saida reports/modelo-temporal.md
    uv run python -m traduzlibra_ml.temporal treinar --epocas 30 --limiar 0.85 \
        --saida data/modelos/2026.12.1.pt   # todas as pessoas
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import os
import sys
import time
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np
import torch
from torch import nn

from .baseline import active_span
from .dataset import NORMALIZATION, Sample, load_samples
from .decoder import Decoder, DecoderConfig, outcome
from .evaluate import Evaluation, Fold, _pct, _pp
from .minds import SIGNS
from .normalize import FEATURES, HAND_POINTS

WINDOW = 20  # quadros; muda com --janela (fluidez.py também troca)
STRIDE = 3
POSITIVE_COVER = 0.6
NONE_COVER = 0.15
LABELS = ["NENHUM", *SIGNS]
CLASSES = len(LABELS)
#: Limiares testados na calibração; o escolhido é o menor que mantém "palavra errada" ≤ MAX_WRONG.
THRESHOLDS = (0.4, 0.5, 0.6, 0.7, 0.8, 0.9)
MAX_WRONG = 0.03

_H = HAND_POINTS * 3
_POSE = slice(2 * _H, FEATURES - 3)
# Pares esquerdo/direito na pose (POSE_INDICES = 0, 11, 12, 13, 14, 15, 16 → posições 1↔2, 3↔4, 5↔6).
_POSE_SWAP = [0, 2, 1, 4, 3, 6, 5]


@dataclass
class TrainConfig:
    epochs: int = 40
    batch: int = 128
    lr: float = 2e-3
    weight_decay: float = 1e-2
    channels: int = 128
    hidden: int = 96
    dropout: float = 0.3
    positives_per_video: int = 6
    nones_per_video: int = 3
    label_smoothing: float = 0.05
    mirror_p: float = 0.3
    hand_drop_p: float = 0.3
    #: Janelas por vídeo tiradas de dois sinais emendados sem baixar as mãos (#53); 0 desliga.
    seam_windows: int = 0


# --- Modelo -------------------------------------------------------------------------------------------


class SignNet(nn.Module):
    """Conv1d × 2 → GRU bidirecional → média no tempo → classes. Entrada (B, T, 150)."""

    def __init__(self, cfg: TrainConfig | None = None) -> None:
        super().__init__()
        cfg = cfg or TrainConfig()
        c, h = cfg.channels, cfg.hidden
        self.conv = nn.Sequential(
            nn.Conv1d(FEATURES, c, 5, padding=2),
            nn.BatchNorm1d(c),
            nn.ReLU(),
            nn.Dropout(cfg.dropout),
            nn.Conv1d(c, c, 5, padding=2),
            nn.BatchNorm1d(c),
            nn.ReLU(),
        )
        self.gru = nn.GRU(c, h, batch_first=True, bidirectional=True)
        self.head = nn.Sequential(nn.Dropout(cfg.dropout), nn.Linear(2 * h, CLASSES))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        z = self.conv(x.transpose(1, 2)).transpose(1, 2)
        out, _ = self.gru(z)
        return self.head(out.mean(dim=1))


def count_parameters(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())


# --- Janelas ------------------------------------------------------------------------------------------


@dataclass
class Padded:
    x: np.ndarray  # (WINDOW + T + WINDOW, 150)
    span: tuple[int, int]  # trecho ativo, já no índice com o repouso
    label: int  # 1..20
    signer: int = 0


def pad_rest(sample: Sample, rng: np.random.Generator | None = None) -> Padded:
    x = sample.x
    start, end = active_span(x)
    before = np.repeat(x[:1], WINDOW, axis=0)
    after = np.repeat(x[-1:], WINDOW, axis=0)
    if rng is not None:
        for block in (before, after):
            mask = np.repeat(block[:, -3:], [_H, _H, FEATURES - 3 - 2 * _H], axis=1) > 0
            block[:, :-3] += rng.normal(0, 0.01, block[:, :-3].shape).astype(np.float32) * mask
    span = (start + WINDOW, end + WINDOW)
    return Padded(np.concatenate([before, x, after]), span, sample.label + 1, sample.signer)


def window_label(p: Padded, start: int, length: int | None = None) -> int | None:
    length = length or WINDOW
    a, b = p.span
    overlap = max(0, min(b, start + length) - max(a, start))
    cover = overlap / max(1, min(b - a, length))
    if cover >= POSITIVE_COVER:
        return p.label
    if cover <= NONE_COVER:
        return 0
    return None


def window_starts(n_frames: int) -> range:
    return range(0, n_frames - WINDOW + 1, STRIDE)


# --- Aumentos de dados ----------------------------------------------------------------------------------


def _presence_mask(w: np.ndarray) -> np.ndarray:
    return np.repeat(w[:, -3:], [_H, _H, FEATURES - 3 - 2 * _H], axis=1) > 0


def mirror(w: np.ndarray) -> np.ndarray:
    """Espelha a pessoa (canhoto ↔ destro): x muda de sinal e esquerda troca com direita."""
    out = w.copy()
    pts = out[:, :-3].reshape(len(w), -1, 3)
    pts[..., 0] *= -1
    hands = pts[:, : 2 * HAND_POINTS].reshape(len(w), 2, HAND_POINTS, 3)[:, ::-1]
    pose = pts[:, 2 * HAND_POINTS :][:, _POSE_SWAP]
    out[:, :-3] = np.concatenate([hands.reshape(len(w), -1), pose.reshape(len(w), -1)], axis=1)
    out[:, -3:-1] = w[:, -3:-1][:, ::-1]
    return out


def augment(w: np.ndarray, rng: np.random.Generator, cfg: TrainConfig) -> np.ndarray:
    w = w.copy()
    if rng.random() < cfg.mirror_p:
        w = mirror(w)
    mask = _presence_mask(w)
    pts = w[:, :-3].reshape(len(w), -1, 3)
    angle = rng.uniform(-0.2, 0.2)
    cos, sin = math.cos(angle), math.sin(angle)
    x, y = pts[..., 0].copy(), pts[..., 1].copy()
    pts[..., 0], pts[..., 1] = cos * x - sin * y, sin * x + cos * y
    pts *= rng.uniform(0.85, 1.15)
    pts[..., :2] += rng.uniform(-0.1, 0.1, size=2)
    pts += rng.normal(0, 0.01, pts.shape)
    w[:, :-3] = pts.reshape(len(w), -1) * mask
    if rng.random() < cfg.hand_drop_p:
        hand = int(rng.integers(2))
        a = int(rng.integers(len(w)))
        b = min(len(w), a + int(rng.integers(3, len(w) // 2)))
        w[a:b, hand * _H : (hand + 1) * _H] = 0
        w[a:b, FEATURES - 3 + hand] = 0
    return w


def stretched_window(p: Padded, rng: np.random.Generator) -> tuple[np.ndarray, int] | None:
    """Uma janela com velocidade sorteada (0,8× a 1,25×), rótulo pelo trecho de origem."""
    speed = rng.uniform(0.8, 1.25)
    source = max(2, round(WINDOW * speed))
    if source > len(p.x):
        return None
    start = int(rng.integers(0, len(p.x) - source + 1))
    label = window_label(p, start, source)
    if label is None:
        return None
    idx = np.minimum(np.round(np.linspace(0, source - 1, WINDOW)).astype(int) + start, len(p.x) - 1)
    return p.x[idx], label


def bridge(a: np.ndarray, b: np.ndarray, frames: int) -> np.ndarray:
    """``frames`` quadros indo de ``a`` a ``b`` em linha reta (a presença das mãos vem do mais próximo)."""
    t = (np.arange(1, frames + 1) / (frames + 1))[:, None].astype(np.float32)
    out = (1 - t) * a + t * b
    out[:, -3:] = np.where(t < 0.5, a[-3:], b[-3:])
    return out


def _cover(span: tuple[int, int], start: int, length: int) -> float:
    a, b = span
    return max(0, min(b, start + length) - max(a, start)) / max(1, min(b - a, length))


def seam_window(p: Padded, q: Padded, rng: np.random.Generator) -> tuple[np.ndarray, int] | None:
    """Uma janela perto da emenda de ``p`` com ``q`` (outro sinal), sem baixar as mãos entre eles.

    Corta até 25% do fim de ``p`` e do começo de ``q`` e liga os dois com 0 a 4 quadros em linha reta.
    O rótulo é o sinal que cobre ≥ ``POSITIVE_COVER`` da janela, se o outro cobrir ≤ ``NONE_COVER``;
    no meio-termo a janela é descartada.
    """
    (a0, a1), (b0, b1) = p.span, q.span
    cut_a = int(rng.uniform(0, 0.25) * (a1 - a0))
    cut_b = int(rng.uniform(0, 0.25) * (b1 - b0))
    first, second = p.x[: a1 - cut_a], q.x[b0 + cut_b :]
    gap = int(rng.integers(0, 5))
    x = np.concatenate([first, bridge(first[-1], second[0], gap), second])
    span_a = (a0, len(first))
    span_b = (len(first) + gap, len(first) + gap + (b1 - b0 - cut_b))
    lo = max(0, span_a[1] - WINDOW)
    hi = min(len(x) - WINDOW, span_b[0])
    if hi < lo:
        return None
    start = int(rng.integers(lo, hi + 1))
    ca, cb = _cover(span_a, start, WINDOW), _cover(span_b, start, WINDOW)
    if ca >= POSITIVE_COVER and cb <= NONE_COVER:
        label = p.label
    elif cb >= POSITIVE_COVER and ca <= NONE_COVER:
        label = q.label
    else:
        return None
    return x[start : start + WINDOW], label


def sample_epoch(
    padded: Sequence[Padded], rng: np.random.Generator, cfg: TrainConfig
) -> tuple[np.ndarray, np.ndarray]:
    xs, ys = [], []
    for p in padded:
        want = {"pos": cfg.positives_per_video, "none": cfg.nones_per_video}
        for _ in range(60):
            if not any(want.values()):
                break
            got = stretched_window(p, rng)
            if got is None:
                continue
            w, label = got
            kind = "none" if label == 0 else "pos"
            if want[kind]:
                want[kind] -= 1
                xs.append(augment(w, rng, cfg))
                ys.append(label)
    if cfg.seam_windows:
        by_signer: dict[int, list[Padded]] = {}
        for p in padded:
            by_signer.setdefault(p.signer, []).append(p)
        for p in padded:
            partners = [q for q in by_signer[p.signer] if q.label != p.label]
            want = cfg.seam_windows
            for _ in range(10 * cfg.seam_windows):
                if not want or not partners:
                    break
                q = partners[int(rng.integers(len(partners)))]
                got = seam_window(p, q, rng)
                if got is not None:
                    want -= 1
                    xs.append(augment(got[0], rng, cfg))
                    ys.append(got[1])
    return np.stack(xs).astype(np.float32), np.array(ys)


# --- Treino e previsão --------------------------------------------------------------------------------


def window_probs(model: nn.Module, samples: Sequence[Sample]) -> list[np.ndarray]:
    """Probabilidades de cada janela (passo STRIDE) de cada vídeo, com repouso antes e depois."""
    model.eval()
    out = []
    with torch.no_grad():
        for s in samples:
            x = pad_rest(s).x
            windows = np.stack([x[i : i + WINDOW] for i in window_starts(len(x))])
            out.append(torch.softmax(model(torch.from_numpy(windows)), dim=1).numpy())
    return out


def video_prediction(probs: np.ndarray) -> int:
    """Sinal (0..19) com a maior probabilidade em alguma janela."""
    return int(np.argmax(probs[:, 1:].max(axis=0)))


def decode_outcomes(probs: Sequence[np.ndarray], labels: Sequence[int], config: DecoderConfig) -> Counter:
    return Counter(outcome(Decoder(config).run(p), y + 1) for p, y in zip(probs, labels, strict=True))


def calibrate(probs: Sequence[np.ndarray], labels: Sequence[int]) -> tuple[float, Counter]:
    """Menor limiar com "palavra errada" ≤ MAX_WRONG; se nenhum chegar lá, o de menos erros."""
    results = [(t, decode_outcomes(probs, labels, DecoderConfig(threshold=t))) for t in THRESHOLDS]
    n = len(labels)
    for t, c in results:
        if c["errado"] / n <= MAX_WRONG:
            return t, c
    return min(results, key=lambda r: (r[1]["errado"], -r[1]["certo"]))


def train(
    train_samples: Sequence[Sample],
    val_samples: Sequence[Sample],
    cfg: TrainConfig,
    seed: int,
    epochs: int | None = None,
    log: bool = False,
) -> tuple[SignNet, dict]:
    """Treina; com validação, guarda a época de maior acerto por vídeo nela."""
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    model = SignNet(cfg)
    epochs = epochs or cfg.epochs
    opt = torch.optim.AdamW(model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay)
    per_video = cfg.positives_per_video + cfg.nones_per_video + cfg.seam_windows
    per_epoch = math.ceil(len(train_samples) * per_video / cfg.batch)
    total_steps = epochs * per_epoch
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=cfg.lr, total_steps=total_steps, pct_start=0.15)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=cfg.label_smoothing)
    padded = [pad_rest(s) for s in train_samples]
    best = (-1.0, 0, None)
    steps = 0
    for epoch in range(1, epochs + 1):
        model.train()
        xs, ys = sample_epoch([pad_rest(s, rng) for s in train_samples] if epoch % 2 else padded, rng, cfg)
        order = rng.permutation(len(xs))
        for i in range(0, len(order), cfg.batch):
            if steps >= total_steps:
                break
            batch = order[i : i + cfg.batch]
            opt.zero_grad()
            loss = loss_fn(model(torch.from_numpy(xs[batch])), torch.from_numpy(ys[batch]))
            loss.backward()
            opt.step()
            sched.step()
            steps += 1
        if val_samples:
            probs = window_probs(model, val_samples)
            acc = float(
                np.mean([video_prediction(p) == s.label for p, s in zip(probs, val_samples, strict=True)])
            )
            if acc > best[0]:
                best = (acc, epoch, copy.deepcopy(model.state_dict()))
            if log:
                print(f"    época {epoch}: val {acc:.3f} (perda {loss.item():.3f})", flush=True)
    if best[2] is not None:
        model.load_state_dict(best[2])
    return model, {"best_epoch": best[1], "val_acc": best[0]}


def validation_signers(train_signers: Sequence[int], test_signer: int) -> list[int]:
    """As 2 pessoas seguintes à de teste (em ciclo) entre as de treino: determinístico e rotativo."""
    ordered = sorted(train_signers)
    after = [p for p in ordered if p > test_signer] + [p for p in ordered if p < test_signer]
    return after[:2]


# --- Avaliação ----------------------------------------------------------------------------------------


@dataclass
class DecoderFold:
    signer: int
    threshold: float
    counts: dict = field(default_factory=dict)


def evaluate(
    samples: Sequence[Sample], cfg: TrainConfig, seed: int = 0, signers: Sequence[int] | None = None
) -> tuple[Evaluation, list[DecoderFold], dict]:
    all_signers = sorted({s.signer for s in samples})
    folds, dec_folds, epochs = [], [], []
    for test_signer in signers or all_signers:
        start = time.perf_counter()
        train_pool = [s for s in samples if s.signer != test_signer]
        val_ids = validation_signers({s.signer for s in train_pool}, test_signer)
        tr = [s for s in train_pool if s.signer not in val_ids]
        va = [s for s in train_pool if s.signer in val_ids]
        model, info = train(tr, va, cfg, seed + test_signer)
        threshold, _ = calibrate(window_probs(model, va), [s.label for s in va])
        # Com o limiar escolhido, treina de novo com as 11 pessoas (as 2 de validação também).
        model, _ = train(train_pool, [], cfg, seed + test_signer)
        test = [s for s in samples if s.signer == test_signer]
        probs = window_probs(model, test)
        y = np.array([s.label for s in test])
        pred = np.array([video_prediction(p) for p in probs])
        counts = decode_outcomes(probs, y, DecoderConfig(threshold=threshold))
        seconds = time.perf_counter() - start
        folds.append(
            Fold(
                test_signer,
                y,
                pred,
                {
                    "val": "+".join(f"{v:02d}" for v in val_ids),
                    "limiar": threshold,
                },
                seconds,
            )
        )
        dec_folds.append(DecoderFold(test_signer, threshold, dict(counts)))
        epochs.append(info["best_epoch"])  # melhor época na validação, só para o relatório
        print(
            f"  pessoa {test_signer:02d}: vídeo {_pct(float((pred == y).mean()))}, decodificador "
            f"{dict(counts)} (limiar {threshold}, época {info['best_epoch']}, {seconds:.0f} s)",
            flush=True,
        )
    summary = {
        "epochs": epochs,
        "thresholds": [d.threshold for d in dec_folds],
    }
    return Evaluation("Modelo temporal (Conv1d + GRU)", folds, seed), dec_folds, summary


def decoder_markdown(dec: Sequence[DecoderFold]) -> str:
    total = Counter()
    for d in dec:
        total.update(d.counts)
    n = sum(total.values())
    lines = [
        "### Com o decodificador (o que o app mostraria)",
        "",
        f"Para cada vídeo de teste, as janelas passam pelo decodificador (média de "
        f"{DecoderConfig.smoothing_windows} janela(s), {DecoderConfig.min_consecutive} seguidas, "
        f"limiar calibrado nas 2 pessoas de validação para manter palavra errada ≤ {_pct(MAX_WRONG)}).",
        "",
        f"**No total: {_pct(total['certo'] / n)} certo, {_pct(total['errado'] / n)} palavra errada, "
        f'{_pct(total["nao_entendi"] / n)} "não entendi".**',
        "",
        "| Pessoa de teste | Limiar | Certo | Palavra errada | Não entendi |",
        "| --- | --- | --- | --- | --- |",
    ]
    for d in dec:
        k = sum(d.counts.values())
        lines.append(
            f"| {d.signer:02d} | {d.threshold} | {_pct(d.counts.get('certo', 0) / k)} "
            f"| {_pct(d.counts.get('errado', 0) / k)} | {_pct(d.counts.get('nao_entendi', 0) / k)} |"
        )
    return "\n".join(lines)


def report(ev: Evaluation, dec: Sequence[DecoderFold], cfg: TrainConfig, hand_lost: dict[int, float]) -> str:
    params = count_parameters(SignNet(cfg))
    lines = [
        "## Resultado",
        "",
        f"Normalização `{NORMALIZATION}`; janela de {WINDOW} quadros ({WINDOW / 15:.2f} s), "
        f"passo de {STRIDE}. "
        f"Modelo de {params / 1e6:.2f} M parâmetros ({params * 4 / 2**20:.1f} MB em float32). "
        f"Configuração: `{json.dumps(asdict(cfg), ensure_ascii=False)}`.",
        "",
        "| Modelo | Acerto médio | Desvio entre rodadas | Pior pessoa |",
        "| --- | --- | --- | --- |",
        f"| {ev.name} | **{_pct(ev.mean)}** | {_pp(ev.std)} "
        f"| {ev.worst.signer:02d} ({_pct(ev.worst.accuracy)}) |",
        "",
        decoder_markdown(dec),
        "",
        "### Acerto por vídeo",
        "",
        ev.to_markdown(hand_lost).split("\n", 2)[2],
    ]
    return "\n".join(lines)


# --- Modelo final -------------------------------------------------------------------------------------


def set_window(frames: int) -> None:
    global WINDOW
    WINDOW = frames


def save_checkpoint(model: SignNet, cfg: TrainConfig, extra: dict, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": model.state_dict(),
            "config": asdict(cfg),
            "labels": LABELS,
            "window": WINDOW,
            "stride": STRIDE,
            "decoder": {
                "smoothing_windows": DecoderConfig.smoothing_windows,
                "min_consecutive": DecoderConfig.min_consecutive,
            },
            "normalization": NORMALIZATION,
            **extra,
        },
        target,
    )


def load_checkpoint(path: Path) -> tuple[SignNet, dict]:
    data = torch.load(path, map_location="cpu", weights_only=False)
    model = SignNet(TrainConfig(**data["config"]))
    model.load_state_dict(data["state_dict"])
    model.eval()
    return model, data


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.temporal", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    ev = sub.add_parser("avaliar", help="12 rodadas deixando uma pessoa de fora")
    ev.add_argument("--pessoas", help="só estas rodadas, ex.: 3,10")
    ev.add_argument("--epocas", type=int)
    ev.add_argument("--saida", type=Path)
    ev.add_argument("--resumo", type=Path, help="grava épocas e limiares escolhidos (JSON)")
    tr = sub.add_parser("treinar", help="modelo final com todas as pessoas")
    tr.add_argument("--epocas", type=int, required=True)
    tr.add_argument("--limiar", type=float, required=True)
    tr.add_argument("--saida", type=Path, required=True)
    for p in (ev, tr):
        p.add_argument("--semente", type=int, default=0)
        p.add_argument("--janela", type=int, default=WINDOW, help=f"quadros por janela (padrão {WINDOW})")
    args = parser.parse_args(list(argv) if argv is not None else None)
    set_window(args.janela)

    torch.set_num_threads(os.cpu_count() or 1)
    cfg = TrainConfig()
    if args.epocas:
        cfg.epochs = args.epocas
    samples = load_samples()
    print(f"{len(samples)} vídeos; modelo de {count_parameters(SignNet(cfg))} parâmetros", file=sys.stderr)

    if args.cmd == "avaliar":
        from .baseline import hand_lost_by_signer

        signers = [int(p) for p in args.pessoas.split(",")] if args.pessoas else None
        evaluation, dec, summary = evaluate(samples, cfg, args.semente, signers)
        text = report(evaluation, dec, cfg, hand_lost_by_signer(samples))
        if args.saida:
            args.saida.write_text(text + "\n", encoding="utf-8")
        if args.resumo:
            args.resumo.write_text(json.dumps(summary), encoding="utf-8")
        print(text)
        return 0

    model, _ = train(samples, [], cfg, args.semente, epochs=args.epocas, log=False)
    save_checkpoint(
        model, cfg, {"threshold": args.limiar, "epochs": args.epocas, "seed": args.semente}, args.saida
    )
    print(f"modelo salvo em {args.saida}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
