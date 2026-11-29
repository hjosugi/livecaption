from __future__ import annotations

from typing import Protocol

import httpx

AZURE_ENDPOINT = "https://api.cognitive.microsofttranslator.com"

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


def parse_azure_response(payload: object) -> str:
    try:
        return str(payload[0]["translations"][0]["text"]).strip()  # type: ignore[index]
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError("invalid Azure Translator response") from exc


class Translator(Protocol):
    def translate(self, text: str, target: str) -> str: ...


class NoopTranslator:
    def translate(self, text: str, target: str) -> str:
        return ""


class AzureTranslator:
    def __init__(
        self,
        key: str,
        region: str = "",
        endpoint: str = AZURE_ENDPOINT,
        timeout: float = 20.0,
        post=httpx.post,
    ) -> None:
        self.key = key
        self.region = region
        self.endpoint = endpoint.rstrip("/")
        self.timeout = timeout
        self.post = post

    def translate(self, text: str, target: str) -> str:
        if not self.key:
            raise RuntimeError("AZURE_TRANSLATOR_KEY is not set")
        url = f"{self.endpoint}/translate?api-version=3.0&to={target}"
        headers = {
            "Ocp-Apim-Subscription-Key": self.key,
            "Content-Type": "application/json",
        }
        if self.region:
            headers["Ocp-Apim-Subscription-Region"] = self.region
        response = self.post(
            url,
            headers=headers,
            json=[{"text": text}],
            timeout=self.timeout,
        )
        response.raise_for_status()
        return parse_azure_response(response.json())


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
