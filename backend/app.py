from __future__ import annotations

import asyncio
import json
import logging

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .asr import FasterWhisperTranscriber, Transcriber
from .audio import Segment, Segmenter
from .config import Settings
from .translate import AzureTranslator, OllamaTranslator, Translator

log = logging.getLogger("livecaption")


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    target: str = Field(min_length=1, max_length=32)


class TranslateResponse(BaseModel):
    translation: str


def create_app(
    *,
    transcriber: Transcriber | None = None,
    translator: Translator | None = None,
    azure_translator: Translator | None = None,
    settings: Settings | None = None,
) -> FastAPI:
    settings = settings or Settings()
    app = FastAPI(title="LiveCaption backend", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    state: dict[str, object] = {
        "transcriber": transcriber,
        "translator": translator,
        "azure": azure_translator,
    }

    def get_translator() -> Translator:
        instance = state["translator"]
        if instance is None:
            instance = OllamaTranslator(settings.ollama_url, settings.ollama_model)
            state["translator"] = instance
        return instance  # type: ignore[return-value]

    def get_azure() -> Translator:
        instance = state["azure"]
        if instance is None:
            instance = AzureTranslator(
                settings.azure_key,
                settings.azure_region,
                settings.azure_endpoint,
            )
            state["azure"] = instance
        return instance  # type: ignore[return-value]

    @app.get("/health")
    def health() -> dict[str, object]:
        return {
            "ok": True,
            "model": settings.model,
            "ollama": settings.ollama_model,
            "ollamaUrl": settings.ollama_url,
            "azure": bool(settings.azure_key),
        }

    @app.post("/translate/azure", response_model=TranslateResponse)
    def translate_azure(request: TranslateRequest) -> TranslateResponse:
        if not settings.azure_key:
            raise HTTPException(
                status_code=503,
                detail="AZURE_TRANSLATOR_KEY is not set",
            )
        try:
            text = get_azure().translate(request.text, request.target)
        except Exception as exc:  # noqa: BLE001 - report the upstream failure
            log.warning("azure translation failed: %s", exc)
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return TranslateResponse(translation=text)

    @app.post("/translate", response_model=TranslateResponse)
    def translate(request: TranslateRequest) -> TranslateResponse:
        try:
            text = get_translator().translate(request.text, request.target)
        except Exception as exc:  # noqa: BLE001 - report the upstream failure
            log.warning("translation failed: %s", exc)
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return TranslateResponse(translation=text)

    @app.websocket("/ws")
    async def ws(socket: WebSocket) -> None:
        await socket.accept()
        language: str | None = None
        target: str | None = None
        translate_enabled = False
        segmenter = Segmenter(
            sample_rate=settings.sample_rate,
            threshold=settings.silence_rms,
            silence_seconds=settings.silence_seconds,
            partial_seconds=settings.partial_seconds,
        )

        model = state["transcriber"]
        if model is None:
            await socket.send_json(
                {"type": "status", "state": "loading", "model": settings.model}
            )
            model = await asyncio.to_thread(
                FasterWhisperTranscriber,
                settings.model,
                settings.device,
                settings.compute_type,
            )
            state["transcriber"] = model
        transcriber: Transcriber = model  # type: ignore[assignment]

        async def emit(segment: Segment) -> None:
            text = await asyncio.to_thread(
                transcriber.transcribe, segment.audio, language
            )
            text = (text or "").strip()
            if not text:
                return
            translation = ""
            if translate_enabled and target:
                try:
                    translation = await asyncio.to_thread(
                        get_translator().translate, text, target
                    )
                except Exception as exc:  # noqa: BLE001 - keep captioning alive
                    log.warning("translation failed: %s", exc)
            await socket.send_json(
                {
                    "type": "segment",
                    "text": text,
                    "translation": translation,
                    "start": round(segment.start, 2),
                    "end": round(segment.end, 2),
                    "final": segment.final,
                }
            )

        await socket.send_json(
            {"type": "status", "state": "ready", "model": settings.model}
        )

        try:
            while True:
                message = await socket.receive()
                if message.get("type") == "websocket.disconnect":
                    break
                if message.get("text") is not None:
                    data = json.loads(message["text"])
                    kind = data.get("type")
                    if kind == "config":
                        source = data.get("language")
                        language = None if source in (None, "", "auto") else str(source)
                        target_value = data.get("target")
                        target = None if target_value in (None, "", "none") else str(target_value)
                        translate_enabled = bool(data.get("translate")) and bool(target)
                        await socket.send_json(
                            {
                                "type": "status",
                                "state": "configured",
                                "language": language,
                                "target": target,
                                "translate": translate_enabled,
                            }
                        )
                    elif kind == "flush":
                        for segment in segmenter.flush():
                            await emit(segment)
                    continue
                payload = message.get("bytes")
                if payload:
                    for segment in segmenter.feed(payload):
                        await emit(segment)
        except WebSocketDisconnect:
            pass
        except Exception as exc:  # noqa: BLE001 - surface the error to the client
            log.exception("websocket failed")
            try:
                await socket.send_json({"type": "error", "message": str(exc)})
            except Exception:  # noqa: BLE001 - the socket may already be closed
                pass
        finally:
            try:
                for segment in segmenter.flush():
                    await emit(segment)
            except Exception:  # noqa: BLE001 - best effort on close
                pass
            try:
                await socket.close()
            except Exception:  # noqa: BLE001
                pass

    return app


app = create_app()
