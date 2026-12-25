'use strict';
// Weiß Schwarz Wrapped — Bushi Navi exporter (fan-made)
// Based on craftWei/holoOCG-Wrapped background.js, retargeted to Weiss.

let auth = null;
let apiHost = 'https://api-user.en.bushi-navi.com';
let wrappedData = null;
let busy = false;
let exportErrors = [];
let exportProgress = { percent: 0, text: 'Waiting to start…', state: 'idle' };
let productFilter = { ws: true, rose: true, blau: true };

function report(percent, text, state = 'running') {
  exportProgress = {
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    text,
    state,
    errors: exportErrors.slice(-30),
  };
  browser.runtime.sendMessage({ type: 'EXPORT_PROGRESS', ...exportProgress }).catch(() => {});
}

function safeError(e) {
  return String(e?.message || e)
    .replace(/(Bearer\s+)[^\s"']+/gi, '$1[REDACTED]')
    .slice(0, 700);
}

// Capture auth from EN or JP Bushi Navi while the user browses My Events.
browser.webRequest.onBeforeSendHeaders.addListener(
  (d) => {
    const source = d.originUrl || d.documentUrl || d.initiator || '';
    const en = source.includes('en.bushi-navi.com');
    const jp = /https:\/\/(www\.)?bushi-navi\.com/.test(source) && !source.includes('en.bushi-navi');
    if (!en && !jp) return;
    if (en) apiHost = 'https://api-user.en.bushi-navi.com';
    if (jp) apiHost = 'https://api-user.bushi-navi.com';
    const h = d.requestHeaders?.find((x) =>
      ['x-authentication', 'authorization'].includes(x.name.toLowerCase())
    );
    if (h?.value) auth = { name: h.name, value: h.value };
  },
  {
    urls: [
      'https://api-user.en.bushi-navi.com/*',
      'https://api-user.bushi-navi.com/*',
    ],
  },
  ['requestHeaders']
);

async function get(path, timeoutMs = 15000) {
  const h = { 'X-Accept-Version': 'v1' };
  if (auth) h[auth.name] = auth.value;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(apiHost + path, { headers: h, signal: ctrl.signal });
    const raw = await r.text();
    let j;
    try {
      j = JSON.parse(raw);
    } catch {
      throw Error('Invalid JSON (HTTP ' + r.status + '): ' + raw.slice(0, 500));
    }
    if (!r.ok) throw Error('HTTP ' + r.status + ': ' + JSON.stringify(j).slice(0, 500));
    return (
      j.data ??
      j.result ??
      (j.success && typeof j.success === 'object' ? j.success : j)
    );
  } catch (e) {
    if (e.name === 'AbortError') throw Error('Request timed out after ' + timeoutMs / 1000 + 's');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  browser.downloads
    .download({ url, filename: name, saveAs: false })
    .finally(() => setTimeout(() => URL.revokeObjectURL(url), 60000));
}

function csv(rows) {
  const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))];
  return [
    keys.join(','),
    ...rows.map((r) =>
      keys.map((k) => '"' + String(r[k] ?? '').replaceAll('"', '""') + '"').join(',')
    ),
  ].join('\r\n');
}

