'use strict';
// Weiß Schwarz Wrapped viewer (fan-made)
// Compatible JSON: { player_name?, year?, tournaments[], matches[] }
const WRAPPED_VERSION = 'ws-0.1.0';
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + '%' : '0%');
const stat = (v, label) =>
  `<div class="card"><div class="number">${esc(v)}</div><div class="label">${esc(label)}</div></div>`;
const frame = (tag, title, body) =>
  `<div class="eyebrow">${esc(tag)}</div><h1 class="headline">${title}</h1>${body}`;

let auditRows = [];
let slides = [];
let index = 0;
let summary = null;
let currentData = null;
let exportScope = 'all';
let cupOnly = false;
let venueCupOnly = false;
let streakCupOnly = false;
let monthCupOnly = false;
let monthYear = 'all';

const applyTheme = (mode) => {
  const light = mode === 'light';
  document.body.classList.toggle('light-mode', light);
  const b = $('themeToggle');
  if (b) {
    b.textContent = light ? 'Dark mode' : 'Light mode';
    b.setAttribute('aria-pressed', String(light));
  }
};
let preferredTheme = 'dark';
try {
  preferredTheme = localStorage.getItem('ws-wrapped-theme') === 'light' ? 'light' : 'dark';
} catch (_) {}
if ($('themeToggle')) {
  applyTheme(preferredTheme);
  $('themeToggle').addEventListener('click', () => {
    const next = document.body.classList.contains('light-mode') ? 'dark' : 'light';
    applyTheme(next);
    try {
      localStorage.setItem('ws-wrapped-theme', next);
    } catch (_) {}
  });
}

function eventType(name) {
  const t = String(name || '');
  if (/cx\s*challenge|ｃｘチャレンジ/i.test(t)) return 'cx';
  if (/theme\s*cup/i.test(t)) return 'theme';
  if (/wgp|world\s*grand\s*prix|bcf|bushiroad\s*card\s*fight|ワールドグランプリ/i.test(t)) return 'major';
  if (/title\s*cup|タイトルカップ/i.test(t)) return 'title';
  if (/shop\s*tournament|ショップ大会|monthly|月度/i.test(t)) return 'shop';
  if (/open\s*tournament|オープン大会|weekly|locals?/i.test(t)) return 'local';
  return 'other';
}

function isCompetitiveCup(t) {
  const k = eventType(t.tournament_name);
  return k === 'cx' || k === 'theme' || k === 'major' || k === 'title' || k === 'shop';
}

function isWinner(t) {
  return Number(t.rank) === 1;
}

function isTop8(t) {
  const r = Number(t.rank);
  return r >= 1 && r <= 8;
}

function packLabel(date, line) {
  const d = String(date || '').slice(0, 7);
  const prefix = line === 'rose' ? 'WSR Shop PR Pack' : line === 'blau' ? 'Blau PR Pack' : 'WS Shop PR Pack';
  return d ? `${prefix} ${d}` : `${prefix} (date unknown)`;
}

