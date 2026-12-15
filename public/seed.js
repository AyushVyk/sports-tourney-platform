// Dummy data for the demo. Every school, student, phone number and government record here is fictional.
// The season is generated relative to today's date so that there is always something live,
// something finished and something still to come.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shared.js'));
  else root.Seed = factory(root.Logic);
})(typeof self !== 'undefined' ? self : this, function (L) {
'use strict';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
function localDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function localTime(d) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }

function buildConfig(today) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const startYear = month >= 7 ? year : year - 1;
  return {
    season: {
      id: `${startYear}/${String(startYear + 1).slice(2)}`,
      name: `Inter-School Sports Championship ${startYear}/${String(startYear + 1).slice(2)}`,
      ageCutoff: `${startYear}-01-01`,
      registrationOpens: L.addDays(today, -80),
      registrationCloses: L.addDays(today, -45),
      matchStart: L.addDays(today, -35),
      awardsDate: L.addDays(today, 42),
      deletionDate: L.addDays(today, 56),
      nextSeasonApplicationsClose: `${startYear + 1}-07-31`,
    },
    fee: { model: 'per_team', amount: 1500 },
    categories: [
      { id: 'u14', name: 'Under-14', short: 'U14', maxAge: 14 },
      { id: 'u17', name: 'Under-17', short: 'U17', maxAge: 17 },
      { id: 'u19', name: 'Under-19', short: 'U19', maxAge: 19 },
    ],
    genders: [
      { id: 'Boys', allowed: 'Male' },
      { id: 'Girls', allowed: 'Female' },
    ],
    sports: [
      { id: 'football', name: 'Football', squadMin: 11, squadMax: 16, squadSeed: 13, format: 'league_knockout', scoring: 'goals', scoreLabel: 'goals', venueId: 'V1', durationMin: 65, points: { win: 3, draw: 1, loss: 0 } },
      { id: 'cricket', name: 'Cricket', squadMin: 11, squadMax: 15, squadSeed: 13, format: 'league_knockout', scoring: 'runs', scoreLabel: 'runs', venueId: 'V2', durationMin: 150, points: { win: 2, draw: 1, loss: 0 } },
      { id: 'basketball', name: 'Basketball', squadMin: 5, squadMax: 12, squadSeed: 8, format: 'league_knockout', scoring: 'points', scoreLabel: 'points', venueId: 'V3', durationMin: 50, points: { win: 2, draw: 1, loss: 0 } },
      { id: 'volleyball', name: 'Volleyball', squadMin: 6, squadMax: 12, squadSeed: 8, format: 'league_knockout', scoring: 'sets3', scoreLabel: 'sets', venueId: 'V4', durationMin: 60, points: { win: 2, draw: 1, loss: 0 } },
      { id: 'tabletennis', name: 'Table Tennis', squadMin: 1, squadMax: 2, squadSeed: 1, format: 'league_knockout', scoring: 'games5', scoreLabel: 'games', venueId: 'V5', durationMin: 30, points: { win: 2, draw: 1, loss: 0 } },
      { id: 'taekwondo', name: 'Taekwondo', squadMin: 1, squadMax: 1, squadSeed: 1, format: 'knockout', scoring: 'tkd', scoreLabel: 'points', venueId: 'V6', durationMin: 15, points: { win: 1, draw: 0, loss: 0 }, note: 'Weight classes still to be decided' },
      { id: 'chess', name: 'Chess', squadMin: 1, squadMax: 1, squadSeed: 1, format: 'round_robin', scoring: 'chess', scoreLabel: 'pts', venueId: 'V5', durationMin: 75, points: { win: 1, draw: 0.5, loss: 0 }, note: 'Swiss vs round-robin still to be decided' },
    ],
    venues: [
      { id: 'V1', name: 'Municipal Football Ground', detail: 'Pitches 1–3' },
      { id: 'V2', name: 'Parkside Cricket Oval', detail: 'Main oval and nets' },
      { id: 'V3', name: 'Riverside Indoor Arena', detail: 'Courts A–B' },
      { id: 'V4', name: 'Lakeshore Volleyball Centre', detail: 'Courts 1–4' },
      { id: 'V5', name: 'Community Hall', detail: 'TT tables and chess room' },
      { id: 'V6', name: 'City Martial Arts Centre', detail: 'Mats 1–2' },
    ],
    photoLinkTtlSec: 300,
  };
}

