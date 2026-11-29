import unittest

import numpy as np
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.asr import NullTranscriber
from backend.config import Settings
from backend.translate import NoopTranslator, Translator


class FakeTranslator(Translator):
    def translate(self, text: str, target: str) -> str:
        return f"[{target}] {text}"


def pcm(seconds: float = 0.4, sample_rate: int = 16000) -> bytes:
    t = np.arange(int(seconds * sample_rate), dtype=np.float32) / sample_rate
    audio = (np.sin(2 * np.pi * 440 * t) * 0.2).astype(np.float32)
    return (audio * 32767).astype("<i2").tobytes()


def silence(seconds: float = 0.4, sample_rate: int = 16000) -> bytes:
    return np.zeros(int(seconds * sample_rate), dtype="<i2").tobytes()


class AppTest(unittest.TestCase):
    def make_client(self, translator=None) -> TestClient:
        settings = Settings(
            silence_rms=0.001,
            silence_seconds=0.1,
            partial_seconds=0.1,
        )
        app = create_app(
            transcriber=NullTranscriber("hello"),
            translator=translator or NoopTranslator(),
            settings=settings,
        )
        return TestClient(app)

    def test_health(self) -> None:
        response = self.make_client().get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])

    def test_translate(self) -> None:
        response = self.make_client(FakeTranslator()).post(
            "/translate", json={"text": "hello", "target": "ja"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["translation"], "[ja] hello")

    def test_websocket_segments(self) -> None:
        client = self.make_client(FakeTranslator())
        with client.websocket_connect("/ws") as ws:
            self.assertEqual(ws.receive_json()["type"], "status")
            ws.send_json(
                {
                    "type": "config",
                    "language": "en",
                    "target": "ja",
                    "translate": True,
                }
            )
            self.assertEqual(ws.receive_json()["type"], "status")
            ws.send_bytes(pcm())
            ws.send_bytes(silence())
            segment = None
            for _ in range(10):
                message = ws.receive_json()
                if message["type"] == "segment":
                    segment = message
                    break
            self.assertIsNotNone(segment)
            self.assertEqual(segment["text"], "hello")
            self.assertEqual(segment["translation"], "[ja] hello")


if __name__ == "__main__":
    unittest.main()


class AzureAppTest(unittest.TestCase):
    def test_azure_translate(self):
        settings = Settings(azure_key="secret")
        app = create_app(
            transcriber=NullTranscriber(""),
            translator=NoopTranslator(),
            azure_translator=FakeTranslator(),
            settings=settings,
        )
        response = TestClient(app).post(
            "/translate/azure", json={"text": "hello", "target": "ja"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["translation"], "[ja] hello")

    def test_azure_requires_key(self):
        settings = Settings(azure_key="")
        app = create_app(
            transcriber=NullTranscriber(""),
            translator=NoopTranslator(),
            settings=settings,
        )
        response = TestClient(app).post(
            "/translate/azure", json={"text": "hello", "target": "ja"}
        )
        self.assertEqual(response.status_code, 503)
