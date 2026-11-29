from __future__ import annotations

from dataclasses import dataclass

import numpy as np

SAMPLE_RATE = 16000


@dataclass(frozen=True)
class Segment:
    audio: np.ndarray
    start: float
    end: float
    final: bool


def pcm16_to_float32(data: bytes) -> np.ndarray:
    if len(data) % 2:
        data = data[:-1]
    if not data:
        return np.zeros(0, dtype=np.float32)
    return np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768.0


def rms(audio: np.ndarray) -> float:
    if audio.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(audio, dtype=np.float64))))


class Segmenter:
    """Turns a stream of PCM16 chunks into partial and final segments.

    The clock is advanced by the number of received samples, so the result is
    deterministic and testable without wall time.
    """

    def __init__(
        self,
        *,
        sample_rate: int = SAMPLE_RATE,
        threshold: float = 0.005,
        silence_seconds: float = 0.6,
        partial_seconds: float = 1.2,
        max_seconds: float = 12.0,
    ) -> None:
        self.sample_rate = sample_rate
        self.threshold = threshold
        self.silence_seconds = silence_seconds
        self.partial_seconds = partial_seconds
        self.max_seconds = max_seconds
        self.clock = 0.0
        self.segment_start = 0.0
        self.last_voice = 0.0
        self.last_partial = 0.0
        self.buffer: list[np.ndarray] = []
        self.buffer_seconds = 0.0
        self.speaking = False

    def _audio(self) -> np.ndarray:
        if not self.buffer:
            return np.zeros(0, dtype=np.float32)
        return np.concatenate(self.buffer)

    def _reset(self) -> None:
        self.buffer = []
        self.buffer_seconds = 0.0
        self.speaking = False
        self.segment_start = self.clock
        self.last_partial = self.clock

    def _emit(self, final: bool) -> Segment:
        return Segment(
            audio=self._audio(),
            start=self.segment_start,
            end=self.clock,
            final=final,
        )

    def feed(self, pcm: bytes) -> list[Segment]:
        audio = pcm16_to_float32(pcm)
        if audio.size == 0:
            return []

        if not self.buffer:
            self.segment_start = self.clock

        self.buffer.append(audio)
        self.buffer_seconds += audio.size / self.sample_rate
        self.clock += audio.size / self.sample_rate

        level = rms(audio)
        if level >= self.threshold:
            self.speaking = True
            self.last_voice = self.clock

        out: list[Segment] = []

        if self.speaking and self.clock - self.last_partial >= self.partial_seconds:
            out.append(self._emit(final=False))
            self.last_partial = self.clock

        if self.speaking and self.clock - self.last_voice >= self.silence_seconds:
            out.append(self._emit(final=True))
            self._reset()
            return out

        if self.buffer_seconds >= self.max_seconds:
            out.append(self._emit(final=True))
            self._reset()
            return out

        if not self.speaking and self.buffer_seconds >= 1.0:
            self._reset()

        return out

    def flush(self) -> list[Segment]:
        if not self.buffer:
            return []
        segment = self._emit(final=True)
        self._reset()
        return [segment]
