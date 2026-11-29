# セットアップ

## 1. 拡張機能を読み込む

1. Chromeで`chrome://extensions`を開く
2. 右上の「デベロッパー モード」をオンにする
3. 「パッケージ化されていない拡張機能を読み込む」で`extension/`を選ぶ
4. ツールバーにLiveCaptionのアイコンが出ることを確認する

Chrome 139以降が必要です。ChromiumやBraveでは、SODAが無効化されている場合があります。

### Microsoft Edgeの場合

`edge://extensions`を開き、左下の「開発者モード」をオンにして、「展開されていない拡張機能を読み込む」で`extension/`を選びます。EdgeはSODAを持たないため、初回起動時にバックエンド認識へ自動で切り替わります。先に`make backend`を起動してください。詳細は[対応ブラウザ](browsers.md)。

## 2. ブラウザ認識だけで試す

1. 字幕を出したい動画のタブを開く
2. ツールバーのLiveCaptionアイコンを押す
3. 視聴ウィンドウで言語を選ぶ
4. 「開始」を押す

初回は言語パックのダウンロードが入ります。`端末内のみ`をオンにしたままなら、音声は端末内で処理されます。

翻訳は`翻訳`が`ブラウザ`のとき、Chrome Translator APIを使います。対応していない言語ペアでは、注記が出て字幕だけになります。

## 3. Ollama翻訳を使う

```bash
ollama run qwen2.5:3b-instruct
```

別のターミナルで:

```bash
nix develop
make backend
```

`http://127.0.0.1:8765/health`が`{"ok":true}`を返すことを確認します。拡張機能の`翻訳`を`Ollama`にし、`バックエンド`が`http://127.0.0.1:8765`であることを確認してください。

## 4. Azure / Bing翻訳を使う

Azure AI Translatorのキーとリージョンを、バックエンドの環境変数に設定します。

```bash
export AZURE_TRANSLATOR_KEY=...
export AZURE_TRANSLATOR_REGION=japaneast
nix develop
make backend
```

`http://127.0.0.1:8765/health`の`azure`が`true`になることを確認します。拡張機能の「翻訳」を`Azure / Bing`にしてください。キーが未設定なら翻訳時に503が返ります。

## 5. ローカルWhisperで認識する

同じく`make backend`で起動し、拡張機能の`認識`を`バックエンド（Whisper）`にします。

```bash
LIVECAPTION_MODEL=small LIVECAPTION_DEVICE=auto make backend
```

初回はモデルのダウンロードに時間がかかります。GPUがある場合は`LIVECAPTION_DEVICE=cuda`、CPUなら`int8`のままで試してください。

## 6. Nixを使わない場合

```bash
python -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements.txt
uvicorn backend.app:app --host 127.0.0.1 --port 8765
```

Node.js 24はテストにだけ使います。

## 7. 設定の保存先

- 設定: `chrome.storage.local`の`settings`
- 前回セッション: `chrome.storage.local`の`lastSession`

拡張機能を削除すると消えます。必要な字幕はTXT / SRT / Markdownで保存してください。

## 8. 更新

`extension/`を編集したら、`chrome://extensions`でLiveCaptionの「再読み込み」を押します。視聴ウィンドウは閉じて開き直してください。
