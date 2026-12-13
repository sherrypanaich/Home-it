// Home it v2.20.0: the December 13 ideas, the parts that run on the laptop.
//
//   Phone notifications (H1)    push.js (the same part Split it and Budget it use). Leave now, the car to start at leave time
//                               (H4, you always tap), timers and reminders, the car unlocked at bedtime, lights left on after
//                               you left, a High priority Inbox item, an app that stopped, your week on Sunday (H5), the
//                               daily all-fine note while you are away for days (H11). Each one has its own switch.
//   Laptop health (H2)          disk, temperature, memory, how long it has been on, each app running or not and its version,
//                               the last backup and whether a copy of it can be read back (X1).
//   iPhone glance (X4)          GET /api/glance with a read-only key: safe to spend, the next bill, the next shift, who
//                               owes you, points. For a home-screen widget (Scriptable), or a Shortcut.
//   Add from the share sheet (X5) POST /api/quick with an add-only key: a to-do, a shopping item or an Inbox note.
//   Shifts predict your pay (X3) Home it sends Budget it the paid hours by day (expect_pay) when shifts change and daily.
//   Bedtime (H7)                "Lights out by 10:40 ..." said once, and the nights logged (Goodnight to the alarm).
//   Away for days (H11)         lights that look lived-in (off unless you turn it on), the all-fine note, alarms kept quiet.
//   Photos (H12)                your own photos behind the idle clock, kept in data/photos.
//   Your partner's week (H6)    a person who shares their week shows beside yours on Week.
//   Points and streaks (X9)     Home it's own, plus my_points from Split it, Budget it and Drive it, for the line on Today.
//   Chores on Week (X7)         Split it's list_chores, and What's new for all four apps.
//
// Nothing here starts the car. A notification only opens Home it, where you tap.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const push = require('./push');

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const KINDS = { leave: 'Leave now', start: 'Start the car at leave time', timer: 'Timers and reminders', car: 'Car unlocked at bedtime',
  lights: 'Lights left on after you left', inbox: 'High priority in the Inbox', apps: 'An app or the laptop needs you', week: 'Your week on Sunday', away: 'All fine at home, while you’re away' };
const PHOTO_MAX = 8 * 1024 * 1024, PHOTOS_MAX = 120;
const REPOS = { split: 'split-it', budget: 'Budget-it', home: 'home-it', drive: 'drive-it' };