const SCHOOLS = [
  ['Greenfield Public School', 'Greenfield', 'GPS', 'Pune', 'Meera Kulkarni', ['#0b6e3a', '#f2c94c']],
  ['Riverside International School', 'Riverside', 'RIS', 'Bengaluru', 'Arvind Rao', ['#1f4e9c', '#ffffff']],
  ["St. Aurelia's High School", "St. Aurelia's", 'SAH', 'Mumbai', 'Fiona D’Souza', ['#7a1430', '#f5d76e']],
  ['Lakeview Vidyalaya', 'Lakeview', 'LV', 'Hyderabad', 'Srinivas Reddy', ['#0d7c8c', '#ffffff']],
  ['Sunrise Academy', 'Sunrise', 'SA', 'Chennai', 'Lakshmi Iyer', ['#e07a10', '#1f1f1f']],
  ['Hillcrest Senior Secondary', 'Hillcrest', 'HSS', 'Delhi', 'Rajiv Malhotra', ['#3a3a8c', '#d9d9d9']],
  ['Banyan Tree School', 'Banyan Tree', 'BTS', 'Ahmedabad', 'Hetal Shah', ['#5b3a1a', '#9ccc65']],
  ['Silver Oak Convent', 'Silver Oak', 'SOC', 'Kochi', 'Anna Thomas', ['#4b5563', '#e5e7eb']],
  ['Oakridge Public School', 'Oakridge', 'OPS', 'Nagpur', 'Sunil Deshmukh', ['#14532d', '#bbf7d0']],
  ['Vidya Niketan', 'Vidya Niketan', 'VN', 'Lucknow', 'Anjali Mishra', ['#b91c1c', '#fef3c7']],
  ['Carmel Convent School', 'Carmel', 'CCS', 'Mangaluru', 'Grace Pinto', ['#1e3a8a', '#fbbf24']],
  ['Ashoka Academy', 'Ashoka', 'AA', 'Bhopal', 'Vikram Chauhan', ['#6d28d9', '#ede9fe']],
  ['Pinewood High', 'Pinewood', 'PH', 'Dehradun', 'Neha Rawat', ['#065f46', '#fcd34d']],
  ['Kaveri International', 'Kaveri', 'KI', 'Mysuru', 'Prakash Gowda', ['#0369a1', '#fde047']],
  ['Tagore Memorial School', 'Tagore', 'TMS', 'Kolkata', 'Soumya Sen', ['#9f1239', '#ffe4e6']],
  ['Deccan Heritage School', 'Deccan', 'DHS', 'Secunderabad', 'Farah Ali', ['#374151', '#f97316']],
];
const APPLICANTS = [
  ['Maple Grove School', 'Maple Grove', 'MGS', 'Jaipur', 'Kavita Rathore', ['#9a3412', '#fde68a']],
  ['Coastal Heights Academy', 'Coastal Heights', 'CHA', 'Visakhapatnam', 'Ravi Teja', ['#075985', '#bae6fd']],
];

const BOYS = ['Aarav', 'Vivaan', 'Aditya', 'Arjun', 'Reyansh', 'Kabir', 'Ishaan', 'Rohan', 'Siddharth', 'Dhruv', 'Karthik', 'Aniket', 'Pranav', 'Yash', 'Rahul', 'Nikhil', 'Varun', 'Harsh', 'Manav', 'Tanmay', 'Rudra', 'Ayaan', 'Krish', 'Atharv', 'Laksh', 'Dev', 'Parth', 'Sahil', 'Neel', 'Om', 'Aryan', 'Samar', 'Vihaan', 'Advait', 'Shaurya', 'Ritvik', 'Kunal', 'Abhay', 'Tejas', 'Arnav', 'Rishi', 'Jai', 'Veer', 'Ansh', 'Mihir', 'Pratik'];
const GIRLS = ['Ananya', 'Diya', 'Aadhya', 'Saanvi', 'Isha', 'Kavya', 'Meera', 'Riya', 'Sneha', 'Tanvi', 'Pooja', 'Nisha', 'Aditi', 'Shreya', 'Prisha', 'Myra', 'Anika', 'Kiara', 'Avni', 'Ira', 'Sara', 'Zoya', 'Navya', 'Pari', 'Siya', 'Trisha', 'Mahika', 'Ishita', 'Khushi', 'Radhika', 'Gauri', 'Mitali', 'Janvi', 'Aarohi', 'Vedika', 'Nandini', 'Ritika', 'Lavanya', 'Tara', 'Juhi'];
const LAST = ['Sharma', 'Patel', 'Iyer', 'Nair', 'Reddy', 'Kulkarni', 'Deshpande', 'Joshi', 'Mehta', 'Gupta', 'Singh', 'Rao', 'Menon', 'Bose', 'Das', 'Chatterjee', 'Pillai', 'Shetty', 'Kapoor', 'Verma', 'Malhotra', 'Pandey', 'Mishra', 'Gowda', 'Naidu', 'Banerjee', 'Sinha', 'Jain', 'Agarwal', 'Khan', 'Fernandes', 'Thomas', 'Bhat', 'Kamath', 'Saxena', 'Chopra', 'Ghosh', 'Dutta', 'Hegde', 'Rana'];
const STREETS = ['MG Road', 'Station Road', 'Lake View Colony', 'Gandhi Nagar', 'Shivaji Park', 'Temple Street', 'Hill Road', 'Nehru Layout'];