function estimatePrizes(ts, matchByEvent) {
  auditRows = [];
  const rewards = new Map();
  const add = (name, kind, source, opts = {}) => {
    if (!name) return;
    const key = `${kind}:${name}:${opts.category || ''}`;
    if (!rewards.has(key))
      rewards.set(key, {
        name,
        kind,
        count: 0,
        source,
        estimated: true,
        category: opts.category || kind,
      });
    rewards.get(key).count++;
    auditRows.push({
      event: source,
      prize: name,
      category: opts.category || kind,
      estimated: true,
      kind,
    });
  };

  for (const t of ts) {
    const title = String(t.tournament_name || '');
    const date = String(t.date || '');
    const played = (matchByEvent.get(String(t.event_id)) || []).length > 0;
    const line = t.product_line || 'ws';
    const kind = eventType(title);

    if (!played) continue;

    if (kind === 'shop' || kind === 'local') {
      // Official shop structure: participation pack; winner +2. Skip pure EN weekly if no shop markers.
      if (kind === 'local' && !/shop|ショップ|monthly|月度|\[ws\]/i.test(title)) continue;
      add(packLabel(date, line), 'pack', title, { category: 'participation' });
      if (isWinner(t)) {
        add(packLabel(date, line), 'pack', title, { category: 'winner' });
        add(packLabel(date, line), 'pack', title, { category: 'winner' });
      }
      continue;
    }

    if (kind === 'cx') {
      add(packLabel(date, line), 'pack', title, { category: 'participation' });
      if (isWinner(t))
        add(`CX Challenge winner PR (${title.slice(0, 48)})`, 'card', title, { category: 'winner' });
      continue;
    }

    if (kind === 'theme') {
      add('Theme Cup participation PR', 'card', title, { category: 'participation' });
      if (isWinner(t)) add('Theme Cup champion PR', 'card', title, { category: 'winner' });
      continue;
    }

    if (kind === 'title' || kind === 'major') {
      add(`${kind === 'major' ? 'Major event' : 'Title Cup'} participation promo`, 'card', title, {
        category: 'participation',
      });
      if (isTop8(t))
        add(`${kind === 'major' ? 'Major' : 'Title Cup'} top-cut promo (est.)`, 'card', title, {
          category: 'top8',
        });
      if (isWinner(t)) {
        add(`${kind === 'major' ? 'Major' : 'Title Cup'} winner prize (est.)`, 'card', title, {
          category: 'winner',
        });
        add(`${kind === 'major' ? 'Major' : 'Title Cup'} playmat (est.)`, 'mat', title, {
          category: 'winner',
        });
      }
    }
  }

  return [...rewards.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function show() {
  if (!slides.length) return;
  index = (index + slides.length) % slides.length;
  $('slide').innerHTML = slides[index];
  $('slide').style.animation = 'none';
  void $('slide').offsetWidth;
  $('slide').style.animation = 'rise .45s ease both';
  if ($('counter')) $('counter').textContent = `${index + 1} / ${slides.length}`;
  if ($('dots'))
    $('dots').innerHTML = slides.map((_, i) => `<i class="${i === index ? 'on' : ''}"></i>`).join('');
}

function build(data) {
  currentData = data;
  if (!Array.isArray(data.tournaments) || !Array.isArray(data.matches))
    throw Error('JSON must contain tournaments and matches arrays');

  const incomplete = data.tournaments.filter((t) => t.history_status !== 'completed');
  const unknown = data.matches.filter((m) => String(m.result || '').toLowerCase() === 'unknown');
  const noResult = data.tournaments.filter(
    (t) =>
      t.history_status === 'completed' &&
      !data.matches.some((m) => String(m.event_id) === String(t.event_id))
  );
  const owner = String(
    data.player_name || data.user?.player_name || data.user?.name || ''
  ).trim();
  const year = data.year || 2026;
  const allTime = String(year).toLowerCase() === 'all' || String(year).toLowerCase() === 'all-time';
  const ts = data.tournaments.filter((t) => t.history_status === 'completed');
  const ms = data.matches.map((m) =>
    String(m.result ?? '')
      .trim()
      .toLowerCase() === 'unknown'
      ? { ...m, result: 'loss', wins: 0, losses: 1, draws: 0, doubleLoss: true }
      : m
  );

  const wins = ms.filter((m) => m.result === 'win').length;
  const losses = ms.filter((m) => m.result === 'loss').length;
  const draws = ms.filter((m) => m.result === 'draw').length;

  const matchByEvent = new Map();
  for (const m of ms) {
    const key = String(m.event_id);
    if (!matchByEvent.has(key)) matchByEvent.set(key, []);
    matchByEvent.get(key).push(m);
  }

  const cups = ts.filter(isCompetitiveCup);
  const cupWins = cups.filter(isWinner).length;
  const cupTop8 = cups.filter(isTop8).length;

  const typeCounts = {};
  for (const t of ts) {
    const k = eventType(t.tournament_name);
    typeCounts[k] = (typeCounts[k] || 0) + 1;
  }

  const venues = new Map();
  for (const t of ts.filter((t) => !venueCupOnly || isCompetitiveCup(t))) {
    const name = t.organizer || 'Unknown venue';
    if (!venues.has(name))
      venues.set(name, { name, events: 0, w: 0, l: 0, d: 0, cupWins: 0, top8: 0, eventTops: 0 });
    const v = venues.get(name);
    v.events++;
    if (isWinner(t)) v.eventTops++;
    if (isCompetitiveCup(t) && isWinner(t)) v.cupWins++;
    if (isCompetitiveCup(t) && isTop8(t)) v.top8++;
    for (const m of matchByEvent.get(String(t.event_id)) || []) {
      if (m.result === 'win') v.w++;
      else if (m.result === 'loss') v.l++;
      else if (m.result === 'draw') v.d++;
    }
  }
  const venueList = [...venues.values()].sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));
  const ratio = (v) => v.w / (v.w + v.l + v.d || 1);
  const eligible = venueList.filter((v) => v.w + v.l + v.d >= 5);
  const strongest = [...eligible].sort(
    (a, b) => ratio(b) - ratio(a) || b.w + b.l + b.d - (a.w + a.l + a.d)
  )[0];
  const award = (label, v, value) =>
    `<div class="award"><small>${esc(label)}</small><strong>${esc(v?.name || 'Not enough data')}</strong><span>${esc(value || '')}</span></div>`;
  const venueRows = venueList
    .map(
      (v) =>
        `<div class="rank"><b>⌂</b><div><strong>${esc(v.name)}</strong><small>${v.events} events · ${v.w}W ${v.l}L ${v.d}D · ${pct(v.w, v.w + v.l + v.d)}</small></div></div>`
    )
    .join('');

  const cupEventIds = new Set(ts.filter(isCompetitiveCup).map((t) => String(t.event_id)));
  const rivalMatches = ms.filter((m) => !cupOnly || cupEventIds.has(String(m.event_id)));
  const rival = new Map();
  for (const m of rivalMatches) {
    const n = String(m.opponent_name || '').trim();
    if (!n) continue;
    if (!rival.has(n)) rival.set(n, { name: n, w: 0, l: 0, d: 0, unknown: 0 });
    const r = rival.get(n);
    if (m.doubleLoss) r.unknown++;
    else if (m.result === 'win') r.w++;
    else if (m.result === 'loss') r.l++;
    else if (m.result === 'draw') r.d++;
    else r.unknown++;
  }
  const opponents = [...rival.values()].sort(
    (a, b) => b.w + b.l + b.d + b.unknown - (a.w + a.l + a.d + a.unknown) || a.name.localeCompare(b.name)
  );
  const recurring = opponents.filter((r) => r.w + r.l + r.d >= 3);
  const fav = [...recurring].sort(
    (a, b) => b.w / (b.w + b.l + b.d) - a.w / (a.w + a.l + a.d)
  )[0];
  const nem = [...recurring].sort(
    (a, b) => b.l / (b.w + b.l + b.d) - a.l / (a.w + a.l + a.d)
  )[0];

  const availableMonthYears = [
    ...new Set(ms.map((m) => String(m.date || '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y))),
  ].sort();
  if (!allTime) monthYear = 'all';
  if (monthYear !== 'all' && !availableMonthYears.includes(monthYear)) monthYear = 'all';
  const monthMatches = (monthCupOnly ? ms.filter((m) => cupEventIds.has(String(m.event_id))) : ms).filter(
    (m) => !allTime || monthYear === 'all' || String(m.date || '').startsWith(monthYear)
  );
  const months = Array(12).fill(0);
  for (const m of monthMatches) {
    const mo = Number(String(m.date || '').slice(5, 7));
    if (mo >= 1 && mo <= 12) months[mo - 1]++;
  }
  const busiest = months.indexOf(Math.max(...months));
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthMax = Math.max(1, ...months);
  const monthChart = `<div class="month-chart">${months
    .map(
      (n, i) =>
        `<div class="month-column"><strong>${n}</strong><div class="month-track"><div class="month-bar ${i === busiest ? 'peak' : ''}" style="height:${Math.max(0, (n / monthMax) * 100)}%"></div></div><span>${monthNames[i]}</span></div>`
    )
    .join('')}</div>`;

  const streak = (() => {
    let run = 0,
      best = 0;
    for (const m of [...(streakCupOnly ? ms.filter((x) => cupEventIds.has(String(x.event_id))) : ms)].sort(
      (a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.round) - Number(b.round)
    )) {
      run = m.result === 'win' ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  })();

  const allRewards = estimatePrizes(ts, matchByEvent);
  const packs = allRewards.filter((r) => r.kind === 'pack');
  const cards = allRewards.filter((r) => r.kind === 'card');
  const mats = allRewards.filter((r) => r.kind === 'mat');
  const prizeRows = (arr) =>
    arr
      .map(
        (r) =>
          `<div class="prize-item"><span>✦</span><div><strong>${esc(r.name)}</strong><small>${r.count} estimated · ${esc(r.category)}</small></div></div>`
      )
      .join('');

  const opponentRow = (r, i) =>
    `<div class="rank"><b>${i + 1}</b><div><strong>${esc(r.name)}</strong><small>${r.w}W ${r.l}L ${r.d}D · ${pct(r.w, r.w + r.l + r.d)}</small></div></div>`;

  slides = [
    frame(
      allTime ? 'Your all-time Weiß Schwarz' : 'Your year in Weiß Schwarz',
      allTime ? `<span class="accent">All-Time</span><br>Wrapped.` : `<span class="accent">${esc(year)}</span><br>Wrapped.`,
      `<p class="subtitle">${owner ? 'Hello, ' + esc(owner) + '! ' : ''}Every round, every rival. ✦</p>
      <p class="prize-note">Fan-made tool. Bushi Navi data may be incomplete. Prize estimates are eligibility guesses, not verified possessions.</p>`
    ),
    frame(
      'The grind',
      `<span class="accent">${ts.length}</span> tournaments.`,
      `<div class="cards">${stat(ms.length, 'Rounds played')}${stat(venues.size, 'Venues')}${stat(cups.length, 'Cup / series events')}</div>
      <div class="cards">${stat(typeCounts.shop || 0, 'Shop')}${stat(typeCounts.cx || 0, 'CX')}${stat(typeCounts.theme || 0, 'Theme')}${stat((typeCounts.major || 0) + (typeCounts.title || 0), 'Major / Title')}</div>`
    ),
    frame(
      'Data quality',
      `What did we <span class="accent">find?</span>`,
      `<div class="cards">${stat(data.tournaments.length, 'Imported events')}${stat(incomplete.length, 'Incomplete')}${stat(noResult.length, 'No matches')}${stat(unknown.length, 'Unknown → losses')}</div>
      <button type="button" class="rivals-toggle" id="auditDownload">Download tournament audit CSV ↓</button>`
    ),
    frame(
      'The scorecard',
      `<span class="accent">${pct(wins, wins + losses + draws)}</span><br>win rate.`,
      `<div class="cards">${stat(wins, 'Wins')}${stat(losses, 'Losses')}${stat(draws, 'Draws')}</div>`
    ),
    frame(
      'Consistency',
      `<span class="accent">${streak}</span> wins<br>in a row.`,
      `<p class="subtitle">Longest recorded winning streak.</p>
      <button type="button" id="streakCupToggle" class="rivals-toggle">${streakCupOnly ? 'Cup matches only' : 'All matches · Filter cups'}</button>`
    ),
    frame(
      'Busiest month',
      `<span class="accent">${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][busiest]}</span>`,
      `<p class="subtitle">${months[busiest]} rounds.</p>
      <button type="button" class="rivals-toggle" id="monthCupToggle">${monthCupOnly ? 'Cup matches only' : 'All matches · Filter cups'}</button>
      ${allTime ? `<label style="display:inline-flex;gap:8px;margin:8px">Year <select id="monthYearSelect" class="rivals-toggle"><option value="all">All years</option>${availableMonthYears.map((y) => `<option value="${y}" ${monthYear === y ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
      ${monthChart}`
    ),
    frame(
      'Home turf',
      `Where you <span class="accent">played.</span>`,
      `<div class="scroll"><button type="button" id="venueCupToggle" class="rivals-toggle">${venueCupOnly ? 'Cup only' : 'All · Filter cups'}</button>${venueRows}</div>
      <div class="awards">${award('Stronghold', strongest, strongest ? pct(strongest.w, strongest.w + strongest.l + strongest.d) + ' win · min 5 matches' : 'Min 5 matches')}</div>`
    ),
    frame(
      'Familiar faces',
      `Your <span class="accent">rivals.</span>`,
      `<button type="button" class="rivals-toggle" id="cupOnlyToggle">${cupOnly ? '✓ Cup matches only' : 'All matches · Filter cups'}</button>
      <div class="scroll">${opponents.slice(0, 5).map(opponentRow).join('')}</div>
      <div class="awards">${award('Best win rate', fav, fav ? `${fav.w}W–${fav.l}L · ${pct(fav.w, fav.w + fav.l + fav.d)}` : 'Min 3 matches')}${award('Toughest', nem, nem ? `${nem.w}W–${nem.l}L · ${pct(nem.l, nem.w + nem.l + nem.d)} losses` : 'Min 3 matches')}</div>
      <button type="button" class="rivals-toggle" id="rivalsToggle">Show all opponents (${opponents.length}) ↓</button>
      <div id="allRivals" class="scroll rivals-all" hidden><h2>All opponents</h2>${opponents.map(opponentRow).join('') || '<p>None</p>'}</div>`
    ),
    frame(
      'The prize chase',
      `<span class="accent">${cupWins}</span> series wins.<br><span class="accent">${cupTop8}</span> Top 8s.`,
      `<div class="cards">${stat(cups.length, 'Series entries')}${stat(cupWins, 'Wins')}${stat(cupTop8, 'Top 8')}</div>
      <p class="subtitle">Shop · CX · Theme · Title · Major (estimated).</p>
      <div class="cards">${stat(packs.reduce((n, r) => n + r.count, 0), 'Est. PR packs')}${stat(cards.reduce((n, r) => n + r.count, 0), 'Est. PR cards')}${stat(mats.reduce((n, r) => n + r.count, 0), 'Est. playmats')}</div>`
    ),
    frame(
      'Prize vault',
      `Estimated <span class="accent">rewards.</span>`,
      `<div class="scroll">
        ${packs.length ? `<div class="prize-group"><h2>Promo packs ✦ ${packs.reduce((n, r) => n + r.count, 0)}</h2>${prizeRows(packs)}</div>` : ''}
        ${cards.length ? `<div class="prize-group"><h2>Cards ✦ ${cards.reduce((n, r) => n + r.count, 0)}</h2>${prizeRows(cards)}</div>` : ''}
        ${mats.length ? `<div class="prize-group"><h2>Playmats ✦ ${mats.reduce((n, r) => n + r.count, 0)}</h2>${prizeRows(mats)}</div>` : ''}
        ${!allRewards.length ? '<p>No estimated rewards for these events.</p>' : ''}
      </div>
      <button type="button" class="rivals-toggle" id="prizeExplain">How was this calculated?</button>
      <div id="prizeAudit" hidden class="scroll" style="max-height:320px"><p>Estimates from titles, dates, and placements. Random awards excluded.</p>${auditRows.map((r) => `<div class="rank"><strong>${esc(r.prize)}</strong><small>${esc(r.event)} · ${esc(r.category)}</small></div>`).join('')}</div>
      <p class="prize-note">Text-only v1. Not verified possessions.</p>`
    ),
    frame(
      allTime ? 'Your history' : 'Your year',
      allTime ? `<span class="accent">All time</span> is<br>your era.` : `<span class="accent">${esc(year)}</span> was<br>your era.`,
      `<div class="cards">${stat(ms.length, 'Rounds')}${stat(wins, 'Wins')}${stat(pct(wins, wins + losses + draws), 'Win rate')}${stat(cupWins, 'Series wins')}</div>
      <p class="subtitle">WS Wrapped · based on CraftWork’s Bushi Wrapped pattern ✦</p>`
    ),
  ];

  summary = {
    year,
    tournaments: ts.length,
    rounds: ms.length,
    wins,
    losses,
    draws,
    winRate: pct(wins, wins + losses + draws),
    cupWins,
    cupTop8,
    packs: packs.reduce((n, r) => n + r.count, 0),
  };
  index = 0;
  show();
}

if ($('slide')) {
  $('slide').addEventListener('change', (e) => {
    if (e.target.id === 'monthYearSelect') {
      monthYear = e.target.value;
      const old = index;
      build(currentData);
      index = old;
      show();
    }
  });
  $('slide').addEventListener('click', (e) => {
    if (e.target.closest('#auditDownload')) {
      if (!currentData) return;
      const rows = [['Event', 'Date', 'Venue', 'Rank', 'Prizes']];
      for (const t of currentData.tournaments) {
        const prizes = auditRows.filter((r) => r.event === t.tournament_name);
        rows.push([
          t.tournament_name || '',
          t.date || '',
          t.organizer || '',
          t.rank ?? '',
          prizes.map((r) => r.prize).join('; '),
        ]);
      }
      const csv = rows.map((row) => row.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'weiss-wrapped-tournament-audit.csv';
      a.click();
      return;
    }
    if (e.target.closest('#prizeExplain')) {
      const p = $('prizeAudit');
      if (p) p.hidden = !p.hidden;
      return;
    }
    const toggles = [
      ['#monthCupToggle', () => (monthCupOnly = !monthCupOnly)],
      ['#venueCupToggle', () => (venueCupOnly = !venueCupOnly)],
      ['#streakCupToggle', () => (streakCupOnly = !streakCupOnly)],
      ['#cupOnlyToggle', () => (cupOnly = !cupOnly)],
    ];
    for (const [sel, fn] of toggles) {
      if (e.target.closest(sel)) {
        fn();
        const old = index;
        build(currentData);
        index = old;
        show();
        return;
      }
    }
    const button = e.target.closest('#rivalsToggle');
    if (!button) return;
    const list = $('allRivals');
    if (!list) return;
    const opening = list.hidden;
    list.hidden = !opening;
    button.textContent = opening
      ? 'Hide all opponents ↑'
      : `Show all opponents (${list.querySelectorAll('.rank').length}) ↓`;
  });
}

if ($('prev')) $('prev').onclick = () => {
  index--;
  show();
};
if ($('next')) $('next').onclick = () => {
  index++;
  show();
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' && $('next')) $('next').click();
  if (e.key === 'ArrowLeft' && $('prev')) $('prev').click();
});

if ($('load') && $('file')) {
  $('load').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (f) build(JSON.parse(await f.text()));
    } catch (err) {
      if ($('slide')) $('slide').textContent = 'Could not load JSON: ' + err.message;
    }
  };
}

if (typeof browser !== 'undefined' && browser.runtime) {
  browser.runtime
    .sendMessage({ type: 'WRAPPED_READY' })
    .then((r) => {
      if (r?.data) build(r.data);
    })
    .catch(() => {});
}
