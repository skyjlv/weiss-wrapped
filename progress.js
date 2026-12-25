'use strict';
// Drop-in replacement for holoOCG-Wrapped progress.js (Weiss filter params)

const statusEl = document.getElementById('status');
const fill = document.getElementById('fill');
const pct = document.getElementById('pct');
const track = document.getElementById('track');
const retry = document.getElementById('retry');
const downloadBtn = document.getElementById('download');

const params = new URLSearchParams(location.search);
const rawYear = params.get('year');
const year = rawYear === 'all' ? 'all' : Number(rawYear) || 2026;
const filter = {
  ws: params.get('ws') !== '0',
  rose: params.get('rose') !== '0',
  blau: params.get('blau') !== '0',
};

function update(p) {
  const n = Number(p.percent) || 0;
  if (fill) fill.style.width = n + '%';
  if (pct) pct.textContent = n + '%';
  if (track) track.setAttribute('aria-valuenow', String(n));
  if (statusEl) statusEl.textContent = p.text || 'Processing…';
  const errorPanel = document.getElementById('errorPanel');
  const errorList = document.getElementById('errorList');
  if (p.errors?.length && errorPanel && errorList) {
    errorPanel.hidden = false;
    errorList.textContent = p.errors
      .map((x) => '#' + x.index + ' Event ' + x.event_id + ': ' + x.error)
      .join('\n');
  }
  if (p.state === 'error' && retry) retry.hidden = false;
  if (p.state === 'done' && downloadBtn) downloadBtn.hidden = false;
}

browser.runtime.onMessage.addListener((m) => {
  if (m.type === 'EXPORT_PROGRESS') update(m);
});

async function start() {
  if (retry) retry.hidden = true;
  try {
    const p = await browser.runtime.sendMessage({ type: 'GET_EXPORT_PROGRESS' });
    if (p?.state === 'running') {
      update(p);
      return;
    }
    update({ percent: 0, text: 'Starting Weiss export…' });
    const ack = await browser.runtime.sendMessage({ type: 'EXPORT', year, filter });
    if (!ack?.started)
      update({ percent: 0, text: ack?.reason || 'Export did not start', state: 'error' });
  } catch (e) {
    update({ percent: 0, text: String(e), state: 'error' });
  }
}

if (retry) retry.onclick = start;
start();

setInterval(async () => {
  try {
    const p = await browser.runtime.sendMessage({ type: 'GET_EXPORT_PROGRESS' });
    if (p) update(p);
  } catch (e) {
    update({
      percent: 0,
      text: 'Connection to extension failed: ' + e.message,
      state: 'error',
    });
  }
}, 1200);

if (downloadBtn) {
  downloadBtn.onclick = async () => {
    downloadBtn.disabled = true;
    try {
      const r = await browser.runtime.sendMessage({ type: 'DOWNLOAD_EXPORT' });
      if (!r?.ok) throw Error(r?.error || 'Download failed');
      downloadBtn.textContent = 'Files downloaded ✓';
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Download error: ' + e.message;
      downloadBtn.disabled = false;
    }
  };
}

const errorDownload = document.getElementById('errorDownload');
if (errorDownload)
  errorDownload.onclick = () => browser.runtime.sendMessage({ type: 'DOWNLOAD_ERROR_LOG' });