function normalizedTitle(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function titleBlob(e) {
  return [
    e.series_title,
    e.event_series_title,
    e.name,
    e.title,
    e.event?.series_title,
    e.event?.title,
    e.game?.name,
    e.game_name,
    e.game_title,
    e.organizer_name,
  ]
    .filter(Boolean)
    .map(normalizedTitle)
    .join(' | ');
}

/** Product-line classification for filters + later prize rules. */
function classifyProduct(blob) {
  const rose =
    /\bwsr\b|weiss\s*schwarz\s*rose|weiß\s*schwarz\s*rose|ヴァイスシュヴァルツロゼ|ヴァイス.*ロゼ/.test(
      blob
    );
  const blau =
    /\bwsb\b|blau|ヴァイスシュヴァルツブラウ|ヴァイス.*ブラウ/.test(blob);
  // Main WS: explicit WS tags, or Weiss without Rose/Blau-only markers
  const wsExplicit =
    /\[ws\]|\(ws\)|weiss\s*schwarz|weiß\s*schwarz|ヴァイスシュヴァルツ(?!ロゼ|ブラウ)|\bne[oо]-?standard\b|cx\s*challenge|theme\s*cup|wgp|world\s*grand\s*prix|shop\s*tournament|ショップ大会/.test(
      blob
    );
  const ws = wsExplicit || (!rose && !blau && /weiss|weiß|ヴァイス|neo-?standard/.test(blob));
  return { ws: !!ws, rose: !!rose, blau: !!blau };
}

function isWeissEvent(e) {
  const blob = titleBlob(e);
  // Exclude other Bushiroad games when clearly labeled
  if (
    /hololive|hocg|vanguard|shadowverse|godzilla|dream\s*order|cardfight|ヴァンガード|シャドバ/.test(
      blob
    )
  ) {
    // Allow if also clearly Weiss (rare collab naming)
    if (!/weiss|weiß|ヴァイス|\bwsr\b|\bwsb\b|\[ws\]/.test(blob)) return false;
  }
  const c = classifyProduct(blob);
  if (!c.ws && !c.rose && !c.blau) {
    // Fallback: game metadata sometimes only says Weiß Schwarz
    if (!/weiss|weiß|ヴァイス|\bws\b/.test(blob)) return false;
  }
  if (c.ws && productFilter.ws) return true;
  if (c.rose && productFilter.rose) return true;
  if (c.blau && productFilter.blau) return true;
  // Unlabeled Weiss-ish neo-standard under main WS filter
  if (productFilter.ws && /neo-?standard|オープン大会|ショップ大会/.test(blob)) return true;
  return false;
}

async function exportHistory(year, filter) {
  if (busy) return;
  if (filter && typeof filter === 'object') {
    productFilter = {
      ws: filter.ws !== false,
      rose: filter.rose !== false,
      blau: filter.blau !== false,
    };
  }
  const allTime = year === 'all';
  busy = true;
  exportErrors = [];
  report(0, 'Finding tournaments…');
  try {
    report(
      1,
      auth
        ? `Auth captured · API ${apiHost}`
        : 'No auth header yet. Open My Events on EN or JP Bushi Navi and refresh, then retry.'
    );

    let playerName = '';
    try {
      const profile = await get('/api/user/profile');
      const candidates = [profile, profile.profile, profile.user, profile.user_profile, profile.player].filter(
        (x) => x && typeof x === 'object'
      );
      playerName =
        candidates
          .map(
            (x) =>
              x.player_name ?? x.playerName ?? x.display_name ?? x.displayName ?? x.name ?? x.nickname
          )
          .find((x) => typeof x === 'string' && x.trim())
          ?.trim() || '';
      report(2, playerName ? 'Player: ' + playerName : 'Profile loaded (name missing).');
    } catch (err) {
      exportErrors.push({ event_id: 'profile', index: 0, error: 'Profile: ' + safeError(err) });
      report(2, 'Profile lookup failed; continuing.');
    }

    const events = [];
    let total = Infinity;
    let offset = 0;
    while (offset < total) {
      const r = await get('/api/user/my/event?past_event_display_flg=1&limit=20&offset=' + offset);
      const series = Array.isArray(r)
        ? r
        : r.event_series || r.events || r.list || r.data || r.event_list || r.items || [];
      if (!Array.isArray(series)) throw Error('Unexpected event list; keys: ' + Object.keys(r || {}).join(', '));
      total = Number(r.total ?? r.total_count ?? r.count ?? offset + series.length);
      for (const group of series) {
        const children =
          group.events == null ? [group] : Array.isArray(group.events) ? group.events : [group.events];
        for (const e of children) {
          if (e?.id) {
            events.push({
              ...e,
              series_title: e.event_series_title || group.title || e.series_title,
              organizer_name: e.organizer_name || group.organizer?.name || group.organizer_name,
            });
          }
        }
      }
      report(Math.min(4, 1 + offset / 100), `Retrieved ${events.length} event records`);
      offset += series.length;
      if (!series.length || offset > 8000) break;
    }

    if (!events.length) {
      throw Error(
        `Zero event records (auth ${auth ? 'ok' : 'missing'}). Open My Events, refresh, retry.`
      );
    }

    const tournaments = [];
    const matches = [];
    let processed = 0;
    let outsideStreak = 0;
    let seenExpected = 0;
    let skippedGames = 0;
    let stoppedEarly = false;

    report(5, `Scanning ${events.length} records for Weiss…`);

    for (const [i, e] of events.entries()) {
      const listDate = String(
        e.start_local_date || e.start_date || e.date || e.event?.start_local_date || e.event?.start_date || ''
      ).slice(0, 10);
      const id = e.id ?? e.event_id;

      if (!isWeissEvent(e)) {
        skippedGames++;
        processed++;
        report(
          5 + (90 * processed) / Math.max(events.length, 1),
          `Checked ${processed}/${events.length} · skipped non-Weiss`
        );
        continue;
      }

      if (!allTime && /^\d{4}-\d{2}-\d{2}$/.test(listDate)) {
        if (!listDate.startsWith(String(year))) {
          outsideStreak++;
          processed++;
          report(
            5 + (90 * processed) / Math.max(events.length, 1),
            `Checked ${processed}/${events.length} · outside ${year}`
          );
          if (seenExpected >= 3 && outsideStreak >= 12) {
            stoppedEarly = true;
            break;
          }
          continue;
        }
        outsideStreak = 0;
        seenExpected++;
      }

      if (!id) {
        processed++;
        continue;
      }

      try {
        const h = await get('/api/user/event/' + id + '/history');
        const rounds = Array.isArray(h.rounds) ? h.rounds : [];
        const ev = h.event || {};
        const user = h.user || {};
        const date = String(ev.start_local_date || ev.start_date || ev.date || listDate).slice(0, 10);

        if (!allTime && !date.startsWith(String(year))) {
          outsideStreak++;
          processed++;
          if (seenExpected >= 3 && outsideStreak >= 12) {
            stoppedEarly = true;
            break;
          }
          continue;
        }
        outsideStreak = 0;
        seenExpected++;

        const product = classifyProduct(titleBlob({ ...e, ...ev }));
        const t = {
          event_id: id,
          date,
          tournament_name: ev.series_title || e.series_title || e.name || '',
          organizer: ev.organizer_name || e.organizer_name || '',
          rank: user.rank ?? null,
          match_point: user.match_point ?? null,
          history_status: rounds.length ? 'completed' : 'empty',
          product_line: product.rose ? 'rose' : product.blau ? 'blau' : 'ws',
        };
        tournaments.push(t);

        for (const round of rounds) {
          const opponents = Array.isArray(round.opponent_users)
            ? round.opponent_users
            : [round.opponent_users].filter(Boolean);
          matches.push({
            event_id: id,
            date,
            tournament_name: t.tournament_name,
            round: round.round_no,
            opponent_name: opponents.map((o) => o.player_name).join(' & '),
            wins: round.win_count || 0,
            losses: round.lose_count || 0,
            draws: round.draw_count || 0,
            result:
              round.win_count > 0
                ? 'win'
                : round.lose_count > 0
                  ? 'loss'
                  : round.draw_count > 0
                    ? 'draw'
                    : 'unknown',
          });
        }
      } catch (err) {
        const issue = { event_id: id, index: i + 1, date: listDate, error: safeError(err) };
        exportErrors.push(issue);
      }

      processed++;
      report(
        5 + (90 * processed) / Math.max(events.length, 1),
        `Checked ${processed}/${events.length} · ${tournaments.length} Weiss events · ${exportErrors.length} errors`
      );
    }

    if (!tournaments.length) {
      throw Error(
        `No Weiss tournaments found in ${events.length} records. Check product filters and login region.`
      );
    }

    const data = {
      game: 'weiss',
      player_name: playerName,
      stoppedEarly,
      skippedGames,
      year: allTime ? 'all' : year,
      productFilter: { ...productFilter },
      tournaments,
      matches,
      errors: exportErrors.slice(),
    };
    wrappedData = data;

    report(
      100,
      (stoppedEarly ? 'Stopped after consecutive out-of-year events. ' : '') +
        (allTime ? 'All-time export complete.' : 'Export complete.'),
      'done'
    );
    if (!allTime) await browser.tabs.create({ url: browser.runtime.getURL('wrapped.html') });
  } catch (err) {
    report(exportProgress.percent, 'Export error: ' + err.message, 'error');
  } finally {
    busy = false;
  }
}

browser.runtime.onMessage.addListener((m) => {
  if (m.type === 'OPEN_WRAPPED') return browser.tabs.create({ url: browser.runtime.getURL('wrapped.html') });
  if (m.type === 'EXPORT') {
    if (busy) return Promise.resolve({ started: false, reason: 'An export is already running' });
    void exportHistory(m.year, m.filter);
    return Promise.resolve({ started: true });
  }
  if (m.type === 'GET_EXPORT_PROGRESS') return Promise.resolve(exportProgress);
  if (m.type === 'AUTH_STATUS')
    return Promise.resolve({ captured: !!auth, header: auth?.name || null, apiHost });
  if (m.type === 'DOWNLOAD_ERROR_LOG') {
    download('weiss-export-errors.json', JSON.stringify(exportErrors, null, 2), 'application/json');
    return Promise.resolve({ ok: true, count: exportErrors.length });
  }
  if (m.type === 'DOWNLOAD_EXPORT') {
    if (!wrappedData) return Promise.resolve({ ok: false, error: 'No completed export available' });
    const year = wrappedData.year === 'all' ? 'all-time' : wrappedData.year;
    download('weiss-' + year + '-history.json', JSON.stringify(wrappedData, null, 2), 'application/json');
    download('weiss-' + year + '-tournaments.csv', csv(wrappedData.tournaments), 'text/csv');
    download('weiss-' + year + '-matches.csv', csv(wrappedData.matches), 'text/csv');
    return Promise.resolve({ ok: true });
  }
  if (m.type === 'WRAPPED_READY') return Promise.resolve({ data: wrappedData });
});
