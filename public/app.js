'use strict';
/* global Logic */
const L = window.Logic;
const app = document.getElementById('app');
const store = {
  get(k) { try { return localStorage.getItem('issc.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('issc.' + k, v); } catch { /* ignore */ } },
};
const S = {
  st: null, dv: 0, lv: 0, skew: 0, pending: false,
  menu: null, demo: false, cat: 'all', day: {},
  schoolId: store.get('schoolId') || 'SC1', venueId: store.get('venueId') || 'V1',
  parentPhone: null, photos: {}, modal: null, vf: null, tamper: {}, applied: null,
  lastEventId: null, newEvents: new Set(), pulse: null, q: {},
  cost: { schools: 8, perSchool: 240, verify: 3, msgs: 6, msgRate: 0.12, base: 32000, varHost: 0.8 },
};

// ---------- utils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n) => String(n).padStart(2, '0');
const dObj = (iso) => new Date(iso.slice(0, 10) + 'T00:00:00');
const fmtDate = (iso) => { if (!iso) return '—'; const d = dObj(iso); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const fmtLong = (iso) => { const d = dObj(iso); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtTs = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MON[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const nowMs = () => Date.now() + S.skew;
const todayIso = () => { const d = new Date(nowMs()); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtScore = (v) => (v == null ? '' : v === 0.5 ? '½' : v % 1 ? Math.floor(v) + '½' : String(v));
const badge = (text, kind = '') => `<span class="badge ${kind}">${esc(text)}</span>`;
const isTyping = () => { const a = document.activeElement; return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox'; };
const parts = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);

// ---------- visual atoms ----------
function crest(st, teamOrSchool, size = 24) {
  const school = teamOrSchool && teamOrSchool.schoolId ? L.schoolOf(st, teamOrSchool.schoolId) : teamOrSchool;
  if (!school) return `<svg class="crest" width="${size}" height="${Math.round(size * 1.15)}" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 L37 7 V21 C37 32 30 39.5 20 44 C10 39.5 3 32 3 21 V7 Z" fill="none" stroke="#c4c4cc" stroke-width="2" stroke-dasharray="4 3"/></svg>`;
  const [c1, c2] = school.colors || ['#7f1d1d', '#fecaca'];
  const text = size >= 34 ? `<text x="20" y="17" text-anchor="middle" font-size="9" font-weight="800" fill="${c2}" font-family="Barlow, sans-serif">${esc(school.code || '')}</text>` : '';
  return `<svg class="crest" width="${size}" height="${Math.round(size * 1.15)}" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 L37 7 V21 C37 32 30 39.5 20 44 C10 39.5 3 32 3 21 V7 Z" fill="${c1}"/><path d="M3 26 L20 19 L37 26 V31 L20 24 L3 31 Z" fill="${c2}"/>${text}<path d="M20 2 L37 7 V21 C37 32 30 39.5 20 44 C10 39.5 3 32 3 21 V7 Z" fill="none" stroke="#0000001f" stroke-width="1.5"/></svg>`;
}
const LOGO = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M24 9l3.9 9.4 10.1.8-7.7 6.6 2.4 9.9L24 30.4l-8.7 5.3 2.4-9.9-7.7-6.6 10.1-.8z" fill="currentColor"/></svg>`;
const CHEV = `<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const CHEV_R = `<svg class="chev-r" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;

// ---------- search ----------
// Each list keeps its own query in S.q[key]; every word typed must appear somewhere in the row.
const qOf = (key) => (S.q[key] || '').trim();
const hit = (q, ...fields) => !q || q.toLowerCase().split(/\s+/).every((w) => fields.some((f) => String(f ?? '').toLowerCase().includes(w)));
function searchBox(key, placeholder, cls = '') {
  const v = S.q[key] || '';
  return `<div class="srch ${cls}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 13l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <input type="search" data-search="${esc(key)}" value="${esc(v)}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false">${v ? `<button type="button" class="srch-x" data-action="q-clear" data-key="${esc(key)}" aria-label="Clear search">×</button>` : ''}</div>`;
}
const noHits = (q) => `<div class="empty">Nothing matches “${esc(q)}”.</div>`;

function teamLabel(st, teamId) {
  const t = L.teamOf(st, teamId);
  if (!t) return 'TBD';
  const sc = L.schoolOf(st, t.schoolId);
  const sp = L.sportOf(st, t.sportId);
  if (sp.squadMax <= 2) {
    const names = t.playerIds.map((p) => L.studentOf(st, p)).filter((s) => s && s.name && !s.late)
      .map((s) => { const w = s.name.split(' '); return `${w[0]} ${w[w.length - 1][0]}.`; });
    if (names.length) return names.join(' / ');
  }
  return sc.short;
}
function liveLabel(st, m) {
  const sport = L.sportOf(st, L.compById(st, m.compId).sportId);
  const el = (nowMs() - (m.startedAt || nowMs())) / 60000;
  const n = (m.homeScore || 0) + (m.awayScore || 0);
  switch (sport.scoring) {
    case 'goals': return el < 30 ? `${Math.max(1, Math.floor(el) + 1)}'` : el < 35 ? 'HT' : `${Math.min(60, Math.floor(el - 5) + 1)}'`;
    case 'points': return `Q${Math.min(4, Math.floor(el / 12.5) + 1)}`;
    case 'sets3': return `Set ${n + 1}`;
    case 'games5': return `Game ${n + 1}`;
    case 'runs': return el < sport.durationMin / 2 ? '1st inns' : '2nd inns';
    case 'tkd': return `R${Math.min(3, Math.floor(el / 5) + 1)}`;
    default: return 'In play';
  }
}
function stageLabel(m) {
  if (m.stage === 'group') return `Group ${m.group} · Matchday ${m.round}`;
  return m.roundName;
}

// ---------- api & sync ----------
// With `node server.js` the API is served over HTTP. On a static host (GitHub Pages) there is no server,
// so the same back end (engine.js) runs in this tab and requests are answered in-process.
let engine = null;
async function api(method, url, body) {
  if (engine) {
    const r = engine.request(method, url, body ? JSON.parse(JSON.stringify(body)) : {});
    const data = JSON.parse(JSON.stringify(r.data || {})); // copy, exactly as if it came over the wire
    if (r.status >= 400) throw new Error(data.error || 'Request failed');
    return data;
  }
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
// Signed photo links: a real URL with a server, a data: URL generated in-tab without one.
const photoCache = new Map();
function photoSrc(url) {
  if (!engine) return url;
  if (!photoCache.has(url)) {
    const r = engine.request('GET', url);
    photoCache.set(url, r.raw ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(r.raw) : '');
  }
  return photoCache.get(url);
}
async function rawGet(url) {
  if (engine) { const r = engine.request('GET', url); return { status: r.status, error: r.data && r.data.error }; }
  const res = await fetch(url);
  return { status: res.status, error: (await res.json().catch(() => ({}))).error };
}
function toast(msg, kind) {
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 6000 : 3500);
}
async function act(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg, 'ok');
    await sync(true);
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}
async function sync(force) {
  let d;
  try { d = await api('GET', `/api/sync?dv=${force ? -1 : S.dv}&lv=${S.lv}`); } catch { return; }
  S.skew = d.now - Date.now();
  let changed = false;
  if (d.state) { S.st = d.state; changed = true; }
  else if (d.matches && S.st) { S.st.matches = d.matches; S.st.events = d.events; changed = true; }
  S.dv = d.dv; S.lv = d.lv;
  if (!changed) return;
  trackEvents();
  checkModal();
  if (force || (!isTyping() && !menuHovered())) render(); else S.pending = true;
}
// Don't redraw a dropdown out from under the pointer; flush once it leaves.
const menuHovered = () => !!document.querySelector('.sw:hover, .demo:hover');
setInterval(() => { if (S.pending && !isTyping() && !menuHovered()) { S.pending = false; render(); } }, 500);
function trackEvents() {
  const evs = S.st.events;
  if (!evs.length) return;
  if (S.lastEventId && evs[0].id !== S.lastEventId) {
    const idx = evs.findIndex((e) => e.id === S.lastEventId);
    const fresh = evs.slice(0, idx < 0 ? 5 : idx);
    fresh.forEach((e) => S.newEvents.add(e.id));
    const nodes = new Set();
    for (const e of fresh) (PULSE[e.source] || []).forEach((n) => nodes.add(n));
    S.pulse = { nodes, until: Date.now() + 2500 };
    setTimeout(() => { if (S.pulse && Date.now() >= S.pulse.until) { S.pulse = null; S.newEvents.clear(); if (!isTyping()) render(); } }, 2600);
  }
  S.lastEventId = evs[0].id;
}

// ---------- routing & shell ----------
const PORTALS = ['org', 'school', 'parent', 'venue', 'infra'];
window.addEventListener('hashchange', () => { S.menu = null; onRoute(); render(); window.scrollTo(0, 0); });
async function onRoute() {
  const p = parts();
  if (p[0] === 'parent' && p[1] === 'verify' && p[2] && (!S.vf || S.vf.token !== p[2])) {
    S.vf = { token: p[2], step: 'loading' };
    try {
      const d = await api('GET', '/api/verify/' + p[2]);
      S.vf = Object.assign(S.vf, d, { step: { completed: 'done', failed: 'failed', processing: 'processing', superseded: 'superseded' }[d.session.status] || 'consent' });
      const stu = S.st && L.studentOf(S.st, d.session.studentId);
      if (stu) S.parentPhone = stu.parentPhone;
    } catch (e) { S.vf = { token: p[2], step: 'error', error: e.message }; }
    render();
  }
  if (p[0] === 'venue' && p[1] === 'match' && p[2]) loadPhotos(p[2]);
}
function render() {
  if (!S.st) return;
  const st = S.st;
  const p = parts();
  const keep = {};
  document.querySelectorAll('[data-keep]').forEach((el) => { keep[el.dataset.keep] = el.scrollLeft; });
  let html;
  try {
    if (!p.length) html = viewHome(st);
    else if (p[0] === 'register') html = viewRegister(st);
    else if (PORTALS.includes(p[0])) html = PORTAL_VIEWS[p[0]](st, p);
    else if (L.sportOf(st, p[0])) html = viewSport(st, p);
    else html = notFound();
  } catch (e) { console.error(e); html = `<div class="wrap"><div class="banner err">${esc(e.message)}</div></div>`; }
  app.innerHTML = html + demoSwitcher() + (S.modal ? modalHtml(st) : '');
  document.querySelectorAll('[data-keep]').forEach((el) => {
    if (keep[el.dataset.keep] != null) el.scrollLeft = keep[el.dataset.keep];
    else if (el.dataset.keep.startsWith('days')) { const on = el.querySelector('.on'); if (on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2; }
  });
  if (p[0] === 'venue') tickTimers();
}
const notFound = () => `${siteHeader(S.st, null)}<div class="wrap"><div class="empty">Page not found. <a href="#/">Go to the home page</a></div></div>`;

function demoSwitcher() {
  const items = [['#/', 'Public website'], ['#/register', 'School registration page'], ['#/org', 'Organiser portal'], ['#/school', 'School portal'], ['#/parent', 'Parent (WhatsApp + DigiLocker)'], ['#/venue', 'Venue staff'], ['#/infra', 'Infrastructure']];
  return `<div class="demo ${S.demo ? 'open' : ''}">
    <div class="demo-pop"><div class="demo-menu"><div class="demo-h">Demo — switch view</div>${items.map(([h, l]) => `<a href="${h}" data-action="demo-close">${l}</a>`).join('')}<div class="demo-note">All schools, students and phone numbers are fictional.</div></div></div>
    <button class="demo-btn" data-action="demo-toggle">Demo views ${CHEV}</button></div>`;
}

// ---------- public site ----------
const brandHtml = (st, sub) => `<a class="brand" href="#/">${LOGO}<span class="brand-t"><span class="bt-full">Inter-School Sports Championship</span><span class="bt-short">Inter-School<br>Championship</span><small>${esc(sub || 'Season ' + st.config.season.id)}</small></span></a>`;
function siteHeader(st, ctx, navHtml) {
  const sp = ctx && L.sportOf(st, ctx.sport);
  const tabs = [['matches', 'Matches'], ['standings', 'Standings'], ['bracket', 'Bracket'], ['schools', 'Schools']];
  return `<header class="hdr">
    <div class="hdr-in">${brandHtml(st)}${switcher(st, ctx)}</div>
    ${sp ? `<div class="subhdr"><nav class="hnav sub-in">${tabs.map(([k, l]) => `<a href="#/${ctx.sport}/${ctx.slug}/${k}" class="${ctx.tab === k || (ctx.tab === 'match' && k === 'matches') ? 'on' : ''}">${l}</a>`).join('')}</nav></div>` : navHtml ? `<div class="subhdr"><nav class="hnav sub-in">${navHtml}</nav></div>` : ''}
  </header>`;
}
// Sport switcher: opens on hover (mouse) or click/tap; hovering a sport reveals its Boys/Girls flyout.
function switcher(st, ctx) {
  const sp = ctx && L.sportOf(st, ctx.sport);
  const sel = (S.menu && S.menu.sport) || (ctx && ctx.sport) || st.config.sports[0].id;
  const tab = ctx && ctx.tab && ctx.tab !== 'match' ? ctx.tab : 'matches';
  return `<div class="sw ${S.menu ? 'open' : ''}">
    <button class="sw-btn" data-action="menu-toggle" aria-haspopup="true" aria-expanded="${!!S.menu}"><span class="sw-l">${sp ? `${esc(sp.name)}<small>${esc(ctx.gender)}</small>` : 'Sports'}</span>${CHEV}</button>
    <div class="menu"><div class="menu-box">
      <div class="menu-h">Sports</div>
      <ul class="menu-list">${st.config.sports.map((s) => `<li class="mi ${s.id === sel ? 'on' : ''}">
        <button class="mi-btn ${ctx && ctx.sport === s.id ? 'cur' : ''}" data-action="menu-sport" data-sport="${s.id}"><span>${esc(s.name)}</span>${CHEV_R}</button>
        <div class="sub"><div class="menu-h">${esc(s.name)}</div>${st.config.genders.map((g) => `<a class="sub-a ${ctx && ctx.sport === s.id && ctx.gender === g.id ? 'cur' : ''}" href="#/${s.id}/${g.id.toLowerCase()}/${tab}">${g.id}</a>`).join('')}</div>
      </li>`).join('')}</ul>
    </div></div>
  </div>`;
}
function siteFooter(st) {
  return `<footer class="ftr"><div class="wrap ftr-in">
    <div class="ftr-brand">${LOGO}<b>Inter-School Sports Championship</b></div>
    <div class="ftr-cols">
      <div><h4>Sports</h4>${st.config.sports.map((s) => `<a href="#/${s.id}/boys/matches">${esc(s.name)}</a>`).join('')}</div>
      <div><h4>Schools</h4><a href="#/register">Apply for next season</a><a href="#/school">School login</a></div>
      <div><h4>About</h4><a href="#/infra">Data protection</a><span>Ages verified through DigiLocker</span></div>
    </div>
  </div><div class="wrap ftr-legal">© ${esc(st.config.season.id.slice(0, 4))} Inter-School Sports Championship. Demo site with fictional data.</div></footer>`;
}
function catTabs(st, ctx) {
  return `<div class="segs">${[['all', 'All age groups'], ...st.config.categories.map((c) => [c.id, c.name])].map(([k, l]) => `<button class="seg ${S.cat === k ? 'on' : ''}" data-action="cat" data-cat="${k}">${l}</button>`).join('')}</div>`;
}
const catsShown = (st) => st.config.categories.filter((c) => S.cat === 'all' || S.cat === c.id);

function viewSport(st, p) {
  const sport = p[0];
  const gender = p[1] === 'girls' ? 'Girls' : 'Boys';
  if (p[1] !== 'girls' && p[1] !== 'boys') { location.replace(`#/${sport}/boys/matches`); return ''; }
  const tab = p[2] || 'matches';
  store.set('last', `${sport}/${p[1]}`);
  const ctx = { sport, gender, slug: p[1], tab };
  const comps = st.config.categories.map((c) => ({ cat: c, comp: L.compById(st, `${sport}-${c.id}-${p[1]}`) }));
  let body;
  if (tab === 'match' && p[3]) body = pageMatch(st, ctx, p[3]);
  else if (tab === 'standings') body = pageStandings(st, ctx, comps);
  else if (tab === 'bracket') body = pageBracket(st, ctx, comps);
  else if (tab === 'schools') body = pageSchools(st, ctx, comps);
  else body = pageMatches(st, ctx, comps);
  return siteHeader(st, ctx) + body + siteFooter(st);
}
function band(title, inner = '', cls = '') {
  return `<section class="band ${cls}"><div class="wrap"><h1>${title}</h1>${inner}</div></section>`;
}

// ---- home (landing page) ----
let compCache = { st: null, map: null };
const compMap = (st) => { if (compCache.st !== st) compCache = { st, map: new Map(L.competitions(st).map((c) => [c.id, c])) }; return compCache.map; };
const ctxOf = (st, m) => { const c = compMap(st).get(m.compId); return { sport: c.sportId, slug: c.gender.toLowerCase(), comp: c }; };
const compTitle = (st, comp) => `${L.sportOf(st, comp.sportId).name} · ${L.categoryOf(st, comp.categoryId).name} ${comp.gender}`;
function stripCard(st, m) {
  const { sport, slug, comp } = ctxOf(st, m);
  const live = m.status === 'live', done = m.status === 'completed';
  const w = L.winnerOf(m);
  const row = (id, sc) => `<div class="sc-r ${done && w && w !== id ? 'lose' : ''}">${crest(st, L.teamOf(st, id), 18)}<span>${id ? esc(teamLabel(st, id)) : 'TBD'}</span><b>${live || done ? fmtScore(sc) : ''}</b></div>`;
  const foot = live ? `<span class="sc-live"><span class="dot-live"></span>${esc(liveLabel(st, m))}</span>` : done ? 'FT' : m.time;
  return `<a class="sc ${live ? 'is-live' : ''}" href="#/${sport}/${slug}/match/${m.id}"><div class="sc-c">${esc(L.sportOf(st, comp.sportId).name)} · ${esc(comp.categoryId.toUpperCase())} ${esc(comp.gender)}</div>${row(m.home, m.homeScore)}${row(m.away, m.awayScore)}<div class="sc-f">${foot}</div></a>`;
}
// Consecutive matches from the same competition share one block header.
function blocksByComp(st, ms, dated) {
  const out = [];
  let cur = null;
  for (const m of ms) {
    const key = m.compId + (dated ? m.date : '');
    if (!cur || cur.key !== key) { cur = { key, m, list: [] }; out.push(cur); }
    cur.list.push(m);
  }
  return out.map(({ m, list }) => {
    const ctx = ctxOf(st, m);
    return `<div class="m-block"><div class="m-block-h"><a href="#/${ctx.sport}/${ctx.slug}/matches"><b>${esc(compTitle(st, ctx.comp))}</b></a><span>${dated ? fmtDate(m.date) + ' · ' : ''}${esc(stageLabel(m))}</span></div>${list.map((x) => matchRow(st, x, ctx)).join('')}</div>`;
  }).join('');
}
function viewHome(st) {
  const today = todayIso();
  const CM = compMap(st);
  const all = st.matches.filter((m) => !m.bye && CM.has(m.compId));
  const order = { live: 0, scheduled: 1, completed: 2 };
  const todays = all.filter((m) => m.date === today).sort((a, b) => order[a.status] - order[b.status] || a.time.localeCompare(b.time));
  const live = todays.filter((m) => m.status === 'live').sort((a, b) => a.compId.localeCompare(b.compId) || a.time.localeCompare(b.time));
  const startMs = (m) => new Date(`${m.date}T${m.time}:00`).getTime();
  const results = all.filter((m) => m.status === 'completed').sort((a, b) => startMs(b) - startMs(a)).slice(0, 8);
  const upcoming = all.filter((m) => m.status === 'scheduled' && m.home && m.away && startMs(m) > nowMs()).sort((a, b) => startMs(a) - startMs(b)).slice(0, 8);
  const champs = [...CM.values()].map((c) => ({ c, t: L.champion(st, c.id) })).filter((x) => x.t);
  const season = st.config.season;

  const strip = `<section class="hm-strip"><div class="wrap">
    <div class="hm-strip-h"><h2>Today<span>${fmtLong(today)}</span></h2>${live.length ? `<span class="live-pill"><span class="dot-live"></span>${live.length} live</span>` : ''}</div>
    <div class="sc-row" data-keep="home-strip">${todays.map((m) => stripCard(st, m)).join('') || '<div class="sc-empty">No matches today.</div>'}</div>
  </div></section>`;

  const sports = st.config.sports.map((s) => {
    const rows = st.config.genders.map((g) => {
      const comps = st.config.categories.map((c) => CM.get(`${s.id}-${c.id}-${g.id.toLowerCase()}`)).filter(Boolean);
      const sts = comps.map((c) => L.compStatus(st, c));
      const label = sts.every((x) => x === 'complete') ? 'Complete' : sts.includes('knockout') ? 'Knockouts' : sts.includes('group') ? (s.format === 'round_robin' ? 'League' : 'Groups') : 'Draw pending';
      const nLive = all.filter((m) => m.status === 'live' && comps.some((c) => c.id === m.compId)).length;
      return `<a class="sp-g" href="#/${s.id}/${g.id.toLowerCase()}/matches"><b>${g.id}</b><span>${nLive ? `<span class="live-tag">Live</span>` : esc(label)}</span>${CHEV_R}</a>`;
    }).join('');
    return `<div class="sp-card"><h3>${esc(s.name)}</h3>${rows}</div>`;
  }).join('');

  const champCards = champs.map(({ c, t }) => {
    const team = L.teamOf(st, t);
    const sp = L.sportOf(st, c.sportId);
    return `<a class="ch-card" href="#/${c.sportId}/${c.gender.toLowerCase()}/${sp.format === 'round_robin' ? 'standings' : 'bracket'}">${crest(st, team, 40)}<span><small>${esc(compTitle(st, c))}</small><b>${esc(teamLabel(st, t))}</b>${sp.squadMax <= 2 ? `<em>${esc(L.schoolOf(st, team.schoolId).name)}</em>` : ''}</span></a>`;
  }).join('');

  const nav = `<a href="#/" class="on">Home</a>${st.config.sports.map((s) => `<a href="#/${s.id}/boys/matches">${esc(s.name)}</a>`).join('')}`;
  return `${siteHeader(st, null, nav)}
  ${strip}
  <main class="wrap page home">
    ${live.length ? `<section class="hm-sec"><div class="hm-h"><h2>Live now</h2></div><div class="hm-live">${blocksByComp(st, live.slice(0, 12))}</div>${live.length > 12 ? `<p class="hm-more">${live.length - 12} more matches in play — see today's scores above.</p>` : ''}</section>` : ''}
    <div class="hm-two">
      <section class="hm-sec"><div class="hm-h"><h2>Latest results</h2></div>${blocksByComp(st, results, true) || '<div class="empty">No results yet.</div>'}</section>
      <section class="hm-sec"><div class="hm-h"><h2>Coming up</h2></div>${blocksByComp(st, upcoming, true) || '<div class="empty">No fixtures scheduled.</div>'}</section>
    </div>
    <section class="hm-sec"><div class="hm-h"><h2>Sports</h2></div><div class="sp-grid">${sports}</div></section>
    ${champs.length ? `<section class="hm-sec"><div class="hm-h"><h2>Champions ${esc(season.id)}</h2><span class="hm-sub">${champs.length} of ${CM.size} titles decided</span></div><div class="ch-grid">${champCards}</div></section>` : ''}
    <section class="hm-reg"><div><h2>Taking part next season?</h2><p>Entries for ${esc(season.id)} are closed. Schools can apply now for next season. The awards ceremony is on ${fmtLong(season.awardsDate)}.</p></div><a class="btn" href="#/register">Register your school</a></section>
  </main>${siteFooter(st)}`;
}

// ---- matches ----
function matchRow(st, m, ctx) {
  const done = m.status === 'completed';
  const live = m.status === 'live';
  const w = L.winnerOf(m);
  const side = (id, cls) => `<div class="m-team ${cls} ${done && w && w === id ? 'win' : ''} ${done && w && w !== id ? 'lose' : ''}">${cls === 'away' ? crest(st, L.teamOf(st, id), 26) : ''}<span class="m-name">${id ? esc(teamLabel(st, id)) : '<i>TBD</i>'}</span>${cls === 'home' ? crest(st, L.teamOf(st, id), 26) : ''}</div>`;
  const mid = live
    ? `<div class="m-mid live"><span class="m-score">${fmtScore(m.homeScore)}<i>-</i>${fmtScore(m.awayScore)}</span><span class="m-st"><span class="dot-live"></span>${esc(liveLabel(st, m))}</span></div>`
    : done ? `<div class="m-mid"><span class="m-score">${fmtScore(m.homeScore)}<i>-</i>${fmtScore(m.awayScore)}</span><span class="m-st">FT</span></div>`
      : `<div class="m-mid"><span class="m-time">${m.time}</span><span class="m-st">${m.home && m.away ? '' : 'TBD'}</span></div>`;
  return `<a class="m-row ${live ? 'is-live' : ''}" href="#/${ctx.sport}/${ctx.slug}/match/${m.id}">${side(m.home, 'home')}${mid}${side(m.away, 'away')}<span class="m-venue">${esc(L.venueOf(st, m.venueId).name)}</span></a>`;
}
function pageMatches(st, ctx, comps) {
  const shown = catsShown(st).map((c) => comps.find((x) => x.cat.id === c.id)).filter((x) => x.comp);
  const all = shown.flatMap(({ comp }) => L.compMatches(st, comp.id).filter((m) => !m.bye));
  const dates = [...new Set(all.map((m) => m.date))].sort();
  const key = `${ctx.sport}/${ctx.slug}/${S.cat}`;
  const today = todayIso();
  let day = S.day[key];
  if (!day || !dates.includes(day)) day = dates.includes(today) ? today : dates.find((d) => d > today) || dates[dates.length - 1];
  const strip = `<div class="days" data-keep="days-${key}">${dates.map((d) => {
    const dd = dObj(d);
    const hasLive = all.some((m) => m.date === d && m.status === 'live');
    return `<button class="day ${d === day ? 'on' : ''} ${d === today ? 'today' : ''}" data-action="day" data-key="${esc(key)}" data-day="${d}">
      <span class="dw">${d === today ? 'Today' : DAYS[dd.getDay()].slice(0, 3)}</span><span class="dn">${dd.getDate()}</span><span class="dm">${MON[dd.getMonth()]}</span>${hasLive ? '<span class="dl">Live</span>' : ''}</button>`;
  }).join('')}</div>`;
  const qKey = `m:${ctx.sport}/${ctx.slug}`;
  const q = qOf(qKey);
  const sideText = (id) => { const t = id && L.teamOf(st, id); if (!t) return ''; const sc = L.schoolOf(st, t.schoolId); return `${teamLabel(st, id)} ${sc.name} ${sc.short} ${sc.city}`; };
  const found = q ? all.filter((m) => hit(q, sideText(m.home), sideText(m.away), L.venueOf(st, m.venueId).name)) : null;
  const blocksFor = (ms, dated) => {
    const out = [];
    for (const { cat, comp } of shown) {
      const list0 = ms.filter((m) => m.compId === comp.id).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      const groups = {};
      list0.forEach((m) => { const k = (dated ? fmtDate(m.date) + ' · ' : '') + (m.stage === 'group' ? `Group stage · Matchday ${m.round}` : m.roundName); (groups[k] = groups[k] || []).push(m); });
      for (const [label, list] of Object.entries(groups)) {
        out.push(`<div class="m-block"><div class="m-block-h"><b>${esc(cat.name)}</b><span>${esc(label)}</span></div>${list.map((m) => matchRow(st, m, ctx)).join('')}</div>`);
      }
    }
    return out.join('');
  };
  const body = found && !found.length ? noHits(q)
    : found ? `<h2 class="day-h">${found.length} match${found.length === 1 ? '' : 'es'}<span class="day-sub">for “${esc(q)}”, all dates</span></h2>${blocksFor(found, true) || noHits(q)}`
    : `<h2 class="day-h">${fmtLong(day || today)}</h2>${blocksFor(all.filter((m) => m.date === day), false) || '<div class="empty">No matches on this day.</div>'}`;
  return `${band('Matches', catTabs(st, ctx) + strip, 'with-days')}
  <main class="wrap page">
    <div class="tools">${searchBox(qKey, 'Find a school, team or venue')}</div>
    ${body}
  </main>`;
}

// ---- standings ----
function standingsCard(st, comp, group, ctx, title) {
  const sport = L.sportOf(st, comp.sportId);
  const rows = L.standings(st, comp.id, group);
  const wl = L.tableByPct(sport);
  const fmtPct = (r) => (r.p ? (r.w / r.p).toFixed(3).replace(/^0/, '') : '—');
  const groups = L.compGroups(st, comp.id);
  const q = sport.format === 'round_robin' ? 1 : groups.length === 1 ? (rows.length >= 4 ? 4 : 2) : 2;
  const liveTeams = new Set(L.compMatches(st, comp.id).filter((m) => m.status === 'live').flatMap((m) => [m.home, m.away]));
  const koStarted = L.compMatches(st, comp.id).some((m) => m.stage === 'knockout');
  return `<div class="tbl-card"><div class="tbl-h">${esc(title)}</div><div class="tbl-scroll"><table class="stand">
    <thead><tr><th class="pos"></th><th class="club">School</th>${wl
      ? '<th>P</th><th>W</th><th>L</th><th class="xs-h">PF</th><th class="xs-h">PA</th><th>+/-</th><th class="pts">Pct</th>'
      : '<th>P</th><th>W</th><th>D</th><th>L</th><th class="xs-h">F</th><th class="xs-h">A</th><th>+/-</th><th class="pts">Pts</th>'}<th class="fcol xs-h">Form</th></tr></thead>
    <tbody>${rows.map((r, i) => {
      const t = L.teamOf(st, r.teamId);
      const zone = i < q ? (sport.format === 'round_robin' ? 'z-champ' : 'z-q') : (koStarted || r.p === rows.length - 1 ? 'z-out' : '');
      return `<tr class="${zone}"><td class="pos">${i + 1}</td><td class="club"><span class="club-in">${crest(st, t, 22)}<span>${esc(teamLabel(st, r.teamId))}</span>${liveTeams.has(r.teamId) ? '<span class="live-tag">Live</span>' : ''}</span></td>
        <td>${r.p}</td><td>${r.w}</td>${wl ? '' : `<td>${r.d}</td>`}<td>${r.l}</td><td class="xs-h">${fmtScore(r.f)}</td><td class="xs-h">${fmtScore(r.a)}</td><td>${r.f - r.a > 0 ? '+' : ''}${fmtScore(r.f - r.a)}</td>
        <td class="pts">${wl ? fmtPct(r) : fmtScore(r.pts)}</td>
        <td class="fcol xs-h"><span class="forms">${L.teamForm(st, comp.id, r.teamId, 5).map((f) => f ? `<span class="fm fm-${f}" title="${{ W: 'Won', D: 'Drawn', L: 'Lost' }[f]}">${f}</span>` : '<span class="fm fm-N" title="Not played yet"></span>').join('')}</span></td></tr>`;
    }).join('')}</tbody></table></div></div>`;
}
function pageStandings(st, ctx, comps) {
  const secs = catsShown(st).map((cat) => {
    const { comp } = comps.find((x) => x.cat.id === cat.id);
    if (!comp) return `<section class="cat-sec"><h2 class="cat-h">${esc(cat.name)}</h2><div class="empty">No ${esc(ctx.gender.toLowerCase())}'s competition in this age group this season.</div></section>`;
    const sport = L.sportOf(st, comp.sportId);
    if (sport.format === 'knockout') return `<section class="cat-sec"><h2 class="cat-h">${esc(cat.name)}</h2><div class="empty">${esc(sport.name)} is a straight knockout. <a href="#/${ctx.sport}/${ctx.slug}/bracket">See the bracket</a>.</div></section>`;
    const groups = L.compGroups(st, comp.id);
    return `<section class="cat-sec"><h2 class="cat-h">${esc(cat.name)}</h2><div class="tbl-grid ${groups.length > 1 ? 'two' : ''}">${groups.map((g) => standingsCard(st, comp, g, ctx, sport.format === 'round_robin' ? 'League table' : `Group ${g}`)).join('')}</div></section>`;
  }).join('');
  const sport = L.sportOf(st, ctx.sport);
  const legend = sport.format === 'round_robin'
    ? '<div class="legend"><span><i class="lg z-champ"></i>Champion</span></div>'
    : sport.format === 'knockout' ? '' : '<div class="legend"><span><i class="lg z-q"></i>Knockout stage</span><span><i class="lg z-out"></i>Eliminated</span></div>';
  return `${band('Standings', catTabs(st, ctx))}<main class="wrap page">${secs}${legend}</main>`;
}

// ---- bracket ----
function tieCard(st, slot, ctx) {
  const m = slot.match;
  const status = !m ? 'tbd' : m.bye ? 'done' : m.status === 'completed' ? 'done' : m.status === 'live' ? 'live' : (m.home && m.away ? 'sched' : 'tbd');
  const w = m && L.winnerOf(m);
  const line = (id, sc, ph) => {
    if (!id) return `<div class="tie-row ph">${crest(st, null, 18)}<span class="tn">${esc(m && m.bye ? 'Bye' : ph)}</span><b></b></div>`;
    const cls = status === 'done' && w ? (w === id ? 'win' : 'lose') : '';
    return `<div class="tie-row ${cls}">${crest(st, L.teamOf(st, id), 18)}<span class="tn">${esc(teamLabel(st, id))}</span><b>${(status === 'done' && !m.bye) || status === 'live' ? fmtScore(sc) : ''}</b></div>`;
  };
  const foot = status === 'live' ? `<span class="live-pill"><span class="dot-live"></span>Live ${esc(liveLabel(st, m))}</span>`
    : status === 'done' ? (m.bye ? 'Bye' : 'Full time')
      : m ? `${fmtDate(m.date)} · ${m.time}` : 'TBD';
  const inner = `${line(m && m.home, m && m.homeScore, slot.placeholders[0])}${line(m && m.away, m && m.awayScore, slot.placeholders[1])}<div class="tie-foot">${foot}</div>`;
  return m && !m.bye ? `<a class="tie ${status}" href="#/${ctx.sport}/${ctx.slug}/match/${m.id}">${inner}</a>` : `<div class="tie ${status}">${inner}</div>`;
}
function bracketHtml(st, comp, ctx) {
  const shape = L.knockoutShape(st, comp.id);
  if (!shape) return null;
  const R = shape.rounds.length;
  const col = (slots, side, inner) => {
    const groups = [];
    if (slots.length >= 2) for (let i = 0; i < slots.length; i += 2) groups.push(`<div class="bk-pair">${slots.slice(i, i + 2).map((s) => `<div class="bk-slot">${tieCard(st, s, ctx)}</div>`).join('')}</div>`);
    else groups.push(`<div class="bk-single">${slots.map((s) => `<div class="bk-slot">${tieCard(st, s, ctx)}</div>`).join('')}</div>`);
    return `<div class="bk-col ${side} ${inner ? 'in' : ''}">${groups.join('')}</div>`;
  };
  const cols = [], heads = [];
  for (let r = 0; r < R - 1; r++) {
    const s = shape.rounds[r].slots;
    cols.push(col(s.slice(0, s.length / 2), 'bk-l', r > 0));
    heads.push(shape.rounds[r].name);
  }
  const fin = shape.rounds[R - 1];
  const champ = fin.slots[0].match && fin.slots[0].match.status === 'completed' ? L.winnerOf(fin.slots[0].match) : null;
  cols.push(`<div class="bk-col bk-f ${R === 1 ? 'solo' : ''}"><div class="bk-single"><div class="bk-slot"><div class="fin-wrap">${champ ? `<div class="champ-tag">${crest(st, L.teamOf(st, champ), 22)}<span><small>Champions</small>${esc(teamLabel(st, champ))}</span></div>` : ''}${tieCard(st, fin.slots[0], ctx)}</div></div></div></div>`);
  heads.push('Final');
  for (let r = R - 2; r >= 0; r--) {
    const s = shape.rounds[r].slots;
    cols.push(col(s.slice(s.length / 2), 'bk-r', r > 0));
    heads.push(shape.rounds[r].name);
  }
  const n = cols.length;
  // Phones get the same draw stacked round by round; ties that meet in the next round sit side by side.
  const list = `<div class="bkl">${shape.rounds.map((rd, ri) => `<div class="bkl-round"><h3>${esc(rd.name)}</h3>
    ${ri === R - 1 && champ ? `<div class="champ-tag">${crest(st, L.teamOf(st, champ), 22)}<span><small>Champions</small>${esc(teamLabel(st, champ))}</span></div>` : ''}
    <div class="bkl-grid ${rd.slots.length === 1 ? 'one' : ''}">${rd.slots.map((s) => tieCard(st, s, ctx)).join('')}</div></div>`).join('')}</div>`;
  return `<div class="bk-scroll" data-keep="bk-${comp.id}"><div class="bk ${n >= 7 ? 'wide' : ''}" style="--n:${n}"><div class="bk-heads">${heads.map((h) => `<div>${esc(h)}</div>`).join('')}</div><div class="bk-body">${cols.join('')}</div></div></div>${list}`;
}
function pageBracket(st, ctx, comps) {
  const secs = catsShown(st).map((cat) => {
    const { comp } = comps.find((x) => x.cat.id === cat.id);
    const h = `<h2 class="cat-h">${esc(cat.name)}</h2>`;
    if (!comp) return `<section class="cat-sec">${h}<div class="empty">No ${esc(ctx.gender.toLowerCase())}'s competition in this age group this season.</div></section>`;
    const sport = L.sportOf(st, comp.sportId);
    if (sport.format === 'round_robin') return `<section class="cat-sec">${h}<div class="empty">${esc(sport.name)} is played as a round robin — the league table decides the champion. <a href="#/${ctx.sport}/${ctx.slug}/standings">See standings</a>.</div></section>`;
    const groupsLeft = L.compMatches(st, comp.id).filter((m) => m.stage === 'group' && m.status !== 'completed').length;
    const note = groupsLeft ? `<p class="sub-note">Group stage in progress — ${groupsLeft} group match${groupsLeft === 1 ? '' : 'es'} left. The knockout draw follows the final standings.</p>` : '';
    return `<section class="cat-sec">${h}${note}${bracketHtml(st, comp, ctx) || '<div class="empty">Bracket not available yet.</div>'}</section>`;
  }).join('');
  return `${band('Bracket', catTabs(st, ctx))}<main class="wrap page">${secs}</main>`;
}

// ---- schools ----
function teamProgress(st, team) {
  const compId = L.compIdOf(team);
  const comp = L.compById(st, compId);
  const sport = L.sportOf(st, team.sportId);
  if (team.status === 'not_entered') return ['Not entered', 'muted'];
  const champ = L.champion(st, compId);
  if (champ === team.id) return ['Champions', 'gold'];
  const ms = L.compMatches(st, compId);
  const ko = ms.filter((m) => m.stage === 'knockout' && (m.home === team.id || m.away === team.id)).sort((a, b) => a.round - b.round);
  const lost = ko.find((m) => m.status === 'completed' && L.winnerOf(m) && L.winnerOf(m) !== team.id);
  if (lost) return [lost.roundName === 'Final' ? 'Runners-up' : `Out · ${lost.roundName}`, 'muted'];
  if (ko.length) return [ko[ko.length - 1].roundName, 'red'];
  if (sport.format === 'round_robin') {
    const pos = L.standings(st, compId, 'A').findIndex((r) => r.teamId === team.id) + 1;
    return [champ ? `Finished ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}` : `${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'} in table`, ''];
  }
  const g = ms.find((m) => m.stage === 'group' && (m.home === team.id || m.away === team.id));
  if (!g) return ['', ''];
  if (ms.some((m) => m.stage === 'knockout')) return ['Out · Group stage', 'muted'];
  const pos = L.standings(st, compId, g.group).findIndex((r) => r.teamId === team.id) + 1;
  return [`Group ${g.group} · ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}`, ''];
}
function pageSchools(st, ctx, comps) {
  const shown = catsShown(st).map((c) => comps.find((x) => x.cat.id === c.id)).filter((x) => x.comp);
  const bySchool = {};
  for (const { cat, comp } of shown) for (const id of comp.teamIds) { const t = L.teamOf(st, id); (bySchool[t.schoolId] = bySchool[t.schoolId] || []).push({ cat, t }); }
  const qKey = 'schools';
  const q = qOf(qKey);
  const cards = Object.entries(bySchool).filter(([sid]) => { const sc = L.schoolOf(st, sid); return hit(q, sc.name, sc.short, sc.city, sc.code); })
    .sort((a, b) => L.schoolOf(st, a[0]).name.localeCompare(L.schoolOf(st, b[0]).name)).map(([sid, list]) => {
    const sc = L.schoolOf(st, sid);
    return `<div class="sc-card">${crest(st, sc, 56)}<div class="sc-body"><b>${esc(sc.name)}</b><span class="sc-city">${esc(sc.city)}</span>
      <ul class="sc-list">${list.map(({ cat, t }) => { const [lbl, k] = teamProgress(st, t); return `<li><span>${esc(cat.name)}</span><span class="pg ${k}">${esc(lbl)}</span></li>`; }).join('')}</ul></div></div>`;
  }).join('');
  return `${band('Schools', catTabs(st, ctx))}<main class="wrap page"><div class="tools">${searchBox(qKey, 'Search schools or cities')}</div>${cards ? `<div class="sc-grid">${cards}</div>` : q ? noHits(q) : '<div class="empty">No schools.</div>'}</main>`;
}

// ---- match page ----
function pageMatch(st, ctx, id) {
  const m = st.matches.find((x) => x.id === id);
  if (!m) return `<main class="wrap page"><div class="empty">Match not found.</div></main>`;
  const comp = L.compById(st, m.compId);
  const cat = L.categoryOf(st, comp.categoryId);
  const live = m.status === 'live', done = m.status === 'completed';
  const w = L.winnerOf(m);
  const side = (tid) => `<div class="mh-team ${done && w && w !== tid ? 'lose' : ''}">${crest(st, L.teamOf(st, tid), 72)}<b>${tid ? esc(teamLabel(st, tid)) : 'TBD'}</b>${tid && L.sportOf(st, comp.sportId).squadMax <= 2 ? `<span>${esc(L.schoolOf(st, L.teamOf(st, tid).schoolId).name)}</span>` : ''}</div>`;
  const mid = live ? `<div class="mh-score live">${fmtScore(m.homeScore)}<i>-</i>${fmtScore(m.awayScore)}</div><div class="mh-st"><span class="live-pill"><span class="dot-live"></span>Live ${esc(liveLabel(st, m))}</span></div>`
    : done ? `<div class="mh-score">${fmtScore(m.homeScore)}<i>-</i>${fmtScore(m.awayScore)}</div><div class="mh-st">Full time</div>`
      : `<div class="mh-time">${m.time}</div><div class="mh-st">${fmtDate(m.date)}</div>`;
  const related = m.stage === 'group' ? standingsCard(st, comp, m.group, ctx, `Group ${m.group}`) : '';
  return `<section class="mhero"><div class="wrap">
    <div class="mh-label">${esc(cat.name)} · ${esc(stageLabel(m))}</div>
    <div class="mh-row">${side(m.home)}<div class="mh-mid">${mid}</div>${side(m.away)}</div>
  </div></section>
  <main class="wrap page">
    ${lineups(st, m)}
    <div class="mgrid">
    <div class="info-card"><div class="tbl-h">Match info</div><dl>
      <dt>Competition</dt><dd>${esc(L.sportOf(st, comp.sportId).name)} · ${esc(cat.name)} ${esc(comp.gender)}</dd>
      <dt>Stage</dt><dd>${esc(stageLabel(m))}</dd>
      <dt>Date</dt><dd>${fmtLong(m.date)}</dd><dt>Start</dt><dd>${m.time}</dd>
      <dt>Venue</dt><dd>${esc(L.venueOf(st, m.venueId).name)}<br><span class="muted">${esc(L.venueOf(st, m.venueId).detail)}</span></dd>
    </dl></div>
    <div>${related}</div>
  </div><p><a class="back" href="#/${ctx.sport}/${ctx.slug}/matches">← All matches</a></p></main>`;
}

// Line-ups: only verified, eligible players are published. Shirt numbers follow squad order.
const STARTERS = { football: 11, cricket: 11, basketball: 5, volleyball: 6 };
function lineups(st, m) {
  if (!m.home || !m.away) return `<section class="lu-sec"><h2 class="lu-h">Line-ups</h2><div class="empty">Line-ups appear once both teams are known.</div></section>`;
  const comp = L.compById(st, m.compId);
  const sp = L.sportOf(st, comp.sportId);
  const started = m.status !== 'scheduled';
  const col = (tid, side) => {
    const t = L.teamOf(st, tid);
    const sc = L.schoolOf(st, t.schoolId);
    const players = t.playerIds.map((id, i) => ({ s: L.studentOf(st, id), no: i + 1 }))
      .filter(({ s }) => s && s.verification === 'verified' && !L.playerIssues(st, t, s).length);
    const n = STARTERS[sp.id];
    const list = (arr) => `<ol class="lu-list">${arr.map(({ s, no }) => `<li><span class="lu-no">${no}</span><span class="lu-n">${esc(s.name)}</span>${m.checkins && m.checkins[s.id] ? '<span class="lu-ok" title="Checked in by venue staff">✓</span>' : ''}</li>`).join('')}</ol>`;
    const groups = started && n && players.length > n
      ? `<div class="lu-g">Starting ${sp.id === 'cricket' ? 'XI' : 'line-up'}</div>${list(players.slice(0, n))}<div class="lu-g">Substitutes</div>${list(players.slice(n))}`
      : `<div class="lu-g">${sp.squadMax <= 2 ? (players.length > 1 ? 'Players' : 'Player') : `Squad · ${players.length}`}</div>${list(players)}`;
    return `<div class="lu-col ${side}"><div class="lu-team">${crest(st, sc, 28)}<b>${esc(sc.name)}</b></div>${groups}</div>`;
  };
  return `<section class="lu-sec"><h2 class="lu-h">Line-ups</h2>
    <div class="lu-card">${col(m.home, 'home')}${col(m.away, 'away')}</div>
    <p class="lu-note">${started ? 'Players are checked in at the venue against their verified photo.' : 'Squads as registered. Line-ups are confirmed at the venue before the start.'} Only players whose age has been verified are listed.</p>
  </section>`;
}

// ---- registration (separate page) ----
function viewRegister(st) {
  const season = st.config.season;
  const next = `${Number(season.id.slice(0, 4)) + 1}/${String(Number(season.id.slice(0, 4)) + 2).slice(2)}`;
  if (S.applied) {
    return `${siteHeader(st, null)}${band('School registration')}<main class="wrap page narrow"><div class="card">
      <h2>Application received</h2><p>Thank you. <b>${esc(S.applied.name)}</b> has applied to take part in the ${next} season. Your reference is <b>${esc(S.applied.id)}</b>.</p>
      <p>The organising committee reviews every application. You will hear from us by email. Once approved, your sports coordinator will be invited to set up a school account with two-factor login.</p>
      <p><a href="#/" class="btn">Back to the championship</a></p></div></main>${siteFooter(st)}`;
  }
  return `${siteHeader(st, null)}${band('School registration')}
  <main class="wrap page narrow">
    <div class="notice"><b>Entries for the ${esc(season.id)} season closed on ${fmtDate(season.registrationCloses)}.</b> Applications are now open for the ${next} season.</div>
    <form class="card form" data-form="register">
      <h2>Apply for the ${next} season</h2>
      <p class="muted">For schools taking part for the first time. Schools from this season will be invited automatically.</p>
      <div class="fgrid">
        <label class="f wide">School name<input name="name" required autocomplete="organization"></label>
        <label class="f">City<input name="city" required></label>
        <label class="f">Board<select name="board"><option>CBSE</option><option>ICSE</option><option>State board</option><option>IB</option><option>Cambridge</option></select></label>
        <label class="f">Sports coordinator<input name="adminName" required autocomplete="name"></label>
        <label class="f">Phone<input name="phone" required type="tel" placeholder="+91"></label>
        <label class="f wide">Official school email<input name="adminEmail" required type="email" placeholder="name@school.edu.in"></label>
      </div>
      <fieldset class="f wide"><legend>Sports you plan to enter</legend><div class="checks-row">${st.config.sports.map((s) => `<label><input type="checkbox" name="sport_${s.id}"> ${esc(s.name)}</label>`).join('')}</div></fieldset>
      <label class="consent"><input type="checkbox" required> I confirm I am authorised to apply on behalf of this school.</label>
      <button class="btn primary">Submit application</button>
    </form>
  </main>${siteFooter(st)}`;
}

// ---------- portals ----------
const PORTAL_NAV = {
  org: ['Organiser', [['', 'Overview'], ['competitions', 'Competitions'], ['review', 'Eligibility review'], ['schools', 'Schools'], ['payments', 'Payments'], ['settings', 'Settings']]],
  school: ['School portal', [['', 'Teams']]],
  parent: ['Parent', [['', 'Verification']]],
  venue: ['Venue staff', [['', 'Match day']]],
  infra: ['Platform', [['', 'Infrastructure']]],
};
function portalShell(area, sub, title, right, body, kicker) {
  const [name, nav] = PORTAL_NAV[area];
  return `<header class="hdr portal"><div class="hdr-in">${brandHtml(S.st, `${name} · Season ${S.st.config.season.id}`)}</div>
      <div class="subhdr"><nav class="hnav sub-in">${nav.map(([k, l]) => `<a href="#/${area}${k ? '/' + k : ''}" class="${(sub || '') === k ? 'on' : ''}">${l}</a>`).join('')}</nav></div></header>
    ${S.st.seasonEnded ? '<div class="ended">Season closed — all student data has been deleted. Only public results remain.</div>' : ''}
    <section class="band slim"><div class="wrap band-row"><div>${kicker ? `<div class="kick">${kicker}</div>` : ''}<h1>${title}</h1></div>${right || ''}</div></section>
    <main class="wrap page">${body}</main>`;
}
const section = (title, inner, extra = '') => `<section class="sec"><div class="sec-h"><h2>${title}</h2>${extra}</div>${inner}</section>`;

// ---- organiser ----
function orgFlags(st) {
  const dups = L.duplicateGroups(st).filter((g) => g.status === 'open');
  const issues = [], pending = [];
  for (const t of st.teams) for (const id of t.playerIds) {
    const s = L.studentOf(st, id);
    if (!s) continue;
    for (const i of L.playerIssues(st, t, s)) {
      if (['overage', 'gender', 'failed'].includes(i.code)) issues.push({ t, s, i });
      if (i.code === 'unverified') pending.push({ t, s });
    }
  }
  return { dups, issues, pending };
}
const compLink = (st, comp) => `#/${comp.sportId}/${comp.gender.toLowerCase()}/matches`;
function miniMatch(st, m) {
  const comp = L.compById(st, m.compId);
  const live = m.status === 'live';
  return `<a class="mini" href="#/${comp.sportId}/${comp.gender.toLowerCase()}/match/${m.id}"><span class="mini-c">${esc(L.sportOf(st, comp.sportId).name)} · ${esc(L.categoryOf(st, comp.categoryId).short)} ${esc(comp.gender)}</span>
    <span class="mini-t">${esc(teamLabel(st, m.home))}</span><span class="mini-s ${live ? 'live' : ''}">${m.status === 'scheduled' ? m.time : `${fmtScore(m.homeScore)}-${fmtScore(m.awayScore)}`}</span><span class="mini-t">${esc(teamLabel(st, m.away))}</span>
    <span class="mini-x">${live ? `<span class="dot-live"></span>${esc(liveLabel(st, m))}` : m.status === 'completed' ? 'FT' : ''}</span></a>`;
}
function viewOrg(st, p) {
  const tab = p[1] || '';
  if (tab === 'competitions') return orgCompetitions(st);
  if (tab === 'review') return orgReview(st);
  if (tab === 'schools') return orgSchools(st);
  if (tab === 'payments') return orgPayments(st);
  if (tab === 'settings') return orgSettings(st);
  const today = todayIso();
  const live = st.matches.filter((m) => m.status === 'live');
  const todays = st.matches.filter((m) => m.date === today && !m.bye);
  const played = st.matches.filter((m) => m.status === 'completed' && !m.bye).length;
  const f = orgFlags(st);
  const apps = st.schools.filter((s) => s.status === 'pending');
  const stat = (l, v, h) => `<a class="stat" href="${h}"><span>${l}</span><b>${v}</b></a>`;
  const next = todays.filter((m) => m.status === 'scheduled').sort((a, b) => a.time.localeCompare(b.time)).slice(0, 8);
  return portalShell('org', '', 'Overview', '', `
    <div class="stats">${stat('Live now', live.length, '#/org')}${stat("Today's matches", todays.length, '#/org')}${stat('Results entered', `${played}/${st.matches.filter((m) => !m.bye).length}`, '#/org/competitions')}${stat('To review', f.dups.length + f.issues.length, '#/org/review')}${stat('Applications', apps.length, '#/org/schools')}</div>
    <div class="cols2">
      ${section(`Live now <span class="count">${live.length}</span>`, `<div class="card flush">${live.map((m) => miniMatch(st, m)).join('') || '<div class="empty">Nothing live right now.</div>'}</div>`)}
      ${section('Coming up today', `<div class="card flush">${next.map((m) => miniMatch(st, m)).join('') || '<div class="empty">No more matches today.</div>'}</div>`)}
    </div>
    <div class="cols2">
      ${section('Needs attention', `<div class="card flush"><ul class="list">
        ${f.dups.length ? `<li><span>${f.dups.length} possible duplicate registration${f.dups.length > 1 ? 's' : ''}</span><a href="#/org/review">Review</a></li>` : ''}
        ${f.issues.length ? `<li><span>${f.issues.length} late addition${f.issues.length > 1 ? 's' : ''} failed eligibility or verification</span><a href="#/org/review">Review</a></li>` : ''}
        ${f.pending.length ? `<li><span>${f.pending.length} late addition${f.pending.length > 1 ? 's' : ''} waiting for parent verification</span><a href="#/org/review">View</a></li>` : ''}
        ${apps.map((s) => `<li><span>${esc(s.name)} applied for next season</span><a href="#/org/schools">Open</a></li>`).join('')}
      </ul></div>`)}
      ${section('Activity', `<div class="card flush"><ul class="feed">${st.events.slice(0, 8).map(eventRow).join('')}</ul></div>`, '<a href="#/infra">All events</a>')}
    </div>`);
}
function orgCompetitions(st) {
  const comps = L.competitions(st);
  const q = qOf('org-comps');
  const rows = comps.map((c) => {
    const sp = L.sportOf(st, c.sportId);
    const ms = L.compMatches(st, c.id).filter((m) => !m.bye);
    const done = ms.filter((m) => m.status === 'completed').length;
    const live = ms.filter((m) => m.status === 'live').length;
    const status = L.compStatus(st, c);
    const champ = L.champion(st, c.id);
    const stage = status === 'complete' ? `Champions: ${teamLabel(st, champ)}` : status === 'knockout' ? (ms.filter((m) => m.stage === 'knockout' && m.status !== 'completed')[0] || {}).roundName || 'Knockout' : 'Group stage';
    if (!hit(q, sp.name, L.categoryOf(st, c.categoryId).name, c.categoryId, c.gender, stage, live ? 'live' : '')) return '';
    return `<tr><td><b>${esc(sp.name)}</b> <span class="muted">${esc(L.categoryOf(st, c.categoryId).name)} ${esc(c.gender)}</span></td><td>${c.teamIds.length}</td>
      <td>${esc(stage)}${live ? ` <span class="live-tag">${live} live</span>` : ''}</td><td>${done}/${ms.length}</td>
      <td class="r">${status !== 'complete' ? `<button class="btn sm" data-action="simulate" data-comp="${c.id}">Play next round</button>` : ''} <a class="btn sm ghost" href="${compLink(st, c)}">Public page</a></td></tr>`;
  }).join('');
  return portalShell('org', 'competitions', 'Competitions', '', `<p class="lead">“Play next round” fills in results instantly for the demo. On match day, venue staff enter scores and matches also play out on their own at kick-off time.</p>
    <div class="tools">${searchBox('org-comps', 'Filter by sport, age group, gender or stage')}</div>
    ${rows ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Competition</th><th>Teams</th><th>Stage</th><th>Played</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>` : noHits(q)}`);
}
function playerTeam(st, sid) { return st.teams.find((t) => t.playerIds.includes(sid)); }
function orgReview(st) {
  const f = orgFlags(st);
  const dupHtml = f.dups.length ? f.dups.map((g) => {
    const s0 = L.studentOf(st, g.studentIds[0]);
    return `<div class="card"><div class="card-h"><b>${esc(s0.name)}</b><span class="muted">born ${fmtDate(s0.dob)}</span>${badge('Same verified name and date of birth', 'err')}</div>
    ${g.studentIds.map((sid) => { const s = L.studentOf(st, sid); const t = playerTeam(st, sid); return `<div class="dup-row"><div><b>${esc(L.schoolOf(st, s.schoolId).name)}</b><div class="muted small">${t ? esc(L.compName(st, t)) : 'Removed'} · added ${fmtDate(s.addedAt)}</div></div>${t ? `<button class="btn sm danger" data-action="dup-remove" data-key="${esc(g.key)}" data-sid="${sid}">Remove from this school</button>` : ''}</div>`; }).join('')}
    <div class="card-f"><button class="btn sm" data-action="dup-clear" data-key="${esc(g.key)}">Different students — keep both</button></div></div>`;
  }).join('') : '<div class="empty">No open duplicate flags.</div>';
  const issueRows = f.issues.map(({ t, s, i }) => `<tr><td><b>${esc(s.name || s.enteredName)}</b><div class="muted small">${s.dob ? 'Born ' + fmtDate(s.dob) : ''}</div></td><td>${esc(L.schoolOf(st, t.schoolId).short)}<div class="muted small">${esc(L.compName(st, t))}</div></td><td class="err-t">${esc(i.text)}</td><td class="r"><button class="btn sm danger" data-action="org-remove" data-team="${t.id}" data-sid="${s.id}">Remove from squad</button></td></tr>`).join('');
  const pendRows = f.pending.map(({ t, s }) => `<tr><td><b>${esc(s.enteredName)}</b></td><td>${esc(L.schoolOf(st, t.schoolId).short)}<div class="muted small">${esc(L.compName(st, t))}</div></td><td>${s.verification === 'link_sent' ? badge('Link sent', 'warn') : badge('Not sent')}</td><td class="muted small">Added ${fmtDate(s.addedAt)}</td></tr>`).join('');
  return portalShell('org', 'review', 'Eligibility review', '', `
    <p class="lead">Squads locked when registration closed. Late additions (injury replacements) must pass DigiLocker verification and the age check before they can play. Age is checked against ${fmtDate(st.config.season.ageCutoff)}.</p>
    ${section(`Possible duplicates <span class="count">${f.dups.length}</span>`, dupHtml)}
    ${section(`Failed checks <span class="count">${f.issues.length}</span>`, f.issues.length ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Player</th><th>School</th><th>Problem</th><th></th></tr></thead><tbody>${issueRows}</tbody></table></div></div>` : '<div class="empty">None.</div>')}
    ${section(`Waiting for parents <span class="count">${f.pending.length}</span>`, f.pending.length ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Player</th><th>School</th><th>DigiLocker</th><th></th></tr></thead><tbody>${pendRows}</tbody></table></div></div>` : '<div class="empty">None.</div>')}`);
}
function orgSchools(st) {
  const q = qOf('org-schools');
  const m = (s) => hit(q, s.name, s.short, s.city, s.adminName, s.adminEmail);
  const cur = st.schools.filter((s) => s.season !== 'next' && m(s));
  const apps = st.schools.filter((s) => s.season === 'next' && m(s));
  return portalShell('org', 'schools', 'Schools', '', `
    <div class="tools">${searchBox('org-schools', 'Search by school, city or coordinator')}</div>
    ${section(`Applications for next season <span class="count">${apps.filter((s) => s.status === 'pending').length}</span>`, apps.length ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>School</th><th>City</th><th>Coordinator</th><th>Applied</th><th>Status</th><th></th></tr></thead><tbody>
      ${apps.map((s) => `<tr><td><span class="club-in">${crest(st, s, 22)}<b>${esc(s.name)}</b></span></td><td>${esc(s.city)}</td><td>${esc(s.adminName)}<div class="muted small">${esc(s.adminEmail)}</div></td><td>${fmtDate(s.registeredAt)}</td>
        <td>${s.status === 'pending' ? badge('Pending', 'warn') : s.status === 'approved' ? badge('Accepted', 'ok') : badge('Declined', 'err')}</td>
        <td class="r">${s.status === 'pending' ? `<button class="btn sm primary" data-action="school" data-id="${s.id}" data-do="approve">Accept</button> <button class="btn sm danger" data-action="school" data-id="${s.id}" data-do="reject">Decline</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>` : q ? noHits(q) : '<div class="empty">No applications yet. They arrive from the <a href="#/register">registration page</a>.</div>')}
    ${section(`Taking part this season <span class="count">${cur.length}</span>`, !cur.length ? noHits(q) : `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>School</th><th>City</th><th>Coordinator</th><th>Teams</th></tr></thead><tbody>
      ${cur.map((s) => `<tr><td><span class="club-in">${crest(st, s, 22)}<b>${esc(s.name)}</b></span></td><td>${esc(s.city)}</td><td>${esc(s.adminName)}<div class="muted small">${esc(s.adminEmail)}</div></td><td>${st.teams.filter((t) => t.schoolId === s.id).length}</td></tr>`).join('')}
    </tbody></table></div></div>`)}`);
}
function orgPayments(st) {
  const paid = st.payments.filter((x) => x.status === 'paid');
  const q = qOf('org-pay');
  const STATUS = { paid: 'Paid', created: 'Created', authorized: 'Awaiting webhook', failed: 'Failed' };
  const list = st.payments.filter((x) => {
    if (!q) return true;
    const sc = L.schoolOf(st, x.schoolId);
    const t = L.teamOf(st, x.teamId);
    return hit(q, x.orderId, x.paymentId, sc.name, sc.short, L.compName(st, t), t.categoryId, x.method, STATUS[x.status]);
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return portalShell('org', 'payments', 'Payments', '', `
    <p class="lead">Entry fees were collected before registration closed: ${money(st.config.fee.amount)} per team. A fee counts only once Razorpay's signed webhook is verified.</p>
    <div class="stats">${`<div class="stat"><span>Collected</span><b>${money(paid.reduce((a, x) => a + x.amount, 0))}</b></div><div class="stat"><span>Payments</span><b>${paid.length}</b></div><div class="stat"><span>Failed / pending</span><b>${st.payments.length - paid.length}</b></div>`}</div>
    <div class="tools">${searchBox('org-pay', 'Search by order, payment ID, school or team')}</div>
    ${list.length ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Order</th><th>School · Team</th><th class="r">Amount</th><th>Method</th><th>Status</th><th>Webhook</th></tr></thead><tbody>
    ${list.map((x) => { const t = L.teamOf(st, x.teamId); return `<tr><td class="mono">${esc(x.orderId)}<div class="muted">${esc(x.paymentId || '')}</div></td><td>${esc(L.schoolOf(st, x.schoolId).short)}<div class="muted small">${esc(L.compName(st, t))}</div></td><td class="r">${money(x.amount)}</td><td>${esc((x.method || '—').toUpperCase())}</td><td>${{ paid: badge('Paid', 'ok'), created: badge('Created'), authorized: badge('Awaiting webhook', 'warn'), failed: badge('Failed', 'err') }[x.status]}</td><td class="small">${x.signatureVerified ? 'Signature verified<div class="muted">' + fmtTs(x.confirmedAt) + '</div>' : '—'}</td></tr>`; }).join('')}
    </tbody></table></div></div>` : noHits(q)}`);
}
function orgSettings(st) {
  const c = st.config;
  const open = ['Gender categories', 'Age cut-off date', 'Squad sizes per sport', 'Taekwondo weight classes', 'Chess: Swiss or round robin', 'Fee per school, team or player', 'Venues', 'Who enters scores', 'Season timeline', 'Legal entity for the Cashfree, Razorpay and Meta accounts'];
  return portalShell('org', 'settings', 'Settings', '', `<form data-form="settings">
    <div class="cols2">
      ${section('Eligibility', `<div class="card"><div class="fgrid"><label class="f">Age cut-off date<input type="date" name="ageCutoff" value="${c.season.ageCutoff}"></label><label class="f">Entry fee per team (₹)<input type="number" name="feeAmount" min="1" value="${c.fee.amount}"></label></div>
        <table class="tbl"><thead><tr><th>Category</th><th>Must be born after</th></tr></thead><tbody>${c.categories.map((x) => `<tr><td>${x.name}</td><td>${fmtDate(L.bornAfter(c, x.id))}</td></tr>`).join('')}</tbody></table></div>`)}
      ${section('Still to decide', `<div class="card flush"><ul class="list">${open.map((o) => `<li><span>${o}</span>${badge('Open', 'warn')}</li>`).join('')}</ul></div>`)}
    </div>
    ${section('Sports', `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Sport</th><th>Format</th><th>Venue</th><th>Squad min</th><th>Squad max</th><th>W/D/L points</th></tr></thead><tbody>
      ${c.sports.map((s) => `<tr><td><b>${s.name}</b>${s.note ? `<div class="muted small">${s.note}</div>` : ''}</td><td>${{ league_knockout: 'Groups + knockout', knockout: 'Knockout', round_robin: 'Round robin' }[s.format]}</td><td>${esc(L.venueOf(st, s.venueId).name)}</td>
      <td><input class="w70" type="number" min="1" name="min_${s.id}" value="${s.squadMin}"></td><td><input class="w70" type="number" min="1" name="max_${s.id}" value="${s.squadMax}"></td><td>${s.points.win}/${s.points.draw}/${s.points.loss}</td></tr>`).join('')}</tbody></table></div></div>`)}
    <button class="btn primary">Save settings</button></form>`);
}

// ---- school portal ----
function viewSchool(st, p) {
  const schools = st.schools.filter((s) => s.season !== 'next');
  let school = L.schoolOf(st, S.schoolId);
  if (!school || school.season === 'next') school = schools[0];
  if (p[1] === 'team' && p[2]) {
    const t = L.teamOf(st, p[2]);
    if (t) school = L.schoolOf(st, t.schoolId);
  }
  S.schoolId = school.id;
  const picker = `<label class="f light">Signed in as<select data-change="school">${schools.map((s) => `<option value="${s.id}" ${s.id === school.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
  if (p[1] === 'team' && p[2]) return schoolTeam(st, school, L.teamOf(st, p[2]), picker);
  const q = qOf('school-teams');
  const teams = st.teams.filter((t) => t.schoolId === school.id && hit(q, L.sportOf(st, t.sportId).name, L.categoryOf(st, t.categoryId).name, t.categoryId, t.gender)).sort((a, b) => a.sportId.localeCompare(b.sportId) || a.gender.localeCompare(b.gender) || a.categoryId.localeCompare(b.categoryId));
  const rows = teams.map((t) => {
    const sp = L.sportOf(st, t.sportId);
    const ms = L.compMatches(st, L.compIdOf(t)).filter((m) => (m.home === t.id || m.away === t.id) && m.status !== 'completed').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const nx = ms[0];
    const [lbl, k] = teamProgress(st, t);
    const pend = t.playerIds.map((id) => L.studentOf(st, id)).filter((s) => s && s.verification !== 'verified').length;
    return `<tr><td><a href="#/school/team/${t.id}"><b>${esc(sp.name)}</b></a> <span class="muted">${esc(L.categoryOf(st, t.categoryId).name)} ${t.gender}</span></td><td>${t.playerIds.length}${pend ? ` <span class="badge warn">${pend} pending</span>` : ''}</td>
      <td><span class="pg ${k}">${esc(lbl)}</span></td><td>${nx ? `${nx.status === 'live' ? '<span class="live-tag">Live</span> ' : ''}${fmtDate(nx.date)} ${nx.time} v ${esc(teamLabel(st, nx.home === t.id ? nx.away : nx.home))}` : '<span class="muted">—</span>'}</td><td class="r"><a class="btn sm ghost" href="#/school/team/${t.id}">Squad</a></td></tr>`;
  }).join('');
  return portalShell('school', '', esc(school.name), picker, `
    <p class="lead">Registration closed on ${fmtDate(st.config.season.registrationCloses)} and squads are locked. You can add a late replacement if a squad has space; the player can play once their parent completes DigiLocker verification.</p>
    <div class="tools">${searchBox('school-teams', 'Filter by sport, age group or gender')}</div>
    ${rows ? `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>Team</th><th>Squad</th><th>Standing</th><th>Next match</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>` : noHits(q)}`, esc(school.city));
}
function schoolTeam(st, school, t, picker) {
  if (!t) return portalShell('school', '', 'Team not found', picker, '<a href="#/school">Back</a>');
  const sp = L.sportOf(st, t.sportId);
  const players = t.playerIds.map((id) => L.studentOf(st, id)).filter(Boolean);
  const rows = players.map((s, i) => {
    const iss = L.playerIssues(st, t, s).filter((x) => x.code !== 'unverified');
    const nameDiff = s.name && L.normName(s.name) !== L.normName(s.enteredName);
    const vb = { verified: badge('Verified', 'ok'), link_sent: badge('Link sent', 'warn'), not_started: badge('Not sent'), failed: badge('Failed', 'err') }[s.verification];
    return `<tr><td class="muted">${i + 1}</td><td><b>${esc(s.name || s.enteredName)}</b>${s.late ? ' <span class="badge">Late addition</span>' : ''}${nameDiff ? `<div class="muted small">Entered as “${esc(s.enteredName)}”; name from DigiLocker</div>` : ''}</td>
      <td class="mono">${esc(s.parentPhone)}</td><td>${vb}</td><td>${s.dob ? fmtDate(s.dob) : '—'}</td>
      <td>${s.verification === 'verified' && !iss.length ? badge('Eligible', 'ok') : iss.map((x) => `<div class="err-t small">${esc(x.text)}</div>`).join('') || '<span class="muted small">After verification</span>'}</td>
      <td class="r nowrap">${s.verification !== 'verified' && !st.seasonEnded ? `<button class="btn sm" data-action="send-link" data-sid="${s.id}">${s.verification === 'not_started' ? 'Send WhatsApp link' : 'Resend link'}</button>` : ''}${s.late ? ` <button class="btn sm danger" data-action="del-player" data-team="${t.id}" data-sid="${s.id}">Remove</button>` : ''}</td></tr>`;
  }).join('');
  const ms = L.compMatches(st, L.compIdOf(t)).filter((m) => m.home === t.id || m.away === t.id).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const ctx = { sport: t.sportId, slug: t.gender.toLowerCase() };
  return portalShell('school', '', `${esc(sp.name)} · ${esc(L.categoryOf(st, t.categoryId).name)} ${t.gender}`, picker, `
    <p><a class="back" href="#/school">← All teams</a></p>
    ${section(`Squad <span class="count">${players.length}/${sp.squadMax}</span>`, `<div class="card flush"><div class="tbl-scroll"><table class="tbl"><thead><tr><th>#</th><th>Name</th><th>Parent WhatsApp</th><th>DigiLocker</th><th>Date of birth</th><th>Eligibility</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="card-f muted small">Photos are not shown here. Only venue staff can see them, on match day, through links that expire after five minutes.</div></div>`)}
    ${players.length < sp.squadMax && !st.seasonEnded ? section('Add a late replacement', `<div class="card"><form data-form="add-player" data-team="${t.id}" class="frow">
      <label class="f">Student's full name<input name="name" required placeholder="As on Aadhaar"></label><label class="f">Parent's WhatsApp number<input name="parentPhone" required placeholder="+91 98xxx xxxxx"></label><button class="btn primary">Add player</button></form>
      <p class="muted small">Date of birth, gender and photo come only from DigiLocker after the parent verifies. Schools cannot enter or edit them.</p></div>`) : ''}
    ${section('Matches', `<div class="m-block">${ms.map((m) => matchRow(st, m, ctx)).join('') || '<div class="empty">No matches.</div>'}</div>`)}`);
}

// ---- parent ----
function viewParent(st, p) {
  const convs = {};
  for (const m of st.messages) (convs[m.to] = convs[m.to] || []).push(m);
  const openOf = (ph) => convs[ph].some((m) => m.link && isOpenLink(st, m));
  const phones = Object.keys(convs).sort((a, b) => openOf(b) - openOf(a) || convs[b][convs[b].length - 1].ts.localeCompare(convs[a][convs[a].length - 1].ts));
  if (!S.parentPhone || !convs[S.parentPhone]) S.parentPhone = phones[0] || null;
  const inVerify = p[1] === 'verify' && S.vf;
  const studentFor = (ph) => { const m = convs[ph].find((x) => x.studentId); return m && L.studentOf(st, m.studentId); };
  const q = qOf('parents');
  const list = phones.map((ph) => {
    const s = studentFor(ph);
    if (!hit(q, ph, ph.replace(/\D/g, ''), s && s.enteredName, s && s.name)) return '';
    return `<li><a href="#/parent" data-action="open-chat" data-phone="${esc(ph)}" class="${ph === S.parentPhone ? 'on' : ''}"><b>Parent of ${esc(s ? s.enteredName : '—')}</b><span class="row small muted"><span class="mono">${esc(ph)}</span>${openOf(ph) ? badge('Action needed', 'warn') : s && s.verification === 'verified' ? badge('Verified', 'ok') : ''}</span></a></li>`;
  }).join('');
  return portalShell('parent', '', 'Parent verification', '', `
    <p class="lead">When a school adds a player, the parent gets a WhatsApp link. Choose a parent to see their phone.</p>
    <div class="parent-wrap">
      <div class="card flush"><div class="tbl-h">Parent inboxes</div>${phones.length ? `<div class="srch-bar">${searchBox('parents', 'Search by student or number', 'sm')}</div>` : ''}<ul class="convs">${list || (q ? `<li class="empty">Nothing matches “${esc(q)}”.</li>` : '<li class="empty">No messages yet. Add a late replacement in the School portal and send the link.</li>')}</ul></div>
      <div class="phone">${inVerify ? phoneVerify(st) : phoneChat(st, S.parentPhone ? convs[S.parentPhone] : [])}</div>
      <div>${verifyExplainer(st)}</div>
    </div>`);
}
function isOpenLink(st, m) {
  const v = st.verifications.find((x) => m.link && m.link.endsWith(x.token));
  return v && v.status === 'sent';
}
function phoneChat(st, msgs) {
  return `<div class="ph-bar"><span class="ph-av">${LOGO}</span><div><b>Sports Championship</b><div class="small">Business account</div></div></div>
  <div class="ph-chat">${msgs.length ? msgs.map((m) => `<div class="bubble">${esc(m.text)}${m.link ? (isOpenLink(st, m) ? `<a class="lnk" href="${m.link}">${esc(m.linkLabel)}</a>` : '<span class="lnk off">Link used or expired</span>') : ''}<div class="t">${fmtTs(m.ts)} ${m.delivered ? '✓✓' : '✓'}</div></div>`).join('') : '<div class="muted small c">No messages</div>'}</div>`;
}
function phoneVerify(st) {
  const v = S.vf;
  const web = (inner, url = 'issc.example.in/verify') => `<div class="ph-web"><div class="ph-url">${esc(url)}</div>${inner}</div>`;
  const back = `<a class="small" href="#/parent">← Back to WhatsApp</a>`;
  switch (v.step) {
    case 'loading': return web('<div class="ph-pg"><div class="spinner"></div></div>');
    case 'error': return web(`<div class="ph-pg"><h3>Link not valid</h3><p>${esc(v.error)}</p>${back}</div>`);
    case 'superseded': return web(`<div class="ph-pg"><h3>A newer link was sent</h3><p class="muted">Please use the latest message from the school.</p>${back}</div>`);
    case 'consent': return web(`<div class="ph-pg">
      <div class="kick dark">${esc(v.school)}</div><h3>Verify ${esc(v.enteredName)}</h3>
      <p class="small">To confirm age and identity, we fetch your child's details from DigiLocker.</p>
      <div class="ph-box small"><b>We keep only</b> name, gender, date of birth and photo.<br><b>We never store</b> the address, parent's name or Aadhaar number.<br><br>All data is deleted on <b>${fmtDate(v.season.deletionDate)}</b>, after the awards ceremony.</div>
      <label class="row small"><input type="checkbox" id="consent"> I am the parent or guardian and I agree.</label>
      <button class="btn primary" data-action="vf-consent">Continue to DigiLocker</button>${back}</div>`);
    case 'otp': return web(`<div class="dl-head">DigiLocker<small>via Cashfree Secure ID · sandbox</small></div><div class="ph-pg">
      <p class="small">Sign in with the mobile number linked to your child's Aadhaar.</p>
      <label class="f">One-time password<input class="otp" value="123456" maxlength="6"></label><p class="muted small">Demo: any 6 digits work.</p>
      <button class="btn primary" data-action="vf-otp">Sign in</button></div>`, 'digilocker.gov.in (mock)');
    case 'share': return web(`<div class="dl-head">DigiLocker<small>Consent request</small></div><div class="ph-pg">
      <p class="small"><b>Inter-School Sports Championship</b> (via Cashfree) is requesting your child's Aadhaar details:</p>
      <div class="ph-box small">Name · Date of birth · Gender · Photo · Address · Care of</div>
      <p class="muted small">DigiLocker returns the full record. The platform discards the extra fields as soon as they arrive.</p>
      <button class="btn primary" data-action="vf-share" data-decline="0">Allow</button><button class="btn" data-action="vf-share" data-decline="1">Deny</button></div>`, 'digilocker.gov.in (mock)');
    case 'processing': return web('<div class="ph-pg c"><div class="spinner"></div><b>Confirming with DigiLocker…</b></div>');
    case 'done': {
      const s = v.student || {};
      const r = v.session.result || { flags: [] };
      return web(`<div class="ph-pg"><div class="ok-big">Verified</div>
        <div class="ph-box small"><div class="kv"><span>Name</span><b>${esc(s.name)}</b></div><div class="kv"><span>Date of birth</span><b>${fmtDate(s.dob)}</b></div><div class="kv"><span>Gender</span><b>${esc(s.gender)}</b></div></div>
        ${r.flags && r.flags.length ? `<div class="banner warn small">The school will be told: ${r.flags.map(esc).join('; ')}</div>` : ''}
        <p class="muted small">You can close this page. A confirmation has been sent on WhatsApp.</p>${back}</div>`);
    }
    case 'failed': return web(`<div class="ph-pg"><div class="ok-big bad">Not verified</div><p class="small">The school has been told and can send a new link.</p>${back}</div>`);
    default: return '';
  }
}
function verifyExplainer() {
  const order = ['chat', 'consent', 'otp', 'share', 'processing', 'done'];
  const cur = S.vf && parts()[1] === 'verify' ? (S.vf.step === 'failed' ? 'done' : S.vf.step) : 'chat';
  const ci = order.indexOf(cur);
  const steps = [['WhatsApp link sent', 'Meta WhatsApp Cloud API; email through Resend if it fails'], ['Parent consents', 'Consent and deletion date recorded'], ['DigiLocker sign-in', 'Cashfree Secure ID hosted flow'], ['Parent shares the Aadhaar record', 'Full record returned to Cashfree'], ['Webhook queued and verified', 'Cloud Tasks delivers the signed callback'], ['Keep 4 fields, discard the rest', 'Then automatic age, gender and duplicate checks']];
  const r = S.vf && S.vf.session && S.vf.session.result;
  return `${section('Behind the scenes', `<div class="card"><ol class="steps">${steps.map(([t, d], i) => `<li class="${i < ci || cur === 'done' ? 'done' : i === ci ? 'cur' : ''}"><b>${t}</b><span>${d}</span></li>`).join('')}</ol></div>`)}
  ${r ? section('What was stored', `<div class="card cols2 small"><div><b>Kept</b><ul class="kept">${r.kept.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div><div><b>Discarded on receipt</b><ul class="dropped">${r.discarded.map((k) => `<li>${esc(k.replace('_', ' '))}</li>`).join('')}</ul></div></div>`) : ''}`;
}

// ---- venue staff ----
function viewVenue(st, p) {
  const venue = L.venueOf(st, S.venueId) || st.config.venues[0];
  S.venueId = venue.id;
  const picker = `<label class="f light">Venue<select data-change="venue">${st.config.venues.map((v) => `<option value="${v.id}" ${v.id === venue.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
  if (p[1] === 'match' && p[2]) return venueMatch(st, venue, p[2], picker);
  const today = todayIso();
  const q = qOf('venue');
  const sideText = (id) => { const t = id && L.teamOf(st, id); if (!t) return ''; const sc = L.schoolOf(st, t.schoolId); return `${teamLabel(st, id)} ${sc.name} ${sc.short}`; };
  const ms = st.matches.filter((m) => {
    if (m.venueId !== venue.id || m.bye) return false;
    if (!q) return true;
    const comp = L.compById(st, m.compId);
    return hit(q, sideText(m.home), sideText(m.away), L.sportOf(st, comp.sportId).name, L.categoryOf(st, comp.categoryId).name, comp.categoryId, comp.gender, stageLabel(m));
  });
  const todays = ms.filter((m) => m.date === today).sort((a, b) => a.time.localeCompare(b.time));
  // While searching, look through the whole remaining schedule rather than the next dozen.
  const upcoming = ms.filter((m) => m.date > today && m.home && m.away).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, q ? 60 : 12);
  const row = (m) => {
    const comp = L.compById(st, m.compId);
    return `<a class="v-row" href="#/venue/match/${m.id}"><span class="v-time">${m.date === today ? m.time : `${fmtDate(m.date)}<br>${m.time}`}</span><span class="v-comp">${esc(L.sportOf(st, comp.sportId).name)} · ${esc(L.categoryOf(st, comp.categoryId).short)} ${esc(comp.gender)}<small>${esc(stageLabel(m))}</small></span>
      <span class="v-teams">${esc(teamLabel(st, m.home))} <span class="muted">v</span> ${esc(teamLabel(st, m.away))}</span>
      <span class="v-st">${m.status === 'live' ? `<span class="live-tag">Live ${esc(liveLabel(st, m))}</span> ${fmtScore(m.homeScore)}-${fmtScore(m.awayScore)}` : m.status === 'completed' ? `FT ${fmtScore(m.homeScore)}-${fmtScore(m.awayScore)}` : m.home && m.away ? 'Not started' : 'TBD'}</span></a>`;
  };
  return portalShell('venue', '', esc(venue.name), picker, `
    <div class="tools">${searchBox('venue', 'Find a school, sport or age group')}</div>
    ${section(`Today <span class="count">${todays.length}</span>`, `<div class="card flush">${todays.map(row).join('') || (q ? noHits(q) : '<div class="empty">No matches here today.</div>')}</div>`)}
    ${section('Coming up', `<div class="card flush">${upcoming.map(row).join('') || (q ? noHits(q) : '<div class="empty">Nothing scheduled.</div>')}</div>`)}`, esc(venue.detail));
}
async function loadPhotos(matchId, force) {
  const cached = S.photos[matchId];
  if (!force && cached && (cached.loading || Date.parse(cached.expiresAt) > Date.now())) return;
  S.photos[matchId] = { loading: true };
  try { S.photos[matchId] = await api('GET', `/api/matches/${matchId}/photo-urls?venue=${S.venueId}`); } catch (e) { S.photos[matchId] = { error: e.message }; }
  render();
}
function tickTimers() {
  document.querySelectorAll('[data-expires]').forEach((el) => {
    const left = Math.max(0, Math.round((Date.parse(el.dataset.expires) - Date.now()) / 1000));
    el.textContent = left ? `${Math.floor(left / 60)}:${pad(left % 60)}` : 'expired';
    if (!left && !el.dataset.done) { el.dataset.done = 1; render(); }
  });
}
setInterval(tickTimers, 1000);
function venueMatch(st, venue, id, picker) {
  const m = st.matches.find((x) => x.id === id);
  if (!m || m.venueId !== venue.id) return portalShell('venue', '', 'Not at your venue', picker, '<div class="empty">This match is not at your venue. <a href="#/venue">Back</a></div>');
  const comp = L.compById(st, m.compId);
  const sp = L.sportOf(st, comp.sportId);
  const ph = S.photos[id] || {};
  const expired = ph.expiresAt && Date.parse(ph.expiresAt) <= Date.now();
  const done = m.status === 'completed', live = m.status === 'live';
  const step = sp.scoring === 'chess' ? 0.5 : sp.scoring === 'runs' || sp.scoring === 'points' ? 1 : 1;
  const side = (tid) => {
    if (!tid) return '<div class="empty">To be decided</div>';
    const t = L.teamOf(st, tid);
    const players = t.playerIds.map((x) => L.studentOf(st, x)).filter(Boolean);
    const inCount = players.filter((s) => m.checkins[s.id]).length;
    return section(`<span class="club-in">${crest(st, t, 22)}${esc(L.schoolOf(st, t.schoolId).name)}</span>`, `<div class="players">${players.map((s) => {
      const url = ph.urls && ph.urls[s.id];
      const iss = L.playerIssues(st, t, s);
      return `<div class="pc ${m.checkins[s.id] ? 'in' : ''} ${iss.length ? 'bad' : ''}"><div class="pc-ph">${ph.loading ? 'Loading…' : ph.error ? esc(ph.error) : expired ? 'Link expired' : url ? `<img src="${esc(photoSrc(url))}" alt="">` : 'No verified photo'}</div>
        <div class="pc-m"><b>${esc(s.name || s.enteredName)}</b><span>${s.dob ? `Born ${fmtDate(s.dob)}` : ''}</span>${iss.length ? `<span class="err-t">Cannot play: ${esc(iss[0].text)}</span>` : ''}
        ${!done && !iss.length ? `<button class="btn sm ${m.checkins[s.id] ? 'ok' : ''}" data-action="checkin" data-match="${m.id}" data-sid="${s.id}" data-present="${m.checkins[s.id] ? 0 : 1}">${m.checkins[s.id] ? 'Checked in' : 'Photo matches · check in'}</button>` : ''}</div></div>`;
    }).join('')}</div>`, `<span class="muted small">${inCount}/${players.length} checked in</span>`);
  };
  const scoreCtl = (which, val) => `<div class="sc-ctl"><button class="btn sm" data-action="live-adj" data-match="${m.id}" data-side="${which}" data-d="-${step}">−</button><b>${fmtScore(val)}</b><button class="btn sm" data-action="live-adj" data-match="${m.id}" data-side="${which}" data-d="${step}">+</button></div>`;
  const control = done ? `<div class="ctl"><span class="muted">Final score</span><b class="big">${fmtScore(m.homeScore)} - ${fmtScore(m.awayScore)}</b></div>`
    : live ? `<div class="ctl"><span class="live-tag">Live ${esc(liveLabel(st, m))}</span>${scoreCtl('home', m.homeScore)}<span class="muted">${esc(teamLabel(st, m.home))} v ${esc(teamLabel(st, m.away))}</span>${scoreCtl('away', m.awayScore)}<button class="btn primary" data-action="full-time" data-match="${m.id}">Full time</button>${m.autoplay ? '<span class="muted small">Simulated live — any change takes over.</span>' : ''}</div>`
      : m.home && m.away ? `<div class="ctl"><span class="muted">Scheduled ${m.time}</span><button class="btn primary" data-action="start-match" data-match="${m.id}">Start match</button></div>` : '';
  return portalShell('venue', '', `${esc(teamLabel(st, m.home))} v ${esc(teamLabel(st, m.away))}`, picker, `
    <p><a class="back" href="#/venue">← Match day</a> <span class="muted">${esc(L.compName(st, comp))} · ${esc(stageLabel(m))} · ${fmtDate(m.date)} ${m.time}</span></p>
    <div class="card">${control}</div>
    <div class="banner info row"><span>Photos load through signed links that expire in <b class="timer" ${ph.expiresAt ? `data-expires="${ph.expiresAt}"` : ''}>—</b>. Every view is written to the audit log.</span><span class="spacer"></span>
      <button class="btn sm" data-action="refresh-photos" data-match="${m.id}">New links</button><button class="btn sm" data-action="tamper" data-match="${m.id}">Try a tampered link</button></div>
    ${S.tamper[m.id] ? `<div class="banner err small">Tampered link → <b>${esc(S.tamper[m.id])}</b></div>` : ''}
    <div class="cols2">${side(m.home)}${side(m.away)}</div>`, esc(venue.name));
}

// ---- infrastructure ----
const PULSE = { razorpay: ['razorpay', 'tasks', 'run', 'sql'], cashfree: ['cashfree', 'tasks', 'run', 'sql'], whatsapp: ['whatsapp', 'run'], email: ['resend', 'run'], app: ['cf', 'run', 'sql', 'logs'], infra: ['tf', 'run', 'sql', 'gcs'] };
function eventRow(e) {
  return `<li class="${S.newEvents.has(e.id) ? 'new' : ''}"><span class="muted">${fmtTs(e.ts)}</span><span class="src src-${e.source}">${e.source}</span><span><b>${esc(e.type)}</b> ${e.status === 'queued' ? badge('queued', 'warn') : e.status === 'failed' ? badge('failed', 'err') : ''}<span class="muted ev-d">${esc(e.detail || '')}</span></span></li>`;
}
function diagram() {
  const on = (id) => (S.pulse && S.pulse.nodes.has(id) ? ' pulse' : '');
  const node = (id, x, y, w, h, title, sub, cls = '') => `<g class="node ${cls}${on(id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><text x="${x + 12}" y="${y + 22}" font-weight="600">${title}</text>${sub ? `<text class="sub" x="${x + 12}" y="${y + 38}">${sub}</text>` : ''}</g>`;
  const edge = (d, ids, cls = '', arrow = true) => `<path class="edge ${cls}${ids.every((i) => S.pulse && S.pulse.nodes.has(i)) ? ' pulse' : ''}" d="${d}"${arrow ? ' marker-end="url(#ar)"' : ''}/>`;
  return `<svg viewBox="0 0 1000 470" role="img" aria-label="Architecture diagram">
    <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#9a9aa5"/></marker></defs>
    <rect x="205" y="18" width="590" height="395" rx="10" fill="none" stroke="#e8a0a8" stroke-dasharray="6 5"/>
    <text x="220" y="40" font-size="11" fill="#a3001b" font-weight="700">GCP PROJECT · season ${esc(S.st.config.season.id)} · asia-south1 (Mumbai)</text>
    ${['Organisers', 'School admins', 'Parents', 'Venue staff', 'Public'].map((t, i) => node('u' + i, 10, 50 + i * 62, 140, 44, t, '')).join('')}
    ${node('cf', 225, 120, 130, 150, 'Cloudflare', 'WAF · bots · rate limits')}
    ${node('idp', 225, 300, 130, 56, 'Identity Platform', '2FA for staff', 'gcp')}
    ${node('run', 400, 120, 170, 90, 'Cloud Run', 'Next.js app (TypeScript)', 'gcp')}
    ${node('tasks', 400, 280, 170, 70, 'Cloud Tasks / Pub/Sub', 'webhook queue → worker', 'gcp')}
    ${node('sql', 610, 55, 170, 60, 'Cloud SQL Postgres', 'primary + standby, private', 'gcp')}
    ${node('gcs', 610, 130, 170, 60, 'Cloud Storage', 'encrypted photos, signed URLs', 'gcp')}
    ${node('sm', 610, 205, 170, 50, 'Secret Manager', 'API keys', 'gcp')}
    ${node('logs', 610, 270, 170, 60, 'Cloud Logging', 'audit log of every access', 'gcp')}
    ${node('cashfree', 830, 50, 160, 56, 'Cashfree Secure ID', 'DigiLocker', 'ext')}
    ${node('razorpay', 830, 130, 160, 50, 'Razorpay', 'payments', 'ext')}
    ${node('whatsapp', 830, 200, 160, 56, 'WhatsApp Cloud API', 'Meta · links and codes', 'ext')}
    ${node('resend', 830, 280, 160, 50, 'Resend', 'email fallback', 'ext')}
    ${node('tf', 225, 425, 555, 36, 'Terraform — whole project as code, rebuilt each season, deleted after awards', '', 'gcp')}
    ${[0, 1, 2, 3, 4].map((i) => edge(`M150 ${72 + i * 62} H185 V195 H225`, ['cf'])).join('')}
    ${edge('M355 165 H400', ['cf', 'run'])}${edge('M290 270 V300', ['cf'])}
    ${edge('M570 140 H592 V85 H610', ['run', 'sql'])}${edge('M570 160 H610', ['run', 'gcs'])}${edge('M570 175 H592 V230 H610', ['run'])}${edge('M570 195 H592 V300 H610', ['run', 'logs'])}
    <text x="640" y="27" font-size="10" fill="#6b6b76">API calls</text>
    ${edge('M520 120 V30 H812 V78 H830', ['run', 'cashfree'])}${edge('M812 78 V228 H830', ['run', 'whatsapp'])}${edge('M812 228 V305 H830', ['run', 'resend'])}${edge('M812 78 V155 H830', ['run', 'razorpay'])}
    <text x="640" y="380" font-size="10" fill="#a3001b">signed webhooks</text>
    ${edge('M990 95 H996 V388 H485 V350', ['tasks'], 'hook')}${edge('M990 155 H996', ['razorpay', 'tasks'], 'hook', false)}${edge('M990 240 H996', ['whatsapp', 'tasks'], 'hook', false)}
    ${edge('M485 280 V210', ['tasks', 'run'])}
  </svg>`;
}
function viewInfra(st) {
  const r = costCalc();
  const eq = qOf('events');
  const evs = st.events.filter((e) => hit(eq, e.source, e.type, e.detail, e.status)).slice(0, 60);
  return portalShell('infra', '', 'Infrastructure and data handling', '', `
    <div class="cols-infra">
      ${section('Architecture', `<div class="card diagram">${diagram()}<p class="muted small">Dashed lines are signed webhooks. Nothing is marked paid or verified until a webhook passes its signature check. Boxes light up as events happen.</p></div>`)}
      ${section('Live event stream', `<div class="card flush"><div class="srch-bar">${searchBox('events', 'Filter events, e.g. razorpay or webhook', 'sm')}</div><ul class="feed tall">${evs.map(eventRow).join('') || `<li class="empty">Nothing matches “${esc(eq)}”.</li>`}</ul></div>`)}
    </div>
    <div class="cols2">
      ${section('This demo vs production', `<div class="card flush"><table class="tbl"><thead><tr><th>In this demo</th><th>In production</th></tr></thead><tbody>
        ${[['Node server, data in memory', 'Cloud Run + Cloud SQL with standby'], ['setTimeout queue + HMAC check', 'Cloud Tasks / Pub/Sub + provider signatures'], ['Mock DigiLocker screens', 'Cashfree Secure ID hosted flow'], ['Mock checkout', 'Razorpay Checkout + webhooks'], ['Simulated inbox', 'WhatsApp Cloud API templates'], ['HMAC-signed photo URLs, 5 min', 'GCS V4 signed URLs, private bucket'], ['Demo view switcher', 'Identity Platform with 2FA'], ['Matches that play themselves', 'Scores entered by venue staff'], ['“End season” button', 'terraform destroy of the season project']].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}
      </tbody></table></div>`)}
      ${section('Data lifecycle', `<div class="card">
        <div class="timeline">${[['Registration closed', fmtDate(st.config.season.registrationCloses)], ['First match', fmtDate(st.config.season.matchStart)], ['Awards', fmtDate(st.config.season.awardsDate)], ['Data deleted', fmtDate(st.config.season.deletionDate)]].map(([a, b]) => `<div><b>${a}</b><span class="muted small">${b}</span></div>`).join('')}</div>
        <p class="small">Stored per student: <b>name, gender, date of birth, photo</b>, plus the parent's WhatsApp number for messages. Address, parent's name and Aadhaar digits are discarded on receipt.</p>
        <div class="row">${st.seasonEnded ? badge('Season deleted', 'err') : '<button class="btn danger" data-action="end-season">Simulate end of season</button>'}<button class="btn" data-action="reset">Reset demo data</button></div></div>`)}
    </div>
    ${section('Cost per season (estimate)', `<div class="card"><div class="frow">
      <label class="f grow">Schools: <b data-cost-out="schools">${S.cost.schools}</b><input data-cost="schools" type="range" min="8" max="500" value="${S.cost.schools}"></label>
      ${[['perSchool', 'Students per school', 1], ['verify', '₹ per verification', 0.5], ['msgs', 'Messages per student', 1], ['msgRate', '₹ per message', 0.01], ['base', 'Fixed hosting ₹', 1000]].map(([k, l, s]) => `<label class="f">${l}<input data-cost="${k}" type="number" step="${s}" min="0" value="${S.cost[k]}" class="w90"></label>`).join('')}
    </div><div data-cost-result>${costResult(r)}</div><p class="muted small">Illustrative. The real figure depends mainly on Cashfree's quoted rate. Razorpay's fee is deducted from collected fees and is not included.</p></div>`)}`);
}
function costCalc() {
  const c = S.cost;
  const students = c.schools * c.perSchool;
  const items = [['Hosting (fixed, 4 months)', c.base], ['Hosting (scales with load)', students * c.varHost], ['DigiLocker verifications', students * c.verify], ['WhatsApp messages', students * c.msgs * c.msgRate]];
  return { students, items, total: items.reduce((a, [, v]) => a + v, 0) };
}
function costResult(r) {
  const max = Math.max(...r.items.map(([, v]) => v));
  return `<div class="cost"><div class="cost-total"><span class="muted small">${r.students.toLocaleString('en-IN')} students</span><b>${money(Math.round(r.total))}</b><span class="muted small">per season</span></div>
    <div class="bars">${r.items.map(([l, v]) => `<div class="bar-row"><span>${l}</span><span class="bar"><i style="width:${(v / max) * 100}%"></i></span><b>${money(Math.round(v))}</b></div>`).join('')}</div></div>`;
}

const PORTAL_VIEWS = { org: viewOrg, school: viewSchool, parent: viewParent, venue: viewVenue, infra: viewInfra };

// ---------- modal (Razorpay mock; used if a fee is outstanding) ----------
function modalHtml(st) {
  const m = S.modal;
  const t = L.teamOf(st, m.teamId);
  const body = {
    checkout: `<div class="small muted">${esc(L.schoolOf(st, t.schoolId).name)} · ${esc(L.compName(st, t))}</div><button class="btn primary" data-action="rzp-pay" data-outcome="success">Pay ${money(m.order.amount)}</button><button class="btn danger" data-action="rzp-pay" data-outcome="failure">Simulate failed payment</button>`,
    waiting: `<div class="spinner"></div><p class="small muted c">Waiting for Razorpay's signed webhook…</p>`,
    done: `<b class="c">Payment confirmed by Razorpay</b><button class="btn primary" data-action="modal-close">Done</button>`,
    failed: `<b class="c">Payment failed</b><button class="btn" data-action="modal-close">Close</button>`,
  }[m.phase];
  return `<div class="overlay"><div class="modal"><div class="modal-h"><span>Razorpay · test</span><b>${money(m.order.amount)}</b></div><div class="modal-b">${body}</div></div></div>`;
}
function checkModal() {
  const m = S.modal;
  if (!m || m.phase !== 'waiting') return;
  const pay = S.st.payments.find((x) => x.orderId === m.order.orderId);
  if (pay && pay.status === 'paid') m.phase = 'done';
  if (pay && pay.status === 'failed') m.phase = 'failed';
}

// ---------- events ----------
const ACTIONS = {
  'menu-toggle': () => { S.menu = S.menu ? null : {}; render(); },
  'menu-sport': (d) => { S.menu = { sport: d.sport }; render(); },
  'demo-toggle': () => { S.demo = !S.demo; render(); },
  'demo-close': () => { S.demo = false; },
  cat: (d) => { S.cat = d.cat; render(); },
  day: (d) => { S.day[d.key] = d.day; delete S.q['m:' + d.key.split('/').slice(0, 2).join('/')]; render(); },
  'q-clear': (d) => setQuery(d.key, '', false),
  school: (d) => act(() => api('POST', `/api/schools/${d.id}/${d.do}`), d.do === 'approve' ? 'Application accepted' : 'Application declined'),
  'dup-clear': (d) => act(() => api('POST', `/api/duplicates/${encodeURIComponent(d.key)}`, { action: 'clear' }), 'Marked as different students'),
  'dup-remove': (d) => act(() => api('POST', `/api/duplicates/${encodeURIComponent(d.key)}`, { action: 'remove', studentId: d.sid }), 'Duplicate registration removed'),
  'org-remove': (d) => act(() => api('POST', `/api/teams/${d.team}/remove-player`, { studentId: d.sid }), 'Player removed from squad'),
  simulate: (d) => act(() => api('POST', `/api/competitions/${d.comp}/simulate`)).then((r) => r && toast(`${r.simulated} result${r.simulated === 1 ? '' : 's'} entered`, 'ok')),
  'send-link': (d) => act(() => api('POST', `/api/students/${d.sid}/send-link`), 'WhatsApp link sent. Open Demo views → Parent to see it.'),
  'del-player': (d) => act(() => api('DELETE', `/api/teams/${d.team}/players/${d.sid}`), 'Player removed'),
  'rzp-pay': async (d) => { const r = await act(() => api('POST', `/api/mock-razorpay/${S.modal.order.orderId}`, { outcome: d.outcome })); if (r) { S.modal.phase = 'waiting'; render(); } },
  'modal-close': () => { S.modal = null; render(); },
  'open-chat': (d) => { S.parentPhone = d.phone; S.vf = null; render(); },
  'vf-consent': async () => {
    if (!document.getElementById('consent').checked) return toast('Please tick the consent box', 'err');
    try { await api('POST', `/api/verify/${S.vf.token}/consent`, { consent: true }); S.vf.step = 'otp'; render(); } catch (e) { toast(e.message, 'err'); }
  },
  'vf-otp': () => { S.vf.step = 'share'; render(); },
  'vf-share': async (d) => {
    try { await api('POST', `/api/verify/${S.vf.token}/digilocker`, { decline: d.decline === '1' }); S.vf.step = 'processing'; render(); pollVerify(); } catch (e) { toast(e.message, 'err'); }
  },
  checkin: (d) => act(() => api('POST', `/api/matches/${d.match}/checkin`, { venue: S.venueId, studentId: d.sid, present: d.present === '1' })),
  'start-match': (d) => act(() => api('POST', `/api/matches/${d.match}/start`, { venue: S.venueId }), 'Match started — it is live on the public site'),
  'live-adj': (d) => {
    const m = S.st.matches.find((x) => x.id === d.match);
    const h = Math.max(0, (m.homeScore || 0) + (d.side === 'home' ? Number(d.d) : 0));
    const a = Math.max(0, (m.awayScore || 0) + (d.side === 'away' ? Number(d.d) : 0));
    return act(() => api('POST', `/api/matches/${d.match}/live`, { venue: S.venueId, home: h, away: a }));
  },
  'full-time': (d) => { const m = S.st.matches.find((x) => x.id === d.match); return act(() => api('POST', `/api/matches/${d.match}/score`, { venue: S.venueId, home: m.homeScore, away: m.awayScore }), 'Full time — standings updated'); },
  'refresh-photos': (d) => loadPhotos(d.match, true),
  tamper: async (d) => {
    const ph = S.photos[d.match];
    const url = ph && ph.urls && Object.values(ph.urls)[0];
    if (!url) return toast('Load the photo links first', 'err');
    const res = await rawGet(url.replace(/sig=([0-9a-f])/, (x, c) => 'sig=' + (c === 'a' ? 'b' : 'a')));
    S.tamper[d.match] = `${res.status} ${res.error || ''}`;
    render();
  },
  'end-season': () => { if (confirm('Delete all student data for this season? This simulates deleting the season project, including backups.')) act(() => api('POST', '/api/admin/end-season'), 'Season project deleted'); },
  reset: () => { S.photos = {}; S.vf = null; S.modal = null; act(() => api('POST', '/api/admin/reset'), 'Demo data reset'); },
};
async function pollVerify() {
  for (let i = 0; i < 20 && S.vf && S.vf.step === 'processing'; i++) {
    await new Promise((r) => setTimeout(r, 700));
    try {
      const d = await api('GET', '/api/verify/' + S.vf.token);
      if (d.session.status === 'completed' || d.session.status === 'failed') {
        Object.assign(S.vf, d, { step: d.session.status === 'completed' ? 'done' : 'failed' });
        await sync(true);
        return;
      }
    } catch { /* keep polling */ }
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (S.menu && !e.target.closest('.sw')) { S.menu = null; render(); }
    if (S.demo && !e.target.closest('.demo')) { S.demo = false; render(); }
    return;
  }
  if (el.disabled) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  if (el.tagName === 'A' && el.dataset.action !== 'demo-close') e.preventDefault();
  fn(el.dataset);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const k = e.target.dataset && e.target.dataset.search;
  if (k != null && S.q[k]) { e.preventDefault(); return setQuery(k, '', true); }
  if (S.menu || S.demo) { S.menu = null; S.demo = false; render(); }
});
document.addEventListener('change', (e) => {
  const c = e.target.dataset.change;
  if (c === 'school') { S.schoolId = e.target.value; store.set('schoolId', S.schoolId); location.hash = '#/school'; render(); }
  if (c === 'venue') { S.venueId = e.target.value; store.set('venueId', S.venueId); S.photos = {}; location.hash = '#/venue'; render(); }
});
// Search boxes re-render the page as you type; put the cursor back where it was.
function setQuery(key, value, keepFocus) {
  S.q[key] = value;
  const el0 = document.querySelector(`[data-search="${CSS.escape(key)}"]`);
  const pos = el0 && keepFocus ? el0.selectionStart : value.length;
  render();
  const el = document.querySelector(`[data-search="${CSS.escape(key)}"]`);
  if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(pos, pos); } catch { /* ignore */ } }
}
document.addEventListener('input', (e) => {
  if (e.target.dataset.search != null) return setQuery(e.target.dataset.search, e.target.value, true);
  const k = e.target.dataset.cost;
  if (!k) return;
  S.cost[k] = Number(e.target.value) || 0;
  const out = document.querySelector('[data-cost-out="schools"]');
  if (out) out.textContent = S.cost.schools;
  document.querySelector('[data-cost-result]').innerHTML = costResult(costCalc());
});
document.addEventListener('focusout', () => setTimeout(() => { if (S.pending && !isTyping()) { S.pending = false; render(); } }, 0));
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));
  const kind = f.dataset.form;
  if (kind === 'register') {
    const r = await act(() => api('POST', '/api/schools', v));
    if (r) { S.applied = r; render(); window.scrollTo(0, 0); }
  }
  if (kind === 'add-player') await act(() => api('POST', `/api/teams/${f.dataset.team}/players`, v), 'Player added — now send the WhatsApp link');
  if (kind === 'settings') {
    const sports = S.st.config.sports.map((s) => ({ id: s.id, squadMin: v['min_' + s.id], squadMax: v['max_' + s.id] }));
    await act(() => api('POST', '/api/config', { ageCutoff: v.ageCutoff, feeAmount: v.feeAmount, sports }), 'Settings saved — eligibility re-checked');
  }
});

(async function boot() {
  let server = false;
  try {
    const res = await fetch('api/sync?dv=-1&lv=0', { cache: 'no-store' });
    server = res.ok && (res.headers.get('content-type') || '').includes('application/json');
  } catch { server = false; }
  if (!server) {
    app.innerHTML = '<div class="boot">Loading the season…</div>';
    await new Promise((r) => setTimeout(r, 30)); // let the message paint before the season is generated
    engine = window.Engine.createEngine();
    setInterval(engine.tick, 3000);
  }
  await sync(true);
  onRoute();
  setInterval(() => sync(false), 2000);
  setInterval(() => { if (!isTyping() && !S.menu && !S.demo && !menuHovered() && S.st && S.st.matches.some((m) => m.status === 'live')) render(); }, 20000);
})();
