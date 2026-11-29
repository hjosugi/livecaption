# アーキテクチャ

LiveCaptionは、Chrome拡張機能と任意のローカルバックエンドで構成します。既定は拡張機能だけで完結し、バックエンドは認識言語の追加・精度向上・Ollama翻訳に使います。

## コンポーネント

| ファイル | 役割 |
| --- | --- |
| `extension/background.js` | ツールバーのクリックで視聴ウィンドウを開く。同じタブのウィンドウを再利用する |
| `extension/viewer.html` / `viewer.js` | タブ音声の取得、認識、翻訳、履歴、保存、オーバーレイの制御 |
| `extension/overlay.js` | タブに注入する字幕オーバーレイ。Shadow DOM、ドラッグ、フルスクリーン対応 |
| `extension/format.js` | TXT / SRT / Markdown、時刻、用語リストの純粋関数 |
| `extension/settings.js` | 設定の既定値・正規化・WebSocket URL・言語コード変換 |
| `extension/translate.js` | Chrome Translator API、Ollama、Azureのアダプター |
| `extension/pcm-worklet.js` | タブ音声を16kHz PCM16に変換するAudioWorklet |
| `backend/app.py` | `/health`、`/translate`（Ollama）、`/translate/azure`、`/ws`（Whisper） |
| `backend/audio.py` | PCM変換と区間検出（partial / final） |
| `backend/asr.py` | faster-whisperの遅延ロード |
| `backend/translate.py` | Ollama翻訳とAzure Translator |

## ブラウザ認識（既定）

```mermaid
sequenceDiagram
    participant U as ユーザー
    participant B as background.js
    participant V as viewer.html
    participant C as Chrome / SODA
    participant O as overlay.js
    U->>B: ツールバーのアイコン
    B->>V: viewer.html?tabId=...
    U->>V: 開始
    V->>V: chrome.tabCapture.getMediaStreamId
    V->>V: getUserMedia（タブ音声）
    V->>V: AudioContextで音声を再生し直す
    V->>C: SpeechRecognition.start(track)
    C-->>V: 認識結果（interim / final）
    V->>V: 翻訳（Translator API）
    V->>O: lc-caption
```

- タブ音声の取得には`tabCapture`と`activeTab`が必要です。ツールバーのクリックで付与された権限を、視聴ウィンドウが使います。
- `tabCapture`はタブをミュートするため、取得したストリームを`AudioContext`で再生し直します。
- `SpeechRecognition.start(track)`はChrome 139以降のAPIです。`processLocally = true`でSODAを使います。
- セッションが終了したら、同じトラックで認識を再開します。連続して失敗する場合は停止します。

## バックエンド認識

```mermaid
sequenceDiagram
    participant V as viewer.html
    participant W as AudioWorklet
    participant S as backend /ws
    participant A as faster-whisper
    V->>W: タブ音声（16kHz）
    W-->>V: PCM16
    V->>S: binary frame
    S->>S: 区間検出
    S->>A: transcribe
    A-->>S: text
    S-->>V: segment JSON
```

- 視聴ウィンドウは16kHzの`AudioContext`を作り、`pcm-worklet.js`でPCM16に変換します。
- バックエンドは区間検出を行い、partialとfinalのセグメントを返します。
- 翻訳をバックエンドに任せる場合は、`config`で`translate: true`と`target`を送ります。
- ブラウザ翻訳を使う場合は、バックエンドの翻訳をオフにし、視聴ウィンドウで翻訳します。

## WebSocketプロトコル

クライアントからサーバーへ:

```json
{"type":"config","language":"ja","target":"en","translate":true}
```

- `language`: `auto`、`ja`、`en`、`zh`、`ko`など。`auto`は`null`として扱う。
- `target`: 翻訳先。`none`なら翻訳しない。
- `translate`: バックエンド翻訳を使うか。

音声はバイナリフレーム（PCM16、16kHz、モノラル）で送ります。`flush`を送ると、残っている音声を確定します。

サーバーからクライアントへ:

```json
{"type":"status","state":"loading","model":"small"}
{"type":"status","state":"ready","model":"small"}
{"type":"segment","text":"こんにちは","translation":"Hello","start":1.2,"end":2.8,"final":true}
{"type":"error","message":"..."}
```

- `start`と`end`はストリーム先頭からの秒。
- `final: false`は暫定表示、`true`は確定行。

## 状態と保存

- 視聴ウィンドウが字幕の履歴を持ちます。
- 確定行は`chrome.storage.local`の`lastSession`に自動保存します。
- TXT / SRT / Markdownは視聴ウィンドウがBlobでダウンロードします。
- 設定は`chrome.storage.local`の`settings`に保存します。

## 失敗時の扱い

| 失敗 | 動作 |
| --- | --- |
| 言語パックがない | 開始時にエラーを表示。クラウド認識に切り替えるか、もう一度開始する |
| タブ音声が取れない | 権限・別のキャプチャ・DRMを案内する |
| 認識セッションが終了 | 同じトラックで再開。短時間に失敗が続けば停止 |
| バックエンドに接続できない | 2秒間隔で再接続。10回を超えたら停止 |
| 翻訳できない | 字幕は続け、注記を表示する |
| ページ遷移 | オーバーレイは消える。視聴ウィンドウの字幕は続く |

## 権限

| 権限 | 用途 |
| --- | --- |
| `tabCapture` | タブ音声の取得 |
| `activeTab` | クリックしたタブへの一時的なアクセス |
| `scripting` | `overlay.js`の注入 |
| `storage` | 設定と前回セッションの保存 |
| `host_permissions` | `127.0.0.1:8765`のバックエンドへの接続 |

バックエンドは`127.0.0.1`だけで待ち受けます。LANに公開する場合は、認証・TLS・許可オリジンを先に設計してください。
