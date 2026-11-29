# WASMで動かす

結論から言うと、可能です。ただし「拡張機能の中にそのまま入れる」には、MV3の制約とモデルサイズへの対処が必要です。このプロジェクトでは、既定はSODA、WASMはSODAが使えない環境の代替候補と位置づけています。

## 選択肢

| 方式 | 認識 | 翻訳 | 向いている場面 |
| --- | --- | --- | --- |
| Web Speech API + SODA | 端末内（Chrome） | Translator API | 既定。追加DLなし。Chrome 139以降 |
| Transformers.js | Whisper（ONNX Runtime Web / WebGPU / WASM） | Opus-MT、NLLBなど | Chromium系でも動かしたい。モデルを同梱・配布できる |
| whisper.cpp WASM | Whisper（GGML） | なし（別途） | 小さなWASMバイナリで動かしたい |
| sherpa-onnx WASM | SenseVoice、Paraformerなど | なし（別途） | 中国語・日本語・英語を低遅延で扱いたい |
| ローカルバックエンド | faster-whisper | Ollama | 精度優先。モデルをPCに置ける |

## MV3の制約

- **リモートスクリプト禁止**: CDNから`<script>`を読むことはできません。Transformers.jsやONNX Runtime WebはesbuildやViteでバンドルし、`extension/`に同梱します。
- **CSP**: WASMを使うには`content_security_policy.extension_pages`に`'wasm-unsafe-eval'`を追加します。MV3の既定CSPは`script-src 'self'`です。
- **モデルの置き場所**: Hugging Faceから都度ダウンロードするなら`host_permissions`とCORSの確認が必要です。オフラインを優先するなら、モデルをリポジトリ外のローカルサーバーに置くか、初回だけダウンロードしてIndexedDB/Cache APIに保存します。
- **スレッド**: WASMのマルチスレッドは`SharedArrayBuffer`とCOOP/COEPが必要です。拡張機能ページで`cross_origin_embedder_policy` / `cross_origin_opener_policy`を設定できない場合は、シングルスレッドWASMになります。
- **実行場所**: 視聴ウィンドウ（`viewer.html`）からWeb Workerを作り、そこでWASMを実行します。AudioWorkletはモデルを読み込めないため、音声のPCM化だけを担当します。

## モデルの目安

量子化の有無で大きく変わります。以下は目安です。

| モデル | パラメータ | 量子化後の目安 | 用途 |
| --- | --- | ---: | --- |
| Whisper tiny | 39M | 40〜80MB | 速度優先。短い発話 |
| Whisper base | 74M | 80〜150MB | 速度と精度の折衷 |
| Whisper small | 244M | 250〜500MB | 精度優先。WebGPU推奨 |
| SenseVoice-Small | 非公開 | 数百MB | 日中英韓粤の低遅延 |

WASM（CPU）だけでsmallをリアルタイムに動かすのは重いです。WebGPUが使えるならtiny/baseが現実的です。GPUがない環境では、SODAかローカルバックエンドの方が安定します。

## 翻訳

- **Chrome Translator API**: Chrome 138以降。端末内。対応言語ペアは環境依存。
- **Transformers.jsの翻訳モデル**: Opus-MTやNLLBをONNXで動かす。モデルごとに言語ペアが固定される。
- **WebLLM**: WebGPUでLLMを動かす。品質は高いがモデルが大きい。
- **ローカルOllama**: 拡張機能から`http://127.0.0.1:11434`へHTTP。WASMではないが、実用的で品質が安定している。

## このリポジトリのデモ

`wasm/index.html`は、Transformers.jsでWhisperを動かす最小のデモです。拡張機能には組み込んでいません。

```bash
python -m http.server --bind 127.0.0.1 --directory wasm 8000
```

`http://127.0.0.1:8000`を開き、音声ファイルを選んで文字起こしします。初回はHugging Faceからモデルをダウンロードするため、ネットワークと容量が必要です。WebGPUが使えるブラウザでは高速になります。

## 拡張機能へ組み込む手順

1. `npm install @huggingface/transformers`
2. `esbuild`で`viewer.js`とWASMワーカーをバンドルする
3. `manifest.json`のCSPに`'wasm-unsafe-eval'`を足す
4. モデルを`extension/models/`に置くか、初回DLしてCache APIに保存する
5. `viewer.js`の`engine`に`wasm`を足し、AudioWorkletのPCMをWorkerへ送る
6. 翻訳はTranslator APIを優先し、使えなければOllamaへフォールバックする

## 向き不向き

- WASMが向く: Google Chrome以外でも動かしたい、SODAの言語パックがない言語を扱いたい、モデルを自分で配布したい。
- バックエンドが向く: 精度優先、長い音声、GPUがある、モデルを頻繁に替える。
- SODAが向く: 追加セットアップなしで、すぐ日本語・英語の字幕を出したい。
