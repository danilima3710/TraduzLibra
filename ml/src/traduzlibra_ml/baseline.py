"""Linha de base para o reconhecimento de sinais isolados (issue #28).

Resume cada vídeo num vetor fixo e classifica com modelos simples. Serve de ponto de partida: o modelo
temporal (#29) só vale a pena se passar desta marca na mesma avaliação (ADR-0010).

Resumo do vídeo (a partir dos 150 números por quadro de ``shoulder-center-width-v1``):

1. **Trecho ativo:** do primeiro ao último quadro em que o pulso mais alto está acima de
   ``ACTIVE_WRIST_Y`` (em larguras de ombro abaixo da linha dos ombros), com 2 quadros de folga de cada
   lado. Em repouso o pulso fica de 1,35 a 1,58 abaixo; durante o sinal sobe até perto de 0. A pose
   nunca falhou na base e não depende do enquadramento, ao contrário da presença das mãos (#27):
   quando o trecho saía das mãos, as pessoas filmadas com as mãos em repouso visíveis tinham o vídeo
   inteiro como trecho ativo. Sem pulso acima do limite, vale o vídeo todo.
2. O trecho é dividido em **3 terços**; em cada terço, a média de cada ponto só nos quadros em que a mão
   (ou a pose) foi encontrada, mais a fração de quadros com cada uma. Os terços guardam a ordem do
   movimento (início, meio e fim do sinal).
3. O **desvio padrão** de cada ponto no trecho inteiro (quanto ele se move) e a **duração** do trecho.

Uso::

    uv run python -m traduzlibra_ml.baseline --saida reports/linha-de-base.md
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Iterable, Sequence
from pathlib import Path

import numpy as np

from .dataset import NORMALIZATION, Sample, load_samples
from .evaluate import Evaluation, Fit, _pct, _pp, leave_one_signer_out
from .landmarks import TARGET_FPS, measure, points_path
from .normalize import FEATURES, HAND_POINTS, LEFT_WRIST, POSE_INDICES, RIGHT_WRIST

PARTS = 3
MARGIN = 2
# Colunas de cada bloco no vetor de 150 e a coluna da presença que vale para ele.
_HAND = HAND_POINTS * 3
BLOCKS = (
    (slice(0, _HAND), FEATURES - 3),
    (slice(_HAND, 2 * _HAND), FEATURES - 2),
    (slice(2 * _HAND, FEATURES - 3), FEATURES - 1),
)
#: Pulso acima disto (y normalizado; 0 = linha dos ombros, positivo = para baixo) conta como sinal.
ACTIVE_WRIST_Y = 1.1
_WRIST_Y = tuple(2 * _HAND + POSE_INDICES.index(w) * 3 + 1 for w in (LEFT_WRIST, RIGHT_WRIST))
SUMMARY_SIZE = PARTS * FEATURES + (FEATURES - 3) + 1


def active_span(x: np.ndarray) -> tuple[int, int]:
    """Início e fim (exclusivo) do trecho com as mãos levantadas, com folga."""
    pose_ok = x[:, FEATURES - 1] > 0
    wrist_y = np.minimum(x[:, _WRIST_Y[0]], x[:, _WRIST_Y[1]])
    active = np.flatnonzero(pose_ok & (wrist_y < ACTIVE_WRIST_Y))
    if not len(active):
        return 0, len(x)
    return max(0, active[0] - MARGIN), min(len(x), active[-1] + 1 + MARGIN)


def _masked(x: np.ndarray, fn) -> np.ndarray:
    out = np.zeros(FEATURES - 3, dtype=np.float64)
    for cols, flag in BLOCKS:
        rows = x[x[:, flag] > 0, cols]
        if len(rows):
            out[cols] = fn(rows, axis=0)
    return out


def summarize(x: np.ndarray) -> np.ndarray:
    """Vetor de tamanho ``SUMMARY_SIZE`` para um vídeo (T, 150)."""
    start, end = active_span(x)
    seg = x[start:end]
    parts = []
    for part in np.array_split(np.arange(len(seg)), PARTS):
        chunk = seg[part] if len(part) else seg[-1:]
        parts.append(np.concatenate([_masked(chunk, np.mean), chunk[:, FEATURES - 3 :].mean(axis=0)]))
    return np.concatenate([*parts, _masked(seg, np.std), [len(seg) / TARGET_FPS]]).astype(np.float32)


def summarize_all(samples: Sequence[Sample]) -> np.ndarray:
    return np.stack([summarize(s.x) for s in samples])


def make_fit(kind: str, jobs: int) -> Fit:
    """``fit`` para a avaliação: escolhe o hiperparâmetro deixando uma pessoa de treino de fora por vez."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import GridSearchCV, LeaveOneGroupOut
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    if kind == "logistica":
        model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=5000))
        grid = {"logisticregression__C": [0.001, 0.01, 0.1, 1.0]}
    elif kind == "knn":
        model = make_pipeline(StandardScaler(), KNeighborsClassifier(weights="distance"))
        grid = {"kneighborsclassifier__n_neighbors": [1, 3, 5, 9, 15]}
    else:
        raise ValueError(kind)

    def fit(train: Sequence[Sample], seed: int):
        np.random.seed(seed)
        search = GridSearchCV(model, grid, cv=LeaveOneGroupOut(), scoring="accuracy", n_jobs=jobs)
        search.fit(summarize_all(train), [s.label for s in train], groups=[s.signer for s in train])
        chosen = {k.split("__")[1]: v for k, v in search.best_params_.items()}
        chosen["val"] = f"{100 * search.best_score_:.1f}%".replace(".", ",")
        best = search.best_estimator_
        return (lambda test: best.predict(summarize_all(test))), chosen

    return fit