module.exports = function extras(h) {
  const { DATA_DIR, H, stateOf, applyOp, changed, today, send, users, saveUsers } = h;
  const PUSH_FILE = path.join(DATA_DIR, 'push.json'), KEYS_FILE = path.join(DATA_DIR, 'push-keys.json');
  const PHOTO_DIR = path.join(DATA_DIR, 'photos'), TEST_FILE = path.join(DATA_DIR, 'backup-test.json');
  const PUSH_ALLOW = (process.env.PUSH_ALLOW || '').split(',').map(x => { try { return new URL(x.trim()).origin; } catch { return ''; } }).filter(Boolean);
  const CONTACT = process.env.PUSH_CONTACT || 'mailto:home-it@example.com';
  let keys = null;
  const pushKeys = () => keys || (keys = push.loadKeys(KEYS_FILE));
  let store = require('./sidefile').readJson(PUSH_FILE, () => ({}));
  store.subs = store.subs || {}; store.prefs = store.prefs || {}; store.sent = store.sent || {}; store.x3 = store.x3 || {};
  const save = () => { const t = PUSH_FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(store), { mode: 0o600 }); fs.renameSync(t, PUSH_FILE); };
  const now = () => (h.now ? h.now() : Date.now());
  const subsOf = uid => Object.hasOwn(store.subs, uid) && Array.isArray(store.subs[uid]) ? store.subs[uid] : [];
  const prefOn = (uid, k) => !(store.prefs[uid] && store.prefs[uid][k] === false);
  // once: a key that says "already sent" (kept 10 days)
  const once = key => { if (store.sent[key]) return false; store.sent[key] = now(); for (const k of Object.keys(store.sent)) if (now() - store.sent[k] > 10 * 864e5) delete store.sent[k]; save(); return true; };
  const hhmmNow = () => { const d = new Date(now()); return H.hhmm(d.getHours() * 60 + d.getMinutes()); };
  const clock = ms => { const d = new Date(ms); return H.fmtTime(H.hhmm(d.getHours() * 60 + d.getMinutes())); };

  // ---------- phone notifications ----------
  const sentLog = [];   // the last few, for Settings ("sent at 6:40 AM: Leave in 10 minutes")
  async function notify(uid, kind, msg) {
    if (kind && !prefOn(uid, kind)) return 0;
    if (h.quiet && h.quiet()) return 0;   // tests
    let n = 0, dropped = false;
    for (const sub of [...subsOf(uid)]) {
      const r = await push.sendOne(pushKeys(), sub, { url: '/phone', tag: kind || 'home-it', ...msg }, CONTACT);
      if (r === 'ok') n++;
      if (r === 'gone') { store.subs[uid] = subsOf(uid).filter(s => s !== sub); dropped = true; }
    }
    if (dropped) save();
    sentLog.unshift({ at: now(), kind, title: msg.title, n }); sentLog.length = Math.min(sentLog.length, 10);
    return n;
  }
  function pushView(uid) { return { key: pushKeys().publicKey, phones: subsOf(uid).length, kinds: Object.entries(KINDS).map(([k, name]) => ({ k, name, on: prefOn(uid, k) })), last: sentLog.filter(x => x.n).slice(0, 3) }; }

  // ---------- laptop health ----------
  function disk() { try { const st = fs.statfsSync(DATA_DIR), total = st.blocks * st.bsize, free = st.bavail * st.bsize; return { total, free, used: total ? 1 - free / total : 0 }; } catch { return null; } }
  function temp() {
    // the hottest thermal zone the laptop reports, in °C (Linux), or null
    let hi = null;
    try { for (const z of fs.readdirSync('/sys/class/thermal')) { if (!/^thermal_zone\d+$/.test(z)) continue; try { const v = +fs.readFileSync(path.join('/sys/class/thermal', z, 'temp'), 'utf8') / 1000; if (v > 0 && v < 150 && (hi == null || v > hi)) hi = v; } catch {} } } catch {}
    return hi == null ? null : Math.round(hi);
  }
  const versions = new Map();   // app id -> { at, v }
  async function appVersion(id, url) {
    const hit = versions.get(id); if (hit && now() - hit.at < 10 * 60e3) return hit.v;
    let v = null; try { const r = await fetch(url.replace(/\/+$/, '') + '/api/health', { signal: AbortSignal.timeout(3000) }); const j = r.ok ? await r.json() : null; v = j && typeof j.version === 'string' ? j.version.slice(0, 20) : null; } catch {}
    versions.set(id, { at: now(), v }); return v;
  }
  async function health(uid) {
    const d = disk(), linked = (users().users[uid] || {}).apps || {}, apps = [{ id: 'home', name: 'Home it', state: 'ok', version: h.version }];
    for (const [id, name] of [['split', 'Split it'], ['budget', 'Budget it'], ['drive', 'Drive it']]) {
      const l = linked[id], st = h.appHealth.get(uid + ':' + id);
      if (!l) { apps.push({ id, name, state: 'unlinked' }); continue; }
      apps.push({ id, name, state: st ? st.state : 'checking', since: st ? st.since : null, version: await appVersion(id, l.url) });
    }
    const b = h.lastBackup() || null, t = readTest();
    return { at: now(), host: os.hostname().slice(0, 40), uptime: Math.round(os.uptime()), load: os.loadavg()[0], mem: { total: os.totalmem(), free: os.freemem() }, disk: d, temp: temp(), apps,
      backup: { last: b && b.day, copy: h.copyDir ? (b && b.copy) || 'waiting' : 'off', copyDir: !!h.copyDir, newest: newestBackup(), test: t } };
  }
  // A heads-up when the disk fills or the laptop runs hot (once a day for the disk, once in 6 hours for heat)
  function healthWatch(uid) {
    const d = disk(), t = temp(), day = today();
    if (d && d.used >= 0.9 && once('disk:' + uid + ':' + day)) {
      const msg = `The laptop’s disk is ${Math.round(d.used * 100)}% full (${(d.free / 1e9).toFixed(1)} GB left). When it’s full, your apps can’t save anything new.`;
      try { applyOp(uid, 'inbox.add', { t: 'The laptop’s disk is nearly full', note: msg, kind: 'info', from: 'Home it', key: 'health:disk', reopen: true }); changed(uid); } catch {}
      notify(uid, 'apps', { title: 'Laptop disk nearly full', body: msg });
    }
    if (t != null && t >= 90 && once('heat:' + uid + ':' + Math.floor(now() / (6 * 3600e3)))) notify(uid, 'apps', { title: 'The laptop is running hot', body: `It’s at ${t}°C. Check that its fan isn’t blocked.` });
  }

  // ---------- backups: is a copy really there, and can it be read back? (X1) ----------
  const datedIn = dir => { try { return fs.readdirSync(dir).filter(f => /^db-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse(); } catch { return []; } };
  function newestBackup() { const c = h.copyDir ? datedIn(h.copyDir)[0] : null, l = datedIn(path.join(DATA_DIR, 'backups'))[0]; return { here: l ? l.slice(3, 13) : null, copy: c ? c.slice(3, 13) : null }; }
  function readTest() { try { return JSON.parse(fs.readFileSync(TEST_FILE, 'utf8')); } catch { return null; } }
  // Reads the newest copy (the one off the laptop when BACKUP_COPY_DIR is set) the way a restore would, without touching
  // anything: it parses, it has people, and the shifts, lists and events are all there. -> the result, also kept on disk.
  function restoreTest() {
    const dir = h.copyDir && datedIn(h.copyDir).length ? h.copyDir : path.join(DATA_DIR, 'backups'), f = datedIn(dir)[0];
    const out = { at: now(), from: dir === h.copyDir ? 'copy' : 'laptop', file: f || null, ok: false };
    try {
      if (!f) throw new Error(h.copyDir ? 'No copy found in the backup folder yet.' : 'No daily copy yet.');
      const db = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), people = Object.values(db.people || {});
      if (!people.length) throw new Error('The copy has nobody in it.');
      let items = 0; for (const p of people) { const s = H.fix(JSON.parse(JSON.stringify(p))); items += s.shifts.length + s.rules.length + s.events.length + H.listKeys(s).reduce((a, k) => a + s.lists[k].length, 0); }
      const side = f.replace(/^db-/, 'side-'), sideOk = fs.existsSync(path.join(dir, side)) ? (JSON.parse(fs.readFileSync(path.join(dir, side), 'utf8')), true) : false;
      Object.assign(out, { ok: true, day: f.slice(3, 13), people: people.length, items, side: sideOk });
    } catch (e) { out.why = e.message.slice(0, 200); }
    try { fs.writeFileSync(TEST_FILE, JSON.stringify(out), { mode: 0o600 }); } catch {}
    return out;
  }

  // ---------- keys for the iPhone glance (read only) and the share sheet (add only) ----------
  // Shown once when made; only their sha256 is kept, in users.json. Making a new one replaces the old one.
  function makeKey(uid, kind) { const k = (kind === 'glance' ? 'hg_' : 'ha_') + crypto.randomBytes(24).toString('base64url'), u = users().users[uid]; u.keys = u.keys || {}; u.keys[kind] = { sha: sha(k), at: now() }; saveUsers(); return k; }
  function dropKey(uid, kind) { const u = users().users[uid]; if (u && u.keys) { delete u.keys[kind]; saveUsers(); } }
  function keyOwner(req, url, kind) {
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || '')), k = m ? m[1] : url.searchParams.get('k') || '';
    if (!k || k.length > 100) return null;
    const want = Buffer.from(sha(k));
    for (const [uid, u] of Object.entries(users().users)) { const x = u.keys && u.keys[kind]; if (x && x.sha.length === want.length && crypto.timingSafeEqual(Buffer.from(x.sha), want)) { x.used = now(); return uid; } }
    return null;
  }
  const keyView = uid => { const k = (users().users[uid] || {}).keys || {}; return { glance: k.glance ? { at: k.glance.at, used: k.glance.used || null } : null, add: k.add ? { at: k.add.at, used: k.add.used || null } : null }; };
  async function glance(uid) {
    const s = stateOf(uid), t = today(), d = new Date(now()), nm = d.getHours() * 60 + d.getMinutes();
    const nx = H.nextShift(s, t, nm), out = { at: now(), time: hhmmNow() };
    out.nextShift = nx ? { date: nx.date, start: nx.start, end: H.hhmm(H.mins(nx.start) + nx.mins), text: (nx.date === t ? 'Today ' : nx.date === H.addDays(t, 1) ? 'Tomorrow ' : H.DAYS[H.dow(nx.date)] + ' ') + H.fmtTime(nx.start) } : null;
    if (s.settings.company && s.settings.company >= t) { out.hidden = true; return out; }
    const m = await h.money(uid).catch(() => ({}));
    if (m.budget && m.budget.ok) { out.safe = m.budget.big || null; out.safeNote = String(m.budget.sub || '').slice(0, 80); }
    if (m.split && m.split.ok) { out.owed = m.split.big || null; out.owe = !!m.split.owe; }
    const b = H.billList(s, m.budget && m.budget.bills, t, 30).filter(x => !x.paid)[0];
    out.nextBill = b ? { name: b.n, amount: b.a, due: b.due, text: b.n + (b.a != null ? ' ' + H.cents(b.a) : '') + ' · ' + (b.days <= 0 ? 'today' : b.days === 1 ? 'tomorrow' : H.DAYS[H.dow(b.due)]) } : null;
    const p = s.settings.points === 'off' ? null : H.pointsView(s, t); if (p) out.points = p.week.points;
    return out;
  }
  const recentAdds = new Map();   // uid -> [{ t, at }]: the same thing twice in 2 minutes is one (a Shortcut retried)
  function quickAdd(uid, b) {
    const t = H.text(typeof b === 'string' ? b : b && (b.t || b.text), 140);
    if (!t) return { status: 400, body: { error: 'Send the text to add.' } };
    const where = String((b && b.list) || 'today').toLowerCase().trim(), s = stateOf(uid);
    const l = (recentAdds.get(uid) || []).filter(x => now() - x.at < 120e3);
    if (l.some(x => x.t.toLowerCase() === t.toLowerCase() && x.w === where) && !(b && b.again)) return { status: 200, body: { ok: true, msg: 'Already added' } };
    l.push({ t, w: where, at: now() }); recentAdds.set(uid, l.slice(-20));
    if (where === 'inbox') { applyOp(uid, 'inbox.add', { t, kind: 'todo', from: 'Share sheet' }); changed(uid); return { status: 200, body: { ok: true, msg: 'Added to your Inbox' } }; }
    const key = where === 'shop' || where === 'shopping' ? 'shop' : where === 'todo' || where === 'to-do' || where === 'today' ? 'today' : (s.myLists || []).find(x => x.name.toLowerCase() === where)?.id;
    if (!key) return { status: 400, body: { error: 'No list called ' + where.slice(0, 30) + '. Use todo, shop or inbox.' } };
    applyOp(uid, 'todo.add', { list: key, t }); changed(uid);
    return { status: 200, body: { ok: true, msg: 'Added to ' + H.listName(s, key) } };
  }

  // ---------- your shifts predict your next pay (X3): Budget it's expect_pay ----------
  const x3Timers = new Map();
  function shiftsChanged(uid) { clearTimeout(x3Timers.get(uid)); const t = setTimeout(() => sendHours(uid).catch(() => {}), +process.env.X3_WAIT_MS || 30e3); t.unref && t.unref(); x3Timers.set(uid, t); }
  async function sendHours(uid) {
    const link = h.linkOf(uid, 'budget'); if (!link) return null;
    const s = stateOf(uid), days = H.hoursByDay(s, today());
    try {
      const r = await h.askApp(link, 'expect_pay', { source: 'Home it', days, rate: +s.settings.rate || null });
      store.x3[uid] = { at: now(), ok: true, text: r.text.slice(0, 200), data: r.data && typeof r.data === 'object' ? { payday: r.data.payday || null, expected: typeof r.data.expected === 'number' ? r.data.expected : null, hours: typeof r.data.hours === 'number' ? r.data.hours : null, basis: r.data.basis || '' } : null };
    } catch (e) { store.x3[uid] = { at: now(), ok: false, why: String(e.message).slice(0, 120) }; }
    save(); return store.x3[uid];
  }

  // ---------- points from all four apps (X9) ----------
  const ptsCache = new Map();
  async function points(uid) {
    const s = stateOf(uid), mine = H.pointsView(s, today()), apps = [Object.assign({ summary: H.pointsSummary(mine) }, mine)];
    await Promise.all(['split', 'budget', 'drive'].map(async id => {
      const link = h.linkOf(uid, id); if (!link) return;
      const k = uid + ':' + id, hit = ptsCache.get(k);
      if (hit && now() - hit.at < 10 * 60e3) { if (hit.v) apps.push(hit.v); return; }
      let v = null;
      try { const r = await h.askApp(link, 'my_points'); const d = r.data || {}; if (d.week && typeof d.week.points === 'number') v = { app: String(d.app || id).slice(0, 20), hidden: !!d.hidden, week: { start: String(d.week.start || ''), points: Math.max(0, Math.round(d.week.points)) }, total: Math.max(0, Math.round(+d.total || 0)), summary: String(d.summary || r.text || '').slice(0, 160), streaks: (Array.isArray(d.streaks) ? d.streaks : []).filter(x => x && typeof x.count === 'number').slice(0, 4).map(x => ({ key: String(x.key || '').slice(0, 30), name: String(x.name || '').slice(0, 80), count: Math.max(0, Math.round(x.count)), unit: ['day', 'week', 'month'].includes(x.unit) ? x.unit : 'day' })) }; } catch {}
      ptsCache.set(k, { at: now(), v }); if (v) apps.push(v);
    }));
    const order = ['Home it', 'Split it', 'Budget it', 'Drive it'], shown = apps.filter(a => !a.hidden).sort((a, b) => order.indexOf(a.app) - order.indexOf(b.app));
    const best = shown.flatMap(a => a.streaks.map(x => Object.assign({ app: a.app }, x))).sort((a, b) => b.count - a.count)[0] || null;
    return { week: shown.reduce((n, a) => n + a.week.points, 0), total: shown.reduce((n, a) => n + a.total, 0), apps: shown, best: best && best.count >= 2 ? best : null, off: s.settings.points === 'off' && shown.length === 0 };
  }

  // ---------- chores from Split it for the Week page (X7) ----------
  const choreCache = new Map();
  async function chores(uid) {
    const link = h.linkOf(uid, 'split'); if (!link) return { linked: false, list: [] };
    const hit = choreCache.get(uid); if (hit && now() - hit.at < 10 * 60e3) return hit.v;
    let v = { linked: true, list: [] };
    try {
      const r = await h.askApp(link, 'list_chores'), d = r.data || {}, rows = Array.isArray(d) ? d : Array.isArray(d.chores) ? d.chores : Array.isArray(d.items) ? d.items : [];
      v.list = rows.filter(x => x && typeof x === 'object').slice(0, 40).map(x => ({ t: H.text(x.title || x.name, 60), due: H.okDate(x.due) ? x.due : null, who: H.text(x.who, 30), group: H.text(x.group, 40), mine: !!(x.yourTurn || x.mine) })).filter(x => x.t);
    } catch { v = hit ? Object.assign({ stale: true }, hit.v) : { linked: true, list: [], down: true }; }
    choreCache.set(uid, { at: now(), v }); return v;
  }

  // ---------- What's new, for all four apps (X7) ----------
  // Home it's own CHANGELOG.md, and the newest notes of the others from their public repositories (once in 6 hours;
  // UPDATE_CHECK=off keeps it to Home it's own). Only the sections are read: the headline and the first lines.
  let newsCache = null;
  const sections = (md, n = 2) => { const out = [], parts = String(md || '').split(/^## /m).slice(1, n + 1);
    for (const p of parts) { const [head, ...rest] = p.split('\n'); const m = /^v?(\d+\.\d+\.\d+)\s*·\s*(.+)$/.exec(head.trim()); if (!m) continue;
      const lead = rest.map(l => l.trim()).filter(Boolean); out.push({ version: m[1], date: m[2].slice(0, 30), lead: (lead[0] || '').replace(/\*\*/g, '').slice(0, 200), items: lead.filter(l => /^- /.test(l)).slice(0, 6).map(l => l.replace(/^- /, '').replace(/\*\*/g, '').slice(0, 240)) }); }
    return out; };
  async function whatsNew(uid) {
    if (newsCache && now() - newsCache.at < 6 * 3600e3) return newsCache.v;
    const v = [];
    try { v.push({ id: 'home', name: 'Home it', installed: h.version, notes: sections(fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8')) }); } catch {}
    const linked = (users().users[uid] || {}).apps || {};
    if (process.env.UPDATE_CHECK !== 'off') await Promise.all([['split', 'Split it'], ['budget', 'Budget it'], ['drive', 'Drive it']].map(async ([id, name]) => {
      let notes = [], installed = linked[id] ? await appVersion(id, linked[id].url) : null;
      try { const r = await fetch(`https://raw.githubusercontent.com/sherrypanaich/${REPOS[id]}/main/CHANGELOG.md`, { signal: AbortSignal.timeout(6000) }); if (r.ok) notes = sections(await r.text()); } catch {}
      if (notes.length || installed) v.push({ id, name, installed, notes });
    }));
    const order = ['home', 'split', 'budget', 'drive']; v.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    newsCache = { at: now(), v }; return v;
  }

  // ---------- photos on the idle clock (H12) ----------
  const photoList = () => { try { return fs.readdirSync(PHOTO_DIR).filter(f => /^p[0-9a-f]{12}\.(jpg|png|webp)$/.test(f)).map(f => ({ id: f, at: fs.statSync(path.join(PHOTO_DIR, f)).mtimeMs })).sort((a, b) => a.at - b.at); } catch { return []; } };
  const kindOf = b => b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png' : b.length > 12 && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? 'webp' : null;
  const rawBody = (req, limit) => new Promise((res, rej) => { const parts = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { rej(Object.assign(new Error('That photo is too big. Under 8 MB, please.'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => res(Buffer.concat(parts))); req.on('error', rej); });
  async function addPhoto(req) {
    if (photoList().length >= PHOTOS_MAX) throw Object.assign(new Error('That’s ' + PHOTOS_MAX + ' photos. Remove some first.'), { status: 400 });
    const b = await rawBody(req, PHOTO_MAX), k = kindOf(b);
    if (!k) throw Object.assign(new Error('That isn’t a photo Home it can show (JPEG, PNG or WebP). On an iPhone, a photo from the Photos app is sent as JPEG.'), { status: 400 });
    fs.mkdirSync(PHOTO_DIR, { recursive: true, mode: 0o700 });
    const id = 'p' + crypto.randomBytes(6).toString('hex') + '.' + k;
    fs.writeFileSync(path.join(PHOTO_DIR, id), b, { mode: 0o600 });
    return id;
  }

  // ---------- your partner's week beside yours (H6) ----------
  // A person turns on "Show my week to ..." from their own phone; the other then sees their shifts and their own events.
  function partnerOf(uid) {
    for (const [id, u] of Object.entries(users().users)) if (id !== uid && u.shareWith === uid) {
      const s = stateOf(id); return { name: h.nameFor(id), shifts: s.shifts, rules: s.rules, events: s.events.filter(e => !e.cal).map(e => ({ id: e.id, date: e.date, time: e.time, t: e.t, rep: e.rep })) };
    }
    return null;
  }
  const people = uid => Object.entries(users().users).filter(([id]) => id !== uid).map(([id]) => ({ id, name: h.nameFor(id) }));

  // ---------- every minute: the things that happen at a time ----------
  const lived = new Map();   // uid -> { day, on, off, did: { on, off } } the lived-in lights for one evening
  async function tick(uid) {
    const s = stateOf(uid), set = s.settings, t = now(), d = new Date(t), td = today(), nm = d.getHours() * 60 + d.getMinutes();
    const away = h.devices.awayState(uid) === 'away', awayFor = away ? t - (h.awaySince(uid) || t) : 0;
    healthWatch(uid);
    // High priority Inbox items reach the phone (once each)
    for (const x of (s.inbox || []).filter(i => !i.done && H.prio(i) === 'high' && !(i.snooze > t) && t - i.at < 3600e3)) if (once('inbox:' + uid + ':' + x.id)) notify(uid, 'inbox', { title: x.t, body: x.note ? String(x.note).slice(0, 140) : 'High priority, in your Home it Inbox', url: '/phone' });
    // Leave now, or "Start the car?" a few minutes before (H1, H4)
    const wx = await h.weatherFor(set).catch(() => null), v = H.dayView(s, d, wx && wx.ok ? { wx } : null);
    if (v.shift && (v.phase === 'before' || v.phase === 'soon') && !v.company) {
      const base = uid + ':' + v.date + ':' + v.shift.start, carOk = h.car.linked(uid) && prefOn(uid, 'start');
      if (carOk && v.toLeave <= 15 && v.toLeave >= 12 && once('start:' + base)) notify(uid, 'start', { title: 'Start the car?', body: 'Leave at ' + H.fmtTime(H.hhmm(v.leaveM)) + ' for your ' + H.fmtTime(v.shift.start) + ' shift' + (v.extra ? '. The roads may be slippery' : '') + '. Tap, then Start.', url: '/phone#carstart', tag: 'start' });
      if (v.toLeave <= 10 && v.toLeave >= 8 && once('leave:' + base)) notify(uid, 'leave', { title: 'Leave in ' + v.toLeave + ' minutes', body: 'For your ' + H.fmtTime(v.shift.start) + ' shift' + (v.scrape ? '. The windshield needs scraping' : '') + (v.extra ? '. Snow or ice on the way' : '') + '.', url: '/phone' + (h.car.linked(uid) ? '#carstart' : '') });
    }
    // The car unlocked at bedtime
    if (prefOn(uid, 'car') && h.car.linked(uid) && hhmmNow() === set.nightFrom && once('carnight:' + uid + ':' + td)) {
      const r = await h.car.report(uid, 15 * 60e3).catch(() => null);
      if (r && r.locked === false) notify(uid, 'car', { title: 'The car is unlocked', body: 'Tap to lock it from Home it.', url: '/phone' });
    }
    // Your week on Sunday evening (H5)
    if (d.getDay() === 0 && nm >= 18 * 60 && nm < 18 * 60 + 5 && once('week:' + uid + ':' + td)) {
      const m = await h.money(uid).catch(() => ({})), w = H.weekAhead(s, td, m.budget && m.budget.bills, (wx && wx.days) || []);
      notify(uid, 'week', { title: 'Your week', body: (set.company && set.company >= td ? w.lines.filter(l => !/\$/.test(l)) : w.lines).join(' ').slice(0, 300), url: '/phone' });
    }
    // Bedtime (H7): "Lights out by ..." said once, half an hour before
    if (set.bedNudge !== 'off' && !away && h.lock.level(uid) !== 'locked') {
      const a = nextAlarm(uid), goal = a ? H.lightsOut(s, a.at) : '';
      if (goal && hhmmNow() === H.hhmm(H.mins(goal) - 30) && a.at - t < 14 * 3600e3 && once('bed:' + uid + ':' + td)) {
        const hrs = (+set.sleepGoal || 450) / 60, words = hrs % 1 ? Math.floor(hrs) + (hrs % 1 === 0.5 ? ' and a half' : ' and a quarter') : String(hrs);
        h.announce(uid, `Lights out by ${H.fmtTime(goal)} for ${words} hours before your ${clock(a.at)} alarm.`);
      }
    }
    // Sleep log: the morning after, a screen woken (or the alarm stopped, see stopped) ends the night
    // Away for days (H11)
    if (away && awayFor > 24 * 3600e3) {
      if (set.awayNote !== 'off' && nm >= 18 * 60 && nm < 18 * 60 + 5 && once('awaynote:' + uid + ':' + td)) {
        const lv = h.lights.has(uid) ? await h.lights.view(uid).catch(() => null) : null, on = lv ? lv.bulbs.filter(b => !b.gone && b.now && b.now.on).length : 0;
        const al = await h.alertsFor(uid).catch(() => ({ list: [] })), bad = (h.appHealth ? [...h.appHealth.entries()].filter(([k, x]) => k.startsWith(uid + ':') && x.state !== 'ok').length : 0);
        const bits = [lv ? (on ? on + (on === 1 ? ' light is' : ' lights are') + ' on' : 'Lights off') : '', wx && wx.ok && typeof wx.temp === 'number' ? Math.round(wx.temp) + '° outside' : '', (al.list || []).filter(x => x.kind !== 'statement').length ? (al.list[0].name + ' in effect') : 'no weather warnings', bad ? bad + ' app' + (bad === 1 ? '' : 's') + ' not answering' : 'your apps are running'].filter(Boolean);
        notify(uid, 'away', { title: 'All fine at home', body: bits.join(', ') + '.', url: '/phone' });
      }
      if (set.awayLights === 'on' && h.lights.has(uid)) {
        const sunset = wx && wx.ok && wx.sunset ? H.mins(wx.sunset) : 17 * 60;
        let p = lived.get(uid); if (!p || p.day !== td) { p = { day: td, on: sunset + 10 + Math.floor(Math.random() * 30), off: 22 * 60 + 15 + Math.floor(Math.random() * 45), did: {} }; lived.set(uid, p); }
        if (nm >= p.on && nm < p.off && !p.did.on) { p.did.on = true; h.lights.apply(uid, 'all', { on: true, dimming: 50, temp: 2700 }).catch(() => {}); h.log && h.log('Away for days: lights on so the house looks lived-in'); }
        if (nm >= p.off && p.did.on && !p.did.off) { p.did.off = true; h.lights.apply(uid, 'all', { on: false }).catch(() => {}); h.log && h.log('Away for days: lights off for the night'); }
      }
    }
    // Shifts to Budget it once a day (X3), early in the morning
    if (nm === 3 * 60 + 30 && once('x3:' + uid + ':' + td)) sendHours(uid).catch(() => {});
    // Restore test of the newest copy, once a day after the backup has run
    if (nm === 4 * 60 + 15 && once('restore:' + td)) restoreTest();
  }
  // The next alarm within 20 hours (Wake me for work's, or one of yours)
  function nextAlarm(uid) { const t = now(); return h.alarms.list(uid, 'alarm').filter(a => a.at > t && a.at - t < 20 * 3600e3).sort((a, b) => a.at - b.at)[0] || null; }

  // ---------- hooks the server calls ----------
  // An alarm, reminder or timer rang (first ring only): timers and reminders reach the phone.
  function rang(uid, d) { if (d && d.first && (d.kind === 'timer' || d.kind === 'remind')) notify(uid, 'timer', { title: d.kind === 'timer' ? (d.t ? d.t + ' timer is done' : 'Timer is done') : 'Reminder', body: d.kind === 'remind' ? d.t : 'From Home it', url: '/phone', tag: 'timer' }); }
  // An alarm was stopped: points when it wasn't snoozed first, and the night ends (sleep log).
  function stopped(uid, a) {
    if (!a || a.kind !== 'alarm') return;
    try { if (!a.snoozed) applyOp(uid, 'points.alarm', {}); applyOp(uid, 'sleep.up', { ms: now() }); } catch {}
  }
  // Away for more than a day with "Quiet alarms" on: an alarm doesn't ring in the empty house.
  function skipAlarm(uid, a) {
    if (a.kind === 'timer' || stateOf(uid).settings.awayQuiet === 'off' || h.devices.awayState(uid) !== 'away') return false;
    return now() - (h.awaySince(uid) || now()) > 24 * 3600e3;
  }
  // In bed: Goodnight, or the bedroom screen going dark with everything off (the first of the evening).
  function bed(uid, why) {
    const s = stateOf(uid), a = nextAlarm(uid), goal = a ? H.lightsOut(s, a.at) : '';
    const d = new Date(now()), day = H.ymd(d.getHours() < 4 ? new Date(now() - 864e5) : d), x = (s.sleep || []).find(y => y.d === day);
    if (why === 'dark' && x && x.bed) return;
    try { applyOp(uid, 'sleep.bed', { ms: now(), goal }); } catch {}
  }
  // Lights left on after you left: a few minutes after Away, a heads-up if any light is still on.
  function left(uid) {
    const tm = setTimeout(async () => {
      if (h.devices.awayState(uid) !== 'away' || !h.lights.has(uid)) return;
      const lv = await h.lights.view(uid, true).catch(() => null), on = lv ? lv.bulbs.filter(b => !b.gone && b.now && b.now.on) : [];
      if (on.length) notify(uid, 'lights', { title: on.length === 1 ? on[0].name + ' is still on' : on.length + ' lights are still on', body: 'You left home. Tap to turn them off.', url: '/phone' });
    }, +process.env.LEFT_WAIT_MS || 3 * 60e3);
    tm.unref && tm.unref();
  }
  function appDown(uid, name, state) { notify(uid, 'apps', { title: state === 'key' ? name + ' stopped accepting Home it’s key' : name + ' isn’t answering', body: state === 'key' ? 'Link the apps again in Home it, Settings, Your apps.' : 'Check the laptop: Home it, Settings, Laptop shows what is running.', url: '/phone' }); }

  // ---------- link the apps from Settings (X7): runs all-apps/apps link NAME on this laptop ----------
  let linking = null;
  function linkApps(uid) {
    if (linking) return Promise.resolve({ ok: false, msg: 'Already linking. Give it a minute.' });
    const script = path.join(__dirname, 'all-apps', 'apps'), name = h.nameFor(uid);
    if (!fs.existsSync(script)) return Promise.resolve({ ok: false, msg: 'The apps script isn’t in this copy of Home it.' });
    return linking = new Promise(res => execFile('bash', [script, 'link', name], { timeout: 180e3, env: { ...process.env } }, (e, out, err) => {
      linking = null; const text = String(out || '').trim().split('\n').slice(-6).join('\n').slice(0, 800);
      res(e ? { ok: false, msg: (String(err || '').trim().split('\n').pop() || text || e.message).slice(0, 300) } : { ok: true, msg: text || 'Linked' });
    }));
  }

  // ---------- the screens' requests (signed in) ----------
  async function handle(req, res, p, m, uid, url, readBody, ses) {
    if (p === '/api/push' && m === 'GET') return send(res, 200, pushView(uid)), true;
    if (p === '/api/push/subscribe' && m === 'POST') {
      const sub = await readBody(req);
      if (!sub || typeof sub.endpoint !== 'string' || !push.okEndpoint(sub.endpoint, PUSH_ALLOW) || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string' || sub.keys.p256dh.length > 200 || sub.keys.auth.length > 100)
        return send(res, 400, { error: 'That phone’s notification address can’t be used.' }), true;
      for (const id of Object.keys(store.subs)) store.subs[id] = subsOf(id).filter(s => s.endpoint !== sub.endpoint);
      const list = store.subs[uid] = subsOf(uid); list.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
      if (list.length > 10) list.splice(0, list.length - 10);
      save(); return send(res, 200, { ok: true, msg: 'Notifications are on for this phone', ...pushView(uid) }), true;
    }
    if (p === '/api/push/unsubscribe' && m === 'POST') { const { endpoint } = await readBody(req); store.subs[uid] = subsOf(uid).filter(s => s.endpoint !== endpoint); save(); return send(res, 200, { ok: true, ...pushView(uid) }), true; }
    if (p === '/api/push/kind' && m === 'POST') {
      const { k, on } = await readBody(req); if (!Object.hasOwn(KINDS, k)) return send(res, 400, { error: 'No such notification.' }), true;
      store.prefs[uid] = store.prefs[uid] || {}; if (on) delete store.prefs[uid][k]; else store.prefs[uid][k] = false; save();
      return send(res, 200, { ok: true, ...pushView(uid) }), true;
    }
    if (p === '/api/push/test' && m === 'POST') { const n = await notify(uid, null, { title: 'Home it', body: 'Notifications work. You’ll hear about leaving for work, timers, the car and anything urgent here.', tag: 'test' }); return send(res, 200, { sent: n, msg: n ? 'Sent. Look at your phone.' : 'No phone has notifications on yet.' }), true; }
    if (p === '/api/laptop' && m === 'GET') return send(res, 200, await health(uid)), true;
    if (p === '/api/laptop/restore-test' && m === 'POST') { const r = restoreTest(); return send(res, 200, { ok: r.ok, msg: r.ok ? `The ${r.from === 'copy' ? 'copy off the laptop' : 'daily copy'} from ${H.fmtDate(r.day)} reads back: ${r.people} ${r.people === 1 ? 'person' : 'people'}, ${r.items} shifts, events and list items.` : 'The copy didn’t read back: ' + r.why, test: r }), true; }
    if (p === '/api/keys' && m === 'GET') return send(res, 200, keyView(uid)), true;
    if (p === '/api/keys' && m === 'POST') {
      const { kind, off } = await readBody(req); if (kind !== 'glance' && kind !== 'add') return send(res, 400, { error: 'No such key.' }), true;
      if (off) { dropKey(uid, kind); return send(res, 200, { ok: true, msg: 'Key removed. Anything using it stops working.', ...keyView(uid) }), true; }
      return send(res, 200, { ok: true, key: makeKey(uid, kind), ...keyView(uid) }), true;
    }
    if (p === '/api/points' && m === 'GET') return send(res, 200, await points(uid)), true;
    if (p === '/api/chores' && m === 'GET') return send(res, 200, await chores(uid)), true;
    if (p === '/api/whatsnew' && m === 'GET') return send(res, 200, { apps: await whatsNew(uid) }), true;
    if (p === '/api/pay/budget' && m === 'GET') return send(res, 200, store.x3[uid] || {}), true;
    if (p === '/api/pay/budget' && m === 'POST') { const r = await sendHours(uid); return send(res, 200, r ? { ...r, msg: r.ok ? 'Sent your hours to Budget it' : 'Budget it didn’t take them: ' + r.why } : { msg: 'Budget it isn’t linked yet.' }), true; }
    if (p === '/api/apps/link' && m === 'POST') { const r = await linkApps(uid); return send(res, r.ok ? 200 : 400, r.ok ? { ok: true, msg: 'Your apps are linked', out: r.msg } : { error: r.msg }), true; }
    if (p === '/api/photos' && m === 'GET') return send(res, 200, { photos: photoList().map(x => x.id), on: stateOf(uid).settings.photos !== 'off' }), true;
    if (p === '/api/photos' && m === 'POST') { try { const id = await addPhoto(req); return send(res, 200, { ok: true, id, msg: 'Added to the bedroom screen', photos: photoList().map(x => x.id) }), true; } catch (e) { return send(res, e.status || 400, { error: e.message }), true; } }
    if (p === '/api/photos/del' && m === 'POST') { const { id } = await readBody(req); const f = photoList().find(x => x.id === id); if (f) fs.rmSync(path.join(PHOTO_DIR, f.id), { force: true }); return send(res, 200, { ok: true, msg: f ? 'Removed' : 'That one is gone', photos: photoList().map(x => x.id) }), true; }
    const pm = /^\/photo\/(p[0-9a-f]{12}\.(jpg|png|webp))$/.exec(p);
    if (pm && m === 'GET') {
      if (ses && ses.kiosk && h.lock.level(uid) !== 'open') return send(res, 423, { error: 'locked' }), true;
      const f = path.join(PHOTO_DIR, pm[1]); if (!fs.existsSync(f)) return send(res, 404, { error: 'not found' }), true;
      res.writeHead(200, { 'Content-Type': pm[2] === 'jpg' ? 'image/jpeg' : 'image/' + pm[2], 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(f).pipe(res); return true;
    }
    if (p === '/api/partner' && m === 'GET') { const u = users().users[uid]; return send(res, 200, { shareWith: u.shareWith || '', people: people(uid), mine: partnerOf(uid) ? partnerOf(uid).name : '' }), true; }
    if (p === '/api/partner' && m === 'POST') {
      const { with: w } = await readBody(req), u = users().users[uid];
      if (w && (w === uid || !users().users[w])) return send(res, 400, { error: 'Pick someone who uses this Home it.' }), true;
      if (w) u.shareWith = w; else delete u.shareWith; saveUsers(); changed(w || uid);
      return send(res, 200, { ok: true, msg: w ? 'Your week now shows on ' + h.nameFor(w) + '’s screen' : 'Your week is yours alone again', shareWith: u.shareWith || '', people: people(uid) }), true;
    }
    if (p === '/api/sleep' && m === 'GET') { const s = stateOf(uid), a = nextAlarm(uid); return send(res, 200, { nights: H.sleepNights(s, 14), goal: s.settings.sleepGoal, next: a ? { at: a.at, lightsOut: H.lightsOut(s, a.at) } : null }), true; }
    return false;
  }
  // ---------- before signing in: the iPhone glance and the share sheet, each with its own key ----------
  async function handleKeyed(req, res, p, m, url, readBody) {
    if (p === '/api/glance' && m === 'GET') {
      const uid = keyOwner(req, url, 'glance'); if (!uid) return send(res, 401, { error: 'That key isn’t right. Make a new one in Home it, Settings, iPhone.' }), true;
      return send(res, 200, await glance(uid)), true;
    }
    if (p === '/api/quick' && m === 'POST') {
      const uid = keyOwner(req, url, 'add'); if (!uid) return send(res, 401, { error: 'That key isn’t right. Make a new one in Home it, Settings, iPhone.' }), true;
      const ct = String(req.headers['content-type'] || '');
      let b; if (/^text\/plain/.test(ct)) b = (await rawBody(req, 4000)).toString('utf8'); else b = await readBody(req);
      const r = quickAdd(uid, b); return send(res, r.status, r.body), true;
    }
    return false;
  }

  const weatherDays = async uid => { const w = await h.weatherFor(stateOf(uid).settings).catch(() => null); return w && w.ok && Array.isArray(w.days) ? w.days : []; };
  return { weatherDays, handle, handleKeyed, tick, notify, rang, stopped, skipAlarm, bed, left, appDown, shiftsChanged, sendHours, points, health, restoreTest, partnerOf, glance, quickAdd, chores, whatsNew, nextAlarm, KINDS, store: () => store };
};
