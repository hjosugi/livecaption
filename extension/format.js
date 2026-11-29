'use strict';

// Pure helpers. No DOM and no chrome.* here, so Node can test them.
(function (root, factory) {
  const api = factory();
  root.LiveCaptionFormat = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function pad(value, width = 2) {
    return String(value).padStart(width, '0');
  }

  function msToClock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  function msToSrtTime(ms) {
    const value = Math.max(0, Math.round(ms));
    const h = Math.floor(value / 3600000);
    const m = Math.floor((value % 3600000) / 60000);
    const s = Math.floor((value % 60000) / 1000);
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(value % 1000, 3)}`;
  }

  function normalizeText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function toTxt(segments, options = {}) {
    const bilingual = options.bilingual !== false;
    const out = [];
    for (const segment of segments) {
      const text = normalizeText(segment.text);
      if (!text) continue;
      out.push(`[${msToClock(segment.start)}] ${text}`);
      const translation = normalizeText(segment.translation);
      if (bilingual && translation) out.push(`           ${translation}`);
    }
    return out.length ? `${out.join('\n')}\n` : '';
  }

  function toSrt(segments, options = {}) {
    const bilingual = options.bilingual !== false;
    const cues = [];
    let cue = 0;
    for (const segment of segments) {
      const text = normalizeText(segment.text);
      if (!text) continue;
      const translation = normalizeText(segment.translation);
      const body = bilingual && translation ? `${text}\n${translation}` : text;
      const start = Math.max(0, Math.round(segment.start));
      const end = Math.max(start + 500, Math.round(segment.end));
      cue += 1;
      cues.push(`${cue}\n${msToSrtTime(start)} --> ${msToSrtTime(end)}\n${body}\n`);
    }
    return cues.length ? `${cues.join('\n')}\n` : '';
  }

  function toMarkdown(segments, meta = {}) {
    const lines = [`# ${meta.title || 'LiveCaption transcript'}`, ''];
    if (meta.url) lines.push(`- URL: ${meta.url}`);
    if (meta.startedAt) lines.push(`- Started: ${meta.startedAt}`);
    if (meta.source) lines.push(`- Source: ${meta.source}`);
    if (meta.target) lines.push(`- Target: ${meta.target}`);
    lines.push('');
    for (const segment of segments) {
      const text = normalizeText(segment.text);
      if (!text) continue;
      lines.push(`- **${msToClock(segment.start)}** ${text}`);
      const translation = normalizeText(segment.translation);
      if (translation) lines.push(`  - ${translation}`);
    }
    lines.push('');
    return lines.join('\n');
  }

  function fileStamp(date) {
    return (
      `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
      `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    );
  }

  function parsePhrases(text) {
    const seen = new Set();
    const out = [];
    for (const raw of String(text || '').split(/[\n,、]/)) {
      const term = raw.trim();
      if (term && !seen.has(term)) {
        seen.add(term);
        out.push(term);
      }
    }
    return out.slice(0, 200);
  }

  function overlayLines(segments, interim, maxLines) {
    const keep = interim ? Math.max(0, maxLines - 1) : maxLines;
    const finals = keep > 0 ? segments.slice(-keep) : [];
    const lines = finals.map((segment) => ({
      text: normalizeText(segment.text),
      translation: normalizeText(segment.translation),
    }));
    if (interim) lines.push({ text: normalizeText(interim), translation: '' });
    return lines;
  }

  return {
    msToClock,
    msToSrtTime,
    normalizeText,
    toTxt,
    toSrt,
    toMarkdown,
    fileStamp,
    parsePhrases,
    overlayLines,
  };
});
