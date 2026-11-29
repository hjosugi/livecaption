'use strict';

(function (root, factory) {
  const api = factory();
  root.LiveCaptionSettings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = {
    lang: 'ja-JP',
    onDevice: true,
    engine: 'browser',
    provider: 'browser',
    target: 'en',
    bilingual: true,
    overlay: true,
    punctuation: true,
    fontSize: 32,
    overlaySize: 28,
    overlayLines: 2,
    overlayBg: 0.78,
    phrases: '',
    backendUrl: 'http://127.0.0.1:8765',
  };

  const LANGUAGES = [
    'ja-JP',
    'en-US',
    'en-GB',
    'ko-KR',
    'zh-CN',
    'zh-TW',
    'es-ES',
    'fr-FR',
    'de-DE',
  ];

  const TARGETS = ['none', 'ja', 'en', 'zh-Hant', 'zh-Hans', 'ko', 'es', 'fr', 'de'];

  const ENGINES = ['browser', 'backend'];
  const PROVIDERS = ['browser', 'backend', 'azure', 'none'];

  function pick(value, allowed, fallback) {
    return allowed.includes(value) ? value : fallback;
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function normalize(input = {}) {
    const merged = { ...DEFAULTS, ...input };
    return {
      lang: pick(merged.lang, LANGUAGES, DEFAULTS.lang),
      onDevice: Boolean(merged.onDevice),
      engine: pick(merged.engine, ENGINES, DEFAULTS.engine),
      provider: pick(merged.provider, PROVIDERS, DEFAULTS.provider),
      target: pick(merged.target, TARGETS, DEFAULTS.target),
      bilingual: Boolean(merged.bilingual),
      overlay: Boolean(merged.overlay),
      punctuation: Boolean(merged.punctuation),
      fontSize: clampNumber(merged.fontSize, 16, 72, DEFAULTS.fontSize),
      overlaySize: clampNumber(merged.overlaySize, 14, 64, DEFAULTS.overlaySize),
      overlayLines: clampNumber(merged.overlayLines, 1, 3, DEFAULTS.overlayLines),
      overlayBg: clampNumber(merged.overlayBg, 0.2, 1, DEFAULTS.overlayBg),
      phrases: String(merged.phrases || ''),
      backendUrl: String(merged.backendUrl || DEFAULTS.backendUrl).replace(/\/+$/, ''),
    };
  }

  function websocketUrl(backendUrl) {
    return `${String(backendUrl).replace(/\/+$/, '').replace(/^http/, 'ws')}/ws`;
  }

  function speechToTranslateLang(speechLang) {
    const map = {
      'ja-JP': 'ja',
      'en-US': 'en',
      'en-GB': 'en',
      'ko-KR': 'ko',
      'zh-CN': 'zh-Hans',
      'zh-TW': 'zh-Hant',
      'es-ES': 'es',
      'fr-FR': 'fr',
      'de-DE': 'de',
    };
    return map[speechLang] || String(speechLang).split('-')[0];
  }

  function speechToAsrLang(speechLang) {
    return speechToTranslateLang(speechLang);
  }

  return {
    DEFAULTS,
    LANGUAGES,
    TARGETS,
    ENGINES,
    PROVIDERS,
    normalize,
    websocketUrl,
    speechToTranslateLang,
    speechToAsrLang,
  };
});
