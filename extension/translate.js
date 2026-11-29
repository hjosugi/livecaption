'use strict';

(function (root, factory) {
  const api = factory();
  root.LiveCaptionTranslate = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function parseTranslateResponse(payload) {
    if (!payload || typeof payload.translation !== 'string') {
      throw new Error('invalid translation response');
    }
    return payload.translation;
  }

  function makeBackendTranslator(
    baseUrl,
    target,
    fetchImpl = globalThis.fetch,
    path = '/translate',
  ) {
    const url = `${String(baseUrl).replace(/\/+$/, '')}${path}`;
    return {
      async translate(text) {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text, target }),
        });
        if (!response.ok) {
          throw new Error(`translation failed: HTTP ${response.status}`);
        }
        return parseTranslateResponse(await response.json());
      },
      destroy() {},
    };
  }

  async function makeBrowserTranslator(source, target, impl = globalThis) {
    const Translator = impl.Translator;
    if (typeof Translator === 'undefined') {
      throw new Error('Chrome Translator API is unavailable');
    }
    const availability = await Translator.availability({
      sourceLanguage: source,
      targetLanguage: target,
    });
    if (availability === 'unavailable') {
      throw new Error(`translation ${source} -> ${target} is unavailable`);
    }
    const translator = await Translator.create({
      sourceLanguage: source,
      targetLanguage: target,
    });
    return {
      translate(text) {
        return translator.translate(text);
      },
      destroy() {
        if (translator && typeof translator.destroy === 'function') translator.destroy();
      },
    };
  }

  function makeAzureTranslator(baseUrl, target, fetchImpl = globalThis.fetch) {
    return makeBackendTranslator(baseUrl, target, fetchImpl, '/translate/azure');
  }

  return {
    parseTranslateResponse,
    makeBackendTranslator,
    makeAzureTranslator,
    makeBrowserTranslator,
  };
});
