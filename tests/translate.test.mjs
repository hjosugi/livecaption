import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const translate = require('../extension/translate.js');

test('parseTranslateResponse validates the payload', () => {
  assert.equal(translate.parseTranslateResponse({ translation: 'こんにちは' }), 'こんにちは');
  assert.throws(() => translate.parseTranslateResponse({}), /invalid translation/);
  assert.throws(() => translate.parseTranslateResponse(null), /invalid translation/);
});

test('backend translator posts text and target', async () => {
  const calls = [];
  const translator = translate.makeBackendTranslator(
    'http://127.0.0.1:8765/',
    'ja',
    async (url, init) => {
      calls.push({ url, init });
      return { ok: true, json: async () => ({ translation: 'こんにちは' }) };
    },
  );
  assert.equal(await translator.translate('hello'), 'こんにちは');
  assert.equal(calls[0].url, 'http://127.0.0.1:8765/translate');
  assert.deepEqual(JSON.parse(calls[0].init.body), { text: 'hello', target: 'ja' });
});

test('backend translator reports HTTP failures', async () => {
  const translator = translate.makeBackendTranslator('http://127.0.0.1:8765', 'ja', async () => ({
    ok: false,
    status: 502,
  }));
  await assert.rejects(() => translator.translate('hello'), /HTTP 502/);
});

test('browser translator uses the Chrome API', async () => {
  const created = [];
  const impl = {
    Translator: {
      availability: async ({ sourceLanguage, targetLanguage }) => {
        assert.equal(sourceLanguage, 'en');
        assert.equal(targetLanguage, 'ja');
        return 'available';
      },
      create: async (options) => {
        created.push(options);
        return {
          translate: async (text) => `[ja] ${text}`,
          destroy() {},
        };
      },
    },
  };
  const translator = await translate.makeBrowserTranslator('en', 'ja', impl);
  assert.equal(await translator.translate('hello'), '[ja] hello');
  assert.equal(created.length, 1);
});

test('browser translator rejects unavailable pairs', async () => {
  const impl = {
    Translator: {
      availability: async () => 'unavailable',
      create: async () => {
        throw new Error('should not be called');
      },
    },
  };
  await assert.rejects(
    () => translate.makeBrowserTranslator('en', 'xx', impl),
    /unavailable/,
  );
});

test('azure translator uses the local proxy path', async () => {
  const calls = [];
  const translator = translate.makeAzureTranslator(
    'http://127.0.0.1:8765/',
    'ja',
    async (url, init) => {
      calls.push({ url, init });
      return { ok: true, json: async () => ({ translation: 'こんにちは' }) };
    },
  );
  assert.equal(await translator.translate('hello'), 'こんにちは');
  assert.equal(calls[0].url, 'http://127.0.0.1:8765/translate/azure');
  assert.deepEqual(JSON.parse(calls[0].init.body), { text: 'hello', target: 'ja' });
});
