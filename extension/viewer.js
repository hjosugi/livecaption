'use strict';

/* global LiveCaptionFormat, LiveCaptionSettings, LiveCaptionTranslate */

const SR = self.SpeechRecognition || self.webkitSpeechRecognition;
const Phrase = self.SpeechRecognitionPhrase;
const params = new URLSearchParams(location.search);
const targetTabId = Number(params.get('tabId'));

const FATAL_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'language-not-supported',
  'audio-capture',
]);
const RESTART_DELAY_MS = 300;
const RESTART_WINDOW_MS = 10000;
const MAX_RESTARTS_IN_WINDOW = 8;
const FALLBACK_SEGMENT_MS = 2000;
const AUTOSAVE_DELAY_MS = 1000;
const PHRASE_BOOST = 3.0;

const $ = (id) => document.getElementById(id);
const ui = {
  start: $('startBtn'),
  stop: $('stopBtn'),
  engine: $('engine'),
  lang: $('lang'),
  provider: $('provider'),
  target: $('target'),
  bilingual: $('bilingual'),
  overlayToggle: $('overlayToggle'),
  onDevice: $('onDevice'),
  fontSize: $('fontSize'),
  overlaySize: $('overlaySize'),
  overlayLines: $('overlayLines'),
  overlayBg: $('overlayBg'),
  punctuation: $('punctuation'),
  backendUrl: $('backendUrl'),
  phrases: $('phrases'),
  status: $('status'),
  targetLabel: $('targetLabel'),
  note: $('note'),
  captions: $('captions'),
  history: $('history'),
  interim: $('interim'),
  saveTxt: $('saveTxt'),
  saveSrt: $('saveSrt'),
  saveMd: $('saveMd'),
  copy: $('copyBtn'),
  clear: $('clearBtn'),
  restore: $('restoreBtn'),
  count: $('count'),
};

let settings = LiveCaptionSettings.normalize({});
let lastSession = null;
const state = {
  running: false,
  stream: null,
  track: null,
  playback: null,
  pcm: null,
  pcmSource: null,
  worklet: null,
  socket: null,
  recognition: null,
  translator: null,
  startedAt: null,
  segStart: null,
  interim: '',
  segments: [],
  restarts: [],
  overlayReady: false,
  autosaveTimer: 0,
  backendRetries: 0,
  phrasesDisabled: false,
  tabTitle: '',
  tabUrl: '',
};

function setStatus(text, kind = 'info') {
  ui.status.textContent = text;
  ui.status.className = `status ${kind}`;
}

function showNote(text) {
  ui.note.textContent = text;
  ui.note.hidden = !text;
}

function elapsedMs() {
  return state.startedAt ? Date.now() - state.startedAt.getTime() : 0;
}

function updateButtons() {
  const validTarget = Number.isInteger(targetTabId);
  ui.start.disabled = state.running || !validTarget;
  ui.stop.disabled = !state.running;
  ui.engine.disabled = state.running;
  ui.lang.disabled = state.running;
  ui.onDevice.disabled = state.running;
  ui.restore.hidden = !lastSession || state.running || state.segments.length > 0;
  ui.count.textContent = `${state.segments.length} 行`;
}

function applyStyle() {
  document.documentElement.style.setProperty('--caption-size', `${settings.fontSize}px`);
}

function applySettingsToUi() {
  ui.engine.value = settings.engine;
  ui.lang.value = settings.lang;
  ui.provider.value = settings.provider;
  ui.target.value = settings.target;
  ui.bilingual.checked = settings.bilingual;
  ui.overlayToggle.checked = settings.overlay;
  ui.onDevice.checked = settings.onDevice;
  ui.fontSize.value = settings.fontSize;
  ui.overlaySize.value = settings.overlaySize;
  ui.overlayLines.value = String(settings.overlayLines);
  ui.overlayBg.value = settings.overlayBg;
  ui.punctuation.checked = settings.punctuation;
  ui.backendUrl.value = settings.backendUrl;
  ui.phrases.value = settings.phrases;
  applyStyle();
}

