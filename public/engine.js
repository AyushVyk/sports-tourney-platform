// The demo back end: in-memory state, mock REST API, live match engine, signed webhooks and photo links.
// Runs inside Node (server.js) and, for the static GitHub Pages build, inside the browser.
//
// Stand-ins for the production stack:
//   in-memory `state`          -> Cloud SQL (PostgreSQL)
//   `gov` records              -> government data behind Cashfree Secure ID (DigiLocker)
//   enqueue() + setTimeout     -> Cloud Tasks / Pub/Sub webhook processing
//   HMAC-signed photo URLs     -> Cloud Storage V4 signed URLs on a private bucket
//   view switcher in the UI    -> Google Identity Platform with 2FA
//   live engine (tick)         -> scores entered by venue staff on match day
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shared.js'), require('./seed.js'));
  else root.Engine = factory(root.Logic, root.Seed);
})(typeof self !== 'undefined' ? self : this, function (L, Seed) {
  'use strict';
  const { createSeed, mulberry32 } = Seed;

  // ---------- HMAC-SHA256 (pure JS, synchronous; Node passes in its own crypto instead) ----------
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  function sha256(bytes) {
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const len = bytes.length;
    const n = ((len + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(n);
    m.set(bytes); m[len] = 0x80;
    const view = new DataView(m.buffer);
    view.setUint32(n - 8, Math.floor((len * 8) / 0x100000000));
    view.setUint32(n - 4, (len * 8) >>> 0);
    const W = new Uint32Array(64);
    for (let i = 0; i < n; i += 64) {
      for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) new DataView(out.buffer).setUint32(i * 4, H[i]);
    return out;
  }
  const utf8 = (s) => new TextEncoder().encode(s);
  const hexOf = (bytes) => Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
  const bytesOfHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));
  function hmacJs(keyHex, data) {
    let key = bytesOfHex(keyHex);
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const msg = utf8(data);
    const inner = new Uint8Array(64 + msg.length);
    const outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { inner[i] = k[i] ^ 0x36; outer[i] = k[i] ^ 0x5c; }
    inner.set(msg, 64);
    outer.set(sha256(inner), 64);
    return hexOf(sha256(outer));
  }
  function randomHexJs(n) {
    const b = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (let i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256);
    return hexOf(b);
  }

  // opts.hmac(keyHex, data) -> hex and opts.randomHex(nBytes) -> hex let Node use its native crypto.
  function createEngine(opts) {
    opts = opts || {};
    const hmac = opts.hmac || hmacJs;
    const randomHex = opts.randomHex || randomHexJs;
    function safeEqual(a, b) {
      a = String(a); b = String(b);
      if (a.length !== b.length) return false;
      let diff = 0;
      for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
      return diff === 0;
    }
    const SECRETS = { photo: randomHex(32), razorpay: randomHex(32), cashfree: randomHex(32), whatsapp: randomHex(32) };

    let { state, gov } = createSeed();
    const rng = mulberry32(Date.now() % 1e9);
    let dv = 1; // data version: anything changed
    let lv = 1; // live version: match scores / status changed

  // ---------- helpers ----------
  const now = () => new Date().toISOString();
  class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const must = (cond, status, msg) => { if (!cond) throw new HttpError(status, msg); };
  const fmtDay = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  function logEvent(e) {
    const ev = Object.assign({ id: L.nextId(state, 'E', 4), ts: now(), status: 'processed' }, e);
    state.events.unshift(ev);
    state.events.length = Math.min(state.events.length, 300);
    lv++;
    return ev;
  }
  function audit(actor, action, detail) {
    state.audit.unshift({ ts: now(), actor, action, detail });
    state.audit.length = Math.min(state.audit.length, 300);
  }
  function sendWhatsApp(to, text, extra = {}) {
    const msg = Object.assign({ id: L.nextId(state, 'WA'), to, channel: 'whatsapp', ts: now(), text }, extra);
    state.messages.push(msg);
    logEvent({ source: 'whatsapp', type: 'message.sent', detail: `to ${to.slice(0, 7)}••••• — ${text.slice(0, 60)}…` });
    enqueue('whatsapp', 'message.delivered', { messageId: msg.id }, (p) => {
      const m = state.messages.find((x) => x.id === p.messageId);
      if (m) m.delivered = true;
    }, 900);
    return msg;
  }

  // Simulated webhook delivery: the provider signs the body, the queue delivers it later,
  // and the handler verifies the signature before touching the database.
  function enqueue(source, type, payload, handler, delay = 1500, detail) {
    const body = JSON.stringify(payload);
    const signature = hmac(SECRETS[source], body);
    const ev = logEvent({ source, type, status: 'queued', detail: detail || `${type} queued for processing` });
    setTimeout(() => {
      try {
        if (!safeEqual(hmac(SECRETS[source], body), signature)) throw new Error('signature mismatch');
        handler(JSON.parse(body));
        ev.status = 'processed';
        ev.processedAt = now();
      } catch (err) {
        ev.status = 'failed';
        ev.error = err.message;
      }
      dv++;
    }, delay);
  }

  function seasonOpen() { must(!state.seasonEnded, 410, 'This season has ended and all student data has been deleted.'); }
  function getTeam(id) { const t = L.teamOf(state, id); must(t, 404, 'Team not found'); return t; }
  function getStudent(id) { const s = L.studentOf(state, id); must(s, 404, 'Student not found'); return s; }
  function teamLocked(t) { return t.status === 'confirmed' || L.compMatches(state, L.compIdOf(t)).length > 0; }

  function clientMatches() { return state.matches.map(({ plan, ...m }) => m); }
  function clientState() {
    const { seq, matches, events, ...rest } = state;
    return Object.assign(rest, { matches: clientMatches(), events: events.slice(0, 120) });
  }

  // ---------- live match engine ----------
  const kickoffMs = (m) => new Date(`${m.date}T${m.time}:00`).getTime();
  function makePlan(m, sport) {
    const [h, a] = L.genScore(sport, rng, m.stage === 'knockout');
    const plan = { h, a };
    if (sport.scoring === 'goals') {
      plan.ht = Array.from({ length: h }, () => rng() * 0.97).sort();
      plan.at = Array.from({ length: a }, () => rng() * 0.97).sort();
    }
    if (sport.scoring === 'sets3' || sport.scoring === 'games5') {
      const winner = h > a ? 'h' : 'a';
      const rest = [...Array(h).fill('h'), ...Array(a).fill('a')];
      rest.splice(rest.indexOf(winner), 1);
      rest.sort(() => rng() - 0.5);
      plan.seq = rest.concat(winner);
    }
    return plan;
  }
  function planScore(sport, plan, p) {
    switch (sport.scoring) {
      case 'goals': return [plan.ht.filter((f) => f <= p).length, plan.at.filter((f) => f <= p).length];
      case 'sets3': case 'games5': {
        const done = plan.seq.slice(0, Math.min(plan.seq.length - 1, Math.floor(p * plan.seq.length)));
        return [done.filter((x) => x === 'h').length, done.filter((x) => x === 'a').length];
      }
      case 'runs': return [Math.round(plan.h * Math.min(1, p * 2)), p < 0.5 ? 0 : Math.round(plan.a * Math.min(1, (p - 0.5) * 2))];
      case 'chess': return [0, 0];
      default: return [Math.floor(plan.h * p), Math.floor(plan.a * p)];
    }
  }
  function tick() {
    const t = Date.now();
    let changed = false;
    const cands = state.matches
      .filter((m) => m.autoplay && m.home && m.away && (m.status === 'scheduled' || m.status === 'live'))
      .sort((a, b) => (a.startedAt || kickoffMs(a)) - (b.startedAt || kickoffMs(b)));
    for (const m of cands) {
      const sport = L.sportOf(state, L.compById(state, m.compId).sportId);
      const start = m.status === 'live' ? m.startedAt : kickoffMs(m);
      if (t < start) continue;
      const recent = t - start < 60000;
      if (m.status === 'scheduled') {
        Object.assign(m, { status: 'live', startedAt: start, homeScore: 0, awayScore: 0, plan: makePlan(m, sport) });
        changed = true;
        if (recent) logEvent({ source: 'app', type: 'match.kicked_off', detail: `${label(m)} — ${L.compName(state, L.compById(state, m.compId))}` });
      }
      const dur = sport.durationMin * 60000;
      const p = (t - m.startedAt) / dur;
      if (p >= 1) {
        const { h, a } = m.plan;
        delete m.plan;
        L.recordScore(state, m.id, h, a);
        m.endedAt = m.startedAt + dur;
        changed = true;
        if (t - m.endedAt < 60000) logEvent({ source: 'app', type: 'match.full_time', detail: `${label(m)} ${h}–${a}` });
        continue;
      }
      const [h, a] = planScore(sport, m.plan, p);
      if (h !== m.homeScore || a !== m.awayScore) { m.homeScore = h; m.awayScore = a; changed = true; }
    }
    if (changed) lv++;
  }
  function label(m) {
    const n = (id) => { const t = L.teamOf(state, id); return t ? L.schoolOf(state, t.schoolId).short : 'TBD'; };
    return `${n(m.home)} v ${n(m.away)}`;
  }

  // ---------- routes ----------
  const routes = [];
  const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

  route('GET', '/api/state', () => clientState());
  route('GET', '/api/sync', (p, b, q) => {
    const out = { dv, lv, now: Date.now() };
    if (Number(q.dv) !== dv) out.state = clientState();
    else if (Number(q.lv) !== lv) { out.matches = clientMatches(); out.events = state.events.slice(0, 120); }
    return out;
  });

  // School applications (for next season only — this season's registration is closed)
  route('POST', '/api/schools', (p, b) => {
    const f = ['name', 'city', 'adminName', 'adminEmail', 'phone'];
    must(f.every((k) => (b[k] || '').trim()), 400, 'Please fill in every field');
    must(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.adminEmail), 400, 'Enter a valid email address');
    const name = b.name.trim();
    must(!state.schools.some((s) => s.name.toLowerCase() === name.toLowerCase()), 409, 'This school has already applied');
    const words = name.split(/\s+/);
    const school = {
      id: 'SC' + (state.schools.length + 1), name, short: words.slice(0, 2).join(' '), code: words.map((w) => w[0]).join('').slice(0, 3).toUpperCase(),
      city: b.city.trim(), adminName: b.adminName.trim(), adminEmail: b.adminEmail.trim(), phone: b.phone.trim(),
      board: b.board || '', colors: ['#7f1d1d', '#fecaca'], status: 'pending', season: 'next', registeredAt: now().slice(0, 10),
    };
    state.schools.push(school);
    logEvent({ source: 'app', type: 'school.applied', detail: `${school.name} applied for next season` });
    logEvent({ source: 'email', type: 'email.sent', detail: `Resend → ${school.adminEmail}: application received` });
    return { id: school.id, name: school.name };
  });
  route('POST', '/api/schools/:id/:action', (p) => {
    const s = state.schools.find((x) => x.id === p.id);
    must(s, 404, 'School not found');
    must(['approve', 'reject'].includes(p.action), 400, 'Unknown action');
    s.status = p.action === 'approve' ? 'approved' : 'rejected';
    audit('organiser', `school.${s.status}`, s.name);
    logEvent({ source: 'app', type: `school.${s.status}`, detail: s.name });
    logEvent({ source: 'email', type: 'email.sent', detail: `Resend → ${s.adminEmail}: application ${s.status}` });
    return s;
  });

  // Teams & players
  route('POST', '/api/teams', () => {
    throw new HttpError(409, `Registration for this season closed on ${fmtDay(state.config.season.registrationCloses)}`);
  });
  route('POST', '/api/teams/:id/players', (p, b) => {
    seasonOpen();
    const t = getTeam(p.id);
    must(t.status !== 'not_entered', 409, 'This team is not in the competition');
    must(L.sportOf(state, t.sportId).squadMax > t.playerIds.length, 409, 'Squad is already at the maximum size');
    const name = (b.name || '').trim();
    const phone = (b.parentPhone || '').trim();
    must(name.length >= 3, 400, "Enter the student's full name");
    must(/^\+?[\d\s-]{10,16}$/.test(phone), 400, "Enter the parent's WhatsApp number");
    const id = L.nextId(state, 'ST', 4);
    const s = { id, schoolId: t.schoolId, enteredName: name, parentPhone: phone, verification: 'not_started', verifiedAt: null, name: null, gender: null, dob: null, photoSeed: null, addedAt: now().slice(0, 10), late: teamLocked(t) };
    state.students.push(s);
    t.playerIds.push(id);
    const g = state.config.genders.find((x) => x.id === t.gender).allowed;
    const ba = L.bornAfter(state.config, t.categoryId);
    gov[id] = { name, gender: g, dob: L.addDays(ba, 30 + Math.floor(rng() * 900)), photoSeed: Math.floor(rng() * 1e6), address: '12, Demo Street', careOf: 'Parent Name', maskedAadhaar: `XXXX XXXX ${1000 + Math.floor(rng() * 8999)}` };
    logEvent({ source: 'app', type: 'squad.player_added', detail: `${L.schoolOf(state, t.schoolId).short} — ${L.compName(state, t)} (pending verification)` });
    return s;
  });
  function removable(t, s) { return !teamLocked(t) || (s && s.late); }
  route('DELETE', '/api/teams/:id/players/:sid', (p) => {
    const t = getTeam(p.id);
    must(removable(t, L.studentOf(state, p.sid)), 409, 'Squad is locked. Only late additions can be removed.');
    t.playerIds = t.playerIds.filter((x) => x !== p.sid);
    return t;
  });
  route('POST', '/api/students/:id/send-link', (p) => {
    seasonOpen();
    const s = getStudent(p.id);
    must(s.verification !== 'verified', 409, 'Already verified');
    state.verifications.filter((v) => v.studentId === s.id && v.status === 'sent').forEach((v) => (v.status = 'superseded'));
    const token = 'v_' + randomHex(9);
    state.verifications.push({ token, studentId: s.id, status: 'sent', createdAt: now(), consentAt: null, result: null });
    s.verification = 'link_sent';
    delete s.failReason;
    const school = L.schoolOf(state, s.schoolId);
    sendWhatsApp(s.parentPhone, `Hello! ${school.name} has added ${s.enteredName} to its squad for the ${state.config.season.name}. Please verify your child's details using DigiLocker. It takes about 2 minutes.`, { studentId: s.id, link: `#/parent/verify/${token}`, linkLabel: 'Verify with DigiLocker' });
    return { token };
  });

  // Parent verification (Cashfree Secure ID / DigiLocker mock)
  function getSession(token) {
    const v = state.verifications.find((x) => x.token === token);
    must(v, 404, 'This link is not valid');
    return v;
  }
  route('GET', '/api/verify/:token', (p) => {
    seasonOpen();
    const v = getSession(p.token);
    const s = getStudent(v.studentId);
    return { session: v, enteredName: s.enteredName, school: L.schoolOf(state, s.schoolId).name, season: state.config.season, student: v.status === 'completed' ? { name: s.name, gender: s.gender, dob: s.dob } : null };
  });
  route('POST', '/api/verify/:token/consent', (p, b) => {
    seasonOpen();
    const v = getSession(p.token);
    must(v.status === 'sent', 409, v.status === 'superseded' ? 'A newer link has been sent — please use that one' : 'Already completed');
    must(b.consent === true, 400, 'Consent is required to continue');
    v.consentAt = now();
    audit('parent', 'consent.given', `${v.studentId} — deletion on ${state.config.season.deletionDate}`);
    return v;
  });
  route('POST', '/api/verify/:token/digilocker', (p, b) => {
    seasonOpen();
    const v = getSession(p.token);
    must(v.status === 'sent' && v.consentAt, 409, 'Consent first');
    v.status = 'processing';
    const record = gov[v.studentId];
    if (b.decline || !record) {
      enqueue('cashfree', 'verification.failed', { token: v.token, reason: b.decline ? 'Parent declined to share documents' : 'No matching DigiLocker record' }, (payload) => {
        const sess = getSession(payload.token);
        const s = getStudent(sess.studentId);
        sess.status = 'failed';
        s.verification = 'failed';
        s.failReason = payload.reason;
      }, 1500, `Cashfree callback for ${v.studentId}`);
      return { status: 'processing' };
    }
    const payload = {
      token: v.token, verification_id: 'cf_' + randomHex(6), status: 'SUCCESS',
      data: { name: record.name, gender: record.gender, dob: record.dob, photo_link: `photo://${record.photoSeed}`, address: record.address, care_of: record.careOf, aadhaar_masked: record.maskedAadhaar },
    };
    enqueue('cashfree', 'verification.success', payload, (pl) => {
      const sess = getSession(pl.token);
      const s = getStudent(sess.studentId);
      const { name, gender, dob, photo_link, ...discard } = pl.data;
      Object.assign(s, { name, gender, dob, photoSeed: Number(photo_link.split('//')[1]), verification: 'verified', verifiedAt: now() });
      delete s.failReason;
      sess.status = 'completed';
      sess.result = { kept: ['name', 'gender', 'date of birth', 'photo'], discarded: Object.keys(discard) };
      const team = state.teams.find((t) => t.playerIds.includes(s.id));
      const issues = team ? L.playerIssues(state, team, s) : [];
      sess.result.flags = issues.map((i) => i.text);
      logEvent({ source: 'app', type: 'student.verified', detail: `${s.id}: kept 4 fields; discarded ${Object.keys(discard).join(', ')}${issues.length ? ' · FLAG: ' + issues.map((i) => i.code).join(', ') : ''}` });
      sendWhatsApp(s.parentPhone, `Thank you. ${name}'s details have been verified for the ${state.config.season.name}. All student data will be deleted on ${fmtDay(state.config.season.deletionDate)}.`, { studentId: s.id });
    }, 1800, `Cashfree callback for ${v.studentId} (raw fields: ${Object.keys(payload.data).join(', ')})`);
    return { status: 'processing' };
  });

  // Payments (Razorpay mock) — kept for completeness; this season's fees were collected before registration closed.
  route('POST', '/api/teams/:id/pay', (p) => {
    seasonOpen();
    const t = getTeam(p.id);
    must(t.fee.status !== 'paid', 409, 'Already paid');
    const orderId = 'order_' + randomHex(7).toUpperCase();
    const pay = { id: L.nextId(state, 'P', 3), teamId: t.id, schoolId: t.schoolId, amount: t.fee.amount, orderId, paymentId: null, status: 'created', method: null, createdAt: now(), confirmedAt: null, signatureVerified: false };
    state.payments.push(pay);
    t.fee.orderId = orderId;
    logEvent({ source: 'razorpay', type: 'order.created', detail: `${orderId} · ₹${t.fee.amount.toLocaleString('en-IN')}` });
    return pay;
  });
  route('POST', '/api/mock-razorpay/:orderId', (p, b) => {
    const pay = state.payments.find((x) => x.orderId === p.orderId);
    must(pay && pay.status === 'created', 404, 'Order not found');
    const t = getTeam(pay.teamId);
    const ok = b.outcome !== 'failure';
    pay.status = 'authorized';
    pay.method = b.method || 'upi';
    t.fee.status = 'pending';
    const paymentId = 'pay_' + randomHex(7).toUpperCase();
    enqueue('razorpay', ok ? 'payment.captured' : 'payment.failed', { order_id: pay.orderId, payment_id: paymentId, amount: pay.amount * 100, method: pay.method }, (pl) => {
      const P = state.payments.find((x) => x.orderId === pl.order_id);
      const T = getTeam(P.teamId);
      Object.assign(P, { paymentId: pl.payment_id, signatureVerified: true, confirmedAt: now() });
      if (ok) { P.status = 'paid'; Object.assign(T.fee, { status: 'paid', paymentId: pl.payment_id, paidAt: now() }); } else { P.status = 'failed'; T.fee.status = 'unpaid'; }
    }, 2200, `${pay.orderId} · webhook from Razorpay`);
    return { status: 'awaiting_webhook' };
  });

  // Organiser review
  route('POST', '/api/duplicates/:key', (p, b) => {
    const key = decodeURIComponent(p.key);
    must(L.duplicateGroups(state).some((g) => g.key === key), 404, 'Duplicate group not found');
    if (b.action === 'clear') {
      state.dupReviews[key] = 'cleared';
      audit('organiser', 'duplicate.cleared', key);
    } else if (b.action === 'remove') {
      const s = getStudent(b.studentId);
      state.teams.forEach((t) => { if (removable(t, s)) t.playerIds = t.playerIds.filter((x) => x !== s.id); });
      s.removed = true;
      audit('organiser', 'duplicate.removed', `${s.id} from ${L.schoolOf(state, s.schoolId).name}`);
    } else throw new HttpError(400, 'Unknown action');
    return { ok: true };
  });
  route('POST', '/api/teams/:id/remove-player', (p, b) => {
    const t = getTeam(p.id);
    must(removable(t, L.studentOf(state, b.studentId)), 409, 'Squad is locked');
    t.playerIds = t.playerIds.filter((x) => x !== b.studentId);
    audit('organiser', 'player.removed', `${b.studentId} from ${t.id}`);
    return t;
  });
  route('POST', '/api/competitions/:id/simulate', (p) => {
    const ms = L.compMatches(state, p.id).filter((m) => (m.status === 'scheduled' || m.status === 'live') && m.home && m.away);
    must(ms.length, 409, 'No playable matches');
    // play the earliest round that is still open
    const first = ms.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    const batch = ms.filter((m) => m.date === first.date && m.stage === first.stage && m.round === first.round);
    const sport = L.sportOf(state, L.compById(state, p.id).sportId);
    for (const m of batch) {
      delete m.plan;
      const [h, a] = L.genScore(sport, rng, m.stage === 'knockout');
      L.recordScore(state, m.id, h, a);
    }
    logEvent({ source: 'app', type: 'results.simulated', detail: `${L.compName(state, L.compById(state, p.id))} — ${batch.length} results entered (demo)` });
    return { simulated: batch.length };
  });

  // Venue staff
  function staffMatch(id, venue) {
    const m = state.matches.find((x) => x.id === id);
    must(m, 404, 'Match not found');
    must(m.venueId === venue, 403, 'This match is not at your venue');
    return m;
  }
  route('GET', '/api/matches/:id/photo-urls', (p, b, q) => {
    seasonOpen();
    const m = staffMatch(p.id, q.venue);
    const exp = Date.now() + state.config.photoLinkTtlSec * 1000;
    const urls = {};
    for (const tid of [m.home, m.away].filter(Boolean)) {
      for (const sid of getTeam(tid).playerIds) urls[sid] = `/api/photo/${sid}?venue=${q.venue}&exp=${exp}&sig=${hmac(SECRETS.photo, `${sid}.${q.venue}.${exp}`)}`;
    }
    audit(`venue-staff:${q.venue}`, 'photos.link_issued', `${Object.keys(urls).length} signed links for ${m.id}, valid ${state.config.photoLinkTtlSec}s`);
    return { urls, expiresAt: new Date(exp).toISOString() };
  });
  route('POST', '/api/matches/:id/checkin', (p, b) => {
    const m = staffMatch(p.id, b.venue);
    must(m.status !== 'completed', 409, 'Match already completed');
    if (b.present) m.checkins[b.studentId] = now(); else delete m.checkins[b.studentId];
    audit(`venue-staff:${b.venue}`, b.present ? 'player.checked_in' : 'player.check_in_undone', `${b.studentId} for ${m.id}`);
    return m;
  });
  route('POST', '/api/matches/:id/start', (p, b) => {
    const m = staffMatch(p.id, b.venue);
    must(m.status === 'scheduled' && m.home && m.away, 409, 'Match cannot be started');
    Object.assign(m, { status: 'live', startedAt: Date.now(), homeScore: 0, awayScore: 0, autoplay: false });
    delete m.plan;
    logEvent({ source: 'app', type: 'match.kicked_off', detail: `${label(m)} — started by venue staff` });
    return m;
  });
  route('POST', '/api/matches/:id/live', (p, b) => {
    const m = staffMatch(p.id, b.venue);
    must(m.status === 'live', 409, 'Match is not live');
    const h = Number(b.home), a = Number(b.away);
    must(h >= 0 && a >= 0, 400, 'Invalid score');
    Object.assign(m, { homeScore: h, awayScore: a, autoplay: false });
    delete m.plan;
    lv++;
    return m;
  });
  route('POST', '/api/matches/:id/score', (p, b) => {
    const m = staffMatch(p.id, b.venue);
    delete m.plan;
    m.autoplay = false;
    L.recordScore(state, m.id, Number(b.home), Number(b.away));
    m.endedAt = Date.now();
    logEvent({ source: 'app', type: 'match.full_time', detail: `${label(m)} ${b.home}–${b.away} (entered by venue staff)` });
    audit(`venue-staff:${b.venue}`, 'result.entered', `${m.id} ${b.home}-${b.away}`);
    return m;
  });

  // Settings & lifecycle
  route('POST', '/api/config', (p, b) => {
    if (b.ageCutoff) { must(/^\d{4}-\d{2}-\d{2}$/.test(b.ageCutoff), 400, 'Invalid date'); state.config.season.ageCutoff = b.ageCutoff; }
    if (b.feeAmount != null) {
      const amt = Number(b.feeAmount);
      must(amt > 0, 400, 'Invalid fee');
      state.config.fee.amount = amt;
    }
    if (b.sports) {
      for (const s of b.sports) {
        const sp = L.sportOf(state, s.id);
        if (!sp) continue;
        const min = Number(s.squadMin), max = Number(s.squadMax);
        must(min >= 1 && max >= min, 400, `Invalid squad size for ${sp.name}`);
        sp.squadMin = min; sp.squadMax = max;
      }
    }
    audit('organiser', 'config.updated', JSON.stringify(b));
    logEvent({ source: 'app', type: 'config.updated', detail: 'Season configuration changed — eligibility re-evaluated' });
    return state.config;
  });
  route('POST', '/api/admin/end-season', () => {
    const n = state.students.length;
    state.students = [];
    gov = {};
    state.verifications = [];
    state.messages = [];
    state.teams.forEach((t) => { t.playerIds = []; });
    state.matches.forEach((m) => { m.checkins = {}; });
    state.audit = [];
    state.seasonEnded = true;
    logEvent({ source: 'infra', type: 'season.project_deleted', detail: `Season project deleted: ${n} student records, photos bucket, backups and logs removed. Public results kept as a static page.` });
    return { deleted: n };
  });
  route('POST', '/api/admin/reset', () => {
    ({ state, gov } = createSeed(new Date()));
    tick();
    return { ok: true };
  });

  // Photo endpoint: only valid, unexpired, venue-scoped signatures are served.
  function photoSvg(s) {
    let seed = s.photoSeed || 1;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bgs = ['#e5e7eb', '#e2e8f0', '#f1f5f9', '#e7e5e4'];
    const skins = ['#8d5524', '#a0673c', '#c68642', '#b5774b', '#7a4a26'];
    const hairs = ['#1b1b1b', '#2b1d14', '#3b2a1e'];
    const bg = bgs[Math.floor(r() * bgs.length)], skin = skins[Math.floor(r() * skins.length)], hair = hairs[Math.floor(r() * hairs.length)];
    const female = s.gender === 'Female';
    const shirt = ['#1e3a8a', '#065f46', '#7c2d12', '#334155', '#6b21a8'][Math.floor(r() * 5)];
    const hairShape = female
      ? `<path d="M50 30c-24 0-30 20-28 44 2 18 4 32 8 40h40c4-8 6-22 8-40 2-24-4-44-28-44z" fill="${hair}"/>`
      : `<path d="M28 58c-2-20 8-30 22-30s24 10 22 30c-4-10-12-14-22-14s-18 4-22 14z" fill="${hair}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"><rect width="100" height="120" fill="${bg}"/>${female ? hairShape : ''}<path d="M14 120c2-22 16-32 36-32s34 10 36 32z" fill="${shirt}"/><rect x="43" y="74" width="14" height="16" rx="5" fill="${skin}"/><ellipse cx="50" cy="58" rx="21" ry="25" fill="${skin}"/>${female ? '' : hairShape}<circle cx="42" cy="58" r="2.4" fill="#1b1b1b"/><circle cx="58" cy="58" r="2.4" fill="#1b1b1b"/><path d="M43 70q7 5 14 0" stroke="#3b1f12" stroke-width="2" fill="none" stroke-linecap="round"/><text x="96" y="116" font-family="monospace" font-size="6" fill="#0006" text-anchor="end">VERIFIED · DIGILOCKER</text></svg>`;
  }
  route('GET', '/api/photo/:sid', (p, b, q) => {
    if (!q.sig || !safeEqual(hmac(SECRETS.photo, `${p.sid}.${q.venue}.${q.exp}`), q.sig)) throw new HttpError(403, 'Invalid signature');
    if (Date.now() > Number(q.exp)) throw new HttpError(403, 'Link expired');
    const s = getStudent(p.sid);
    must(s.verification === 'verified', 404, 'No verified photo');
    audit(`venue-staff:${q.venue}`, 'photo.viewed', s.id);
    return { __raw: photoSvg(s), type: 'image/svg+xml' };
  });


    tick();

    // One API call: same contract as the HTTP server. Returns { status, data } or { status, raw, type }.
    function request(method, url, body) {
      const u = new URL(url, 'http://localhost');
      for (const r of routes) {
        const m = r.method === method && u.pathname.match(r.re);
        if (!m) continue;
        try {
          const out = r.fn(m.groups || {}, body || {}, Object.fromEntries(u.searchParams));
          if (method !== 'GET') dv++;
          if (out && out.__raw) return { status: 200, raw: out.__raw, type: out.type };
          return { status: 200, data: out };
        } catch (err) {
          if (!err.status && typeof console !== 'undefined') console.error(err);
          return { status: err.status || 400, data: { error: err.message } };
        }
      }
      return { status: 404, data: { error: 'Not found' } };
    }
    return { request, tick };
  }

  return { createEngine, hmacJs, sha256 };
});