function createSeed(now = new Date()) {
  const rng = mulberry32(20261215);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const int = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const today = localDate(now);
  const config = buildConfig(today);

  const state = {
    config, seq: {},
    schools: [], students: [], teams: [], matches: [], payments: [],
    verifications: [], messages: [], events: [], audit: [], dupReviews: {},
    seasonEnded: false,
  };
  const gov = {};
  const ts = (daysAgo, h = 10, m = 0) => new Date(`${L.addDays(today, -daysAgo)}T${pad(h)}:${pad(m)}:00`).toISOString();

  SCHOOLS.forEach(([name, short, code, city, admin, colors], i) => {
    state.schools.push({
      id: 'SC' + (i + 1), name, short, code, city, colors, adminName: admin,
      adminEmail: `sports@${short.toLowerCase().replace(/[^a-z]/g, '')}.example.edu`,
      status: 'approved', registeredAt: L.addDays(today, -78 + i),
    });
  });
  APPLICANTS.forEach(([name, short, code, city, admin, colors], i) => {
    state.schools.push({
      id: 'SC' + (SCHOOLS.length + i + 1), name, short, code, city, colors, adminName: admin,
      adminEmail: `sports@${short.toLowerCase().replace(/[^a-z]/g, '')}.example.edu`,
      status: 'pending', season: 'next', registeredAt: L.addDays(today, -6 + i * 3),
    });
  });

  const phone = () => `+91 9${int(0, 9)}${int(100, 999)} ${int(10000, 99999)}`;
  function randomDob(categoryId) {
    const ba = L.bornAfter(config, categoryId);
    return L.addDays(ba, int(20, categoryId === 'u14' ? 700 : 1000));
  }

  function makeStudent(team, opts = {}) {
    const g = config.genders.find((x) => x.id === team.gender).allowed;
    const id = L.nextId(state, 'ST', 4);
    const gender = opts.gender || g;
    const name = opts.name || `${pick(gender === 'Male' ? BOYS : GIRLS)} ${pick(LAST)}`;
    const dob = opts.dob || randomDob(team.categoryId);
    const photoSeed = int(1, 1e6);
    const city = state.schools.find((s) => s.id === team.schoolId).city;
    gov[id] = { name, gender, dob, photoSeed, address: `${int(1, 200)}, ${pick(STREETS)}, ${city}`, careOf: `${pick(BOYS)} ${name.split(' ').slice(-1)[0]}`, maskedAadhaar: `XXXX XXXX ${int(1000, 9999)}` };
    const status = opts.verification || 'verified';
    const s = {
      id, schoolId: team.schoolId, enteredName: opts.enteredName || name, parentPhone: phone(),
      verification: status, verifiedAt: null, name: null, gender: null, dob: null, photoSeed: null,
      addedAt: opts.late ? L.addDays(today, -int(1, 4)) : L.addDays(today, -int(55, 70)),
    };
    if (opts.late) s.late = true;
    if (status === 'verified') Object.assign(s, { name, gender, dob, photoSeed, verifiedAt: opts.late ? L.addDays(today, -1) : L.addDays(today, -int(46, 54)) });
    if (status === 'failed') s.failReason = opts.failReason || 'Verification link expired before consent';
    state.students.push(s);
    team.playerIds.push(id);
    if (status === 'link_sent') sendLink(s, ts(int(0, 2), int(8, 18), int(0, 59)));
    return s;
  }

  function sendLink(s, at) {
    const token = 'v_' + Math.floor(rng() * 1e12).toString(36) + Math.floor(rng() * 1e12).toString(36);
    const school = state.schools.find((x) => x.id === s.schoolId);
    state.verifications.push({ token, studentId: s.id, status: 'sent', createdAt: at, consentAt: null, result: null });
    state.messages.push({
      id: L.nextId(state, 'WA'), to: s.parentPhone, channel: 'whatsapp', ts: at, studentId: s.id, delivered: true,
      text: `Hello! ${school.name} has added ${s.enteredName} to its squad for the ${config.season.name}. Please verify your child's details using DigiLocker. It takes about 2 minutes.`,
      link: `#/parent/verify/${token}`, linkLabel: 'Verify with DigiLocker',
    });
    s.verification = 'link_sent';
  }

  function makeTeam(schoolId, sport, categoryId, gender) {
    const team = {
      id: L.nextId(state, 'T', 3), schoolId, sportId: sport.id, categoryId, gender,
      playerIds: [], status: 'confirmed', confirmedAt: ts(int(46, 50)),
      fee: { status: 'paid', amount: config.fee.amount, orderId: null, paymentId: null, paidAt: null },
      createdAt: L.addDays(today, -int(60, 75)),
    };
    state.teams.push(team);
    const n = sport.squadMax <= 2 ? int(sport.squadMin, sport.squadMax) : sport.squadSeed;
    for (let i = 0; i < n; i++) makeStudent(team);
    const paidAt = ts(int(47, 60), int(9, 20), int(0, 59));
    const orderId = 'order_' + Math.floor(rng() * 1e14).toString(36).toUpperCase();
    const paymentId = 'pay_' + Math.floor(rng() * 1e14).toString(36).toUpperCase();
    state.payments.push({ id: L.nextId(state, 'P', 3), teamId: team.id, schoolId, amount: team.fee.amount, orderId, paymentId, status: 'paid', method: pick(['upi', 'upi', 'upi', 'card', 'netbanking']), createdAt: paidAt, confirmedAt: paidAt, signatureVerified: true });
    Object.assign(team.fee, { orderId, paymentId, paidAt });
    return team;
  }

  // ---- entries: every sport, both genders, all categories ----
  const schoolIds = state.schools.filter((s) => s.status === 'approved').map((s) => s.id);
  const comps = [];
  for (const sport of config.sports) {
    for (const g of config.genders) {
      for (const c of config.categories) {
        // Team sports: 4 groups, top two into the quarter-finals. Taekwondo: a 16-fighter draw. Chess: an 8-player league.
        const n = sport.format === 'knockout' ? 16 : sport.format === 'round_robin' ? 8 : pick([14, 15, 16, 16, 16]);
        const chosen = schoolIds.slice().sort(() => rng() - 0.5).slice(0, n);
        chosen.forEach((sid) => makeTeam(sid, sport, c.id, g.id));
        comps.push(`${sport.id}-${c.id}-${g.id.toLowerCase()}`);
      }
    }
  }

  // ---- draw and schedule each competition at a different point in its season ----
  const drawRng = mulberry32(7);
  comps.forEach((compId, ci) => {
    L.draw(state, compId, drawRng);
    // k = how many weeks ago matchday 1 was; shift = day-of-week offset so not every competition plays today
    const k = [4, 2, 1, 3, 0, 5, 2, 1, 4, 3][ci % 10];
    const shift = [0, 0, -1, 0, -2, 0, -3, 0, 0, 1][(ci * 7) % 10];
    const base = L.addDays(today, -7 * k + shift);
    const ms = L.compMatches(state, compId);
    ms.forEach((m, idx) => {
      m.date = L.addDays(base, 7 * (m.round - 1));
      m.time = `${pad(9 + ((ci + idx) % 8))}:${['00', '30'][(ci + idx) % 2]}`;
    });
  });

  // ---- play everything before today ----
  for (let guard = 0; guard < 5000; guard++) {
    const next = state.matches
      .filter((m) => m.status === 'scheduled' && m.home && m.away && m.date < today)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    if (!next) break;
    const sport = L.sportOf(state, L.compById(state, next.compId).sportId);
    const [h, a] = L.genScore(sport, drawRng, next.stage === 'knockout');
    L.recordScore(state, next.id, h, a);
  }
  // Knockout rounds created above get their own times; keep them in daytime hours.
  state.matches.filter((m) => m.status === 'scheduled' && m.date !== today).forEach((m, i) => { if (m.time > '18:30') m.time = `${pad(10 + (i % 7))}:00`; });

  // ---- today's matches: kick-offs spread around "now" so some are finished, some live, some to come ----
  const offsets = [-190, -120, -75, -48, -30, -14, -6, 20, 50, 95, 140, 200, -160, -40, 70, -22, 110];
  const todays = state.matches.filter((m) => m.date === today && !m.bye).sort((a, b) => a.compId.localeCompare(b.compId) || a.id.localeCompare(b.id));
  todays.forEach((m, i) => {
    const d = new Date(now.getTime() + offsets[i % offsets.length] * 60000);
    d.setMinutes(Math.round(d.getMinutes() / 5) * 5, 0, 0);
    m.date = localDate(d);
    m.time = localTime(d);
    m.autoplay = true;
  });
  // every future match plays itself when its kick-off time arrives (venue staff can take over)
  state.matches.forEach((m) => { if (m.status === 'scheduled') m.autoplay = true; });

  // ---- late squad additions after the deadline: the review queue and parent flow ----
  const teamOf = (sportId, cat, gender, schoolNo) => state.teams.find((t) => t.sportId === sportId && t.categoryId === cat && t.gender === gender && t.schoolId === 'SC' + schoolNo)
    || state.teams.find((t) => t.sportId === sportId && t.categoryId === cat && t.gender === gender);
  const late = (team, opts) => makeStudent(team, Object.assign({ late: true }, opts));
  const cr = teamOf('cricket', 'u19', 'Boys', 2);
  late(cr, { verification: 'link_sent' });
  late(cr, { verification: 'link_sent', dob: L.addDays(L.bornAfter(config, 'u19'), -180) });
  const bbA = teamOf('basketball', 'u14', 'Girls', 5);
  const bbB = state.teams.find((t) => t.sportId === 'basketball' && t.categoryId === 'u14' && t.gender === 'Girls' && t.id !== bbA.id);
  const dupDob = L.addDays(L.bornAfter(config, 'u14'), 300);
  late(bbA, { name: 'Kavya Nair', dob: dupDob });
  late(bbB, { name: 'Kavya Nair', dob: dupDob });
  late(teamOf('volleyball', 'u17', 'Girls', 7), { name: 'Kiran Joshi', gender: 'Male' });
  late(teamOf('cricket', 'u19', 'Boys', 7), { dob: L.addDays(L.bornAfter(config, 'u19'), -40) });
  late(teamOf('football', 'u17', 'Boys', 6), { verification: 'failed', failReason: 'Parent declined consent in DigiLocker' });
  late(teamOf('football', 'u17', 'Boys', 6), { verification: 'link_sent', name: 'Rohit Kumar Sharma', enteredName: 'Rohit Sharma' });
  late(teamOf('basketball', 'u17', 'Boys', 3), { verification: 'link_sent' });
  late(teamOf('football', 'u14', 'Girls', 1), { verification: 'not_started' });

  // ---- a short history in the event log ----
  const ev = (at, source, type, detail) => state.events.push({ id: L.nextId(state, 'E', 4), ts: at, source, type, status: 'processed', detail });
  ev(ts(80, 9), 'app', 'season.opened', `Registration opened for ${config.season.name}`);
  ev(ts(45, 23, 59), 'app', 'registration.closed', `${state.teams.length} teams from ${schoolIds.length} schools; all rosters confirmed and fees paid`);
  ev(ts(44, 11), 'whatsapp', 'message.sent', `${state.students.length} verification confirmations delivered to parents`);
  ev(ts(40, 12), 'app', 'fixtures.drawn', `${comps.length} competitions drawn — ${state.matches.length} matches scheduled`);
  state.payments.slice(-6).forEach((p) => ev(p.confirmedAt, 'razorpay', 'payment.captured', `${p.orderId} · ₹${p.amount.toLocaleString('en-IN')} · signature verified`));
  state.schools.filter((s) => s.status === 'pending').forEach((s) => ev(ts(-0 + (today === s.registeredAt ? 0 : 3)), 'app', 'school.applied', `${s.name} applied for next season`));
  state.messages.forEach((m) => ev(m.ts, 'whatsapp', 'message.sent', `Verification link for a late squad addition`));
  state.events.sort((a, b) => b.ts.localeCompare(a.ts));
  return { state, gov };
}

return { createSeed, mulberry32 };
});