function readSettingsFromUi() {
  settings = LiveCaptionSettings.normalize({
    engine: ui.engine.value,
    lang: ui.lang.value,
    provider: ui.provider.value,
    target: ui.target.value,
    bilingual: ui.bilingual.checked,
    overlay: ui.overlayToggle.checked,
    onDevice: ui.onDevice.checked,
    fontSize: Number(ui.fontSize.value),
    overlaySize: Number(ui.overlaySize.value),
    overlayLines: Number(ui.overlayLines.value),
    overlayBg: Number(ui.overlayBg.value),
    punctuation: ui.punctuation.checked,
    backendUrl: ui.backendUrl.value,
    phrases: ui.phrases.value,
  });
}

async function saveSettings() {
  try {
    await chrome.storage.local.set({ settings });
  } catch (err) {
    console.warn('Could not save settings', err);
  }
}

function browserSpeechSupported() {
  if (!SR) return false;
  try {
    const recognition = new SR();
    return 'processLocally' in recognition && typeof SR.install === 'function';
  } catch {
    return false;
  }
}

function ensureLanguagePack(installPromise) {
  setStatus('言語パックを確認しています。初回はダウンロードに時間がかかります...');
  return installPromise.then(
    (ok) => {
      if (ok) return;
      throw new Error(
        `${settings.lang} の端末内認識を準備できませんでした。「開始」をもう一度押してください。`,
      );
    },
    (err) => {
      throw new Error(`言語パックを準備できませんでした（${err.name}）。`);
    },
  );
}

function captureErrorMessage(err) {
  const message = String((err && err.message) || err);
  if (/not been invoked|activeTab|permission/i.test(message)) {
    return '対象タブで拡張機能のアイコンをもう一度押してから「開始」を押してください。';
  }
  if (/active stream/i.test(message)) {
    return 'このタブはすでに別の拡張機能や画面共有でキャプチャされています。';
  }
  return `タブの音声を取得できませんでした: ${message}`;
}

async function openTabAudio() {
  let stream;
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId });
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId,
        },
      },
      video: false,
    });
  } catch (err) {
    throw new Error(captureErrorMessage(err));
  }

  const track = stream.getAudioTracks()[0];
  if (!track) {
    stream.getTracks().forEach((item) => item.stop());
    throw new Error('タブに音声トラックがありません。');
  }

  const playback = new AudioContext();
  playback.createMediaStreamSource(stream).connect(playback.destination);

  track.addEventListener('ended', () => {
    if (state.track === track) stop('タブの音声キャプチャが終了しました。', 'warn');
  });

  state.stream = stream;
  state.track = track;
  state.playback = playback;
}

function cleanupMedia() {
  if (state.stream) state.stream.getTracks().forEach((track) => track.stop());
  if (state.pcm) state.pcm.close().catch(() => {});
  if (state.playback) state.playback.close().catch(() => {});
  state.stream = null;
  state.track = null;
  state.playback = null;
  state.pcm = null;
  state.pcmSource = null;
  state.worklet = null;
}

async function createTranslator() {
  if (settings.provider === 'none' || settings.target === 'none') return null;
  const source = LiveCaptionSettings.speechToTranslateLang(settings.lang);
  if (settings.provider === 'browser') {
    try {
      return await LiveCaptionTranslate.makeBrowserTranslator(source, settings.target);
    } catch (err) {
      showNote(`ブラウザ翻訳を使えないため、翻訳なしで続けます: ${err.message}`);
      return null;
    }
  }
  if (settings.provider === 'azure') {
    return LiveCaptionTranslate.makeAzureTranslator(
      settings.backendUrl,
      settings.target,
    );
  }
  return LiveCaptionTranslate.makeBackendTranslator(settings.backendUrl, settings.target);
}

async function startPcm() {
  const context = new AudioContext({ sampleRate: 16000 });
  state.pcm = context;
  await context.audioWorklet.addModule(chrome.runtime.getURL('pcm-worklet.js'));
  const source = context.createMediaStreamSource(new MediaStream([state.track]));
  const node = new AudioWorkletNode(context, 'lc-pcm16');
  state.pcmSource = source;
  state.worklet = node;
  node.port.onmessage = (event) => {
    if (state.socket && state.socket.readyState === WebSocket.OPEN) {
      state.socket.send(event.data);
    }
  };
  source.connect(node);
  node.connect(context.destination);
}

