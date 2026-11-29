'use strict';

(() => {
  if (window.liveCaptionOverlay) {
    window.liveCaptionOverlay.mount();
    return;
  }

  const HIDE_AFTER_MS = 8000;
  const POSITION_KEY = 'livecaption.position';
  const host = document.createElement('lc-caption-overlay');
  const style = (name, value) => host.style.setProperty(name, value, 'important');

  function resetPosition() {
    style('position', 'fixed');
    style('display', 'block');
    style('left', '50%');
    style('top', 'auto');
    style('bottom', '8%');
    style('transform', 'translateX(-50%)');
    style('z-index', '2147483647');
    style('margin', '0');
    style('padding', '0');
    style('pointer-events', 'none');
  }
  resetPosition();

  function savePosition() {
    try {
      localStorage.setItem(
        POSITION_KEY,
        JSON.stringify({ left: host.style.left, top: host.style.top }),
      );
    } catch {
      // storage can be disabled by the page
    }
  }

  function restorePosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
      if (saved && saved.left && saved.top) {
        style('left', saved.left);
        style('top', saved.top);
        style('bottom', 'auto');
        style('transform', 'none');
      }
    } catch {
      // ignore a malformed stored value
    }
  }

  restorePosition();

  const root = host.attachShadow({ mode: 'closed' });
  const sheet = document.createElement('style');
  sheet.textContent = `
    .box {
      box-sizing: border-box;
      max-width: min(92vw, 1100px);
      padding: 0.4em 0.9em 0.55em;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 4px;
      background: rgba(9, 14, 12, var(--bg, 0.82));
      color: #f4f7f2;
      font: 600 var(--size, 28px) / 1.45 "Hiragino Kaku Gothic ProN", "Yu Gothic UI",
        "Noto Sans JP", "Meiryo", system-ui, sans-serif;
      text-align: center;
      cursor: move;
      user-select: none;
      touch-action: none;
      pointer-events: auto;
    }
    .box.hidden { display: none; }
    .line { margin: 0.08em 0; overflow-wrap: anywhere; }
    .line.interim { opacity: 0.7; }
    .original {
      display: block;
      color: rgba(244, 247, 242, 0.72);
      font-size: 0.62em;
      font-weight: 500;
    }
    .translation { display: block; }
    .box:not(.bilingual) .original { display: none; }
    .box:not(.bilingual) .translation:empty { display: none; }
  `;

  const box = document.createElement('div');
  box.className = 'box hidden';
  box.title = 'ドラッグで移動、ダブルクリックで元の位置';
  root.append(sheet, box);

  let hideTimer = 0;
  let drag = null;

  function mount() {
    const fullscreen = document.fullscreenElement;
    const parent =
      fullscreen && fullscreen.tagName !== 'VIDEO' ? fullscreen : document.documentElement;
    if (host.parentNode !== parent) parent.append(host);
  }

  function render(message) {
    const settings = message.style || {};
    box.style.setProperty('--size', `${Number(settings.size) || 28}px`);
    box.style.setProperty('--bg', String(Number.isFinite(settings.bg) ? settings.bg : 0.82));
    box.classList.toggle('bilingual', Boolean(message.bilingual));

    const lines = Array.isArray(message.lines) ? message.lines : [];
    box.replaceChildren(
      ...lines.map((line, index) => {
        const row = document.createElement('div');
        row.className = 'line';
        if (message.interim && index === lines.length - 1) row.classList.add('interim');
        const original = document.createElement('span');
        original.className = 'original';
        original.textContent = String(line.text || '');
        const translation = document.createElement('span');
        translation.className = 'translation';
        translation.textContent = String(
          message.bilingual
            ? line.translation || ''
            : line.translation || line.text || '',
        );
        row.append(original, translation);
        return row;
      }),
    );

    const hasText = lines.some((line) => line.text || line.translation);
    box.classList.toggle('hidden', !hasText);
    clearTimeout(hideTimer);
    if (hasText) hideTimer = setTimeout(() => box.classList.add('hidden'), HIDE_AFTER_MS);
    mount();
  }

  box.addEventListener('pointerdown', (event) => {
    const rect = host.getBoundingClientRect();
    drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    box.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  box.addEventListener('pointermove', (event) => {
    if (!drag) return;
    style('left', `${event.clientX - drag.dx}px`);
    style('top', `${event.clientY - drag.dy}px`);
    style('bottom', 'auto');
    style('transform', 'none');
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    savePosition();
  };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);
  box.addEventListener('dblclick', () => {
    resetPosition();
    try {
      localStorage.removeItem(POSITION_KEY);
    } catch {
      // ignore
    }
  });

  function remove() {
    clearTimeout(hideTimer);
    chrome.runtime.onMessage.removeListener(onMessage);
    document.removeEventListener('fullscreenchange', mount);
    host.remove();
    delete window.liveCaptionOverlay;
  }

  function onMessage(message) {
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'lc-caption') render(message);
    else if (message.type === 'lc-remove') remove();
  }

  chrome.runtime.onMessage.addListener(onMessage);
  document.addEventListener('fullscreenchange', mount);
  window.liveCaptionOverlay = { mount };
  mount();
})();
