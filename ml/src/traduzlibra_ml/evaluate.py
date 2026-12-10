"""Avaliação deixando uma pessoa de fora (ADR-0010, issue #28).

Cada rodada treina com 11 pessoas e testa na 12ª, que o modelo nunca viu. Qualquer escolha (hiperparâmetros,
limiares) tem de ser feita dentro de ``fit``, só com as pessoas de treino: a rotina nem entrega a pessoa de
teste a ele.

``fit(treino, seed)`` devolve ``(prever, info)``: ``prever(amostras)`` dá o índice do sinal de cada uma, e
``info`` é um dicionário curto que vai para o relatório (ex.: o hiperparâmetro escolhido).
"""

from __future__ import annotations

import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

import numpy as np

from .dataset import Sample
from .minds import SIGNS

Predict = Callable[[Sequence[Sample]], np.ndarray]
Fit = Callable[[Sequence[Sample], int], tuple[Predict, dict]]


@dataclass
class Fold:
    signer: int
    y_true: np.ndarray
    y_pred: np.ndarray
    info: dict = field(default_factory=dict)
    seconds: float = 0.0

    @property
    def accuracy(self) -> float:
        return float((self.y_true == self.y_pred).mean())

    @property
    def signs_evaluated(self) -> int:
        return len(set(self.y_true.tolist()))


@dataclass
class Evaluation:
    name: str
    folds: list[Fold]
    seed: int

    @property
    def accuracies(self) -> np.ndarray:
        return np.array([f.accuracy for f in self.folds])

    @property
    def mean(self) -> float:
        return float(self.accuracies.mean())

    @property
    def std(self) -> float:
        return float(self.accuracies.std(ddof=1)) if len(self.folds) > 1 else 0.0

    @property
    def worst(self) -> Fold:
        return min(self.folds, key=lambda f: (f.accuracy, f.signer))

    def confusion(self) -> np.ndarray:
        """Linhas = sinal verdadeiro, colunas = sinal previsto, somando todas as rodadas."""
        m = np.zeros((len(SIGNS), len(SIGNS)), dtype=int)
        for f in self.folds:
            np.add.at(m, (f.y_true, f.y_pred), 1)
        return m

    def per_sign(self) -> np.ndarray:
        m = self.confusion()
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.diag(m) / m.sum(axis=1)

    def to_markdown(self, hand_lost: dict[int, float] | None = None) -> str:
        pct = _pct
        lines = [
            f"### {self.name}",
            "",
            f"**Acerto médio com pessoa não vista: {pct(self.mean)}** (desvio entre rodadas {_pp(self.std)}; "
            f"pior pessoa: {self.worst.signer:02d}, com {pct(self.worst.accuracy)}). Semente {self.seed}.",
            "",
            "| Pessoa de teste | Vídeos | Sinais avaliados | Acerto | Escolhido no treino | Mão perdida* "
            "| Tempo |",
            "| --- | --- | --- | --- | --- | --- | --- |",
        ]
        for f in self.folds:
            info = ", ".join(f"{k}={v}" for k, v in f.info.items()) or "—"
            lost = pct(hand_lost[f.signer]) if hand_lost and f.signer in hand_lost else "—"
            lines.append(
                f"| {f.signer:02d} | {len(f.y_true)} | {f.signs_evaluated} | {pct(f.accuracy)} | {info} "
                f"| {lost} | {f.seconds:.0f} s |"
            )
        if hand_lost:
            lines += ["", "\\* % dos quadros com o pulso na imagem e a mão não encontrada (#27)."]

        recall = self.per_sign()
        m = self.confusion()
        lines += ["", "| Sinal | Acerto | Mais confundido com |", "| --- | --- | --- |"]
        for i, sign in enumerate(SIGNS):
            row = m[i].copy()
            row[i] = 0
            top = [f"{SIGNS[j]} ({row[j]})" for j in np.argsort(-row, kind="stable")[:2] if row[j]]
            lines.append(f"| {i + 1:02d} {sign} | {pct(recall[i])} | {', '.join(top) or '—'} |")
        lines += [
            "",
            "Matriz de confusão (linhas = sinal feito, colunas = sinal previsto, soma das 12 rodadas):",
            "",
        ]
        header = "| | " + " | ".join(f"{j + 1:02d}" for j in range(len(SIGNS))) + " |"
        lines += [header, "| --- " * (len(SIGNS) + 1) + "|"]
        for i in range(len(SIGNS)):
            cells = [f"**{v}**" if j == i else (str(v) if v else "·") for j, v in enumerate(m[i])]
            lines.append(f"| {i + 1:02d} | " + " | ".join(cells) + " |")
        return "\n".join(lines)


def _pct(x: float) -> str:
    return "—" if np.isnan(x) else f"{100 * x:.1f}%".replace(".", ",")


def _pp(x: float) -> str:
    """Diferença entre porcentagens, em pontos percentuais."""
    return f"{100 * x:.1f} pp".replace(".", ",")


def leave_one_signer_out(
    samples: Sequence[Sample],
    fit: Fit,
    name: str,
    seed: int = 0,
    signers: Sequence[int] | None = None,
    progress: bool = False,
) -> Evaluation:
    """Roda uma rodada por pessoa (todas, ou só ``signers``) e junta os resultados."""
    all_signers = sorted({s.signer for s in samples})
    folds = []
    for signer in signers or all_signers:
        train = [s for s in samples if s.signer != signer]
        test = [s for s in samples if s.signer == signer]
        if not test:
            raise ValueError(f"pessoa {signer} não tem vídeos")
        start = time.perf_counter()
        predict, info = fit(train, seed)
        y_pred = np.asarray(predict(test), dtype=int)
        fold = Fold(signer, np.array([s.label for s in test]), y_pred, info, time.perf_counter() - start)
        folds.append(fold)
        if progress:
            print(f"  {name}: pessoa {signer:02d} → {_pct(fold.accuracy)} ({info})", flush=True)
    return Evaluation(name, folds, seed)
