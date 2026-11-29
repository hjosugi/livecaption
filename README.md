# LiveCaption

Chromeのタブ音声に、リアルタイムの字幕と翻訳を重ねる拡張機能です。音声認識はブラウザ内蔵のSODA（Web Speech API）を既定にし、必要ならローカルのWhisperバックエンドに切り替えられます。翻訳はChromeのTranslator API、ローカルのOllama、任意のAzure / Bingを使います。

- タブ音声の字幕（Chrome 139以降）
- 原文＋翻訳の2言語表示
- 動画の上にドラッグ可能な字幕オーバーレイ（フルスクリーン対応）
- TXT / SRT / Markdownで保存、前回セッションの自動保存
- 認識: ブラウザ内蔵SODA / ローカルWhisper（任意）
- 翻訳: Chrome Translator API / Ollama / Azure・Bing（任意） / なし
- 「端末内のみ」をオフにした場合だけ、ブラウザのクラウド認識を使う

## 構成

```mermaid
flowchart LR
    Tab[タブ音声] -->|tabCapture| Viewer[viewer.html]
    Viewer -->|SpeechRecognition.start(track)| SODA[Chrome / SODA]
    Viewer -->|PCM16 16kHz| WS[ローカルWhisper]
    SODA --> Text[字幕テキスト]
    WS --> Text
    Text -->|Translator API| T1[Chrome翻訳]
    Text -->|POST /translate| T2[Ollama]
    Text -->|POST /translate/azure| T3[Azure / Bing]
    Text --> History[履歴・保存]
    T1 --> Overlay[動画上のオーバーレイ]
    T2 --> Overlay
    History --> Overlay
```

SODA（Speech On-Device API）はChromeのLive Captionと同じ端末内エンジンです。`libsoda`は非公開でAPIキーとスタック検証があり、外部から直接は使えません。拡張機能からは、Chrome 139以降の`SpeechRecognition.start(track)`と`processLocally = true`で公式に利用します。詳細は[Chrome Live CaptionとSODA](docs/chrome-live-caption.md)。

## 対応ブラウザ

| ブラウザ | ブラウザ認識（SODA） | バックエンド認識 | 翻訳 |
| --- | --- | --- | --- |
| Google Chrome 139以降 | 可 | 可 | Translator API / Ollama |
| Google Chrome 116〜138 | 不可 | 可 | Ollama（Translator APIは138以降） |
| Microsoft Edge 116以降 | 不可（SODA非搭載） | 可 | Ollama（Translator APIは環境依存） |
| Chromium / Brave | 不可または無効 | 可 | Ollama |

Edgeは`edge://extensions`で`extension/`を読み込めます。SODAがないため、初回起動時にバックエンド認識へ自動で切り替わります。Bing Translator / Azure Translatorは、APIキーをローカルバックエンドに置く任意プロバイダーとして実装しています。音声は送らず、字幕テキストだけを送ります。詳しくは[対応ブラウザ](docs/browsers.md)。

## 必要環境

