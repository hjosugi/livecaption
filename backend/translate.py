from __future__ import annotations

from typing import Protocol

import httpx

LANGUAGE_NAMES = {
    "ja": "Japanese",
    "en": "English",
    "zh": "Simplified Chinese",
    "zh-Hant": "Traditional Chinese",
    "ko": "Korean",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
}


def build_prompt(text: str, target: str) -> str:
    language = LANGUAGE_NAMES.get(target, target)
    return (
        f"Translate the following subtitle into {language}. "
        "Output only the translation. Keep names, numbers, and meaning. "
        "Do not add explanations.\n\n"
        f"{text}"
    )


def parse_ollama(payload: dict) -> str:
    text = str(payload.get("response", "")).strip()
    if text.startswith('"') and text.endswith('"') and len(text) >= 2:
        text = text[1:-1]
    return text.strip()


class Translator(Protocol):
    def translate(self, text: str, target: str) -> str: ...


class NoopTranslator:
    def translate(self, text: str, target: str) -> str:
        return ""


class OllamaTranslator:
    def __init__(
        self,
        url: str = "http://127.0.0.1:11434",
        model: str = "qwen2.5:3b-instruct",
        timeout: float = 30.0,
    ) -> None:
        self.url = url.rstrip("/")
        self.model = model
        self.timeout = timeout

    def translate(self, text: str, target: str) -> str:
        response = httpx.post(
            f"{self.url}/api/generate",
            json={
                "model": self.model,
                "prompt": build_prompt(text, target),
                "stream": False,
                "options": {"temperature": 0},
            },
            timeout=self.timeout,
        )
        response.raise_for_status()
        return parse_ollama(response.json())
