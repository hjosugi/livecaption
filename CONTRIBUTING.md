# Contributing

## Setup

```bash
nix develop
make test
```

Without Nix, use Python 3.12, `uv`, and Node.js 24.

## Extension

1. Open `chrome://extensions`
2. Turn on developer mode
3. Load `extension/` as an unpacked extension
4. After edits, press reload on the extension and reopen the viewer window

## Tests

| Command | Covers |
| --- | --- |
| `make test-python` | segmenter, translation prompts, WebSocket, HTTP endpoints |
| `make test-js` | TXT/SRT/Markdown, settings, translation adapters |
| `make check` | manifest JSON and extension JavaScript syntax |
| `make test` | all of the above |

Add a test when you change a pure function, an error path, or a provider contract. The backend tests must not download a Whisper model.

## Layout

```
extension/   Manifest V3, viewer, overlay, pure helpers
backend/     FastAPI, segmenter, faster-whisper, Ollama and Azure adapters
docs/        architecture, browser support, privacy, WASM, troubleshooting
wasm/        experimental Transformers.js demo
tests/       Node tests for the extension helpers
```

## Adding a translation provider

1. Add the provider to `PROVIDERS` in `extension/settings.js`.
2. Add an adapter in `extension/translate.js`.
3. Add the option to `extension/viewer.html` and the branch in `viewer.js`.
4. Put secrets on the backend, not in the extension. Add a backend endpoint if the provider needs a key.
5. Update `docs/privacy.md`, `docs/browsers.md`, and the README.
6. Add tests for the request shape and the response parser.

## Release

1. Update `extension/manifest.json`, `backend/app.py`, and `CHANGELOG.md`.
2. Commit and push `main`; wait for `Verify`.
3. Create a tag and push it:

```bash
git tag -a v0.1.0 -m "LiveCaption v0.1.0"
git push origin v0.1.0
```

4. Attach the extension zip to the GitHub Release.
