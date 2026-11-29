# Changelog

## 0.1.0 - 2026-11-29

- Chrome Manifest V3 extension for tab captions
- On-device recognition with `SpeechRecognition.start(track)` and `processLocally` on Chrome 139+
- Backend recognition with faster-whisper over WebSocket
- Translation with the Chrome Translator API, local Ollama, or opt-in Azure / Bing through the local backend
- Bilingual subtitle overlay with drag, fullscreen support, and saved position
- TXT, SRT, and Markdown export with autosave and restore
- Edge and Chromium fallback to backend recognition
- FastAPI backend with `/health`, `/translate`, `/translate/azure`, and `/ws`
- Nix dev shell, Makefile, and GitHub Actions verification
- Experimental Transformers.js WASM demo
