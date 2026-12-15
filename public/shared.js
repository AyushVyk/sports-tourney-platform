// Tournament domain logic shared by the server (require) and the browser (window.Logic).
// Eligibility, duplicate detection, roster readiness, fixture draw, standings and knockouts.
(function (root) {
  'use strict';

  // ---------- dates ----------
  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function addYears(iso, n) {
    const [y, m, d] = iso.split('-');
    return `${Number(y) + n}-${m}-${d}`;
  }
  function ageOn(dob, on) {
    const [y1, m1, d1] = dob.split('-').map(Number);
    const [y2, m2, d2] = on.split('-').map(Number);
    let a = y2 - y1;
    if (m2 < m1 || (m2 === m1 && d2 < d1)) a--;
    return a;
  }

  // ---------- lookups ----------
  const sportOf = (st, id) => st.config.sports.find((s) => s.id === id);
  const categoryOf = (st, id) => st.config.categories.find((c) => c.id === id);
  const schoolOf = (st, id) => st.schools.find((s) => s.id === id);
  const studentOf = (st, id) => st.students.find((s) => s.id === id);
  const teamOf = (st, id) => st.teams.find((t) => t.id === id);
  const venueOf = (st, id) => st.config.venues.find((v) => v.id === id);
  const compIdOf = (t) => `${t.sportId}-${t.categoryId}-${t.gender.toLowerCase()}`;

  // Under-N: the player must be younger than N on the cut-off date, i.e. born strictly after (cutoff - N years).
  function bornAfter(cfg, categoryId) {
    const c = cfg.categories.find((x) => x.id === categoryId);
    return addYears(cfg.season.ageCutoff, -c.maxAge);
  }

  function compName(st, comp) {
    return `${sportOf(st, comp.sportId).name} · ${categoryOf(st, comp.categoryId).name} ${comp.gender}`;
  }

  // ---------- duplicates ----------
  const normName = (n) => (n || '').toLowerCase().replace(/[^a-z]/g, '');
  function duplicateGroups(st) {
    const map = {};
    for (const s of st.students) {
      if (s.verification !== 'verified' || s.removed) continue;
      const k = normName(s.name) + '|' + s.dob;
      (map[k] = map[k] || []).push(s.id);
    }
    return Object.entries(map)
      .filter(([, ids]) => ids.length > 1)
      .map(([key, studentIds]) => ({ key, studentIds, status: st.dupReviews[key] || 'open' }));
  }
  function openDuplicateFor(st, sid) {
    return duplicateGroups(st).find((g) => g.status === 'open' && g.studentIds.includes(sid));
  }

  // ---------- eligibility ----------
  function playerIssues(st, team, s) {
    const issues = [];
    if (s.verification === 'failed') {
      issues.push({ code: 'failed', text: 'DigiLocker verification failed' + (s.failReason ? ` — ${s.failReason}` : '') });
      return issues;
    }
    if (s.verification !== 'verified') {
      issues.push({ code: 'unverified', text: 'Awaiting parent DigiLocker verification' });
      return issues;
    }
    const ba = bornAfter(st.config, team.categoryId);
    if (!(s.dob > ba)) {
      issues.push({
        code: 'overage',
        text: `Over age for ${categoryOf(st, team.categoryId).name}: born ${s.dob}, must be born after ${ba}`,
      });
    }
    const g = st.config.genders.find((x) => x.id === team.gender);
    if (g && s.gender !== g.allowed) {
      issues.push({ code: 'gender', text: `Verified gender (${s.gender}) does not match ${team.gender} category` });
    }
    if (openDuplicateFor(st, s.id)) {
      issues.push({ code: 'duplicate', text: 'Possible duplicate registration — under organiser review' });
    }
    return issues;
  }

  function teamReadiness(st, team) {
    const sport = sportOf(st, team.sportId);
    const players = team.playerIds.map((id) => studentOf(st, id)).filter(Boolean);
    const n = players.length;
    const issues = players.map((p) => playerIssues(st, team, p));
    const verified = players.every((p) => p.verification === 'verified');
    const eligible = issues.every((list) => !list.some((i) => i.code === 'overage' || i.code === 'gender' || i.code === 'failed'));
    const noDup = issues.every((list) => !list.some((i) => i.code === 'duplicate'));
    const checks = [
      { label: `Squad size ${sport.squadMin}${sport.squadMax !== sport.squadMin ? '–' + sport.squadMax : ''}`, ok: n >= sport.squadMin && n <= sport.squadMax, detail: `${n} player${n === 1 ? '' : 's'}` },
      { label: 'All players verified via DigiLocker', ok: n > 0 && verified, detail: `${players.filter((p) => p.verification === 'verified').length}/${n} verified` },
      { label: 'All players eligible (age & gender)', ok: n > 0 && eligible },
      { label: 'No open duplicate flags', ok: noDup },
      { label: 'Entry fee confirmed by Razorpay', ok: team.fee.status === 'paid', detail: team.fee.status === 'pending' ? 'awaiting webhook' : '' },
    ];
    return { checks, ready: checks.every((c) => c.ok), done: checks.filter((c) => c.ok).length };
  }

  // ---------- competitions ----------
  // Competitions are derived from teams; cache per teams array (the client swaps in a new array on every sync).
  const compCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  const matchCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function competitions(st) {
    const hit = compCache && compCache.get(st.teams);
    if (hit && hit.n === st.teams.length) return hit.list;
    const list = buildCompetitions(st);
    if (compCache) compCache.set(st.teams, { n: st.teams.length, list, byId: new Map(list.map((c) => [c.id, c])) });
    return list;
  }
  function buildCompetitions(st) {
    const map = {};
    for (const t of st.teams) {
      const id = compIdOf(t);
      if (!map[id]) map[id] = { id, sportId: t.sportId, categoryId: t.categoryId, gender: t.gender, teamIds: [] };
      map[id].teamIds.push(t.id);
    }
    const order = st.config.sports.map((s) => s.id);
    return Object.values(map).sort((a, b) => order.indexOf(a.sportId) - order.indexOf(b.sportId) || a.categoryId.localeCompare(b.categoryId));
  }
  const compById = (st, id) => { const list = competitions(st); const hit = compCache && compCache.get(st.teams); return hit ? hit.byId.get(id) : list.find((c) => c.id === id); };
  // Index matches by competition; rebuilt when matches are added (objects are shared, so status changes show through).
  function compMatches(st, id) {
    if (!matchCache) return st.matches.filter((m) => m.compId === id);
    let hit = matchCache.get(st.matches);
    if (!hit || hit.n !== st.matches.length) {
      const by = new Map();
      for (const m of st.matches) { if (!by.has(m.compId)) by.set(m.compId, []); by.get(m.compId).push(m); }
      hit = { n: st.matches.length, by };
      matchCache.set(st.matches, hit);
    }
    return (hit.by.get(id) || []).slice();
  }

  function winnerOf(m) {
    if (m.bye) return m.winner;
    if (m.status !== 'completed') return null;
    if (m.homeScore === m.awayScore) return null;
    return m.homeScore > m.awayScore ? m.home : m.away;
  }

  // Basketball has no draws and no league points: tables rank by win percentage, then point difference.
  const noDraws = (sport) => sport.scoring === 'points';
  const tableByPct = (sport) => sport.scoring === 'points';
  const pct = (r) => (r.p ? r.w / r.p : 0);
  const rowCmp = (sport) => (x, y) => (tableByPct(sport) ? pct(y) - pct(x) || y.w - x.w : y.pts - x.pts)
    || (y.f - y.a) - (x.f - x.a) || y.f - x.f || x.teamId.localeCompare(y.teamId);

  function standings(st, compId, group) {
    const sport = sportOf(st, compById(st, compId).sportId);
    const ms = compMatches(st, compId).filter((m) => m.stage === 'group' && m.group === group);
    const rows = {};
    const row = (id) => (rows[id] = rows[id] || { teamId: id, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0, pts: 0 });
    for (const m of ms) {
      row(m.home); row(m.away);
      if (m.status !== 'completed') continue;
      const h = row(m.home), a = row(m.away);
      h.p++; a.p++;
      h.f += m.homeScore; h.a += m.awayScore; a.f += m.awayScore; a.a += m.homeScore;
      if (m.homeScore > m.awayScore) { h.w++; a.l++; h.pts += sport.points.win; a.pts += sport.points.loss; }
      else if (m.homeScore < m.awayScore) { a.w++; h.l++; a.pts += sport.points.win; h.pts += sport.points.loss; }
      else { h.d++; a.d++; h.pts += sport.points.draw; a.pts += sport.points.draw; }
    }
    return Object.values(rows).map((r) => Object.assign(r, { pct: pct(r) })).sort(rowCmp(sport));
  }

  function compGroups(st, compId) {
    return [...new Set(compMatches(st, compId).filter((m) => m.stage === 'group').map((m) => m.group))].sort();
  }

  function compStatus(st, comp) {
    const ms = compMatches(st, comp.id);
    if (!ms.length) {
      const confirmed = comp.teamIds.filter((id) => teamOf(st, id).status === 'confirmed').length;
      return confirmed >= 2 && confirmed === comp.teamIds.length ? 'ready' : 'registration';
    }
    if (champion(st, comp.id)) return 'complete';
    return ms.some((m) => m.stage === 'knockout') ? 'knockout' : 'group';
  }

  function champion(st, compId) {
    const ms = compMatches(st, compId);
    const final = ms.find((m) => m.stage === 'knockout' && m.roundName === 'Final');
    if (final) return winnerOf(final);
    const comp = compById(st, compId);
    if (comp && sportOf(st, comp.sportId).format === 'round_robin' && ms.length && ms.every((m) => m.status === 'completed')) {
      return standings(st, compId, 'A')[0].teamId;
    }
    return null;
  }

  // ---------- fixtures ----------
  function nextId(st, prefix, width) {
    st.seq[prefix] = (st.seq[prefix] || 0) + 1;
    return prefix + String(st.seq[prefix]).padStart(width || 3, '0');
  }

  function slotTime(st, venueId, date) {
    const used = st.matches.filter((m) => m.venueId === venueId && m.date === date).length;
    const mins = 8 * 60 + (used % 10) * 75;
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }

  function roundRobin(ids) {
    const a = ids.slice();
    if (a.length % 2) a.push(null);
    const n = a.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const h = a[i], w = a[n - 1 - i];
        if (h && w) pairs.push(r % 2 ? [w, h] : [h, w]);
      }
      rounds.push(pairs);
      a.splice(1, 0, a.pop());
    }
    return rounds;
  }

  function bracketOrder(size) {
    let order = [1];
    while (order.length < size) {
      const n = order.length * 2;
      order = order.flatMap((x) => [x, n + 1 - x]);
    }
    return order;
  }

  const ROUND_NAMES = { 1: 'Final', 2: 'Semi-final', 4: 'Quarter-final', 8: 'Round of 16' };

  function addMatch(st, comp, sport, m) {
    const match = Object.assign({
      id: nextId(st, 'M'), compId: comp.id, venueId: sport.venueId,
      status: 'scheduled', homeScore: null, awayScore: null, checkins: {},
    }, m);
    match.time = slotTime(st, match.venueId, match.date);
    st.matches.push(match);
    return match;
  }

  function createKnockoutRound(st, comp, entrants, round, date) {
    const sport = sportOf(st, comp.sportId);
    const count = entrants.length / 2;
    for (let i = 0; i < count; i++) {
      const home = entrants[2 * i] || null, away = entrants[2 * i + 1] || null;
      const m = addMatch(st, comp, sport, { stage: 'knockout', round, roundName: ROUND_NAMES[count] || `Round ${round}`, slot: i, home, away, date });
      if (!home || !away) { m.bye = true; m.winner = home || away; m.status = 'completed'; }
    }
  }

  function seedKnockout(st, comp, seeds, date) {
    let size = 1;
    while (size < seeds.length) size *= 2;
    const entrants = bracketOrder(size).map((s) => seeds[s - 1] || null);
    createKnockoutRound(st, comp, entrants, 1, date);
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function draw(st, compId, rng) {
    const comp = compById(st, compId);
    if (!comp) throw new Error('Unknown competition');
    if (compMatches(st, compId).length) throw new Error('Fixtures already drawn');
    const sport = sportOf(st, comp.sportId);
    const teams = shuffle(comp.teamIds.filter((id) => teamOf(st, id).status === 'confirmed'), rng);
    if (teams.length < 2) throw new Error('At least two confirmed teams are needed to draw');
    for (const id of comp.teamIds) {
      const t = teamOf(st, id);
      if (t.status !== 'confirmed') t.status = 'not_entered';
    }
    const start = st.config.season.matchStart;
    if (sport.format === 'knockout') {
      seedKnockout(st, comp, teams, start);
      return;
    }
    // 6–8 teams: two groups (semi-finals); 9–16 teams: four groups (quarter-finals); larger: eight groups (round of 16).
    const groupCount = sport.format === 'round_robin' || teams.length <= 5 ? 1 : teams.length <= 8 ? 2 : teams.length <= 16 ? 4 : 8;
    const groups = Array.from({ length: groupCount }, () => []);
    teams.forEach((t, i) => groups[i % groupCount].push(t));
    groups.forEach((g, gi) => {
      const letter = String.fromCharCode(65 + gi);
      roundRobin(g).forEach((pairs, r) => {
        for (const [home, away] of pairs) {
          addMatch(st, comp, sport, { stage: 'group', group: letter, round: r + 1, home, away, date: addDays(start, 7 * r) });
        }
      });
    });
  }

  function qualifiers(st, compId) {
    const groups = compGroups(st, compId);
    const tables = groups.map((g) => standings(st, compId, g));
    if (groups.length === 1) return tables[0].slice(0, Math.min(4, tables[0].length >= 4 ? 4 : 2)).map((r) => r.teamId);
    const winners = tables.map((t) => t[0].teamId);
    const runners = tables.map((t) => t[1]).filter(Boolean);
    if (groups.length === 3) {
      runners.sort(rowCmp(sportOf(st, compById(st, compId).sportId)));
      return winners.concat(runners[0].teamId);
    }
    return winners.concat(runners.map((r) => r.teamId));
  }

  function progress(st, compId) {
    const comp = compById(st, compId);
    const sport = sportOf(st, comp.sportId);
    for (let guard = 0; guard < 10; guard++) {
      const ms = compMatches(st, compId);
      const ko = ms.filter((m) => m.stage === 'knockout');
      const lastDate = ms.reduce((d, m) => (m.date > d ? m.date : d), st.config.season.matchStart);
      if (!ko.length) {
        if (sport.format !== 'league_knockout') return;
        const grp = ms.filter((m) => m.stage === 'group');
        if (!grp.length || grp.some((m) => m.status !== 'completed')) return;
        seedKnockout(st, comp, qualifiers(st, compId), addDays(lastDate, 7));
        continue;
      }
      const lastRound = Math.max(...ko.map((m) => m.round));
      const current = ko.filter((m) => m.round === lastRound).sort((a, b) => a.slot - b.slot);
      if (current.length < 2 || current.some((m) => m.status !== 'completed')) return;
      createKnockoutRound(st, comp, current.map(winnerOf), lastRound + 1, addDays(lastDate, 7));
    }
  }

  function recordScore(st, matchId, home, away) {
    const m = st.matches.find((x) => x.id === matchId);
    if (!m) throw new Error('Unknown match');
    if (m.bye) throw new Error('Bye — no score needed');
    if (!(Number.isFinite(home) && Number.isFinite(away)) || home < 0 || away < 0) throw new Error('Enter valid scores');
    if (m.stage === 'knockout' && home === away) throw new Error('Knockout matches need a winner — enter the tie-break result');
    if (home === away && noDraws(sportOf(st, compById(st, m.compId).sportId))) throw new Error('This sport has no draws — enter the score after overtime');
    const later = compMatches(st, m.compId).some((x) => x.stage === 'knockout' && (m.stage === 'group' || x.round > m.round));
    if (m.status === 'completed' && later) throw new Error('Result is locked: the next stage has already been drawn');
    m.homeScore = home; m.awayScore = away; m.status = 'completed';
    progress(st, m.compId);
    return m;
  }

  function genScore(sport, rng, knockout) {
    const r = (a, b) => a + Math.floor(rng() * (b - a + 1));
    let s;
    switch (sport.scoring) {
      case 'runs': s = [r(95, 210), r(95, 210)]; break;
      case 'points': s = [r(28, 72), r(28, 72)]; break;
      case 'sets3': s = rng() < 0.5 ? [2, r(0, 1)] : [r(0, 1), 2]; break;
      case 'games5': s = rng() < 0.5 ? [3, r(0, 2)] : [r(0, 2), 3]; break;
      case 'chess': s = [[1, 0], [0, 1], [0.5, 0.5]][r(0, 2)]; break;
      case 'tkd': s = [r(2, 18), r(2, 18)]; break;
      default: s = [r(0, 4), r(0, 4)];
    }
    if ((knockout || noDraws(sport)) && s[0] === s[1]) {
      if (sport.scoring === 'chess') s = rng() < 0.5 ? [1, 0] : [0, 1];
      else s[rng() < 0.5 ? 0 : 1] += 1;
    }
    return s;
  }

  function simulate(st, compId, rng) {
    const comp = compById(st, compId);
    const sport = sportOf(st, comp.sportId);
    const pending = compMatches(st, compId).filter((m) => m.status === 'scheduled' && m.home && m.away);
    for (const m of pending) {
      const [h, a] = genScore(sport, rng, m.stage === 'knockout');
      recordScore(st, m.id, h, a);
    }
    return pending.length;
  }

  // Full bracket shape, including rounds not yet drawn (TBD) and group-position placeholders.
  const ROUND_PLURAL = { 1: 'Final', 2: 'Semi-finals', 4: 'Quarter-finals', 8: 'Round of 16' };
  function knockoutShape(st, compId) {
    const comp = compById(st, compId);
    if (!comp) return null;
    const sport = sportOf(st, comp.sportId);
    if (sport.format === 'round_robin') return null;
    const ms = compMatches(st, compId);
    const ko = ms.filter((m) => m.stage === 'knockout');
    let size, labels;
    if (sport.format === 'knockout') {
      const r1 = ko.filter((m) => m.round === 1);
      if (!r1.length) return null;
      size = r1.length * 2;
      labels = [];
    } else {
      const groups = compGroups(st, compId);
      if (!groups.length) return null;
      if (groups.length === 1) {
        const n = standings(st, compId, groups[0]).length;
        const q = n >= 4 ? 4 : 2;
        labels = ['1st', '2nd', '3rd', '4th'].slice(0, q).map((x) => `${x} place`);
      } else if (groups.length === 3) {
        labels = groups.map((g) => `Winner Group ${g}`).concat('Best runner-up');
      } else {
        labels = groups.map((g) => `Winner Group ${g}`).concat(groups.map((g) => `Runner-up Group ${g}`));
      }
      size = 1;
      while (size < labels.length) size *= 2;
    }
    const order = bracketOrder(size);
    const r1Labels = order.map((s) => labels[s - 1] || 'Bye');
    const rounds = [];
    for (let r = 1, count = size / 2; count >= 1; r++, count /= 2) {
      const slots = [];
      for (let i = 0; i < count; i++) {
        const match = ko.find((m) => m.round === r && m.slot === i) || null;
        slots.push({ match, placeholders: r === 1 ? [r1Labels[2 * i], r1Labels[2 * i + 1]] : ['TBD', 'TBD'] });
      }
      rounds.push({ round: r, name: ROUND_PLURAL[count] || `Round ${r}`, slots });
    }
    return { size, rounds };
  }

  // Last n results, oldest first; fixtures not yet played fill any remaining slots as '' (shown as empty circles).
  function teamForm(st, compId, teamId, n) {
    n = n || 5;
    const ms = compMatches(st, compId)
      .filter((m) => !m.bye && (m.home === teamId || m.away === teamId))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const played = ms.filter((m) => m.status === 'completed').slice(-n).map((m) => {
      const w = winnerOf(m);
      return w ? (w === teamId ? 'W' : 'L') : 'D';
    });
    const toPlay = ms.filter((m) => m.status !== 'completed').slice(0, n - played.length).map(() => '');
    return played.concat(toPlay);
  }

  const api = {
    knockoutShape, teamForm, bracketOrder, tableByPct, noDraws,
    addDays, addYears, ageOn, bornAfter, sportOf, categoryOf, schoolOf, studentOf, teamOf, venueOf,
    compIdOf, compName, duplicateGroups, openDuplicateFor, playerIssues, teamReadiness, competitions,
    compById, compMatches, compGroups, compStatus, champion, standings, winnerOf, draw, recordScore,
    simulate, genScore, nextId, normName,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
