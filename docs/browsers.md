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

Bing Translator（Azure AI Translator）はクラウドAPIです。使う場合は次の設計が必要です。

- Azureのリージョンとサブスクリプションキー
- テキストだけを送る（音声は送らない）と明示する
- 既定はオフ。設定で明示的に有効化する
- キーは`chrome.storage.local`に平文で置かず、ローカルのプロキシ経由にする

本リポジトリの既定は、Chrome Translator API（端末内）とOllama（ローカル）です。Bing/Azureを足す場合は、`extension/translate.js`にプロバイダーを追加し、`docs/privacy.md`のデータフロー表を更新します。

## Chromium系で共通の制限

- DRM保護された動画は音声を取得できないことがあります。
- `chrome://`やWeb Storeなど、拡張機能を注入できないページではオーバーレイが出ません。
- タブが遷移するとオーバーレイは消えます。視聴ウィンドウの字幕は続きます。
- バックエンドは`127.0.0.1:8765`で待ち受けます。LANに公開する場合は認証とTLSを先に設計してください。