function startBackend() {
  const url = LiveCaptionSettings.websocketUrl(settings.backendUrl);
  const socket = new WebSocket(url);
  state.socket = socket;
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => {
    state.backendRetries = 0;
    socket.send(
      JSON.stringify({
        type: 'config',
        language: LiveCaptionSettings.speechToAsrLang(settings.lang),
        target: settings.target,
        translate: settings.provider === 'backend' && settings.target !== 'none',
      }),
    );
    setStatus('バックエンドに接続しました', 'ok');
  };
  socket.onmessage = (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (data.type === 'segment') onBackendSegment(data);
    else if (data.type === 'status') {
      if (data.state === 'loading') setStatus('モデルを読み込んでいます...');
    } else if (data.type === 'error') {
      showNote(`バックエンド: ${data.message}`);
    }
  };
  socket.onerror = () => {
    showNote('バックエンドに接続できません。READMEの手順で起動してください。');
  };
  socket.onclose = () => {
    if (state.running && state.socket === socket) {
      state.backendRetries += 1;
      if (state.backendRetries > 10) {
        stop('バックエンドに接続できないため停止しました。READMEの手順で起動してください。', 'error');
        return;
      }
      showNote('バックエンドとの接続が切れました。再接続しています...');
      setTimeout(() => {
        if (state.running && state.socket === socket) startBackend();
      }, 2000);
    }
  };
}

function onBackendSegment(data) {
  if (data.final) {
    const segment = commitSegment(
      data.text,
      { start: data.start * 1000, end: data.end * 1000 },
      data.translation || '',
    );
    if (
      segment &&
      !segment.translation &&
      settings.provider === 'browser' &&
      settings.target !== 'none' &&
      state.translator
    ) {
      translateSegment(segment);
    }
  } else {
    setInterim(data.text);
  }
}

