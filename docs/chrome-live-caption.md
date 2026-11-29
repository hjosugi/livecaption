# Chrome Live CaptionとSODA

Chromeの「自動字幕起こし（Live Caption）」は、端末内の音声認識エンジンSODA（Speech On-Device API）を使います。ただし、SODAの本体と字幕翻訳の経路は公開されていません。このページは、拡張機能から何が使えて、何が使えないかを整理したものです。

## 役割の分担

| 機能 | エンジン | 処理する場所 |
| --- | --- | --- |
| 自動字幕起こし | SODA | 端末内 |
| 字幕のリアルタイム翻訳 | Google Cloud Translate | Googleのサーバー |
| ページ翻訳 | 言語判定は端末内、翻訳はサーバー | 一部サーバー |
| Translator API（Chrome 138以降） | TranslateKitと言語パック | 端末内 |

Chromeのヘルプにも、字幕を生成してGoogleに送信し翻訳できると書かれています。Chromiumの通信定義にも、字幕翻訳はGoogle Cloud Translateを使うと明記されています。

## SODAを外部から使えるか

`libsoda`はオープンソースではありません。Chromeのコンポーネントとして配布され、APIキーとスタック検証で保護されています。`biemster/gasr`はSODAをコマンドラインから呼ぶ研究プロジェクトですが、作者自身が「Googleは再利用を望んでおらず、APIキーと検証を回避する必要がある」と説明しています。利用規約上のリスクもあるため、本プロジェクトでは使いません。

ChromiumをビルドしただけではLive Captionは動かない、という報告もあります。Google ChromeとChromiumでコンポーネントの有無が異なり、BraveはLive Captionを無効化しています。Arch LinuxのChromiumでは、翻訳に必要なモデルの取得にAPIキーが必要、という報告もあります。

## 拡張機能から使える公式の経路

Chrome 139以降のWeb Speech APIには、次の2つがあります。

- `SpeechRecognition.processLocally = true`
- `SpeechRecognition.start(audioTrack)`

`start(track)`に`chrome.tabCapture`で取得した音声トラックを渡すと、タブ音声をSODAで認識できます。Chromeの中でSODAを使う公式の経路であり、Tab Caption Keeperもこの方法を使っています。

```js
const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId });
const stream = await navigator.mediaDevices.getUserMedia({
  audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
});
const track = stream.getAudioTracks()[0];

const recognition = new SpeechRecognition();
recognition.processLocally = true;
recognition.lang = 'ja-JP';
recognition.start(track);
```

`tabCapture`はタブをミュートするため、取得したストリームを`AudioContext`で再生し直します。

## 本プロジェクトの選択

- 既定は`SpeechRecognition.start(track)` + `processLocally = true`。バックエンド不要。
- 言語パックやSODAが使えない環境では、ローカルWhisperバックエンドに切り替えられる。
- 翻訳はChrome Translator API（端末内）か、ローカルOllama。Google Cloud Translateは使わない。
- `libsoda`の直接呼び出し、Chrome Live Captionの置き換えはしない。

## 参考

- [Chromeの自動字幕起こし](https://support.google.com/chrome/answer/10538231?hl=ja)
- [W3C Web Speech API](https://webaudio.github.io/web-speech-api/)
- [biemster/gasr](https://github.com/biemster/gasr)
- [SODA (Speech On-Device API) の研究ログ](https://hackaday.io/project/178962-android-offline-speech-recognition-natively-on-pc)
- Tab Caption Keeper（`SpeechRecognition.start(track)`の参考実装）
