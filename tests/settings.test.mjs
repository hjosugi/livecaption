import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const settings = require('../extension/settings.js');

test('defaults are normalized', () => {
  const value = settings.normalize();
  assert.equal(value.engine, 'browser');
  assert.equal(value.provider, 'browser');
  assert.equal(value.target, 'en');
  assert.equal(value.backendUrl, 'http://127.0.0.1:8765');
});

test('invalid values fall back', () => {
  const value = settings.normalize({
    engine: 'nope',
    provider: 'nope',
    target: 'nope',
    overlayLines: 99,
    fontSize: 1,
    backendUrl: 'http://127.0.0.1:9000///',
  });
  assert.equal(value.engine, 'browser');
  assert.equal(value.provider, 'browser');
  assert.equal(value.target, 'en');
  assert.equal(value.overlayLines, 3);
  assert.equal(value.fontSize, 16);
  assert.equal(value.backendUrl, 'http://127.0.0.1:9000');
});

test('websocketUrl rewrites http', () => {
  assert.equal(
    settings.websocketUrl('http://127.0.0.1:8765'),
    'ws://127.0.0.1:8765/ws',
  );
  assert.equal(
    settings.websocketUrl('https://example.test/base/'),
    'wss://example.test/base/ws',
  );
});

test('speech languages map to translation languages', () => {
  assert.equal(settings.speechToTranslateLang('ja-JP'), 'ja');
  assert.equal(settings.speechToTranslateLang('zh-TW'), 'zh-Hant');
  assert.equal(settings.speechToTranslateLang('zh-CN'), 'zh-Hans');
  assert.equal(settings.speechToTranslateLang('en-GB'), 'en');
  assert.equal(settings.speechToAsrLang('fr-FR'), 'fr');
});

test('azure is a valid provider', () => {
  assert.equal(settings.normalize({ provider: 'azure' }).provider, 'azure');
});
