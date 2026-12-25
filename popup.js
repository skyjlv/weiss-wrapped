'use strict';

document.getElementById('open').onclick = () =>
  browser.runtime.sendMessage({ type: 'OPEN_WRAPPED' });

document.getElementById('scope').addEventListener('change', () => {
  document.getElementById('yearLabel').hidden =
    document.getElementById('scope').value === 'all';
});

document.getElementById('export').onclick = async () => {
  const scope = document.getElementById('scope').value;
  const year =
    scope === 'all'
      ? 'all'
      : Math.max(2000, Math.min(2100, Number(document.getElementById('year').value) || 2026));
  const filter = {
    ws: document.getElementById('fWs').checked,
    rose: document.getElementById('fRose').checked,
    blau: document.getElementById('fBlau').checked,
  };
  if (!filter.ws && !filter.rose && !filter.blau) {
    document.getElementById('status').textContent = 'Select at least one product line.';
    return;
  }
  document.getElementById('status').textContent = 'Starting export…';
  const q = new URLSearchParams({
    year: String(year),
    ws: filter.ws ? '1' : '0',
    rose: filter.rose ? '1' : '0',
    blau: filter.blau ? '1' : '0',
  });
  await browser.tabs.create({
    url: browser.runtime.getURL('progress.html?' + q.toString()),
  });
};

browser.runtime.onMessage.addListener((m) => {
  if (m.type === 'PROGRESS' || m.type === 'EXPORT_PROGRESS') {
    document.getElementById('status').textContent = m.text || '';
  }
});
