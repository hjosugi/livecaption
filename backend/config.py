from __future__ import annotations

from dataclasses import dataclass, field
import os


def _env(name: str, default: str) -> str:
    return os.getenv(name, default)


@dataclass(frozen=True)
class Settings:
    model: str = field(default_factory=lambda: _env("LIVECAPTION_MODEL", "small"))
    device: str = field(default_factory=lambda: _env("LIVECAPTION_DEVICE", "auto"))
    compute_type: str = field(default_factory=lambda: _env("LIVECAPTION_COMPUTE", "int8"))
    ollama_url: str = field(
        default_factory=lambda: _env("OLLAMA_URL", "http://127.0.0.1:11434")
    )
    ollama_model: str = field(
        default_factory=lambda: _env("OLLAMA_MODEL", "qwen2.5:3b-instruct")
    )
    azure_key: str = field(default_factory=lambda: _env("AZURE_TRANSLATOR_KEY", ""))
    azure_region: str = field(
        default_factory=lambda: _env("AZURE_TRANSLATOR_REGION", "")
    )
    azure_endpoint: str = field(
        default_factory=lambda: _env(
            "AZURE_TRANSLATOR_ENDPOINT",
            "https://api.cognitive.microsofttranslator.com",
        )
    )
    sample_rate: int = 16000
    silence_rms: float = 0.005
    silence_seconds: float = 0.6
    partial_seconds: float = 1.2
