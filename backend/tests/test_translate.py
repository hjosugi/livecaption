import unittest

from backend.translate import (
    AzureTranslator,
    NoopTranslator,
    build_prompt,
    parse_azure_response,
    parse_ollama,
)


class PromptTest(unittest.TestCase):
    def test_contains_language_and_text(self) -> None:
        prompt = build_prompt("こんにちは", "en")
        self.assertIn("English", prompt)
        self.assertIn("こんにちは", prompt)
        self.assertIn("Output only the translation", prompt)

    def test_unknown_language_falls_back_to_code(self) -> None:
        self.assertIn("xx", build_prompt("a", "xx"))


class ParseTest(unittest.TestCase):
    def test_plain_response(self) -> None:
        self.assertEqual(parse_ollama({"response": " こんにちは "}), "こんにちは")

    def test_quoted_response(self) -> None:
        self.assertEqual(parse_ollama({"response": '"Hello"'}), "Hello")

    def test_missing_response(self) -> None:
        self.assertEqual(parse_ollama({}), "")


class NoopTest(unittest.TestCase):
    def test_returns_empty(self) -> None:
        self.assertEqual(NoopTranslator().translate("hello", "ja"), "")


if __name__ == "__main__":
    unittest.main()


class AzureResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class AzureTest(unittest.TestCase):
    def test_parse_response(self):
        self.assertEqual(
            parse_azure_response([{"translations": [{"text": "こんにちは", "to": "ja"}]}]),
            "こんにちは",
        )

    def test_parse_invalid(self):
        with self.assertRaises(ValueError):
            parse_azure_response({"error": "bad"})

    def test_translator_posts_text_and_region(self):
        calls = []

        def post(url, headers, json, timeout):
            calls.append((url, headers, json, timeout))
            return AzureResponse([{"translations": [{"text": "こんにちは", "to": "ja"}]}])

        translator = AzureTranslator("secret", "japaneast", post=post)
        self.assertEqual(translator.translate("hello", "ja"), "こんにちは")
        url, headers, body, _ = calls[0]
        self.assertIn("api-version=3.0", url)
        self.assertIn("to=ja", url)
        self.assertEqual(headers["Ocp-Apim-Subscription-Key"], "secret")
        self.assertEqual(headers["Ocp-Apim-Subscription-Region"], "japaneast")
        self.assertEqual(body, [{"text": "hello"}])

    def test_missing_key(self):
        with self.assertRaises(RuntimeError):
            AzureTranslator("").translate("hello", "ja")
