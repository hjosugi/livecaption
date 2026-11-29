from __future__ import annotations

from typing import Protocol

import numpy as np


class Transcriber(Protocol):
    def transcribe(self, audio: np.ndarray, language: str | None) -> str: ...


class FasterWhisperTranscriber:
    """Lazy wrapper so importing this module never downloads a model."""

    def __init__(
        self,
        model_size: str = "small",
        device: str = "auto",
        compute_type: str = "int8",
    ) -> None:
        from faster_whisper import WhisperModel

        self.model = WhisperModel(model_size, device=device, compute_type=compute_type)

    def transcribe(self, audio: np.ndarray, language: str | None) -> str:
        segments, _ = self.model.transcribe(
            audio,
            language=language,
            beam_size=1,
            vad_filter=True,
            condition_on_previous_text=False,
        )
        return "".join(segment.text for segment in segments).strip()


class NullTranscriber:
    def __init__(self, text: str = "") -> None:
        self.text = text

    def transcribe(self, audio: np.ndarray, language: str | None) -> str:
        return self.text
