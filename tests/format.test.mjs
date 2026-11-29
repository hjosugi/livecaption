import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const format = require('../extension/format.js');

test('msToClock', () => {
  assert.equal(format.msToClock(0), '00:00:00');
  assert.equal(format.msToClock(83000), '00:01:23');
  assert.equal(format.msToClock(3661000), '01:01:01');
});

test('msToSrtTime', () => {
  assert.equal(format.msToSrtTime(83456), '00:01:23,456');
  assert.equal(format.msToSrtTime(-1), '00:00:00,000');
});

test('toTxt keeps both languages', () => {
  const out = format.toTxt([
    { start: 1000, end: 3000, text: 'hello', translation: 'こんにちは' },
    { start: 4000, end: 5000, text: 'bye', translation: '' },
  ]);
  assert.match(out, /\[00:00:01\] hello/);
  assert.match(out, /こんにちは/);
  assert.match(out, /\[00:00:04\] bye/);
});

test('toTxt can be monolingual', () => {
  const out = format.toTxt(
    [{ start: 0, end: 1000, text: 'hello', translation: 'こんにちは' }],
    { bilingual: false },
  );
  assert.doesNotMatch(out, /こんにちは/);
});

test('toSrt numbers only non-empty cues', () => {
  const out = format.toSrt([
    { start: 0, end: 1000, text: '', translation: '' },
    { start: 1000, end: 2000, text: 'hello', translation: 'こんにちは' },
  ]);
  assert.match(out, /^1\n/);
  assert.match(out, /hello\nこんにちは/);
  assert.doesNotMatch(out, /^2\n/);
});

test('toMarkdown includes metadata and translation', () => {
  const out = format.toMarkdown(
    [{ start: 1000, end: 2000, text: 'hello', translation: 'こんにちは' }],
    { title: 'Demo', url: 'https://example.test', source: 'en', target: 'ja' },
  );
  assert.match(out, /^# Demo/);
  assert.match(out, /URL: https:\/\/example.test/);
  assert.match(out, /- \*\*00:00:01\*\* hello/);
  assert.match(out, /  - こんにちは/);
});

test('parsePhrases trims and deduplicates', () => {
  assert.deepEqual(format.parsePhrases('Snowflake\nSnowflake\n, 東京 、'), [
    'Snowflake',
    '東京',
  ]);
});

test('overlayLines keeps the latest finals and the interim line', () => {
  const segments = [
    { start: 0, text: 'one', translation: '一' },
    { start: 1, text: 'two', translation: '二' },
    { start: 2, text: 'three', translation: '三' },
  ];
  assert.deepEqual(format.overlayLines(segments, 'four', 2), [
    { text: 'three', translation: '三' },
    { text: 'four', translation: '' },
  ]);
  assert.deepEqual(format.overlayLines(segments, '', 2), [
    { text: 'two', translation: '二' },
    { text: 'three', translation: '三' },
  ]);
});