- ブラウザ認識: Google Chrome 139以降（デスクトップ）
- バックエンド認識: Python 3.12以降（Chromium 116以降のブラウザで利用可）
- Ollama翻訳: [Ollama](https://ollama.com) とモデル

## すぐ試す（Chrome 139以降・バックエンドなし）

1. `chrome://extensions` を開き、開発者モードをオンにする
2. 「パッケージ化されていない拡張機能を読み込む」で `extension/` を選ぶ
3. 字幕を出したいタブで拡張機能のアイコンを押す
4. 言語と翻訳先を選び、「開始」を押す

初回は言語パックのダウンロードが入ります。「端末内のみ」をオンにしたままにすると、音声は端末内で処理されます。翻訳はChromeのTranslator APIが使える場合だけ動き、使えない場合は「なし」のまま字幕だけになります。

## Ollamaで翻訳する

```bash
ollama run qwen2.5:3b-instruct
```

別のターミナルでバックエンドを起動します。

```bash
nix develop
make backend
```

拡張機能の「翻訳」を`Ollama`にし、バックエンドURLが`http://127.0.0.1:8765`であることを確認してください。翻訳は`POST /translate`で行います。

## Azure / Bingで翻訳する

APIキーは拡張機能に置かず、ローカルバックエンドの環境変数で渡します。音声は送らず、字幕テキストだけをAzure Translatorへ送ります。

```bash
export AZURE_TRANSLATOR_KEY=...
export AZURE_TRANSLATOR_REGION=japaneast
nix develop
make backend
```

拡張機能の「翻訳」を`Azure / Bing`にします。キーが未設定なら`/health`の`azure`が`false`になり、翻訳時に503が返ります。

## ローカルWhisperで認識する

```bash
nix develop
make backend
```

拡張機能の「認識」を`バックエンド（Whisper）`にします。初回はfaster-whisperのモデルをダウンロードするため、起動に時間がかかります。環境変数で変更できます。

| 変数 | 既定値 | 意味 |
| --- | --- | --- |
| `LIVECAPTION_MODEL` | `small` | faster-whisperのモデル（`tiny`、`base`、`small`、`medium`） |
| `LIVECAPTION_DEVICE` | `auto` | `cpu`、`cuda`、`auto` |
| `LIVECAPTION_COMPUTE` | `int8` | `int8`、`float16`、`float32` |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | OllamaのURL |
| `OLLAMA_MODEL` | `qwen2.5:3b-instruct` | 翻訳モデル |
| `AZURE_TRANSLATOR_KEY` | 空 | Azure Translatorのキー。設定するとAzure翻訳が有効になる |
| `AZURE_TRANSLATOR_REGION` | 空 | Azureのリージョン（例: `japaneast`） |
| `AZURE_TRANSLATOR_ENDPOINT` | `https://api.cognitive.microsofttranslator.com` | Azure Translatorのエンドポイント |

バックエンドは`127.0.0.1:8765`だけで待ち受けます。LANに公開する場合は、認証と`host_permissions`の追加を先に設計してください。

## 設定

| 設定 | 内容 |
| --- | --- |
| 認識 | ブラウザ（SODA） / バックエンド（Whisper） |
| 言語 | 話されている言語 |
| 翻訳 | ブラウザ（Translator API） / Ollama / Azure・Bing / なし |
| 翻訳先 | 翻訳する言語。`なし`なら翻訳しない |
| 二言語 | 原文と翻訳を両方表示する |
| 動画の上 | タブに字幕オーバーレイを出す |
| 端末内のみ | ブラウザ認識を端末内に限定する |
| 句読点 | 対応Chromeで句読点を付ける |
| 用語リスト | 人名・固有名詞を認識しやすくする（対応Chromeのみ） |
| バックエンド | 翻訳・Whisper認識の接続先 |

## 保存

`TXT`、`SRT`、`Markdown`で保存できます。二言語表示がオンのときは、原文と翻訳の両方を保存します。停止後もしばらくは`chrome.storage.local`に前回セッションが残り、「前回分を読み込む」で復元できます。

## テスト

```bash
nix develop
make test
```

- `make test-python`: バックエンドの区間検出、翻訳プロンプト、WebSocket、HTTP API
- `make test-js`: 保存形式、設定、翻訳アダプター
- `make check`: `manifest.json`と拡張機能JSの構文

GitHub Actionsの`Verify`がpushとpull requestで同じ検査を実行します。

## WASMで動かす

WhisperはTransformers.js（ONNX Runtime Web / WebGPU）やwhisper.cppのWASMでブラウザ内実行できます。SenseVoiceはsherpa-onnxのWASMで動きます。ただし、MV3では依存をバンドルする必要があり、CSPに`wasm-unsafe-eval`を足し、モデルをローカルに置く設計が要ります。翻訳はChrome Translator APIか、Transformers.jsの翻訳モデル、またはローカルOllamaとの併用になります。

このリポジトリには実験用の[WASMデモ](wasm/)と[設計メモ](docs/wasm.md)を置いています。拡張機能の既定経路はSODAで、WASMはSODAが使えない環境の代替候補です。

## プライバシー

- 既定はブラウザ内蔵の端末内認識で、音声をクラウドに送りません。
- 「端末内のみ」をオフにすると、Chromeがクラウド認識を使う場合があります。
- バックエンド認識は`127.0.0.1`のローカルプロセスにだけ音声を送ります。
- Ollama翻訳はローカルのOllamaにだけ送ります。クラウド翻訳は使いません。
- 字幕は`chrome.storage.local`に保存されます。拡張機能を削除すると消えます。

詳しくは[プライバシー](docs/privacy.md)を参照してください。

## 制限

- Chrome 139以降が必要です。SODAの言語パックは環境によって利用可否が変わります。
- DRM保護された動画は、音声が取得できないことがあります。
- タブが遷移すると、動画上のオーバーレイは消えます。視聴ウィンドウ側の字幕は続きます。
- `libsoda`の直接利用、Chrome Live Captionの置き換えは対象外です。
- 翻訳の品質はChromeのモデル、またはOllamaのモデルに依存します。
- バックエンドのモデルは初回ダウンロードに時間と容量を使います。

## 参考

- Tab Caption Keeper（同じ`SpeechRecognition.start(track)`方式の参考実装）
- [Studio0808 LiveCaption (Global)](https://begin0808.github.io/LiveCaption_Global/)（Chrome拡張＋ローカルPython）
- [Kizuna AI Lab / Sokuji](https://github.com/kizuna-ai-lab/sokuji)（双方向の音声翻訳）
- [biemster/gasr](https://github.com/biemster/gasr)（SODAの調査）
- [Chromeの自動字幕起こし](https://support.google.com/chrome/answer/10538231?hl=ja)

## ライセンス

MIT
