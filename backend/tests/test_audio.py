import unittest

import numpy as np

from backend.audio import Segmenter, pcm16_to_float32, rms


def tone(seconds: float, sample_rate: int = 16000, amplitude: float = 0.2) -> np.ndarray:
    t = np.arange(int(seconds * sample_rate), dtype=np.float32) / sample_rate
    return (np.sin(2 * np.pi * 440 * t) * amplitude).astype(np.float32)


def pcm(audio: np.ndarray) -> bytes:
    return (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()


class PcmTest(unittest.TestCase):
    def test_roundtrip(self) -> None:
        raw = np.array([0, 16384, -16384, 32767, -32768], dtype="<i2").tobytes()
        audio = pcm16_to_float32(raw)
        self.assertAlmostEqual(float(audio[0]), 0.0)
        self.assertAlmostEqual(float(audio[1]), 0.5, places=4)
        self.assertAlmostEqual(float(audio[2]), -0.5, places=4)

    def test_odd_length_is_trimmed(self) -> None:
        self.assertEqual(pcm16_to_float32(b"\x00").size, 0)

    def test_rms_of_silence(self) -> None:
        self.assertEqual(rms(np.zeros(100, dtype=np.float32)), 0.0)


class SegmenterTest(unittest.TestCase):
    def test_silence_is_ignored(self) -> None:
        segmenter = Segmenter(partial_seconds=0.2, silence_seconds=0.2)
        out = []
        for _ in range(10):
            out.extend(segmenter.feed(pcm(np.zeros(1600, dtype=np.float32))))
        self.assertEqual(out, [])

    def test_partial_and_final(self) -> None:
        segmenter = Segmenter(
            partial_seconds=0.2, silence_seconds=0.2, max_seconds=5.0
        )
        out = []
        for _ in range(10):
            out.extend(segmenter.feed(pcm(tone(0.1))))
        for _ in range(5):
            out.extend(segmenter.feed(pcm(np.zeros(1600, dtype=np.float32))))
        self.assertTrue(any(not segment.final for segment in out))
        self.assertTrue(any(segment.final for segment in out))

    def test_long_speech_is_capped(self) -> None:
        segmenter = Segmenter(
            partial_seconds=10.0, silence_seconds=10.0, max_seconds=0.3
        )
        out = []
        for _ in range(10):
            out.extend(segmenter.feed(pcm(tone(0.1))))
        self.assertTrue(any(segment.final for segment in out))

    def test_flush_returns_remaining_audio(self) -> None:
        segmenter = Segmenter(partial_seconds=10.0, silence_seconds=10.0)
        segmenter.feed(pcm(tone(0.2)))
        flushed = segmenter.flush()
        self.assertEqual(len(flushed), 1)
        self.assertTrue(flushed[0].final)
        self.assertEqual(segmenter.flush(), [])


if __name__ == "__main__":
    unittest.main()
