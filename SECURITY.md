# Security

## Supported versions

The `main` branch is the supported version. Release tags are cut from `main`.

## Reporting

Please use GitHub's private vulnerability reporting for this repository. Do not open a public issue with an unpatched vulnerability.

## Data handling

- Browser recognition uses Chrome's on-device SODA when `端末内のみ` is on. If it is off, Chrome may use its cloud recognition.
- The local backend listens on `127.0.0.1:8765` and receives audio only when the backend engine is selected.
- Ollama listens on `127.0.0.1:11434` and receives subtitle text only.
- Azure / Bing translation is opt-in. The extension sends subtitle text to the local backend, and the backend forwards it to Azure. Audio is not sent.
- `AZURE_TRANSLATOR_KEY` belongs in the backend environment, never in the extension or the repository.
- There is no telemetry.

## Threat model

- Any local process that can reach `127.0.0.1:8765` can call the translation and WebSocket endpoints. The backend is not authenticated. Do not expose it to a LAN or the internet without adding authentication and TLS.
- The overlay is injected into the captured page. A hostile page can see and remove it, but cannot read the extension's storage.
- The extension requests `tabCapture`, `activeTab`, `scripting`, and `storage`. It does not request `<all_urls>` host access.
- DRM-protected media may not provide audio. The project does not bypass DRM.
- `libsoda` is not used and not redistributed. The project uses the Web Speech API exposed by Chrome.

## Secrets

Do not commit API keys, tokens, model credentials, or `.env` files. The `.gitignore` excludes `.env`. If a key leaks, rotate it in the provider console.
