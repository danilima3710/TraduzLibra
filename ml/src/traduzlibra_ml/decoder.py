"""Decodificador temporal (ADR-0007): das probabilidades de cada janela para eventos de sinal.

É a referência da versão TypeScript do app (#31); os dois são testados com os mesmos casos (#30).
Determinístico, sem estado fora do objeto.

A cada janela (a cada ``strideFrames`` quadros), recebe as probabilidades das classes, com a classe 0 =
"nenhum sinal", e:

1. tira a **média das últimas** ``smoothing_windows`` janelas;
2. a classe de maior média é a **líder**. Se a líder é um sinal com média ≥ ``threshold``, conta uma
   janela seguida para ela (e avisa ``candidate``); outra líder zera a contagem;
3. com ``min_consecutive`` janelas seguidas, **emite** ``recognized``. O mesmo sinal só é emitido de
   novo depois que a líder passar por "nenhum sinal" ou por outro sinal acima do limiar;
4. um **trecho de movimento** começa quando a líder deixa de ser "nenhum sinal" e termina quando ela
   volta. Se o trecho teve ao menos ``min_consecutive`` janelas e nenhum sinal foi emitido, avisa
   ``rejected`` ("não entendi", R5).
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass

import numpy as np

NONE_CLASS = 0


@dataclass(frozen=True)
class DecoderConfig:
    smoothing_windows: int = 1  # sem média: ~0,25 s mais cedo, mesma proteção (#44)
    min_consecutive: int = 2
    threshold: float = 0.7


@dataclass(frozen=True)
class Event:
    kind: str  # "candidate" | "recognized" | "rejected"
    window: int  # índice da janela que gerou o evento
    label: int = NONE_CLASS
    confidence: float = 0.0


class Decoder:
    def __init__(self, config: DecoderConfig = DecoderConfig()) -> None:
        self.config = config
        self._history: deque[np.ndarray] = deque(maxlen=config.smoothing_windows)
        self._leader = NONE_CLASS
        self._count = 0
        self._last_emitted = NONE_CLASS
        self._segment_windows = 0
        self._segment_emitted = False
        self._window = -1

    def step(self, probs: np.ndarray) -> list[Event]:
        self._window += 1
        self._history.append(np.asarray(probs, dtype=np.float64))
        avg = np.mean(self._history, axis=0)
        leader = int(np.argmax(avg))
        confidence = float(avg[leader])
        events: list[Event] = []

        if leader == NONE_CLASS:
            if self._segment_windows >= self.config.min_consecutive and not self._segment_emitted:
                events.append(Event("rejected", self._window))
            self._segment_windows = 0
            self._segment_emitted = False
            self._leader = NONE_CLASS
            self._count = 0
            self._last_emitted = NONE_CLASS
            return events

        self._segment_windows += 1
        if confidence < self.config.threshold:
            self._leader = NONE_CLASS
            self._count = 0
            return events

        if leader != self._leader:
            self._leader = leader
            self._count = 0
            if leader != self._last_emitted:
                self._last_emitted = NONE_CLASS  # outro sinal acima do limiar libera a repetição
        self._count += 1
        if leader == self._last_emitted:
            return events
        if self._count >= self.config.min_consecutive:
            events.append(Event("recognized", self._window, leader, confidence))
            self._last_emitted = leader
            self._segment_emitted = True
        else:
            events.append(Event("candidate", self._window, leader, confidence))
        return events

    def run(self, probs: np.ndarray) -> list[Event]:
        """Passa uma sequência (janelas × classes) inteira e devolve todos os eventos."""
        return [e for p in probs for e in self.step(p)]


def outcome(events: list[Event], label: int) -> str:
    """Resultado de um vídeo de um sinal só: "certo", "errado" ou "nao_entendi"."""
    emitted = {e.label for e in events if e.kind == "recognized"}
    if not emitted:
        return "nao_entendi"
    return "certo" if emitted == {label} else "errado"