async function preflight() {
  const needsBackend =
    settings.engine === 'backend' || ['backend', 'azure'].includes(settings.provider);
  if (!needsBackend) return true;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const response = await fetch(`${settings.backendUrl}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const health = await response.json();
    if (settings.provider === 'azure' && !health.azure) {
      showNote(
        'AZURE_TRANSLATOR_KEY がバックエンドに設定されていません。字幕のみ続けます。',
      );
      return false;
    }
    return true;
  } catch (err) {
    if (settings.engine === 'backend') {
      throw new Error(
        'バックエンドに接続できません。READMEの手順で `make backend` を起動してください。',
      );
    }
    showNote(`バックエンドに接続できないため、翻訳なしで続けます: ${err.message}`);
    return false;
  }
}

async function onStartClick() {
  if (state.running) return;
  readSettingsFromUi();
  saveSettings();
  showNote('');
  ui.start.disabled = true;

  let installPromise = null;
  const browserTranslation =
    settings.provider === 'browser' && settings.target !== 'none'
      ? createTranslator()
      : null;

  if (settings.engine === 'browser' && SR && settings.onDevice && typeof SR.install === 'function') {
    try {
      installPromise = SR.install({ langs: [settings.lang], processLocally: true });
    } catch (err) {
      installPromise = Promise.reject(err);
    }
  }

  try {
    if (!Number.isInteger(targetTabId)) throw new Error('対象のタブがわかりません。');
    if (settings.engine === 'browser') {
      if (!SR) throw new Error('このブラウザはWeb Speech APIに対応していません。');
      if (!browserSpeechSupported()) {
        throw new Error(
          'このブラウザは端末内SODAに対応していません。認識を「バックエンド（Whisper）」にしてください。',
        );
      }
      if (settings.onDevice && !installPromise) {
        throw new Error('端末内の音声認識にはChrome 139以降が必要です。');
      }
      if (installPromise) await ensureLanguagePack(installPromise);
    }

    const backendOk = await preflight();
    await openTabAudio();
    if (browserTranslation) {
      state.translator = await browserTranslation;
    } else if (!backendOk && ['backend', 'azure'].includes(settings.provider)) {
      state.translator = null;
    } else {
      state.translator = await createTranslator();
    }
    state.running = true;
    if (!state.startedAt) state.startedAt = new Date();
    state.restarts = [];
    state.backendRetries = 0;
    state.phrasesDisabled = false;
    updateButtons();

    if (settings.engine === 'browser') {
      startRecognition();
      setStatus(settings.onDevice ? '認識中（端末内）' : '認識中（クラウド可）', 'ok');
    } else {
      startBackend();
      await startPcm();
      setStatus('認識中（ローカルバックエンド）', 'ok');
    }

    if (settings.overlay) injectOverlay();
  } catch (err) {
    state.running = false;
    cleanupMedia();
    if (state.socket) state.socket.close();
    state.socket = null;
    if (state.translator) state.translator.destroy?.();
    state.translator = null;
    updateButtons();
    setStatus(err.message || String(err), 'error');
  }
}

function stop(message = '停止しました。', kind = 'info') {
  state.running = false;
  const recognition = state.recognition;
  state.recognition = null;
  if (recognition) {
    try {
      recognition.abort();
    } catch (err) {
      console.debug('abort failed', err);
    }
  }
  if (state.interim) commitSegment(state.interim, null);
  setInterim('');
  const socket = state.socket;
  state.socket = null;
  if (socket) socket.close();
  if (state.translator) state.translator.destroy?.();
  state.translator = null;
  cleanupMedia();
  removeOverlay();
  updateButtons();
  setStatus(message, kind);
  flushAutosave();
}

function applyPhrases(recognition) {
  const terms = LiveCaptionFormat.parsePhrases(settings.phrases);
  if (terms.length === 0 || !Phrase || !('phrases' in recognition)) return true;
  try {
    recognition.phrases = terms.map((term) => new Phrase(term, PHRASE_BOOST));
    return true;
  } catch (err) {
    showNote('用語リストはこのChromeでは使えないため、外して認識しています。');
    return false;
  }
}

function timingFromResult(result, offsetMs) {
  const start = result.speechStartTime;
  const end = result.speechEndTime;
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    return { start: offsetMs + start * 1000, end: offsetMs + end * 1000 };
  }
  return null;
}

function startRecognition() {
  const recognition = new SR();
  recognition.lang = settings.lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  if ('processLocally' in recognition) recognition.processLocally = settings.onDevice;
  if (settings.punctuation && 'unspokenPunctuation' in recognition) {
    recognition.unspokenPunctuation = true;
  }
  const phrasesOk = state.phrasesDisabled ? true : applyPhrases(recognition);
  const offsetMs = elapsedMs();

  recognition.onresult = (event) => onResult(event, offsetMs);
  recognition.onerror = (event) => onRecError(recognition, event, phrasesOk);
  recognition.onend = () => onRecEnd(recognition);
  state.recognition = recognition;

  try {
    recognition.start(state.track);
  } catch (err) {
    stop(`認識を開始できませんでした: ${err.message}`, 'error');
  }
}

function onResult(event, offsetMs) {
  let interim = '';
  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    const text = result[0] ? result[0].transcript : '';
    if (result.isFinal) commitSegment(text, timingFromResult(result, offsetMs));
    else interim += text;
  }
  if (interim && state.segStart === null) state.segStart = elapsedMs();
  setInterim(interim);
  state.restarts = [];
}

function onRecError(recognition, event, phrasesOk) {
  if (recognition !== state.recognition) return;
  if (event.error === 'phrases-not-supported' && phrasesOk) {
    state.phrasesDisabled = true;
    showNote('用語リストはこの環境では使えないため、外して認識しています。');
    scheduleRestart(recognition);
    return;
  }
  if (FATAL_ERRORS.has(event.error)) {
    stop(`認識エラー: ${event.error}`, 'error');
  }
}

function onRecEnd(recognition) {
  if (recognition !== state.recognition || !state.running) return;
  if (state.interim) {
    commitSegment(state.interim, null);
    setInterim('');
  }
  scheduleRestart(recognition);
}

function scheduleRestart(recognition) {
  if (recognition.restartScheduled) return;
  recognition.restartScheduled = true;
  const now = Date.now();
  state.restarts = state.restarts.filter((time) => now - time < RESTART_WINDOW_MS);
  state.restarts.push(now);
  if (state.restarts.length > MAX_RESTARTS_IN_WINDOW) {
    stop('認識が何度も止まるため停止しました。', 'error');
    return;
  }
  setTimeout(() => {
    if (state.running && state.recognition === recognition) startRecognition();
  }, RESTART_DELAY_MS);
}

function commitSegment(text, timing, translation = '') {
  const clean = LiveCaptionFormat.normalizeText(text);
  const pageStart = state.segStart;
  state.segStart = null;
  if (!clean) return null;

  const end = timing ? timing.end : elapsedMs();
  const start = timing ? timing.start : pageStart ?? Math.max(0, end - FALLBACK_SEGMENT_MS);
  const segment = {
    start: Math.round(start),
    end: Math.round(end),
    text: clean,
    translation: LiveCaptionFormat.normalizeText(translation),
  };
  state.segments.push(segment);
  appendHistory(segment);
  scheduleAutosave();
  updateButtons();
  pushOverlay();
  return segment;
}

async function translateSegment(segment) {
  if (!state.translator || !segment || !segment.text || segment.translation) return;
  try {
    const translation = await state.translator.translate(segment.text);
    segment.translation = LiveCaptionFormat.normalizeText(translation);
    renderHistory();
    pushOverlay();
    scheduleAutosave();
  } catch (err) {
    showNote(`翻訳できませんでした: ${err.message}`);
  }
}

function appendHistory(segment) {
  const stick = isNearBottom();
  const item = document.createElement('li');
  const time = document.createElement('time');
  time.textContent = LiveCaptionFormat.msToClock(segment.start);
  const original = document.createElement('span');
  original.className = 'original';
  original.textContent = segment.text;
  item.append(time, original);
  if (segment.translation) {
    const translation = document.createElement('span');
    translation.className = 'translation';
    translation.textContent = segment.translation;
    item.append(translation);
  }
  ui.history.append(item);
  if (stick) scrollToBottom();
}

function renderHistory() {
  ui.history.replaceChildren();
  for (const segment of state.segments) appendHistory(segment);
  scrollToBottom();
}

function isNearBottom() {
  return ui.captions.scrollHeight - ui.captions.scrollTop - ui.captions.clientHeight < 48;
}

function scrollToBottom() {
  ui.captions.scrollTop = ui.captions.scrollHeight;
}

function setInterim(text) {
  const stick = isNearBottom();
  state.interim = text;
  ui.interim.textContent = text;
  if (stick) scrollToBottom();
  pushOverlay();
}

async function injectOverlay() {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: targetTabId },
      files: ['overlay.js'],
    });
    state.overlayReady = true;
    pushOverlay();
  } catch (err) {
    state.overlayReady = false;
    showNote(`このページには字幕を重ねられません（${err.message}）。この画面で見てください。`);
  }
}

function removeOverlay() {
  state.overlayReady = false;
  chrome.tabs.sendMessage(targetTabId, { type: 'lc-remove' }).catch(() => {});
}

function pushOverlay() {
  if (!state.overlayReady) return;
  const message = {
    type: 'lc-caption',
    lines: LiveCaptionFormat.overlayLines(
      state.segments,
      state.interim,
      settings.overlayLines,
    ),
    bilingual: settings.bilingual,
    interim: Boolean(state.interim),
    style: { size: settings.overlaySize, bg: settings.overlayBg },
  };
  chrome.tabs.sendMessage(targetTabId, message).catch(() => {
    state.overlayReady = false;
    showNote('ページが切り替わったため、動画上の字幕は消えました。この画面には表示を続けます。');
  });
}

function download(text, extension, mime) {
  if (!text) {
    setStatus('保存する字幕がありません。', 'warn');
    return;
  }
  const stamp = LiveCaptionFormat.fileStamp(state.startedAt || new Date());
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `livecaption-${stamp}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function copyAll() {
  const text = LiveCaptionFormat.toTxt(state.segments, { bilingual: settings.bilingual });
  if (!text) {
    setStatus('コピーする字幕がありません。', 'warn');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    setStatus(`${state.segments.length} 行をコピーしました。`, 'ok');
  } catch (err) {
    setStatus(`コピーできませんでした: ${err.message}`, 'error');
  }
}

function clearAll() {
  if (state.segments.length > 0 && !confirm('表示中の字幕を消しますか？')) return;
  state.segments = [];
  if (!state.running) state.startedAt = null;
  renderHistory();
  setInterim('');
  updateButtons();
}

function scheduleAutosave() {
  clearTimeout(state.autosaveTimer);
  state.autosaveTimer = setTimeout(flushAutosave, AUTOSAVE_DELAY_MS);
}

function flushAutosave() {
  clearTimeout(state.autosaveTimer);
  if (state.segments.length === 0 || !state.startedAt) return;
  lastSession = {
    startedAt: state.startedAt.toISOString(),
    lang: settings.lang,
    segments: state.segments,
  };
  chrome.storage.local.set({ lastSession }).catch((err) => console.warn('Autosave failed', err));
}

function restoreLast() {
  if (!lastSession || state.segments.length > 0) return;
  state.segments = lastSession.segments.slice();
  state.startedAt = new Date(lastSession.startedAt);
  renderHistory();
  updateButtons();
  setStatus(`前回の ${state.segments.length} 行を読み込みました。`, 'ok');
}

function onSettingsChange(event) {
  const previous = settings;
  readSettingsFromUi();
  applyStyle();
  saveSettings();

  if (event.target === ui.overlayToggle && state.running) {
    if (settings.overlay && !previous.overlay) injectOverlay();
    if (!settings.overlay && previous.overlay) removeOverlay();
  }

  if (event.target === ui.provider || event.target === ui.target || event.target === ui.lang) {
    if (state.running) {
      state.translator?.destroy?.();
      state.translator = null;
      createTranslator().then((translator) => {
        state.translator = translator;
      });
      showNote('翻訳の設定を変更しました。認識言語の変更は次回の開始から反映されます。');
    }
  }

  renderHistory();
  pushOverlay();
}

async function init() {
  try {
    const stored = await chrome.storage.local.get(['settings', 'lastSession']);
    settings = LiveCaptionSettings.normalize(stored.settings || {});
    if (stored.lastSession && Array.isArray(stored.lastSession.segments)) {
      lastSession = stored.lastSession;
    }
  } catch (err) {
    console.warn('Could not load storage', err);
  }

  applySettingsToUi();

  if (!browserSpeechSupported() && settings.engine === 'browser') {
    settings.engine = 'backend';
    ui.engine.value = 'backend';
    showNote(
      'このブラウザはChromeの端末内SODAに対応していません。バックエンド認識に切り替えました。READMEの手順で `make backend` を起動してください。',
    );
    saveSettings();
  }

  updateButtons();

  if (Number.isInteger(targetTabId)) {
    chrome.tabs
      .get(targetTabId)
      .then((tab) => {
        state.tabTitle = tab.title || '';
        state.tabUrl = tab.url || '';
        ui.targetLabel.textContent = state.tabTitle ? `対象: ${state.tabTitle}` : '';
      })
      .catch(() => {});
  } else {
    setStatus('対象のタブがわかりません。タブでアイコンを押して開いてください。', 'error');
  }

  if (!SR) setStatus('このChromeはWeb Speech APIに対応していません。', 'error');

  ui.start.addEventListener('click', onStartClick);
  ui.stop.addEventListener('click', () => stop());
  ui.saveTxt.addEventListener('click', () =>
    download(
      LiveCaptionFormat.toTxt(state.segments, { bilingual: settings.bilingual }),
      'txt',
      'text/plain',
    ),
  );
  ui.saveSrt.addEventListener('click', () =>
    download(
      LiveCaptionFormat.toSrt(state.segments, { bilingual: settings.bilingual }),
      'srt',
      'application/x-subrip',
    ),
  );
  ui.saveMd.addEventListener('click', () =>
    download(
      LiveCaptionFormat.toMarkdown(state.segments, {
        title: state.tabTitle || 'LiveCaption transcript',
        url: state.tabUrl,
        startedAt: state.startedAt ? state.startedAt.toISOString() : '',
        source: settings.lang,
        target: settings.target,
      }),
      'md',
      'text/markdown',
    ),
  );
  ui.copy.addEventListener('click', copyAll);
  ui.clear.addEventListener('click', clearAll);
  ui.restore.addEventListener('click', restoreLast);

  for (const element of [
    ui.engine,
    ui.lang,
    ui.provider,
    ui.target,
    ui.bilingual,
    ui.overlayToggle,
    ui.onDevice,
    ui.fontSize,
    ui.overlaySize,
    ui.overlayLines,
    ui.overlayBg,
    ui.punctuation,
    ui.backendUrl,
    ui.phrases,
  ]) {
    element.addEventListener('input', onSettingsChange);
    element.addEventListener('change', onSettingsChange);
  }

  window.addEventListener('pagehide', () => {
    flushAutosave();
    removeOverlay();
  });
}

init();