def hand_lost_by_signer(samples: Sequence[Sample]) -> dict[int, float]:
    lost: dict[int, list[int]] = {}
    for s in samples:
        if points_path(s.video).exists():
            q = measure(s.video)
            acc = lost.setdefault(s.signer, [0, 0])
            acc[0] += q.lost
            acc[1] += q.frames
    return {k: a / b for k, (a, b) in lost.items() if b}


def report(evaluations: list[Evaluation], hand_lost: dict[int, float], videos: int) -> str:
    lines = [
        "## Resultado",
        "",
        f"{videos} vídeos, normalização `{NORMALIZATION}`, resumo de {SUMMARY_SIZE} números por vídeo "
        f"({PARTS} terços do trecho ativo + desvio + duração). Hiperparâmetro escolhido em cada rodada só "
        "com as 11 pessoas de treino, deixando uma delas de fora por vez "
        "(coluna *val* = acerto nessa validação interna).",
        "",
        "| Modelo | Acerto médio | Desvio entre rodadas | Pior pessoa |",
        "| --- | --- | --- | --- |",
    ]
    for e in evaluations:
        w = e.worst
        row = f"| {e.name} | **{_pct(e.mean)}** | {_pp(e.std)} | {w.signer:02d} ({_pct(w.accuracy)}) |"
        lines.append(row)
    for e in evaluations:
        lines += ["", e.to_markdown(hand_lost)]
    return "\n".join(lines)


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.baseline", description=__doc__.split("\n")[0])
    parser.add_argument("--modelos", default="logistica,knn")
    parser.add_argument("--pessoas", help="só estas rodadas, ex.: 3,10 (padrão: as 12)")
    parser.add_argument("--semente", type=int, default=0)
    parser.add_argument("--processos", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    parser.add_argument("--saida", type=Path, help="grava o resultado em Markdown neste arquivo")
    args = parser.parse_args(list(argv) if argv is not None else None)

    samples = load_samples()
    signers = [int(p) for p in args.pessoas.split(",")] if args.pessoas else None
    print(f"{len(samples)} vídeos carregados", file=sys.stderr, flush=True)
    evaluations = []
    for kind in args.modelos.split(","):
        name = {"logistica": "Regressão logística", "knn": "k vizinhos mais próximos"}[kind]
        evaluations.append(
            leave_one_signer_out(
                samples, make_fit(kind, args.processos), name, args.semente, signers, progress=True
            )
        )
    text = report(evaluations, hand_lost_by_signer(samples), len(samples))
    if args.saida:
        args.saida.write_text(text + "\n", encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
