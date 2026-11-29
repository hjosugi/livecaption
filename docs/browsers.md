# 対応ブラウザ

LiveCaptionはChrome拡張機能（Manifest V3）です。Chromium系のブラウザなら読み込めますが、音声認識の方式によって対応が変わります。

## 早見表

| ブラウザ | ブラウザ認識（SODA） | バックエンド認識 | Chrome Translator API | Ollama翻訳 |
| --- | --- | --- | --- | --- |
| Google Chrome 139以降 | 可 | 可 | 可（138以降） | 可 |
| Google Chrome 116〜138 | 不可 | 可 | 138以降のみ | 可 |
| Microsoft Edge 116以降 | 不可 | 可 | 環境依存 | 可 |
| Brave | 不可（無効化） | 可 | 環境依存 | 可 |
| Chromium | 不可または不安定 | 可 | 環境依存 | 可 |

## なぜEdgeでSODAが使えないのか

SODA（Speech On-Device API）はChromeのLive Caption向けに配布されている端末内エンジンです。`processLocally`と`SpeechRecognition.start(track)`はChromeの実装に依存します。EdgeはChromiumベースですが、SODAのコンポーネントとAPIキーを持たないため、同じ経路は使えません。

Edgeでは次のどちらかを使います。

- **バックエンド認識**: `make backend`を起動し、拡張機能の「認識」を`バックエンド（Whisper）`にする
- **Edge/WindowsのLive Captions**: OS側の字幕機能を別途使う（本拡張機能とは統合しない）

## Edgeでのインストール

1. `edge://extensions`を開く
2. 左下の「開発者モード」をオンにする
3. 「展開されていない拡張機能を読み込む」で`extension/`を選ぶ

初回起動時、SODAが使えないことを検出してバックエンド認識に切り替わります。バックエンドが起動していない場合は接続エラーになるので、先に`make backend`を実行してください。

## Bing / Azure Translator

Bing Translator（Azure AI Translator）は、クラウドの翻訳APIです。本リポジトリでは**任意プロバイダー**として実装しています。

- 拡張機能の「翻訳」で`Azure / Bing`を選ぶ
- キーは`chrome.storage.local`に置かず、ローカルバックエンドの環境変数`AZURE_TRANSLATOR_KEY`で渡す
- 拡張機能が送るのは字幕テキストだけ。音声はローカルバックエンドから出ない
- 既定はオフ。`AZURE_TRANSLATOR_KEY`を設定したときだけ有効になる

```bash
export AZURE_TRANSLATOR_KEY=...
export AZURE_TRANSLATOR_REGION=japaneast
make backend
```

拡張機能は`http://127.0.0.1:8765/translate/azure`を呼び、バックエンドがAzureへ転送します。キーが未設定のときは503を返します。

## Chromium系で共通の制限

- DRM保護された動画は音声を取得できないことがあります。
- `chrome://`やWeb Storeなど、拡張機能を注入できないページではオーバーレイが出ません。
- タブが遷移するとオーバーレイは消えます。視聴ウィンドウの字幕は続きます。
- バックエンドは`127.0.0.1:8765`で待ち受けます。LANに公開する場合は認証とTLSを先に設計してください。
