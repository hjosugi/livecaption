# WASM demo

Transformers.jsでWhisper tinyをブラウザ内実行する最小のデモです。拡張機能には組み込んでいません。

```bash
python -m http.server --bind 127.0.0.1 --directory wasm 8000
```

`http://127.0.0.1:8000`を開き、音声ファイルを選んで「文字起こし」を押します。

- 初回は`onnx-community/whisper-tiny`をHugging Faceからダウンロードします。
- WebGPUが使えるブラウザでは、WASMより速く動くことがあります。
- 翻訳はChrome 138以降のTranslator APIが使える場合だけ動きます。原文は英語として扱います。
- ネットワークとモデル用の容量が必要です。

設計と拡張機能への組み込み手順は[WASMで動かす](../docs/wasm.md)を参照してください。
