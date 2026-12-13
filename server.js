#!/usr/bin/env node
// Home it: a home screen for your day. Shifts, to-dos, events and the weather, drawn full screen on
// an old laptop and reachable from your phone. One file, no dependencies, data in plain JSON files.
//
//   node server.js                     start the app (http://localhost:8100)
//   node server.js add-user NAME       add a person (the first one runs it)
//   node server.js set-password NAME   change a password
//   node server.js kiosk-link NAME     a one-time address that signs the bedroom screen in for good
//   node server.js sample NAME         fill an empty account with made-up data to try things
//   node server.js list-users
//   node server.js link-split NAME  show your Split it balance on the screen (link-budget NAME for Budget it; unlink-… undoes it)
//   node server.js mcp-key NAME        a key for an AI assistant (see mcp.js); mcp-revoke NAME signs them all out
//
// Settings: PORT, HOST, DATA_DIR, TZ (your time zone, like America/Toronto), or a home-it.env file.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const zlib = require('zlib');

const VERSION = '2.20.0';
// Optional settings file next to this one: KEY=value per line (see home-it.env.example).
try {
  for (const line of fs.readFileSync(path.join(__dirname, 'home-it.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch (e) { if (e.code !== 'ENOENT') console.error('Couldn’t read home-it.env:', e.message); }

const H = require('./home');
const PORT = +process.env.PORT || 8100;
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const COPY_DIR = (process.env.BACKUP_COPY_DIR || '').trim();
let lastBackup = null;
const KEEP_BACKUPS = 30, SESSION_DAYS = 90, KIOSK_DAYS = 3650;
// Weather comes from Open-Meteo (free, no key, no account). Tests point these somewhere else.
const WEATHER_URL = process.env.WEATHER_URL || 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = process.env.GEOCODE_URL || 'https://geocoding-api.open-meteo.com/v1/search';
fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });

// ---------- storage: plain JSON files, written atomically ----------
// A missing file means a fresh start. A damaged one never does: we fall back to the newest good copy,
// and refuse to start if there is none, so a bad file can't quietly be replaced by an empty one.
function load(file, empty, fallbacks = []) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return empty; throw e; }
  try { return JSON.parse(text); } catch (e) {
    console.error(`${path.basename(file)} is damaged (${e.message}).`);
    for (const fb of fallbacks) {
      try {
        const data = JSON.parse(fs.readFileSync(fb, 'utf8'));
        const keep = file + '.damaged-' + Date.now();
        fs.renameSync(file, keep); fs.copyFileSync(fb, file);
        console.error(`Restored it from ${path.basename(fb)}. The damaged file was kept as ${path.basename(keep)}.`);
        return data;
      } catch {}
    }
    console.error(`No good copy found. Home it won't start, so nothing gets overwritten. Fix or replace ${file}, then start it again.`);
    process.exit(1);
  }
}
// The smaller files: a daily .bak next to each (put back by sidefile.js when one is damaged) and a dated copy of all of
// them in data/backups (side-YYYY-MM-DD.json), 30 kept, like db.json's
const SIDE = require('./sidefile');
const SIDE_FILES = ['lock.json', 'devices.json', 'lights.json', 'routines.json', 'alarms.json', 'spotify.json', 'car.json', 'oauth.json', 'backlight.json', 'voice-print.json', 'push.json'];
const sideBackups = () => { try { return fs.readdirSync(BACKUP_DIR).filter(f => /^side-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse().map(f => path.join(BACKUP_DIR, f)); } catch { return []; } };
function backupSide() {
  const day = H.ymd(new Date()), f = path.join(BACKUP_DIR, `side-${day}.json`), all = {};
  for (const n of SIDE_FILES) { const fp = path.join(DATA_DIR, n); if (!fs.existsSync(fp)) continue; SIDE.refreshBak(fp); try { all[n] = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch {} }
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(all), { mode: 0o600 });
  for (const old of sideBackups().slice(KEEP_BACKUPS)) fs.rmSync(old, { force: true });
}
const backups = () => { try { return fs.readdirSync(BACKUP_DIR).filter(f => /^db-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse().map(f => path.join(BACKUP_DIR, f)); } catch { return []; } };
const save = (file, obj) => {
  const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, JSON.stringify(obj)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
};
// db: { people: { uid: state } } (the state is described in home.js)
let db = load(DB_FILE, { people: {} }, backups());
db.people = db.people || {};
let users = load(USERS_FILE, { users: {}, sessions: {} }, [USERS_FILE + '.bak']);
users.users = users.users || {}; users.sessions = users.sessions || {};
// users.json keeps only the sha256 of each sign-in cookie (accounts.js), so a copy of the file can't sign anyone in.
// A file from before that is changed over once, here, and nobody is signed out.
const { sessionKey, sessionGet, sessionPut, sessionDrop, migrateSessions } = require('./accounts');
const sessionsMoved = migrateSessions(users);
let dbTimer = null, dbDirty = false;
const flushDb = () => { if (dbTimer) { clearTimeout(dbTimer); dbTimer = null; } if (!dbDirty) return; dbDirty = false; save(DB_FILE, db); };
const saveDb = () => { dbDirty = true; if (!dbTimer) dbTimer = setTimeout(flushDb, 400); };
const saveUsers = () => save(USERS_FILE, users);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { flushDb(); process.exit(0); });
process.on('beforeExit', flushDb);
// The last resort: something nobody expected went wrong. Save what is in memory and stop cleanly; systemd starts
// Home it again in a few seconds, instead of it running on in an unknown state.
process.on('uncaughtException', e => { console.error('Home it stopped after an unexpected error:', e && e.stack || e); try { flushDb(); } catch {} process.exit(1); });
// One copy of the data a day, the last 30 kept. The users file gets a single spare.
function backup() {
  try {
    flushDb();
    const f = path.join(BACKUP_DIR, `db-${H.ymd(new Date())}.json`);
    if (fs.existsSync(DB_FILE) && !fs.existsSync(f)) fs.copyFileSync(DB_FILE, f);
    if (fs.existsSync(USERS_FILE)) { JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); fs.copyFileSync(USERS_FILE, USERS_FILE + '.bak'); }
    for (const old of backups().slice(KEEP_BACKUPS)) fs.rmSync(old, { force: true });
    try { backupSide(); } catch (e) { console.error('Backup of the smaller files:', e.message); }
    lastBackup = { day: H.ymd(new Date()), copy: COPY_DIR ? copyBackups() : '' };
  } catch (e) { console.error('Backup:', e.message); }
}
// A second home for the daily data copies (a USB stick, a synced folder), so a dead disk doesn't take both.
// The sign-in file stays on this computer: it holds keys. Returns 'ok' or 'fail'.
function copyBackups() {
  try {
    fs.mkdirSync(COPY_DIR, { recursive: true, mode: 0o700 });
    const mine = [...backups(), ...sideBackups()];
    for (const f of mine) { const to = path.join(COPY_DIR, path.basename(f)); if (!fs.existsSync(to)) fs.copyFileSync(f, to); }
    const keep = new Set(mine.map(f => path.basename(f)));
    for (const f of fs.readdirSync(COPY_DIR)) if (/^(db|side)-\d{4}-\d\d-\d\d\.json$/.test(f) && !keep.has(f)) fs.rmSync(path.join(COPY_DIR, f), { force: true });
    return 'ok';
  } catch (e) { console.error('Backup copy to ' + COPY_DIR + ':', e.message); return 'fail'; }
}

// ---------- each person's home ----------
const today = () => H.ymd(new Date());
const rid = (p = '') => p + crypto.randomBytes(6).toString('hex');
const nameFor = id => users.users[id]?.name || 'Someone';
function stateOf(uid) {
  if (!db.people[uid]) { db.people[uid] = H.blank(); saveDb(); }
  const s = H.fix(db.people[uid]);
  if (H.normalize(s, today())) saveDb();
  return s;
}
const withCal = uid => { const s = stateOf(uid), c = calFor(uid); return c.rows.length ? { ...s, cal: c.rows } : s; };   // calendar rows ride along; they are never saved
// What a screen is sent. The bedroom screen gets less while the at-home rule holds things back (lock.js).
const levelFor = (uid, req) => sessionOf(req)?.kiosk ? lock.level(uid) : 'open';
const viewFor = (uid, req) => {
  const c = calFor(uid), lv = levelFor(uid, req), open = lv === 'open';
  return { me: { name: nameFor(uid), kiosk: !!sessionOf(req)?.kiosk, laptop: isDirect(req), owner: !!users.users[uid]?.owner || ownerUid() === uid }, version: VERSION, today: today(), state: LOCK.strip(H, withCal(uid), lv), cal: open ? c.state : '', cals: open ? c.cals : [], lock: { ...lock.view(uid), level: lv },
    partner: open && extras ? extras.partnerOf(uid) : null };
};
let extras = null;  // extras.js (v2.20.0): notifications, laptop health, the glance, points... made further down
let plans = null;   // plans.js, made further down: the work alarm follows the shifts and settings as they change
function applyOp(uid, op, args) {
  const s = stateOf(uid), msg = H.apply(s, op, args, { today: today(), rid, now: Date.now() });
  saveDb();
  if (plans && /^(shift|settings|plan)\./.test(op)) { try { plans.planWake(uid); } catch {} }
  if (extras && (/^shift\./.test(op) || (op === 'settings.set' && /^(rate|brk|brkAfter|otAfter|holPay)$/.test(String(args && args.key))))) extras.shiftsChanged(uid);   // Budget it hears the new hours (X3)
  return msg;
}

// v2.3.1, once: Sherry picked "Jar" as the wake word (Dec 3), so homes still on the old default "Oye" move to Jar.
// Anyone can switch back in Settings, Voice and look; this never runs again (data/.wake-jar remembers it).
(() => {
  const mark = path.join(DATA_DIR, '.wake-jar');
  if (fs.existsSync(mark)) return;
  for (const uid of Object.keys(db.people || {})) if (stateOf(uid).settings.wake === 'oye') applyOp(uid, 'settings.set', { key: 'wake', value: 'jar' });
  try { fs.writeFileSync(mark, new Date().toISOString() + '\n'); } catch {}
})();
// v2.13.0, once: "Jar" is one syllable, and the laptop kept writing it down as Jeff, John or Jenna and dropping the
// command. Homes on Jar move to "Jarvis" (one word still; "Hey Jarvis" works too, and has its own listener).
// The extra ways to say the wake word that voice training saved go too: they were mishearings of Jar
// ("jum", "jarl"), some of them Home it's own voice. Anyone can pick Jar again in Settings, Voice.
(() => {
  const mark = path.join(DATA_DIR, '.wake-jarvis');
  if (fs.existsSync(mark)) return;
  for (const uid of Object.keys(db.people || {})) {
    const s = stateOf(uid);
    if (!s.settings.wake || s.settings.wake === 'jar') { try { applyOp(uid, 'settings.set', { key: 'wake', value: 'jarvis' }); } catch {} }
    for (const w of ((s.voice && s.voice.words) || []).filter(x => x.role === 'call')) { try { applyOp(uid, 'words.forget', { heard: w.heard }); } catch {} }
  }
  try { fs.writeFileSync(mark, new Date().toISOString() + '\n'); } catch {}
})();

// ---------- passwords and sessions ----------
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
const checkPw = (pw, u) => {
  if (!u.hash || !u.salt) return false;
  const h = Buffer.from(crypto.scryptSync(pw, u.salt, 64).toString('hex')), want = Buffer.from(u.hash);
  return h.length === want.length && crypto.timingSafeEqual(h, want);
};
const findUser = who => {
  const x = String(who || '').trim().toLowerCase(); if (!x) return undefined;
  return Object.entries(users.users).find(([, u]) => u.name.toLowerCase() === x) || Object.entries(users.users).find(([, u]) => u.emailVerified && u.email === x);
};
const unesc = v => { try { return decodeURIComponent(v); } catch { return v; } };   // another app's odd cookie must not break sign-in
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, unesc(v.join('='))]));
function sessionOf(req) {
  const s = req && sessionGet(users, cookies(req).hi);
  return s && s.exp > Date.now() && users.users[s.uid] ? s : null;
}
const secure = req => req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
const setCookie = (req, res, val, maxAge) => res.setHeader('Set-Cookie', `hi=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`);
const newSession = (req, res, uid, days, extra = {}) => {
  const token = crypto.randomBytes(32).toString('hex');
  for (const [k, x] of Object.entries(users.sessions)) if (x.exp < Date.now()) delete users.sessions[k];
  sessionPut(users, token, { uid, exp: Date.now() + days * 864e5, at: Date.now(), ...extra }); saveUsers();
  setCookie(req, res, token, days * 86400);
};
const isLocal = a => /^(127\.|::1$|::ffff:127\.)/.test(a || '');
const clientIp = req => { const a = req.socket.remoteAddress || '', fwd = req.headers['x-forwarded-for']; if (!fwd || !isLocal(a)) return a; return String(fwd).split(',').map(x => x.trim()).filter(Boolean).pop() || a; };
// Wrong sign-in tries, the same way as Split it and Budget it (tries.js): 5 misses from one address and it waits
// 15 minutes; misses aimed at one account slow that account down, one try at a time, but never lock it, so nobody
// can keep you out by typing your name; 10 wrong codes in an hour pause codes for that account.
const TRIES = require('./tries')(), misses = TRIES.misses, recent = TRIES.recent, bump = TRIES.bump;
const noteMiss = (req, uid) => TRIES.noteMiss(clientIp(req), uid);
const tooManyTries = req => TRIES.tooManyTries(clientIp(req));
const slowDown = uid => TRIES.slowDown(uid);
const signedIn = (req, uid) => TRIES.signedIn(clientIp(req), uid);
async function checkLogin(req, name, password) {   // returns the uid, or null (and counts the miss)
  const found = findUser(name || '');
  if (found && !tooManyTries(req)) {
    if (await slowDown(found[0]) === false) return null;   // too many tries already waiting for this account
    if (checkPw(String(password || ''), found[1])) return found[0];
  }
  noteMiss(req, found && found[0]);
  return null;
}
// ---------- where a request comes from ----------
// A page on another site (even one on the same domain, like another *.budgetit.ca address) must not be able to make
// a signed-in browser change things here: the lights, the TV, the car. Writes to /api/, /auth/ and the assistant sign-in
// page must come from Home it's own pages when the browser says where they come from. Assistants (/mcp, /oauth/token,
// /oauth/register) use their own keys and are left alone; so are laptop scripts that say nothing.
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
function fromElsewhere(req, p) {
  if (!WRITE_METHODS.has(req.method) || !(p.startsWith('/api/') || p.startsWith('/auth/') || p === '/oauth/authorize')) return false;
  let from = req.headers.origin;
  if (from === undefined && req.headers.referer) from = req.headers.referer;
  if (from === undefined) return false;
  let host; try { host = new URL(String(from)).host.toLowerCase(); } catch { return true; }   // "null" or junk
  if (!host) return true;
  const ok = [req.headers.host];
  if (isLocal(req.socket.remoteAddress)) ok.push(String(req.headers['x-forwarded-host'] || '').split(',')[0]);   // through the tunnel on this computer
  for (const v of [process.env.PUBLIC_URL, process.env.HOME_IT_URL]) { try { if (v) ok.push(new URL(v).host); } catch {} }
  return !ok.some(x => x && String(x).trim().toLowerCase() === host);
}
// Straight from this computer (the bedroom screen), not passed on by the tunnel or a proxy running on it.
const FORWARD_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'cf-connecting-ip'];
const isDirect = req => isLocal(req.socket.remoteAddress) && !FORWARD_HEADERS.some(k => req.headers[k] !== undefined);
// The bedroom screen stays signed in with no password and no PIN (on purpose: it's one tap). So what could lock you
// out, give someone else a way in, or reach the car is done there only while your phone is on the home Wi-Fi
// (devices.phoneNear): starting or unlocking the car, changing the car's sign-in or whose phone warms the passenger
// seat, changing which phone counts as yours, and anything about how you sign in (password, email, sign-in code,
// Google, invite links). Locking and stopping the car, lights, lists and the rest always work.
async function kioskNeedsPhone(req, p, m, url) {
  if (m === 'GET') return p === '/auth/google' && url.searchParams.get('mode') === 'link';
  if (p.startsWith('/api/account/') || p === '/api/invite') return true;
  if (p === '/api/away/settings') return (await readBody(req)).mac != null;
  if (p === '/api/lock/set' || p === '/api/away/partner') return true;   // the PIN and whose phones count: changed from your phone, or here while it is home
  if (p === '/api/kiosk') return !(await readBody(req)).on;   // turning the bedroom-screen mark off would drop every check on this list
  if (p === '/api/assistant/signout') return true;
  if (m === 'POST' && (p === '/api/apps/link' || p === '/api/keys' || p === '/api/partner' || p === '/api/push/subscribe')) return true;   // keys, linking and sharing are done from your phone, or here while it is home
  if (p.startsWith('/api/alexa/')) return true;   // Alexa: the skill, linking, the voice code and the money switch, the same way
  if (p === '/api/car/lock') return (await readBody(req)).on === false;
  return /^\/api\/car\/(start|link|code-send|code|pick|forget|passenger)$/.test(p);
}
// Sign a person out: their sessions (all, or all but `keep`, the sha256 of the cookie to leave) and the live streams those sessions opened.
// The bedroom screen is signed out too, so a new password really does lock everything; kiosk-link brings it back.
const listeners = new Map();   // res -> uid
const streamToken = new Map(); // res -> the session it was opened with
function endSessions(uid, { keep = null, assistants = false } = {}) {
  let n = 0;
  for (const [t, s] of Object.entries(users.sessions)) if (s.uid === uid && t !== keep) { delete users.sessions[t]; n++; }
  if (users.kiosk) for (const [k, v] of Object.entries(users.kiosk)) if (v.uid === uid) delete users.kiosk[k];
  saveUsers();
  for (const [res, who] of listeners) if (who === uid && streamToken.get(res) !== keep) { try { res.end(); } catch {} listeners.delete(res); streamToken.delete(res); }
  if (assistants) mcp.revoke(uid, { keepKeys: assistants === 'keep-keys' });
  return n;
}
// A bedroom screen that the at-home rule holds back gets the event without its words (a reminder's text, what was said)
const quiet = d => { if (!d || typeof d !== 'object') return d; const { t, say, heard, ...rest } = d; return rest; };
function heldScreen(res, uid) { const k = streamToken.get(res), ses = k && users.sessions && Object.hasOwn(users.sessions, k) ? users.sessions[k] : null; return !!(ses && ses.kiosk) && lock.level(uid) !== 'open'; }
function tell(uid, event, data) { for (const [res, id] of listeners) if (id === uid) res.write('event: ' + event + '\ndata: ' + JSON.stringify(heldScreen(res, uid) ? quiet(data) : data) + '\n\n'); }
function screensOf(uid) { let n = 0; for (const id of listeners.values()) if (id === uid) n++; return n; }
function changed(uid) { for (const [res, id] of listeners) if (id === uid) res.write('event: changed\ndata: {}\n\n'); }

// ---------- sending things ----------
// Split it and Budget it, when they're set (SPLIT_IT_URL, BUDGET_IT_URL): the "Your apps" button (links.js).
// The bedroom screen shows them inside itself (frame-src), with a Back button. On this computer (localhost)
// any port may be framed too, because the money cards' links (link-split, link-budget) can name one.
const links = require('./links')('home');
const FRAME_SRC = [links.frameSrc, 'http://localhost:*', 'http://127.0.0.1:*'].filter(Boolean).join(' ');
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
  ...(links.frameAncestors ? {} : { 'X-Frame-Options': 'SAMEORIGIN' }),
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; frame-src " + FRAME_SRC + "; frame-ancestors 'self'" + (links.frameAncestors ? ' ' + links.frameAncestors : '') + "; base-uri 'self'; form-action 'self' https://accounts.google.com"
};
function out(res, code, headers, body) {
  const req = res.req, h = { ...SECURITY, ...headers };
  // Reached over https (the tunnel): the browser keeps to https for this address from now on, for half a year
  if (req && secure(req)) h['Strict-Transport-Security'] = 'max-age=15552000';
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(body == null ? '' : String(body));
  if (buf.length > 800 && /json|text|javascript|xml|svg|manifest/.test(h['Content-Type'] || '') && /\bgzip\b/.test(req?.headers?.['accept-encoding'] || '')) {
    buf = zlib.gzipSync(buf, { level: 6 }); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding';
  }
  h['Content-Length'] = buf.length;
  res.writeHead(code, h); res.end(req && req.method === 'HEAD' ? undefined : buf);
}
const send = (res, code, body, type = 'application/json') => out(res, code, { 'Content-Type': type, 'Cache-Control': 'no-store' }, typeof body === 'string' ? body : JSON.stringify(body));
// Read once and kept on the request, so a check before a route can look at the body and the route still gets it.
const readBody = (req, limit = 2e5) => req._body || (req._body = new Promise((res, rej) => {
  let n = 0; const chunks = [];
  req.on('data', c => { n += c.length; if (n > limit) { rej(Object.assign(new Error('That’s too big.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { const j = JSON.parse(Buffer.concat(chunks).toString() || '{}'); res(j && typeof j === 'object' && !Array.isArray(j) ? j : {}); } catch (e) { rej(Object.assign(new Error('Bad request'), { status: 400 })); } });
}));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const fileCache = new Map();
function staticFile(name, dir = PUBLIC) {
  const fp = path.join(dir, name);
  if (!fp.startsWith(dir + path.sep) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) return null;
  const mtime = fs.statSync(fp).mtimeMs, hit = fileCache.get(fp);
  if (hit && hit.mtime === mtime) return hit;
  const data = fs.readFileSync(fp), etag = '"' + crypto.createHash('sha1').update(data).digest('base64url').slice(0, 20) + '"';
  const entry = { data, etag, mtime, type: TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream' };
  fileCache.set(fp, entry); return entry;
}
function file(res, name, type, cache, dir) {
  const f = staticFile(name, dir); if (!f) return send(res, 404, { error: 'not found' });
  const h = { 'Content-Type': type || f.type, 'Cache-Control': cache || 'no-cache', ETag: f.etag };
  if (res.req.headers['if-none-match'] === f.etag) { res.writeHead(304, { ...SECURITY, ETag: f.etag, 'Cache-Control': h['Cache-Control'] }); return res.end(); }
  out(res, 200, h, f.data);
}
const PUBLIC_FILES = new Set(['/manifest.webmanifest', '/sw.js', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/logo-on-dark.svg', '/logo-on-light.svg']);

const mcp = require('./mcp')({ DATA_DIR, users: () => users, findUser, checkLogin, tooManyTries, noteMiss, slowDown, signedIn, codeMiss: TRIES.codeMiss, codesBlocked: TRIES.codesBlocked, secure, clientIp, H, stateOf: uid => withCal(uid), today, version: VERSION,
  applyOp: (uid, op, args) => { const msg = applyOp(uid, op, args); changed(uid); return msg; },   // the screen updates as the assistant works
  weather: uid => weatherFor(stateOf(uid).settings), money: uid => moneyFor(uid),
  lights: new Proxy({}, { get: (_, k) => lights[k] }), devices: new Proxy({}, { get: (_, k) => devices[k] }), voice: (uid, t) => runVoice(uid, t),
  needsCode: uid => accounts.needsCode(uid), checkCode: (uid, code) => accounts.checkCode(uid, code),
  dayNow: uid => dayNow(uid), alerts: uid => alertsFor(uid), nightCheck: uid => plans.nightCheck(uid), carReading: (uid, fresh) => car.reading(uid, fresh), lock: new Proxy({}, { get: (_, k) => lock[k] }),
  moreTools: () => require('./tools-more')({ H, stateOf: uid => withCal(uid), today, money: uid => moneyFor(uid), extras: new Proxy({}, { get: (_, k) => extras[k] }) })() });
const accounts = require('./accounts')({ appName: 'Home it', envFile: 'home-it.env', cookieName: 'hi', tagline: '',
  users: () => users, saveUsers, endSessions, docs: () => ({}), saveDb: () => {}, broadcast: () => {}, hashPw, findUser, setCookie, cookies, clientIp, misses,
  noteMiss, tooManyTries, slowDown, signedIn, codeMiss: TRIES.codeMiss, codesBlocked: TRIES.codesBlocked, nameFor, readBody, send, file, secure, SESSION_DAYS });

// ---------- the keys Home it keeps: locked with this computer's key (vault.js) ----------
const vault = require('./vault')(DATA_DIR);
// The key for a linked app, as it's sent to that app. Kept locked in users.json; one from before that is plain.
const linkKey = link => { if (!vault.isSealed(link.key)) return String(link.key || ''); try { return vault.open(link.key); } catch { return ''; } };
// Lock the plain ones (once, when the app starts). True when something changed.
function sealLinkKeys() {
  let n = 0;
  for (const u of Object.values(users.users)) for (const l of Object.values(u.apps || {})) if (l && l.key && !vault.isSealed(l.key)) { l.key = vault.seal(l.key); n++; }
  return n > 0;
}

// ---------- money cards: Home it asks Split it and Budget it the way an assistant would (their /mcp address, with a key) ----------
// Linked per person with `node server.js link-split NAME` / `link-budget NAME`. Asked at most every 5 minutes; the last answer is kept if an app is down.
// tool: the headline. more: a second question whose answer fills the card's page, shown line by line.
const APPS = { split: { name: 'Split it', tool: 'get_balances', more: ['recent_expenses', { limit: 6 }, 'Lately'] },
  budget: { name: 'Budget it', tool: 'safe_to_spend', more: ['budget_status', {}, 'Budgets this month'] } };
const moneyCache = new Map();   // uid:kind -> { at, card }
async function askApp(link, tool, args = {}) {
  const r = await fetch(link.url.replace(/\/+$/, '') + '/mcp', { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + linkKey(link) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
  if (!r.ok) throw new Error('answered ' + r.status);
  const j = await r.json(), out = j.result;
  if (!out || out.isError) throw new Error(out?.content?.[0]?.text || j.error?.message || 'no answer');
  return { text: String(out.content?.[0]?.text || ''), data: out.structuredContent && typeof out.structuredContent === 'object' ? out.structuredContent : null };
}
async function moneyFor(uid) {
  const links = users.users[uid]?.apps || {}, res = {};
  if (stateOf(uid).settings.company === today()) return { hidden: true };
  await Promise.all(Object.keys(APPS).map(async kind => {
    const link = links[kind]; if (!link) return;
    const key = uid + ':' + kind, hit = moneyCache.get(key);
    // What is waiting is worded for the day it is read ("due today", "paid you today"): a card kept from before
    // midnight, or kept while the app is down, said "due today" for a chore that was due yesterday.
    const fresh = c => c.needsFrom ? { ...c, needs: H.appNeeds(kind, c.needsFrom.text, c.needsFrom.data, today()) } : c;
    const out = c => { const { needsFrom, ...shown } = fresh(c); return shown; };
    if (hit && Date.now() - hit.at < 5 * 60e3) return void (res[kind] = out(hit.card));
    try {
      const ans = await askApp(link, APPS[kind].tool);
      const card = { ok: true, at: Date.now(), ...H.moneyCard(kind, ans.text, ans.data) }, [tool, args, title] = APPS[kind].more;
      // Budget it's bills and subscriptions, for the Inbox page and the "Rent due Friday" line on Home
      // (Its last list stays when only this question fails: the bills used to vanish from "what's due" for 5 minutes.)
      if (kind === 'budget') try { const b = await askApp(link, 'list_bills'); card.bills = H.parseBills(b.text, b.data); } catch { if (hit && hit.card.bills) card.bills = hit.card.bills; }
      try { card.more = { title, lines: (await askApp(link, tool, args)).text.split('\n').map(l => l.replace(/^[-•]\s*/, '').trim()).filter(Boolean).slice(0, 8).map(l => l.slice(0, 140)) }; } catch {}
      // What's waiting on you in that app (a payment to confirm, a bill amount, your chore, new charges), for the Inbox.
      // An older app without that question just leaves the list empty.
      // (When only this question fails, what it said last time stays: it isn't "nothing is waiting".)
      try { const n = await askApp(link, 'what_needs_me'); card.needsFrom = { text: n.text, data: n.data }; } catch { if (hit && hit.card.needsFrom) card.needsFrom = hit.card.needsFrom; else card.needs = []; }
      moneyCache.set(key, { at: Date.now(), card }); res[kind] = out(card);
    } catch (e) { res[kind] = hit ? { ...out(hit.card), stale: true } : { ok: false }; }
  }));
  return res;
}

// ---------- your other apps, watched: a heads-up in the Inbox when one stops answering or stops taking the key ----------
// Every 5 minutes Home it asks each linked app its usual question. An app that turns the key down (after a password
// reset, or a key that was removed) gets a heads-up at once, since it won't come back by itself; one that doesn't
// answer gets one after 15 minutes. The heads-up goes away by itself once the app answers again.
const appHealth = new Map();   // uid:kind -> { since, state }
const DOWN_MS = +process.env.APP_DOWN_MS || 15 * 60e3;
function headsUp(uid, kind, state, since) {
  const name = APPS[kind].name, key = 'app:' + kind;
  if (state === 'ok') {
    const x = (stateOf(uid).inbox || []).find(y => y.key === key);
    if (x) { applyOp(uid, 'inbox.del', { id: x.id }); changed(uid); }
    return;
  }
  const at = new Date(since).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const card = state === 'key'
    ? { t: name + ' stopped accepting Home it’s key', kind: 'todo', p: 'med', note: `This happens after a password reset in ${name}, or when the key is removed there. Your money cards and voice use it. To link again, run ./apps link YOURNAME on the laptop (or node server.js link-${kind} YOURNAME in the Home it folder).` }
    : { t: name + ' isn’t answering', kind: 'info', note: `Home it hasn’t reached it since ${at}. The laptop may be busy, or the app stopped. ./apps status on the laptop shows it, and ./apps start starts it again.` };
  try { applyOp(uid, 'inbox.add', Object.assign(card, { from: 'Home it', key, reopen: true })); changed(uid); } catch (e) { console.error('App heads-up:', e.message); }
  if (extras) extras.appDown(uid, name, state);   // and the phone, when notifications are on
}
async function watchApps() {
  for (const [uid, u] of Object.entries(users.users)) for (const kind of Object.keys(APPS)) {
    const link = u.apps && u.apps[kind], id = uid + ':' + kind, was = appHealth.get(id);
    if (!link) { if (was) { appHealth.delete(id); headsUp(uid, kind, 'ok'); } continue; }
    let state = 'ok';
    try { await askApp(link, APPS[kind].tool); } catch (e) { state = /^answered 40[13]$/.test(e.message) ? 'key' : 'down'; }
    const since = was && was.state === state ? was.since : Date.now(), told = was && was.state === state && was.told;
    const now = { state, since, told };
    if (state === 'ok') { if (!was || was.state !== 'ok') headsUp(uid, kind, 'ok'); }
    else if (!told && (state === 'key' || Date.now() - since >= DOWN_MS)) { headsUp(uid, kind, state, since); now.told = true; }
    appHealth.set(id, now);
  }
}

// ---------- your other apps: where they are, and opening one already signed in ----------
// An app shows up when its address is set (SPLIT_IT_URL, BUDGET_IT_URL in home-it.env), typed in Settings, or linked
// for the money cards. Opening one asks it for a one-time sign-in address with the linked key (links.js); a key that
// can't do that (an ordinary assistant key) just opens the app's own sign-in page.
function appsFor(uid) {
  const set = stateOf(uid).settings, linked = users.users[uid]?.apps || {}, view = links.view();
  const list = view.apps.length ? view.apps : [{ id: 'home', name: 'Home it', what: 'Your day', url: '', here: true }];
  for (const f of links.FAMILY) {
    if (f.id === 'home' || list.some(a => a.id === f.id)) continue;
    const url = links.origin(set[f.id + 'Url']) || links.origin(linked[f.id]?.url);
    if (url) list.push({ id: f.id, name: f.name, what: f.what, url, here: false });
  }
  for (const a of list) if (!a.here && links.origin(set[a.id + 'Url'])) a.url = links.origin(set[a.id + 'Url']);   // what you typed in Settings wins
  return { here: 'home', apps: list.length > 1 ? list : [] };
}
async function openApp(uid, a, req, { signedOut = false } = {}) {
  const link = users.users[uid]?.apps?.[a.id], local = link && links.origin(link.url);
  // On the bedroom screen (this computer), open the copy on this computer, where the screen's frame can sign in
  const base = local && links.isLoopback(req.headers.host) && links.isLoopback(new URL(local).host) ? local : a.url;
  if (!link || signedOut) return base;
  // The one-time sign-in address only goes to the app that made it: the linked address, or the one set in
  // home-it.env. An address typed in Settings that is neither opens the app's own sign-in page instead.
  if (![local, links.byId(a.id)?.url].filter(Boolean).includes(links.origin(base))) return base;
  try {
    const r = await fetch(local + '/api/handoff', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + linkKey(link) }, body: '{}' });
    const j = r.ok ? await r.json() : null;
    if (j && /^\/handoff\?t=[\w-]+$/.test(j.path || '')) return base + j.path;
  } catch {}
  return base;
}

// ---------- the car (car.js): Bluelink sign-in stays in data/car.json ----------
const car = require('./car')({ DATA_DIR, vault, readBody, send, changed, weatherFor: set => weatherFor(set), settingsOf: uid => stateOf(uid).settings, macNear: mac => devices.macNear(mac) });

// ---------- lights, TV, PS5 and Away mode (lights.js, devices.js) ----------
const lights = require('./lights')({ DATA_DIR, readBody, send, changed, tvApps: () => Object.keys(devices.APPS), extras: (uid, also) => sceneExtras(uid, also) });
// What a scene does besides the lights: the TV and the music. Each is tried by itself; one that fails just says so.
async function sceneExtras(uid, also) {
  const did = [], tv = also.tv || '', mu = also.music || '';
  if (tv && devices.has(uid)) { try { did.push(tv.startsWith('app:') ? await devices.tvDo(uid, 'app', tv.slice(4)) : await devices.tvDo(uid, tv)); } catch (e) { did.push('TV: ' + e.message); } }
  if (mu && spotify.linked(uid)) {
    try { did.push(mu === 'pause' ? await spotify.act(uid, { act: 'pause' }) : mu === 'play:' ? await spotify.act(uid, { act: 'resume' }) : await spotify.act(uid, Object.assign({ act: 'play' }, CMD.parse('play ' + mu.slice(5), {}).kind === 'music' ? CMD.parse('play ' + mu.slice(5), {}) : { q: mu.slice(5), type: '' }))); }
    catch (e) { did.push('Music: ' + e.message); }
  }
  return did.filter(Boolean);
}
async function isDark(uid) {
  const s = stateOf(uid), w = await weatherFor(s.settings).catch(() => null), m = t => t ? H.mins(t) : null;
  return H.dayView(s, new Date(), w && w.ok ? { rise: m(w.sunrise), set: m(w.sunset) } : null).dark;
}
const devices = require('./devices')({ DATA_DIR, readBody, send, changed, lights, isDark,
  passengerOf: uid => { const p = car.passengerOf(uid); return p && p.mac ? p : null; },
  onAway: (uid, k) => { routines.fire(uid, k).catch(() => {}); if (k === 'leave' && extras) extras.left(uid); }, onWho: uid => changed(uid) });
lights.skipWhen(uid => devices.awayState(uid) === 'away');   // light schedules don't switch lights on in an empty house
// The at-home rule (lock.js): open when your phone is home, a PIN when it isn't, a little lighter when your partner is home
const LOCK = require('./lock');
const lock = LOCK({ DATA_DIR, who: uid => devices.who(uid), changed: uid => changed(uid),
  // every lockout after five wrong PINs leaves a note, so slow guessing doesn't go unseen
  lockedOut: (uid, mins) => { try { applyOp(uid, 'inbox.add', { t: `Five wrong PINs in a row. The PIN waits ${mins >= 120 ? Math.round(mins / 60) + ' hours' : mins + ' minutes'} now. If that wasn’t you, change the PIN in Settings.`, kind: 'info', from: 'Home it', key: 'pin-lockout:' + Date.now() }); changed(uid); } catch (e) { console.error('PIN note:', e.message); } } });
// Sleep sounds through the laptop's speakers (sounds.js) and battery care (battery.js)
const sounds = require('./sounds')({ changed: () => { const uid = ownerUid(); if (uid) changed(uid); } });
const battery = require('./battery')();
const backlight = require('./backlight')({ DATA_DIR });   // the laptop screen's own brightness
// ---------- music (spotify.js) and alarms, reminders, voice timers (alarms.js) ----------
const spotify = require('./spotify')({ DATA_DIR, readBody, send, changed, openTvApp: () => { const uid = ownerUid(); return uid && devices.has(uid) ? devices.tvDo(uid, 'app', 'spotify') : Promise.reject(new Error('no TV')); } });
// Say something out loud through the laptop's speakers (when no screen is open to do it). Piper (home-it-piper, the
// offline voice from Home Assistant's Assist) when it's running, else the plain system voice. Quietly skipped without either.
const { spawn } = require('child_process');
const WY = require('./wyoming');
const PIPER_PORT = +process.env.PIPER_PORT || 10200;
let speaking = Promise.resolve(), piperSeen = { at: 0, up: false };
// Is Piper running? Checked at most every 30 seconds.
// Tests (HOME_IT_QUIET, or anything run by node --test) never speak through the real speakers, even on the laptop.
const QUIET = process.env.HOME_IT_QUIET === '1' || !!process.env.NODE_TEST_CONTEXT;
function piperUp() {
  if (QUIET) return Promise.resolve(false);
  if (Date.now() - piperSeen.at < 30e3) return Promise.resolve(piperSeen.up);
  return new Promise(r => { const s = require('net').connect({ host: '127.0.0.1', port: PIPER_PORT }); const done = up => { s.destroy(); piperSeen = { at: Date.now(), up }; r(up); };
    s.setTimeout(800, () => done(false)); s.on('connect', () => done(true)); s.on('error', () => done(false)); });
}
let talking = 0, talkedAt = 0;   // Home it is speaking right now (or just was): the listener must not take that for you
const isTalking = () => talking > 0 || Date.now() - talkedAt < 700;
function sayAloud(text, { chime = false } = {}) {
  if (QUIET || !text) return;
  talking++;
  const run = (cmd, args, input) => new Promise(r => { try { const c = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'ignore'] }); c.on('error', () => r(false)); c.on('exit', code => r(code === 0)); if (input) { c.stdin.on('error', () => {}); c.stdin.end(input); } } catch { r(false); } });
  return speaking = speaking.then(async () => {
    if (chime) await run('paplay', ['/usr/share/sounds/freedesktop/stereo/alarm-clock-elapsed.oga']);
    const a = await WY.synthesize(text, { port: PIPER_PORT, timeoutMs: 15000 }).catch(() => null);
    if (a && a.pcm.length && await run('aplay', ['-q', '-t', 'raw', '-f', a.width === 4 ? 'S32_LE' : 'S16_LE', '-r', String(a.rate), '-c', String(a.channels)], a.pcm)) return;
    for (const [cmd, args] of [['spd-say', ['-w', text]], ['espeak-ng', [text]], ['espeak', [text]]]) if (await run(cmd, args)) return;
  }).catch(() => {}).finally(() => { talking = Math.max(0, talking - 1); talkedAt = Date.now(); });
}
// Another alarm or reminder that is the same as this one: same minute, same days, same words.
function twinOf(uid, a) {
  return alarms.list(uid, a.kind).find(x => x.id !== a.id && Math.abs(x.at - a.at) < 60e3 && String(x.days || '') === String(a.days || '') && CMD.norm(x.t || '') === CMD.norm(a.t || ''));
}
// How long, in words: 90 -> "1 minute 30 seconds", 7200 -> "2 hours".
function howLong(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = Math.round(sec % 60), n = (v, w) => v + ' ' + w + (v === 1 ? '' : 's');
  return [h && n(h, 'hour'), m && n(m, 'minute'), x && n(x, 'second')].filter(Boolean).join(' ') || '0 minutes';
}
function ringWords(d) {
  if (d.kind === 'alarm') return d.t || 'It’s ' + sayTime(H.hhmm(new Date().getHours() * 60 + new Date().getMinutes())) + '. Time to get up';
  if (d.kind === 'remind') return 'Reminder: ' + d.t;
  return (d.t ? 'Your ' + d.t + ' timer' : 'Your timer') + ' is done';
}
const alarms = require('./alarms')({ DATA_DIR, changed: uid => changed(uid), tickMs: +process.env.ALARM_TICK_MS || 5000, ring(uid, d) {
  if (!d.stop) d.say = ringWords(d);
  tell(uid, 'ring', d);
  if (!d.stop && !screensOf(uid)) sayAloud(d.say, { chime: true });
  if (d.first && d.music && spotify.linked(uid)) spotify.act(uid, { act: 'resume' }).catch(() => {});
  if (d.first && d.kind === 'alarm') routines.fire(uid, 'alarm').catch(() => {});
  if (extras) extras.rang(uid, d);
}, stopped: (uid, a) => { if (extras) extras.stopped(uid, a); return plans && plans.stopped(uid, a); }, removed: (uid, a) => plans && plans.removed(uid, a),
  skip: (uid, a) => !!(extras && extras.skipAlarm(uid, a)), skipped: (uid, a) => console.log(`Away for days: the ${new Date(a.at).toTimeString().slice(0, 5)} ${a.kind} didn’t ring in the empty house`) });
// Something Home it says by itself (a heads-up, the morning summary): spoken like a voice answer and shown on open screens.
async function announce(uid, text, o = {}) {
  if (!text) return;
  const screens = screensOf(uid), piper = await piperUp();
  let spoken = false;
  if (piper || !screens) { sayAloud(text, { chime: !!o.chime }); spoken = true; }
  const w = heardWait.get(uid) || {}; w.lastSaid = text; heardWait.set(uid, w);   // the listener must not take Home it's own voice for a command
  tell(uid, 'voice', { heard: '', say: text, do: {}, spoken, note: true });
}
// Weather warnings (alerts.js) for the place the weather is set to
const alerts = require('./alerts')();
const alertsFor = async uid => { const set = stateOf(uid).settings; return set.alerts === 'off' ? { ok: true, list: [], off: true } : alerts.forPlace(set); };
// The day as the screen shows it, with the weather in it (so "leave by" knows about snow)
// (with the linked calendar's rows, as on the screen: "what's on today" and the assistant's get_today said "No events
// today" while Today showed dinner from the shared calendar)
async function dayNow(uid) {
  const s = withCal(uid), w = await weatherFor(s.settings).catch(() => null), m = t => t ? H.mins(t) : null;
  return H.dayView(s, new Date(), w && w.ok ? { rise: m(w.sunrise), set: m(w.sunset), wx: w } : null);
}
const whenWords = ms => { const d = new Date(ms), t = sayTime(H.hhmm(d.getHours() * 60 + d.getMinutes())), day = H.ymd(d), td = today();
  return t + (day === td ? '' : day === H.addDays(td, 1) ? ' tomorrow' : ' on ' + dayName(d)); };
const inWords = ms => { const sec = Math.round((ms - Date.now()) / 5000) * 5; if (sec < 300 && sec % 60) return howLong(sec);   // "in 90 seconds" is said as that, not as 2 minutes
  const m = Math.round((ms - Date.now()) / 60e3), mins = n => n + ' minute' + (n === 1 ? '' : 's'); return m < 60 ? mins(m) : Math.floor(m / 60) + ' hour' + (m >= 120 ? 's' : '') + (m % 60 ? ' and ' + mins(m % 60) : ''); };
const JOKES = ['Why did the scarecrow win an award? He was outstanding in his field.', 'I told my wifi we needed to talk. Now it won’t connect with me.', 'Why don’t eggs tell jokes? They’d crack each other up.',
  'What do you call a fake noodle? An impasta.', 'Why did the bicycle fall over? It was two tired.', 'I’m reading a book about anti-gravity. It’s impossible to put down.', 'What do you call cheese that isn’t yours? Nacho cheese.',
  'Why can’t a nose be twelve inches long? Then it would be a foot.', 'How does a penguin build its house? Igloos it together.', 'Why did the coffee file a police report? It got mugged.'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const daysWords = d => d.length === 7 ? 'every day' : d.join() === '1,2,3,4,5' ? 'every weekday' : d.join() === '0,6' ? 'every weekend' : 'every ' + d.map(x => H.DAYS_LONG[x === 0 ? 6 : x - 1] || '').join(' and ');
const dayName = d => (typeof d === 'string' ? new Date(d + 'T12:00') : d).toLocaleDateString('en-CA', { weekday: 'long' });

// The evening sets up the morning (plans.js): the work alarm, its wake-up light, the night check, spoken heads-ups
// Nothing of yours is said into a house where nobody's phone is; with your partner home (or the screen held back) money is left out.
plans = require('./plans')({ H, stateOf, applyOp, alarms, lights, devices, car, weatherFor: set => weatherFor(set), alertsFor, announce, changed, isDark,
  quiet: uid => lock.level(uid) === 'locked',
  morning: async uid => {
    const lv = lock.level(uid); if (lv === 'locked') return '';
    return (await runVoice(uid, '', '', { noMoney: lv !== 'open' || !!devices.who(uid).partner, parsed: { kind: 'ask', what: 'morning', heard: '' } })).say;
  } });
// Simple routines (routines.js): a scene, the lights off, music, a spoken line or an Inbox note. Never the car.
const routines = require('./routines')({ DATA_DIR, readBody, send, changed, isHome: uid => devices.awayState(uid) !== 'away',
  async run(uid, a, r) {
    if (a.k === 'scene') return lights.runScene(uid, a.id);
    if (a.k === 'lights') return lights.has(uid) ? lights.apply(uid, 'all', { on: false }) : '';
    if (a.k === 'music') { if (!spotify.linked(uid)) return 'Spotify isn’t connected'; const c = a.q ? CMD.parse('play ' + a.q, {}) : null; return spotify.act(uid, c && c.kind === 'music' ? c : { act: 'resume' }); }
    if (a.k === 'say') { await announce(uid, a.t); return 'Said'; }
    if (a.k === 'inbox') { applyOp(uid, 'inbox.add', { t: a.t, kind: 'info', from: r.name, key: 'routine:' + r.id + ':' + today() }); changed(uid); return 'Added to your inbox'; }
    return '';
  } });
// v2.20.0 (extras.js): phone notifications, laptop health and the backup check, the iPhone glance and share sheet,
// shifts to Budget it, bedtime, Away for days, photos, your partner's week, points from all four apps, chores and What's new
extras = require('./extras')({ DATA_DIR, H, stateOf, applyOp, changed, today, send, users: () => users, saveUsers, version: VERSION, nameFor,
  appHealth, lastBackup: () => lastBackup, copyDir: COPY_DIR, money: uid => moneyFor(uid), askApp: (l, t, a) => askApp(l, t, a), linkOf: (u, k) => linkOf(u, k),
  devices, lights, alarms, car, lock, announce: (uid, t) => announce(uid, t), alertsFor: uid => alertsFor(uid), weatherFor: set => weatherFor(set),
  awaySince: uid => devices.awaySince(uid), quiet: () => QUIET && !process.env.PUSH_ALLOW, log: t => console.log(t) });
async function routineTick(uid) {
  const s = stateOf(uid), w = await weatherFor(s.settings).catch(() => null), t = today(), shifts = [];
  for (const d of [t, H.addDays(t, 1)]) for (const x of H.shiftsOn(s, d)) { const [y, mo, da] = d.split('-').map(Number); shifts.push(new Date(y, mo - 1, da, +x.start.slice(0, 2), +x.start.slice(3, 5)).getTime()); }
  return routines.tick(uid, { sunset: w && w.ok && w.sunset ? H.mins(w.sunset) : null, shifts });
}
let lastLevel = new Map();
function planTick() {
  for (const uid of Object.keys(users.users)) {
    plans.tick(uid).catch(e => console.error('plans:', e.message));
    if (extras) extras.tick(uid).catch(e => console.error('extras:', e.message));
    if (routines.list(uid).length) routineTick(uid).catch(e => console.error('routines:', e.message));
    const lv = lock.level(uid); if (lastLevel.get(uid) !== lv) { if (lastLevel.has(uid)) changed(uid); lastLevel.set(uid, lv); }   // the PIN window ran out, or someone came or went
  }
}

// Goodnight: lights off and the TV off (the screen itself goes dark on its own)
async function goodnight(uid) {
  const did = [];
  if (extras) extras.bed(uid, 'goodnight');   // the sleep log: in bed now
  if (lights.has(uid)) { try { await lights.apply(uid, 'all', { on: false }); did.push('lights off'); } catch {} }
  if (devices.has(uid)) { try { await devices.tvDo(uid, 'off'); did.push('TV off'); } catch {} }
  return did.length ? 'Goodnight: ' + did.join(', ') : 'Goodnight';
}

// ---------- voice commands (commands.js reads the words; this does them) ----------
const CMD = require('./commands');
const MW = require('./mywords');
// Alexa (alexa.js): a private skill sends what was said to POST /alexa; Home it answers like its own voice
const alexa = require('./alexa')({ DATA_DIR,
  run: (uid, words) => runVoice(uid, words, '', { alexa: true }),
  // Split it, Budget it and Drive it questions, with the keys ./apps link made
  appAsk: async (uid, app, tool, args) => {
    const link = linkOf(uid, app); if (!link) throw new Error((app === 'drive' ? 'Drive it' : APPS[app].name) + ' isn’t linked to Home it yet. Run ./apps link on the laptop.');
    if (app !== 'drive' && stateOf(uid).settings.company === today()) throw new Error('Money is hidden in company mode.');
    return askApp(link, tool, args);
  },
  // Home it asked back ("Say yes or no", "split or cash?", "which group?"): the same steps as the laptop's own voice
  followUp: async (uid, f, said) => {
    const yes = /^(yes|yeah|yep|sure|ok|okay|do it|go ahead|please)\b/.test(said);
    if (f.k === 'app-do') return { say: yes ? await appDo(uid, f.act) : 'Sorry, yes or no?', follow: yes ? null : f };
    if (f.k === 'spend-where') {
      const app = /\b(split|shared|share|house|housemates?|group)\b/.test(said) ? 'split' : /\b(cash|budget|mine|just me|me)\b/.test(said) ? 'budget' : null;
      return app ? spendAsk(uid, Object.assign({}, f.c, { app })) : { say: 'Sorry, split or cash?', follow: f };
    }
    if (f.k === 'spend-group') {
      const n = CMD.norm, w = n(said), g = (f.groups || []).find(x => n(x) === w || w.includes(n(x)) || n(x).startsWith(w));
      return g ? spendAsk(uid, Object.assign({}, f.c, { app: 'split', group: g })) : { say: 'Sorry, which group? ' + (f.groups || []).slice(0, 4).join(', or ') + '?', follow: f };
    }
    return { say: 'Okay.' };
  },
  parse: words => CMD.parse(words, voiceCtx(ownerUid())),
  balances: async uid => {
    const link = linkOf(uid, 'budget'); if (!link) throw new Error('Budget it isn’t linked to Home it yet.');
    if (stateOf(uid).settings.company === today()) throw new Error('Money is hidden in company mode.');
    return (await askApp(link, 'get_balances')).text;
  },
  carStart: uid => car.start(uid, { from: 'alexa' }), carLock: uid => car.lock(uid, true, 'alexa'), carStop: uid => car.stop(uid),
  phoneHome: uid => devices.phoneNear(uid) });
// Alexa devices (alexa-home.js): lights, scenes, TV, PS5 and the car in the Alexa app, through your own small Lambda
const alexaHome = require('./alexa-home')({ userOf: t => mcp.alexaUser(t), keyOk: k => alexa.keyOk(k), lights, devices, car,
  carMode: uid => alexa.carMode(uid), phoneHome: uid => devices.phoneNear(uid) });
const SKY_WORDS = [[0, 'clear'], [3, 'cloudy'], [48, 'foggy'], [57, 'drizzly'], [67, 'rainy'], [77, 'snowy'], [82, 'showery'], [86, 'snow showers'], [99, 'stormy']];
const skyWords = c => (SKY_WORDS.find(([n]) => c <= n) || [0, ''])[1];
const sayTime = t => { const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); };
function voiceCtx(uid) {
  const s = stateOf(uid), w = lights.words(uid);
  if (spotify.linked(uid)) spotify.names(uid).catch(() => {});   // refreshes the names in the background every few hours
  return { rooms: w.rooms, lights: w.lights, lists: H.listKeys(s).map(k => ({ key: k, name: H.listName(s, k) })), scenes: lights.SCENES, music: spotify.words(uid), saved: lights.savedNames(uid),
    mine: s.voice.words, skip: s.voice.skip };
}
// Your own ways of saying the wake word ("jaw"), learned from your voice
const callsOf = uid => stateOf(uid).voice.words.filter(x => x.role === 'call').map(x => x.heard);
// Returns { say, do }: say is the sentence for the screen and the voice; do is for the screen (timer, page, car, goodnight).
// o.laptop: the words came from the Home it laptop's own microphone (its listener or its screen), not from an assistant.
const lastTopic = new Map();   // uid -> { c, at }: what "turn it off" means for a few minutes
// ---------- money and chores by voice: Split it and Budget it do the work, Home it asks first ----------
// "Split 40 for groceries", "I spent 12 cash on lunch", "I did the dishes". Each one is read back with "Say yes or no"
// (the follow-up 'app-do'), and only a yes sends it, with the linked key, the way an assistant would.
const sayDollars = n => { const d = Math.floor(n + 1e-9), c = Math.round((n - d) * 100); return d ? d.toLocaleString('en-CA') + ' dollar' + (d === 1 ? '' : 's') + (c ? ' ' + c : '') : c + ' cents'; };
const capFirst = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
const linkOf = (uid, kind) => users.users[uid]?.apps?.[kind] || null;
// Split it's groups, by name (Split it 2.2 and later send them as data; older ones as "Name: you, Mo" lines)
async function splitGroups(link) {
  const r = await askApp(link, 'list_groups');
  if (r.data && Array.isArray(r.data.groups)) return r.data.groups.map(g => String(g && g.name || '').trim()).filter(Boolean);
  return r.text.split('\n').map(l => { const m = /^\s*"((?:[^"\\]|\\.)*)"\s*:/.exec(l); return (m ? m[1] : l.split(':')[0]).trim(); }).filter(g => g && !/not in any groups/i.test(g));
}
async function spendAsk(uid, c) {
  const link = linkOf(uid, c.app); if (!link) return { say: APPS[c.app].name + ' isn’t linked to Home it yet.' };
  const what = capFirst(c.what).slice(0, 60);
  if (c.app === 'budget') return { say: `Add ${sayDollars(c.amount)} cash for ${c.what} to Budget it? Say yes or no.`,
    follow: { k: 'app-do', act: { app: 'budget', tool: 'add_cash_purchase', args: { amount: c.amount, what }, done: `Added ${sayDollars(c.amount)} for ${c.what} to Budget it` } } };
  let groups; try { groups = await splitGroups(link); } catch { return { say: 'I can’t reach Split it right now.' }; }
  if (!groups.length) return { say: 'You’re not in any Split it groups yet.' };
  const n = CMD.norm, want = c.group ? n(c.group) : '';
  const g = want ? groups.find(x => n(x) === want) || groups.find(x => n(x).startsWith(want) || want.startsWith(n(x))) : groups.length === 1 ? groups[0] : null;
  if (!g) return { say: (want ? 'I don’t see that group. ' : '') + 'Which group: ' + groups.slice(0, 4).join(', or ') + '?', follow: { k: 'spend-group', c, groups: groups.slice(0, 20) } };
  return { say: `Add ${sayDollars(c.amount)} for ${c.what} to Split it, shared in ${g}? Say yes or no.`,
    follow: { k: 'app-do', act: { app: 'split', tool: 'add_expense', args: { title: what, amount: c.amount, group: g }, done: `Added ${sayDollars(c.amount)} for ${c.what} to ${g} in Split it` } } };
}
// A yes to the question: sent to the app, and the money card asks again next time
async function appDo(uid, act) {
  const link = linkOf(uid, act.app); if (!link) return APPS[act.app].name + ' isn’t linked to Home it yet.';
  try {
    const r = await askApp(link, act.tool, act.args);
    moneyCache.delete(uid + ':' + act.app); changed(uid);
    if (/^Already added/i.test(r.text)) return 'That was already added a moment ago, so I didn’t add it again';
    const next = act.tool === 'chore_done' && /([^.:"]+)’s turn next/.exec(r.text);
    return act.done + (next ? '. ' + next[1].trim() + '’s turn next' : '');
  } catch (e) { return APPS[act.app].name + ' didn’t take it: ' + String(e.message || '').replace(/["“”]/g, '').slice(0, 140); }
}
// "I did the dishes": your Split it chore by that name, else a to-do of yours with that name
async function choreSay(uid, t) {
  const link = linkOf(uid, 'split'), q = CMD.norm(t), stem = w => w.replace(/(ing|es|s)$/, '');
  const words = q.split(' ').filter(w => !['the', 'my', 'a', 'an', 'out', 'up'].includes(w)).map(stem);
  const like = name => { const n = CMD.norm(name); if (n === q || n.includes(q) || (n.length > 2 && q.includes(n))) return true; const nw = n.split(' ').map(stem); return words.length > 0 && words.every(w => nw.includes(w)); };
  let chores = [];
  if (link) try { const r = await askApp(link, 'list_chores'); chores = r.data && Array.isArray(r.data.chores) ? r.data.chores.filter(x => x && x.title) : []; } catch { return { say: 'I can’t reach Split it right now.' }; }
  const hits = chores.filter(x => like(x.title));
  if (hits.length === 1) {
    const x = hits[0], title = String(x.title).slice(0, 60);
    return { say: `Mark ${title} done in Split it?${x.yourTurn || !x.who ? '' : ' It’s ' + String(x.who).slice(0, 30) + '’s turn.'} Say yes or no.`,
      follow: { k: 'app-do', act: { app: 'split', tool: 'chore_done', args: { chore: title, ...(x.group ? { group: String(x.group).slice(0, 60) } : {}) }, done: `Marked ${title} done` } } };
  }
  if (hits.length > 1) return { say: 'There’s more than one chore like that: ' + hits.slice(0, 3).map(x => x.title + (x.group ? ' in ' + x.group : '')).join(', ') + '. Say the whole name.' };
  const s = stateOf(uid);
  for (const key of Object.keys(s.lists || {})) {
    const item = (s.lists[key] || []).find(x => !x.d && like(x.t));
    if (item) { applyOp(uid, 'todo.toggle', { list: key, id: item.id }); changed(uid); return { say: 'Ticked off ' + item.t }; }
  }
  return { say: link ? 'I couldn’t find a chore called ' + t + ' in Split it, or on your lists.' : t + ' isn’t on your lists, and Split it isn’t linked for chores.' };
}
// "What are my chores", "whose turn is it to take out the trash": read from Split it
async function choresSay(uid, t) {
  const link = linkOf(uid, 'split'); if (!link) return { say: 'Split it isn’t linked for chores.' };
  let chores = [];
  try { const r = await askApp(link, 'list_chores'); chores = r.data && Array.isArray(r.data.chores) ? r.data.chores.filter(x => x && x.title) : []; } catch { return { say: 'I can’t reach Split it right now.' }; }
  const td = today(), when = d => !d ? '' : d < td ? ', late' : d === td ? ', due today' : d === H.addDays(td, 1) ? ', due tomorrow' : ', due ' + (d <= H.addDays(td, 6) ? dayName(d) : new Date(d + 'T12:00').toLocaleDateString('en-CA', { month: 'long' }) + ' ' + ordinal(+d.slice(8)));
  const name = x => String(x.title).slice(0, 60);
  if (t) {
    const q = CMD.norm(t), stem = w => w.replace(/(ing|es|s)$/, ''), words = q.split(' ').filter(w => !['the', 'my', 'a', 'an', 'out', 'up', 'take', 'do'].includes(w)).map(stem);
    const hits = chores.filter(x => { const n = CMD.norm(x.title); return n === q || n.includes(q) || (words.length > 0 && words.every(w => n.split(' ').map(stem).includes(w))); });
    if (!hits.length) return { say: 'I couldn’t find a chore called ' + t + ' in Split it' };
    return { say: hits.slice(0, 3).map(x => (x.yourTurn ? 'It’s your turn for ' : 'It’s ' + String(x.who || 'someone else').slice(0, 30) + '’s turn for ') + name(x) + when(x.due)).join('. ') };
  }
  const mine = chores.filter(x => x.yourTurn);
  if (!mine.length) return { say: chores.length ? 'No chores are yours right now' : 'No chores are set up in Split it' };
  return { say: (mine.length === 1 ? 'One chore is yours: ' : mine.length + ' chores are yours: ') + mine.slice(0, 5).map(x => name(x) + when(x.due)).join('; ') + (mine.length > 5 ? '; and ' + (mine.length - 5) + ' more' : '') };
}
// "Cross off milk", "remove eggs from the shopping list": the first open item like it, on that list or on any
function tickSay(uid, t, key, listName) {
  const q = CMD.norm(t), stem = w => w.replace(/(ing|es|s)$/, ''), words = q.split(' ').filter(w => !['the', 'my', 'a', 'an', 'some'].includes(w)).map(stem);
  const like = name => { const n = CMD.norm(name); if (n === q || n.includes(q) || (n.length > 2 && q.includes(n))) return true; const nw = n.split(' ').map(stem); return words.length > 0 && words.every(w => nw.includes(w)); };
  const s = stateOf(uid), keys = key ? [key] : Object.keys(s.lists || {}).sort((a, b) => (b === 'shop') - (a === 'shop'));
  for (const k of keys) {
    const open = (s.lists[k] || []).filter(x => !x.d), item = open.find(x => CMD.norm(x.t) === q) || open.find(x => like(x.t));
    if (item) { applyOp(uid, 'todo.toggle', { list: k, id: item.id }); changed(uid); return { say: 'Ticked off ' + item.t }; }
  }
  return { say: t + (key ? ' isn’t on your ' + (listName || 'list') + ' list' : ' isn’t on your lists') };
}
// "When do I get paid": the payday from Budget it, and your shifts since the last one times your rate
async function paySay(uid, did) {
  const m = await moneyFor(uid).catch(() => ({})); if (m.hidden) return 'Money is hidden in company mode.';
  const pay = m.budget && m.budget.payday, s = stateOf(uid), t = today(), now = new Date(), h = H.payHours(s, pay, t, now.getHours() * 60 + now.getMinutes()), bits = [];
  if (pay && did) {   // "did I get paid": the last pay Budget it saw, then the next one
    const ago = pay.last ? Math.round((new Date(t + 'T12:00') - new Date(pay.last + 'T12:00')) / 864e5) : null;
    bits.push(ago == null ? 'I don’t know when your last pay came in' : ago <= 4 ? 'Yes, your pay came in ' + (ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : 'on ' + dayName(pay.last)) : 'Not lately. Your last pay came in on ' + dayName(pay.last) + ' the ' + ordinal(+pay.last.slice(8)));
  }
  if (pay) {
    const days = Math.round((new Date(pay.next + 'T12:00') - new Date(t + 'T12:00')) / 864e5);
    bits.push('Payday is ' + (days === 0 ? 'today' : days === 1 ? 'tomorrow' : dayName(pay.next) + ' the ' + ordinal(+pay.next.slice(8)) + ', in ' + days + ' days'));
    if (pay.amount) bits.push('Last time it was about ' + sayDollars(Math.round(pay.amount)));
    if (did) return bits.join('. ') + '.';   // the hours since are for "when do I get paid"
  } else bits.push(linkOf(uid, 'budget') ? 'Budget it hasn’t spotted your payday yet. It needs two paycheques' : 'Link Budget it and I can tell you your payday');
  const n = v => Math.round(v / 6) / 10, hrs = (v, more) => n(v) + (more ? ' more' : '') + ' hour' + (n(v) === 1 ? '' : 's');
  if (h.worked || h.planned) {
    bits.push((pay && pay.last ? 'Since your last payday you’ve worked ' : 'In the last two weeks you’ve worked ') + hrs(h.worked) + (h.planned ? ', with ' + hrs(h.planned, true) + ' on your schedule' + (pay ? ' before then' : '') : ''));
    if (h.gross) bits.push('At ' + sayDollars(h.rate) + ' an hour that’s about ' + sayDollars(Math.round(h.gross)) + ' before tax');
  }
  return bits.join('. ') + '.';
}
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

async function runVoice(uid, words, free, o = {}) {
  const c = o.parsed || CMD.parse(words, voiceCtx(uid)), s = stateOf(uid);
  if (['lights', 'tv', 'ps5', 'music', 'alarm', 'timer'].includes(c.kind)) lastTopic.set(uid, { c, at: Date.now() });
  // The always-on listener also sends what it heard without the word list ("free"), for song and artist names it doesn't know.
  if (c.kind === 'music' && (c.act === 'play' || c.act === 'queue') && free) {
    const f = CMD.parse((/\b(?:play|put on|listen to|queue)\b.*$/.exec(CMD.norm(free)) || [''])[0], {});
    if (f.kind === 'music' && f.q && f.act === c.act) Object.assign(c, { q: f.q, type: f.type || c.type, by: f.by, where: c.where || f.where });
  }
  const tryIt = async f => { try { return await f(); } catch (e) { return e.message; } };
  // The at-home rule: the laptop's own voice can't take a PIN, so while something is held back it runs the house and
  // keeps private things to itself. (Assistants sign in their own way and don't come through here.)
  const lv = o.laptop ? lock.level(uid) : 'open';
  if (lv !== 'open' && !['multi', 'clarify', 'vague', 'yes', 'no', 'cancel', 'snooze'].includes(c.kind)) {
    const house = ['lights', 'sleep', 'tv', 'ps5', 'music', 'timer', 'alarm', 'remind', 'sound', 'scene', 'goodnight', 'alloff', 'away', 'fun', 'help', 'todo', 'prio', 'nightcheck', 'teach', 'train'].includes(c.kind)
      || (c.kind === 'ask' && ['time', 'date', 'weather', 'alerts', 'timer', 'lights'].includes(c.what)) || (c.kind === 'car' && c.act === 'lock');
    if (lv === 'locked') return { say: 'Nobody’s phone is home, so I’m locked. Enter the PIN on the screen.' };
    if (!house) return { say: 'That one needs your PIN on the screen.' };
  }
  if (lv === 'open' && o.laptop && devices.who(uid).partner) o = Object.assign({}, o, { noMoney: true });   // your partner is home: spoken answers leave money out
  switch (c.kind) {
    case 'multi': {   // "turn off the TV and the PS5"
      // What a part leaves for the screen to do (start the timer, go dark for the night, ask before starting the car)
      // and a question it asks are passed on: they used to be dropped, so "set a timer for 10 minutes and turn on the
      // kitchen lights" said "Timer for 10 minutes" and no timer ran.
      const said = [], todo = {}; let follow;
      for (const p of c.parts) {
        const r = await runVoice(uid, '', '', Object.assign({}, o, { parsed: Object.assign({ heard: p.said || c.heard }, p) }));
        if (r.say) said.push(r.say.replace(/\.$/, '')); if (r.do) Object.assign(todo, r.do); if (r.follow) follow = r.follow;
      }
      return { say: said.join('. '), ...(Object.keys(todo).length ? { do: todo } : {}), ...(follow ? { follow } : {}) };
    }
    case 'clarify': {   // two different things matched equally well: ask which one
      const [a, b] = c.options;
      return { say: 'Did you mean ' + CMD.topicName(a) + ' or ' + CMD.topicName(b) + '?', follow: { k: 'choose', options: c.options } };
    }
    case 'vague': {   // "turn it off": what's ringing, else what was just used, else ask
      if (c.act === 'off' && alarms.isRinging(uid)) { alarms.stop(uid); return { say: 'Alarm off', do: { cancel: true } }; }
      const l = lastTopic.get(uid);
      if (l && Date.now() - l.at < 10 * 60e3) {
        const k = l.c.kind, on = c.act === 'on';
        const next = k === 'lights' ? { kind: 'lights', target: l.c.target, want: { on } } : k === 'tv' ? { kind: 'tv', act: c.act } : k === 'ps5' ? { kind: 'ps5', act: c.act }
          : k === 'music' ? { kind: 'music', act: on ? 'resume' : 'pause' } : k === 'timer' && !on ? { kind: 'timer', min: 0 } : k === 'alarm' && !on ? { kind: 'alarm', act: 'off', all: false } : null;
        if (next) return runVoice(uid, '', '', Object.assign({}, o, { parsed: Object.assign({ heard: c.heard }, next) }));
      }
      return { say: 'What should I turn ' + c.act + '? The lights, the TV, the PS5, or the music?', follow: { k: 'vague', act: c.act } };
    }
    case 'lights': return { say: await tryIt(() => lights.apply(uid, c.target, lights.want(c.want))) };
    case 'sleep': return { say: await tryIt(() => lights.sleepIn(uid, c.target, c.minutes)) };
    case 'tv': {
      // "louder" / "turn it up" without saying TV: the music when Spotify is playing
      if ((c.act === 'volup' || c.act === 'voldown') && !/\b(tv|television|telly)\b/.test(c.heard) && spotify.linked(uid)) {
        const n = await spotify.playing(uid).catch(() => null);
        if (n && n.playing) return { say: await spotify.act(uid, { kind: 'music', act: 'volume', step: c.act === 'volup' ? 10 : -10 }) };
      }
      if (c.act === 'volset') {   // "volume 20": the music when it is playing and the TV wasn't named
        if (!/\b(tv|television|telly)\b/.test(c.heard) && spotify.linked(uid)) {
          const n = await spotify.playing(uid).catch(() => null);
          if (n && n.playing) return { say: await spotify.act(uid, { kind: 'music', act: 'volume', to: c.arg }) };
        }
        return { say: 'I can’t set the TV’s volume to a number. Say volume up or volume down' };
      }
      // The TV was muted to hear you. "Mute" (or "unmute"): it already is the other way round, so leave it there.
      // Off: give the sound back first, so it isn't still muted when it next comes on. Louder and quieter unmute by themselves.
      if (c.act === 'mute' && ducked.has(uid)) { unduck(uid, true); return { say: 'Mute pressed' }; }
      if (c.act === 'off') await unmuteNow(uid);
      if (c.act === 'volup' || c.act === 'voldown') unduck(uid, true);
      return { say: await tryIt(() => devices.tvDo(uid, c.act, c.arg)) };
    }
    case 'ps5': return { say: await tryIt(() => devices.psDo(uid, c.act)) };
    case 'away': return { say: await tryIt(() => c.on ? devices.goAway(uid, 'voice') : devices.comeHome(uid, 'voice')) };
    case 'alloff': await unmuteNow(uid); return { say: await tryIt(async () => (await goodnight(uid)).replace(/^Goodnight/, 'Everything off').replace(/^Everything off$/, 'Nothing was on')) };
    case 'goodnight': {
      await unmuteNow(uid);
      const msg = await goodnight(uid), chk = await plans.nightCheck(uid).catch(() => null);
      return { say: msg + (chk ? '. ' + chk.say : ''), do: { goodnight: true, check: chk } };
    }
    case 'nightcheck': { const chk = await plans.nightCheck(uid); return { say: chk.say, do: { check: chk } }; }
    case 'sound': return { say: await tryIt(() => c.act === 'stop' ? sounds.stop() : sounds.start(c.sound, c.minutes || 30)) };
    case 'scene': return { say: await tryIt(() => lights.runScene(uid, c.id)) };
    case 'newlist': {   // "make a new list called costco"
      const name = c.name.replace(/^./, x => x.toUpperCase());
      try { applyOp(uid, 'list.add', { name }); } catch (e) { return { say: e.message }; }
      changed(uid); return { say: 'Added a list called ' + name };
    }
    case 'todo': { if (c.nolist) return { say: 'There’s no list called ' + c.nolist + '. Your lists are ' + (s => H.listKeys(s).map(k => H.listName(s, k)).join(', '))(stateOf(uid)) };
      // Said twice (or heard twice), it is on the list once: "add eggs to shopping" three times used to leave three eggs.
      const have = (stateOf(uid).lists[c.list] || []).find(x => !x.d && CMD.norm(x.t) === CMD.norm(c.t));
      const on = c.list === 'today' ? 'your to-do list' : c.listName;   // the list has been called To-do since v2.7.0; the answer still said "Today"
      if (have) return { say: have.t + ' is already on ' + on };
      const msg = await tryIt(() => { applyOp(uid, 'todo.add', { t: c.t, list: c.list, p: c.p }); changed(uid); return 'Added ' + c.t + ' to ' + on + (c.p && c.p !== 'med' ? ', ' + H.PRIO_NAMES[c.p].toLowerCase() + ' priority' : ''); }); return { say: msg }; }
    // "make call the bank high priority": a to-do on any list first, then something in the Inbox
    case 'prio': {
      const said = H.PRIO_NAMES[c.p].toLowerCase() + ' priority';
      const hit = items => { const same = items.filter(x => CMD.norm(x.t) === c.t), like = items.filter(x => CMD.norm(x.t).includes(c.t)); return same[0] || (like.length === 1 ? like[0] : null); };
      for (const k of H.listKeys(s)) { const x = hit(s.lists[k].filter(y => !y.d)); if (x) { applyOp(uid, 'todo.prio', { list: k, id: x.id, p: c.p }); changed(uid); return { say: x.t + ' is ' + said }; } }
      const x = lv === 'open' ? hit((s.inbox || []).filter(y => !y.done)) : null;   // the Inbox is private while the PIN is asked for
      if (x) { applyOp(uid, 'inbox.prio', { id: x.id, p: c.p }); changed(uid); return { say: x.t + ' is ' + said }; }
      return { say: 'I couldn’t find ' + c.t + ' on your lists' };
    }
    case 'company': { applyOp(uid, 'company.set', { on: c.on }); changed(uid); return { say: c.on ? 'Company mode on. Money is hidden' : 'Company mode off' }; }
    case 'timer': {
      if (c.need === 'time') return { say: 'For how long?', follow: { k: 'timer' } };
      if (c.cant === 'long') return { say: 'A timer can run for up to a day. For longer, set a reminder' };
      if (c.cant) return { say: c.cant === 'add' ? 'I can’t add time to a timer yet. Set a new timer and it takes over' : 'I can’t pause a timer yet. You can cancel it or set a new one' };
      // A timer set by voice is kept here and rings on the laptop and on every open screen, like an alarm. It used to be
      // left to an open screen to count down, and since v2.1.0 the screen never did: with the home screen up, "set a
      // timer for ten minutes" was said and nothing ever rang, and "how long is left" got no answer.
      const had = alarms.remove(uid, a => a.kind === 'timer');   // a new timer takes over from the one running
      if (!c.min) return { say: had ? 'Timer off' : 'There’s no timer' };
      const sec = c.sec || c.min * 60;
      alarms.add(uid, 'timer', { inMin: sec / 60 });
      return { say: 'Timer for ' + howLong(sec) };
    }
    case 'car': {
      // Starting always asks first, and is finished with a finger on a screen. Unlocking is never done by voice.
      // An assistant can't start, lock or stop the car: it is told so in the answer itself, so that "lock the car and
      // turn off the lights" from an assistant says both what was done and what wasn't (the lights went off unsaid).
      if (!o.laptop && c.act !== 'unlock') return { say: c.act === 'start' ? 'The car can only be started from the home screen or the phone.' : 'The car can only be locked or turned off from the home screen or the phone.' };
      if (c.act === 'start') return { say: 'Start the car? Say yes or tap Start.', do: { car: 'confirm' } };
      if (c.act === 'unlock') return { say: 'I can’t unlock the car by voice. Use your key or the MyHyundai app' };
      // Locking and turning the car off are done right here, so "Locking the car" is true the moment it's said.
      // (They used to be left to the screen, which had stopped doing them: the car stayed unlocked or running.)
      return { say: await tryIt(async () => { if (c.act === 'lock') { await car.lock(uid, true, 'voice'); return 'Locking the car'; } return car.stop(uid); }) };
    }
    case 'spend': {   // "split 40 for groceries", "I spent 12 cash on lunch": read back, then a yes sends it
      if (!o.laptop && !o.alexa) return { say: 'Money is added by voice on the laptop only. Use Split it’s add_expense or Budget it’s add_cash_purchase.' };
      if (o.noMoney) return { say: 'I’ll keep money for when it’s just you. Add it on your phone.' };
      if (s.settings.company === today()) return { say: 'Money is hidden in company mode.' };
      const has = { split: !!linkOf(uid, 'split'), budget: !!linkOf(uid, 'budget') };
      if (!c.app && !has.split && !has.budget) return { say: 'Split it and Budget it aren’t linked to Home it yet.' };
      if (!c.app && has.split && has.budget) return { say: `${capFirst(sayDollars(c.amount))} for ${c.what}: shared in Split it, or cash in Budget it? Say split or cash.`, follow: { k: 'spend-where', c } };
      return spendAsk(uid, Object.assign({}, c, { app: c.app || (has.split ? 'split' : 'budget') }));
    }
    case 'cant': return { say: c.what === 'remindwhen' ? 'I can only remind you at a time today, tomorrow or on a weekday. Say it like “remind me Friday at 3 to call the bank”' : c.what === 'payment' ? 'I can’t record a payment between people by voice. You can in Split it' : c.what === 'event' ? 'I can’t add or change events by voice yet. Tap Add an event on the screen' : c.what === 'shift' ? 'I can’t change shifts by voice yet. You can on the Week page' : c.what === 'car' ? 'I can only start, stop and lock the car. The rest is in the MyHyundai app' : c.what === 'except' ? 'I can’t leave one thing out of everything off yet. Try “turn off all the lights except the bedroom”' : 'I can’t clear a list, delete one or move things between lists by voice yet. You can on the Lists page' };
    case 'chore':   // "I did the dishes": your chore in Split it (asks first), or a to-do with that name
      // "remove milk from the shopping list", "cross off milk": a list item, ticked off (never a Split it chore)
      if (c.list || c.lists) return tickSay(uid, c.t, c.list, c.listName);
      if (!o.laptop && !o.alexa) return { say: 'Chores are marked done by voice on the laptop only. Use Split it’s chore_done.' };
      return choreSay(uid, c.t);
    case 'page': return { say: '', do: { page: c.page } };
    case 'yes': case 'no': case 'cancel':
      if (c.kind === 'cancel' && alarms.isRinging(uid)) { const a = alarms.stop(uid); return { say: a.kind === 'alarm' ? 'Alarm off' : 'Okay', do: { cancel: true } }; }
      if (c.kind === 'cancel' && /^(stop|quiet|shut up|be quiet|stop (it|that|this))$/.test(c.heard) && sounds.view().playing) { sounds.stop(); return { say: '', do: { cancel: true } }; }
      if (c.kind === 'cancel' && /^(stop|quiet|shut up|be quiet|stop (it|that|this))$/.test(c.heard)) { const n = await spotify.playing(uid); if (n && n.playing) { await spotify.act(uid, { act: 'pause' }); return { say: '', do: { cancel: true } }; } }
      return { say: c.kind === 'cancel' ? 'Okay' : c.kind === 'no' && /\s/.test(String(c.heard || '').replace(/^(no dont|do not)$/, '')) ? 'Okay, I won’t' : 'Nothing to answer right now', do: { [c.kind]: true } };
    case 'later': return { say: 'I can’t do that for later yet. Ask me again when you want it done.' };   // "start the car at 7", "TV off in 5 minutes"
    case 'help': return { say: 'Try: ' + CMD.EXAMPLES.slice(0, 6).join(', ') };
    case 'music': {
      if (!spotify.linked(uid)) return { say: 'Spotify isn’t connected yet. Set it up in Settings, Music.' };
      return { say: await spotify.act(uid, c) };
    }
    case 'voiceprint': {
      if (c.act === 'forget') { delete voicePrints[uid]; savePrints(); applyOp(uid, 'settings.set', { key: 'onlyMe', value: 'off' }); changed(uid); return { say: 'Okay. I’ll answer anyone again, and your voice print is deleted.' }; }
      if (!o.print) return { say: 'Learning your voice needs the laptop’s microphone and the voice print model, which comes with the next update.' };
      return { say: 'Okay, I’ll learn your voice. Say four more short things, like what time is it. Go ahead.', follow: { k: 'enroll', prints: [o.print] } };
    }
    case 'teach': {   // "lite means lights", "forget the word lite"
      if (c.act === 'forget') { const msg = await tryIt(() => applyOp(uid, 'words.forget', { heard: c.w })); changed(uid); return { say: msg }; }
      return { say: teachWord(uid, c.w, c.means, 'you') };
    }
    case 'train': {   // "learn my voice": read twelve sentences, Jar learns from how it heard them
      if (!o.laptop) return { say: 'Voice training works on the Home it laptop, with its microphone.' };
      return c.act === 'stop' ? trainEnd(uid, true) : trainStart(uid);
    }
    case 'wakeword': { applyOp(uid, 'settings.set', { key: 'wake', value: c.word }); changed(uid); return { say: 'Okay. Say ' + CMD.WAKE_NAMES[c.word] + ' to talk to me' }; }
    case 'alarm': {
      if (c.need === 'time') return { say: 'What time should I set the alarm for?', follow: { k: 'alarm', music: c.music, tomorrow: c.tomorrow } };
      if (c.act === 'off') {
        const list = alarms.list(uid, 'alarm');
        if (alarms.isRinging(uid)) { alarms.stop(uid); return { say: 'Alarm off' }; }
        if (!list.length) return { say: 'You don’t have any alarms' };
        if (c.all) {
          const gone = alarms.remove(uid, a => a.kind === 'alarm' || (c.reminders && a.kind === 'remind'));
          return { say: gone > 1 ? 'Cancelled all ' + gone + (c.reminders ? ' alarms and reminders' : ' alarms') : 'Cancelled your ' + whenWords(list[0].at) + ' alarm' };
        }
        let one = list[0];
        if (c.at) {   // "cancel my 7 am alarm": the alarm at that time (am or pm when not said)
          const hm = a => { const d = new Date(a.at); return [d.getHours(), d.getMinutes()]; };
          one = list.find(a => { const [h, m] = hm(a); return m === c.at.m && (c.at.ampm ? h === (c.at.h % 12) + (c.at.ampm === 'pm' ? 12 : 0) : h % 12 === c.at.h % 12); });
          if (!one) return { say: 'You don’t have an alarm at ' + sayTime(H.hhmm(((c.at.h % 12) + (c.at.ampm === 'pm' ? 12 : 0)) * 60 + c.at.m)).replace(/ (AM|PM)$/, c.at.ampm ? ' $1' : '') + '. Your alarms: ' + list.slice(0, 3).map(a => whenWords(a.at)).join(', ') };
        } else if (c.tomorrow) one = list.find(a => H.ymd(new Date(a.at)) === H.addDays(today(), 1)) || one;
        if (list.length > 1 && !c.at && !c.tomorrow) {   // several alarms and no time said: ask which
          return { say: 'You have ' + list.length + ' alarms: ' + list.slice(0, 4).map(a => whenWords(a.at)).join(', ') + '. Which one, or all of them?', follow: { k: 'which-alarm' } };
        }
        alarms.remove(uid, a => a.id === one.id);
        return { say: 'Cancelled your ' + whenWords(one.at) + ' alarm' };
      }
      if (c.before) {   // "wake me up an hour before my shift": that long before the next shift starts
        const now = new Date(), x = H.nextShift(stateOf(uid), today(), now.getHours() * 60 + now.getMinutes());
        if (!x) return { say: 'There’s no shift coming up to wake you for' };
        const when = new Date(x.date + 'T' + x.start + ':00').getTime() - c.before * 60e3;
        if (when < Date.now() + 60e3) return { say: 'That is already past. Your shift starts at ' + sayTime(x.start) };
        const a = await tryIt(() => alarms.add(uid, 'alarm', { when, music: c.music })); if (typeof a === 'string') return { say: a };
        const twin = twinOf(uid, a); if (twin) { alarms.remove(uid, y => y.id === a.id, true); return { say: 'You already have an alarm for ' + whenWords(twin.at) }; }
        return { say: 'Alarm set for ' + whenWords(a.at) + ', ' + howLong(c.before * 60) + ' before your ' + sayTime(x.start) + ' shift' };
      }
      // "change my alarm to 8": with one alarm of your own, that alarm moves (it keeps its days and its music)
      const old = c.change ? alarms.list(uid, 'alarm').filter(x => !x.auto) : [];
      const was = old.length === 1 ? old[0] : null;
      // no AM or PM said: the half of the day the alarm was already in (a 7 AM alarm moved "to 7 30" is 7:30 AM)
      if (was && c.at && !c.at.ampm && c.at.h >= 1 && c.at.h <= 12) c.at = Object.assign({}, c.at, { ampm: new Date(was.at).getHours() < 12 ? 'am' : 'pm' });
      const a = await tryIt(() => alarms.add(uid, 'alarm', was ? Object.assign({}, c, was.days && !c.days && c.on == null ? { days: was.days } : {}, was.music ? { music: true } : {}) : c)); if (typeof a === 'string') return { say: a };
      // The same alarm said twice (or heard twice) is kept once: two used to be set, and they rang one after the other.
      const twin = !was && twinOf(uid, a);
      if (twin) {
        const better = a.music && !twin.music && !twin.auto;   // "...with music" the second time: the new one stays
        alarms.remove(uid, x => x.id === (better ? twin.id : a.id), true);
        if (!better) return { say: 'You already have an alarm for ' + whenWords(twin.at) + (twin.days ? ', ' + daysWords(twin.days) : '') };
      }
      if (was) { alarms.remove(uid, x => x.id === was.id, true); return { say: 'Alarm moved to ' + whenWords(a.at) + (a.days ? ', ' + daysWords(a.days) : '') }; }
      if (old.length > 1) return { say: 'Alarm set for ' + whenWords(a.at) + '. Your other ' + old.length + ' alarms are still set' };
      return { say: 'Alarm set for ' + whenWords(a.at) + (a.days ? ', ' + daysWords(a.days) : '') + (a.music && spotify.linked(uid) ? ', with music' : '') };
    }
    case 'remind': {
      if (c.act === 'off') {
        const list = alarms.list(uid, 'remind');
        if (!list.length) return { say: 'You don’t have any reminders' };
        const t = CMD.norm(c.t || '').replace(/^(to|about|for) /, '');
        const pick = c.all ? null : t ? list.find(a => CMD.norm(a.t).includes(t) || t.includes(CMD.norm(a.t))) : list.length === 1 ? list[0] : null;
        if (!c.all && !pick) return { say: 'You have ' + list.length + ' reminders: ' + list.slice(0, 4).map(a => a.t).join(', ') + '. Which one, or all of them?', follow: { k: 'which-remind' } };
        const gone = alarms.remove(uid, a => a.kind === 'remind' && (c.all || a.id === pick.id));
        return { say: c.all ? 'Cancelled ' + (gone > 1 ? 'all ' + gone + ' reminders' : 'your reminder') : 'Cancelled the reminder to ' + pick.t };
      }
      if (c.need === 'what') return { say: 'What should I remind you about?', follow: { k: 'remind-what' } };
      if (c.need === 'time') return { say: c.day ? 'What time ' + c.day + '?' : 'When should I remind you?', follow: { k: 'remind-time', t: c.t, day: c.day } };
      const a = await tryIt(() => alarms.add(uid, 'remind', c));
      if (typeof a !== 'string') { const twin = twinOf(uid, a); if (twin) alarms.remove(uid, x => x.id === twin.id, true); }   // the same reminder said twice is one reminder
      return { say: typeof a === 'string' ? a : 'Okay, I’ll remind you ' + (a.days ? daysWords(a.days) + ' at ' + whenWords(a.at).replace(/ (tomorrow|on \w+)$/, '') : c.inMin != null ? 'in ' + inWords(a.at) : 'at ' + whenWords(a.at)) + ' to ' + a.t }; }
    case 'snooze': {   // "snooze for 10 minutes", "5 more minutes": that long (it used to be 9 whatever was said)
      const m = /\b(\d{1,2}) (?:more )?min/.exec(c.heard || ''), mins = m ? Math.max(1, Math.min(60, +m[1])) : 9;
      const a = alarms.snooze(uid, mins); return { say: a ? 'Snoozed for ' + mins + (mins === 1 ? ' minute' : ' minutes') : 'Nothing is ringing' };
    }
    case 'fun': {
      if (c.what === 'joke') return { say: pick(JOKES) };
      if (c.what === 'coin') return { say: Math.random() < .5 ? 'Heads' : 'Tails' };
      if (c.what === 'dice') return { say: 'You rolled a ' + (1 + Math.floor(Math.random() * 6)) };
      if (c.what === 'thanks') return { say: pick(['You’re welcome', 'Any time', 'Happy to help']) };
      if (c.what === 'love') return { say: 'That’s sweet. I’m fond of you too' };
      return { say: pick(['Hi ' + (nameFor(uid) || '') + '. What can I do?', 'Hey. I’m here', 'Hello. Try “what’s my day”']) };
    }
    case 'ask': {
      if (c.what === 'sun') {   // "when is sunset": today's, from the weather
        const w = await weatherFor(s.settings), t = w.ok && (c.which === 'rise' ? w.sunrise : w.sunset);
        return { say: t ? (c.which === 'rise' ? 'Sunrise' : 'Sunset') + ' is at ' + sayTime(t) + ' today' : 'I can’t get the weather right now.' };
      }
      if (c.what === 'time') return { say: 'It’s ' + sayTime(H.hhmm(new Date().getHours() * 60 + new Date().getMinutes())) };
      if (c.what === 'timer') {   // "how long is left on the timer"
        const t = alarms.list(uid, 'timer')[0], left = t ? t.at - Date.now() : 0;
        return { say: !t ? 'There’s no timer running' : left < 55e3 ? 'Less than a minute left on the timer' : 'About ' + howLong(Math.round(left / 60e3) * 60) + ' left on the timer' };
      }
      if (c.what === 'chores') return choresSay(uid, c.t);   // "what are my chores", "whose turn is it for the dishes"
      if (c.what === 'finish') {   // "what time do I finish", "when do I get off work tomorrow"
        if (c.day === 'tomorrow') { const sh = H.shiftsOn(s, H.addDays(today(), 1)); return { say: sh.length ? 'Tomorrow you finish at ' + sayTime(sh[sh.length - 1].end) : 'No work tomorrow' }; }
        const v = await dayNow(uid), sh = v.shift;
        return { say: v.phase === 'working' ? 'You finish at ' + sayTime(sh.end) : v.phase === 'before' || v.phase === 'soon' ? 'You finish at ' + sayTime(sh.end) + ' today' : v.phase === 'done' ? 'You finished at ' + sayTime(sh.end) : 'No work today' };
      }
      if (c.what === 'hours' && c.day) {   // "how long is my shift", "how many hours do I work tomorrow"
        const sh = H.shiftsOn(s, H.addDays(today(), c.day === 'tomorrow' ? 1 : 0)), h = Math.round(sh.reduce((n, x) => n + (x.real || x.mins), 0) / 6) / 10;
        return { say: sh.length ? h + ' hour' + (h === 1 ? '' : 's') + ' ' + c.day + ', ' + sh.map(x => sayTime(x.start) + ' to ' + sayTime(x.end)).join(' and ') : 'No work ' + c.day };
      }
      if (c.what === 'weekend') {   // "do I work this weekend": the coming Saturday and Sunday (today, on a weekend)
        const td = today(), dow = new Date(td + 'T12:00').getDay(), days = dow === 0 ? [td] : [H.addDays(td, 6 - dow), H.addDays(td, 7 - dow)];
        const bits = days.map(d => [d, H.shiftsOn(s, d)]).filter(([, sh]) => sh.length).map(([d, sh]) => (d === td ? 'today' : d === H.addDays(td, 1) ? 'tomorrow' : dayName(d)) + ' ' + sh.map(x => sayTime(x.start) + ' to ' + sayTime(x.end)).join(' and '));
        return { say: bits.length ? 'You work ' + bits.join(', and ') : dow === 0 ? 'No work today' : 'No work this weekend' };
      }
      if (c.what === 'dayoff') {   // "when is my next day off": the first day with no shift
        const td = today();
        for (let i = 0; i < 35; i++) {
          const d = H.addDays(td, i); if (H.shiftsOn(s, d).length) continue;
          return { say: i === 0 ? 'You’re off today' : 'Your next day off is ' + (i === 1 ? 'tomorrow' : dayName(d) + (i > 6 ? ', ' + new Date(d + 'T12:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }) : '')) };
        }
        return { say: 'No day off in the next five weeks' };
      }
      if (c.what === 'holiday') {   // "is today a holiday", "when is the next holiday"
        const td = today(), from = c.day === 'tomorrow' ? 1 : 0, name = c.day ? H.holiday(H.addDays(td, from)) : '';
        if (name) return { say: 'Yes, ' + c.day + ' is ' + name };
        for (let i = from + (c.day ? 1 : 0); i < 400; i++) {
          const d = H.addDays(td, i), n = H.holiday(d); if (!n) continue;
          const when = i === 0 ? 'today' : i === 1 ? 'tomorrow' : new Date(d + 'T12:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
          return { say: (c.day ? 'No. ' : '') + 'The next holiday is ' + n + ', ' + when };
        }
        return { say: c.day ? 'No' : 'I don’t know the next holiday' };
      }
      if (c.what === 'hours') {   // "how many hours do I work this week"
        const st = stateOf(uid), w = H.week(st, H.addDays(today(), c.week === 'next' ? 7 : c.week === 'last' ? -7 : 0)), h = Math.round(w.mins / 6) / 10, n = w.days.filter(d => d.shifts.length).length;
        const when = c.week === 'next' ? 'next week' : c.week === 'last' ? 'last week' : 'this week';
        return { say: w.mins ? h + ' hour' + (h === 1 ? '' : 's') + ' ' + when + ', over ' + n + ' day' + (n === 1 ? '' : 's') : 'No shifts ' + when };
      }
      if (c.what === 'tv' || c.what === 'ps5') {   // "is the TV on?"
        const v = await devices.view(uid).catch(() => null), d = v && v[c.what], name = c.what === 'tv' ? 'the TV' : 'the PS5';
        if (!d) return { say: c.what === 'tv' ? 'No TV is set up yet' : 'No PS5 is set up yet' };
        const st = c.what === 'tv' ? d.power : d.state;
        return { say: st === 'on' ? 'Yes, ' + name + ' is on' : st === 'off' ? 'No, ' + name + ' is off' : st === 'rest' ? 'The PS5 is in rest mode' : 'I can’t tell if ' + name + ' is on right now' };
      }
      if (c.what === 'date') {   // "what's the date tomorrow" is tomorrow's (it said today's)
        const said = String(c.heard || ''), tm = /\btomorrows?\b/.test(said), d = new Date(); if (tm) d.setDate(d.getDate() + 1);
        // "what's the date on Friday": the coming Friday's
        const wd = !tm && /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(said);
        if (wd) {
          const ahead = ((['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(wd[1]) - d.getDay() + 7) % 7) || (/\bnext\b/.test(said) ? 7 : 0);
          d.setDate(d.getDate() + ahead);
          return { say: (ahead ? wd[1][0].toUpperCase() + wd[1].slice(1) + ' is ' : 'Today is ' + wd[1][0].toUpperCase() + wd[1].slice(1) + ', ') + d.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }) };
        }
        return { say: (tm ? 'Tomorrow is ' : 'It’s ') + d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }) };
      }
      if (c.what === 'alarms') {
        const l = alarms.list(uid, 'alarm');
        if (!l.length) return { say: 'You don’t have any alarms' };
        return { say: (l.length > 1 ? l.length + ' alarms: ' : 'One alarm, ') + l.slice(0, 5).map(a => whenWords(a.at)).join(', ') };
      }
      if (c.what === 'reminders') {
        const l = alarms.list(uid, 'remind');
        return { say: l.length ? l.slice(0, 5).map(a => a.t + ', ' + whenWords(a.at)).join('. ') : 'You don’t have any reminders' };
      }
      if (c.what === 'inbox') {
        const l = H.byPrio((s.inbox || []).filter(x => !x.done));   // high priority is read first
        if (!l.length) return { say: 'Your inbox is clear' };
        return { say: l.length + ' thing' + (l.length > 1 ? 's' : '') + ' in your inbox. ' + l.slice(0, 4).map(x => String(x.t).replace(/[.!?\s]+$/, '')).join('. ') + (l.length > 4 ? '. And ' + (l.length - 4) + ' more' : ''), do: { page: 'inbox' } };
      }
      if (['bills', 'money', 'pay', 'owes', 'budget'].includes(c.what) && o.noMoney) return { say: 'I’ll keep money for when it’s just you. It’s on your phone.' };
      if (c.what === 'pay') return { say: await paySay(uid, c.did) };
      if (c.what === 'owes') {   // "who owes me", "how much does Alex owe me", "how much do I owe": Split it's balances, person by person
        const m0 = await moneyFor(uid).catch(() => ({})); if (m0.hidden) return { say: 'Money is hidden in company mode.' };
        const link = linkOf(uid, 'split'); if (!link) return { say: 'Link Split it and I can tell you' };
        try {
          const r = await askApp(link, 'get_balances'), d = r.data, ppl = d && Array.isArray(d.people) ? d.people.filter(p => p && typeof p.name === 'string' && typeof p.amount === 'number' && Math.abs(p.amount) >= 0.005) : null;
          if (!ppl) return { say: r.text.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2)).slice(0, 5).join('. ') || r.text.split('\n')[0].slice(0, 200) };
          const cash = v => '$' + v.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), line = p => p.amount < 0 ? 'You owe ' + H.text(p.name, 30) + ' ' + cash(-p.amount) : H.text(p.name, 30) + ' owes you ' + cash(p.amount);
          if (c.who) {
            const hit = ppl.filter(p => CMD.norm(p.name).split(' ').includes(c.who));
            return { say: hit.length ? hit.map(line).join('. ') : 'Nothing is owed between you and ' + c.who[0].toUpperCase() + c.who.slice(1) + ' in Split it' };
          }
          const list = ppl.filter(p => c.dir === 'me' ? p.amount > 0 : p.amount < 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
          if (!list.length) return { say: c.dir === 'me' ? 'Nobody owes you anything' : 'You don’t owe anyone' };
          return { say: list.slice(0, 5).map(line).join('. ') + (list.length > 5 ? '. And ' + (list.length - 5) + ' more' : '') };
        } catch { return { say: 'I can’t reach Split it right now' }; }
      }
      if (c.what === 'budget') {   // "am I over budget", "how much is left in my grocery budget", "how much did I spend on groceries"
        const m0 = await moneyFor(uid).catch(() => ({})); if (m0.hidden) return { say: 'Money is hidden in company mode.' };
        const link = linkOf(uid, 'budget'); if (!link) return { say: 'Link Budget it and I can tell you' };
        const stem = w => CMD.norm(w).replace(/^(?:the|my) /, '').replace(/(?:ies|y|s)$/, ''), like = (a, b) => { const x = stem(a), y = stem(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
        try {
          if (c.spent) {   // Budget it's month so far: "Money out: $..." and a line per category
            const lines = (await askApp(link, 'spending_summary')).text.split('\n').map(l => l.trim());
            if (!c.cat) { const out = lines.map(l => /^Money out: (\$[\d,]+(?:\.\d\d)?)/.exec(l)).find(Boolean); return { say: out ? 'You’ve spent ' + out[1] + ' this month' : lines[0].slice(0, 160) }; }
            const hit = lines.map(l => /^(?:- )?([^:$]+): (\$[\d,]+(?:\.\d\d)?)/.exec(l)).filter(Boolean).find(x => like(x[1], c.cat));
            return { say: hit ? 'You’ve spent ' + hit[2] + ' on ' + hit[1].trim() + ' this month' : 'Nothing spent on ' + c.cat + ' this month that I can see' };
          }
          const lines = (await askApp(link, 'budget_status')).text.split('\n').map(l => l.trim()).filter(Boolean);
          const rows = lines.map(l => /^([^:]+): (\$[\d,]+(?:\.\d\d)?) of (\$[\d,]+(?:\.\d\d)?), (\$[\d,]+(?:\.\d\d)?) (left|OVER)/.exec(l)).filter(Boolean);
          if (!rows.length) return { say: (lines[0] || 'Budget it had no answer').slice(0, 160) };
          const row = x => x[1] + ': ' + x[2] + ' spent of ' + x[3] + ', ' + x[4] + (x[5] === 'left' ? ' left' : ' over');
          if (c.cat) { const hit = rows.find(x => like(x[1], c.cat)); return { say: hit ? row(hit) : 'There’s no budget for ' + c.cat + '. Your budgets are ' + rows.map(x => x[1]).join(', ') }; }
          const over = rows.filter(x => x[5] === 'OVER'), head = /^[\d-]+: (-?)(\$[\d,]+(?:\.\d\d)?) left of (\$[\d,]+(?:\.\d\d)?)/.exec(lines[0]);
          return { say: (over.length ? 'You’re over in ' + over.map(x => x[1]).join(' and ') : 'No budget is over') + (head ? '. ' + head[2] + (head[1] ? ' over the ' + head[3] + ' you budgeted this month' : ' left of ' + head[3] + ' this month') : '') };
        } catch { return { say: 'I can’t reach Budget it right now' }; }
      }
      if (c.what === 'bills') {
        const m = await moneyFor(uid).catch(() => ({})); if (m.hidden) return { say: 'Money is hidden in company mode.' };
        const t = today(), b = H.billList(s, m.budget && m.budget.bills, t, 14).filter(x => !x.paid);
        if (!b.length) return { say: 'No bills due in the next two weeks' };
        const when = d => d < t ? 'late' : d === t ? 'today' : d === H.addDays(t, 1) ? 'tomorrow' : 'on ' + dayName(d) + (d > H.addDays(t, 6) ? ' the ' + ordinal(+d.slice(8)) : '');   // "Sunday the 13th" (it said "the 13")
        return { say: b.slice(0, 5).map(x => x.n + (x.a != null ? ', ' + Math.round(x.a) + ' dollars,' : '') + (x.due < t ? ' is late' : ' due ' + when(x.due))).join('. ') + (b.length > 5 ? '. And ' + (b.length - 5) + ' more' : '') };   // (a late one was said as "due late")
      }
      if (c.what === 'nextshift' || c.what === 'leave' || c.what === 'next') {
        const now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), t = today(), x = H.nextShift(s, t, nm);
        // a shift a week or more away is "next Thursday, January 7" (said on a Thursday, "You work Thursday" sounded like today)
        const dayOf = y => y.date === t ? 'today' : y.date === H.addDays(t, 1) ? 'tomorrow' : y.date > H.addDays(t, 6) ? 'next ' + dayName(y.date) + ', ' + new Date(y.date + 'T12:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }) : dayName(y.date);
        if (c.what === 'next') {
          const ev = H.eventsOn(s, t).filter(e => !e.d && e.time && H.mins(e.time) > nm).sort((a, b) => a.time.localeCompare(b.time))[0];
          const sh = x && x.date === t ? x : null;
          if (ev && (!sh || H.mins(ev.time) < H.mins(sh.start))) return { say: 'Next is ' + ev.t + ' at ' + sayTime(ev.time) };
          if (sh) return { say: 'Next is work at ' + sayTime(sh.start) };
          return { say: 'Nothing else today' + (x ? '. Next work is ' + dayOf(x) + ' at ' + sayTime(x.start) : '') };
        }
        // "am I working now", "do I work today": about now and today first. They used to get only the shift after this
        // one: in the middle of a shift "am I working now" said "You work Thursday", next week's.
        const asked = String(c.heard || ''), aboutNow = /\b(?:now|at work|on shift)\b/.test(asked), aboutToday = /\btoday\b/.test(asked);
        if (c.what === 'nextshift' && (aboutNow || aboutToday)) {
          const v = await dayNow(uid), sh = v.shift, hours = y => sayTime(y.start) + ' to ' + sayTime(y.end), then = x ? '. Next work is ' + dayOf(x) + ' at ' + sayTime(x.start) : '';
          if (v.phase === 'working') return { say: 'You’re at work until ' + sayTime(sh.end) };
          if (aboutNow) return { say: 'Not right now' + (v.phase === 'before' || v.phase === 'soon' ? '. Work today is ' + hours(sh) : then) };
          if (v.phase === 'done') return { say: 'You worked today, ' + hours(sh) + then };
          if (v.phase === 'off') return { say: 'No work today' + then };
        }
        if (!x) return { say: 'No shifts coming up' };
        const day = dayOf(x);
        if (c.what === 'leave') {
          const v = x.date === t ? await dayNow(uid) : null, extra = v && v.shift && v.shift.start === x.start ? v.extra : 0, lv = H.mins(x.start) - (+s.settings.travel || 0) - extra;
          return { say: 'Work ' + day + ' at ' + sayTime(x.start) + '. Leave by ' + sayTime(H.hhmm(Math.max(0, lv))) + (x.date === t && lv > nm ? ', in ' + inWords(Date.now() + (lv - nm) * 60e3) : '') + (extra ? '. That has ' + extra + ' extra minutes for the roads' : '') + (v && v.scrape ? '. The windshield needs scraping' : '') };
        }
        return { say: 'You work ' + day + ', ' + sayTime(x.start) + ' to ' + sayTime(x.end) + (x.place && x.place !== 'Work' ? ' at ' + x.place : '') };
      }
      if (c.what === 'day' && c.on >= 0 && c.on <= 6) {   // one weekday: the coming one (today, when today is that day and "next" wasn't said)
        const td = today(), now = new Date(td + 'T12:00'), ahead = ((c.on - now.getDay() + 7) % 7) || (c.next ? 7 : 0), t = H.addDays(td, ahead);
        const name = ahead === 0 ? 'today' : ahead === 1 ? 'tomorrow' : 'on ' + dayName(t) + (ahead === 7 ? ', ' + H.fmtDate(t) : '');
        const sh = H.shiftsOn(s, t), ev = H.eventsOn(s, t), bits = [];
        bits.push(sh.length ? 'Work ' + name + ' ' + sh.map(x => sayTime(x.start) + ' to ' + sayTime(x.end)).join(', and ') : 'No work ' + name);
        if (ev.length) bits.push(ev.map(e => e.t + (e.time ? ' at ' + sayTime(e.time) : '')).join(', '));
        return { say: bits.join('. ') + '.' };
      }
      if (c.what === 'tomorrow') {
        const t = H.addDays(today(), 1), sh = H.shiftsOn(s, t), ev = H.eventsOn(s, t), w = await weatherFor(s.settings).catch(() => ({})), bits = [];
        bits.push(sh.length ? 'Work tomorrow ' + sayTime(sh[0].start) + ' to ' + sayTime(sh[0].end) : 'No work tomorrow');
        if (ev.length) bits.push(ev.map(e => e.t + (e.time ? ' at ' + sayTime(e.time) : '')).join(', '));
        const al = alarms.list(uid, 'alarm').find(a => H.ymd(new Date(a.at)) === t); if (al) bits.push('Your alarm is at ' + whenWords(al.at).replace(' tomorrow', ''));
        if (w && w.ok) bits.push(`${skyWords(w.tomorrow.code)}, high ${w.tomorrow.hi}`);
        return { say: bits.join('. ') + '.' };
      }
      if (c.what === 'away') return { say: devices.awayState(uid) === 'away' ? 'Away mode is on' : 'Away mode is off. Say “I’m leaving” and everything goes off until you are back' };
      if (c.what === 'company') return { say: s.settings.company === today() ? 'Company mode is on. Money and pay are hidden until tomorrow' : 'Company mode is off. It hides money and pay while you have people over' };
      if (c.what === 'event') {   // "when is the dentist", "when is my next appointment": from the calendar
        const t = today(), now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), q = c.q ? CMD.norm(c.q) : '';
        const list = H.eventList(s, t).filter(e => !e.d && !(e.date === t && e.time && H.mins(e.time) < nm));
        const like = e => { const n = CMD.norm(e.t); return n === q || n.includes(q) || q.split(' ').every(w => n.split(' ').some(x => x === w || x.replace(/s$/, '') === w.replace(/s$/, ''))); };
        const e = q ? list.find(like) : list[0];
        if (!e) return { say: q ? 'I can’t find ' + c.q + ' on your calendar' : 'Nothing is coming up on your calendar' };
        const day = e.date === t ? 'today' : e.date === H.addDays(t, 1) ? 'tomorrow' : 'on ' + dayName(e.date) + (e.date > H.addDays(t, 6) ? ', ' + new Date(e.date + 'T12:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }) + (e.date.slice(0, 4) !== t.slice(0, 4) ? ', ' + e.date.slice(0, 4) : '') : '');
        return { say: (q ? e.t + ' is ' : 'Next is ' + e.t + ', ') + day + (e.time ? ' at ' + sayTime(e.time) : '') };
      }
      if (c.what === 'onlist') {   // "is milk on the list": yes with the list's name, or no
        const q = CMD.norm(c.t), stem = w => w.replace(/(es|s)$/, ''), keys = c.list ? [c.list] : Object.keys(s.lists || {}).sort((x, y) => (y === 'shop') - (x === 'shop'));
        for (const k of keys) {
          const it = (s.lists[k] || []).filter(x => !x.d).find(x => { const n = CMD.norm(x.t); return n === q || n.includes(q) || stem(n) === stem(q); });
          if (it) return { say: 'Yes, ' + it.t + ' is on ' + (k === 'today' ? 'your to-do list' : H.listName(s, k)) };
        }
        return { say: 'No, ' + c.t + (c.list ? ' isn’t on ' + (c.list === 'today' ? 'your to-do list' : c.listName) : ' isn’t on your lists') };
      }
      if (c.what === 'list') {
        const items = (s.lists[c.list] || []).filter(x => !x.d);
        return { say: items.length ? c.listName + ': ' + items.slice(0, 8).map(x => x.t).join(', ') + (items.length > 8 ? ', and ' + (items.length - 8) + ' more' : '') : 'Your ' + c.listName + ' list is empty' };
      }
      if (c.what === 'morning') {
        const d = new Date(), w = await weatherFor(s.settings).catch(() => ({})), v = await dayNow(uid), bits = [];
        bits.push((d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening') + (nameFor(uid) ? ' ' + nameFor(uid) : '') + '. It’s ' + sayTime(H.hhmm(d.getHours() * 60 + d.getMinutes())));
        if (w && w.ok) bits.push(`${w.temp} degrees and ${skyWords(w.code)}, high ${w.hi}${w.rain >= 40 ? ', ' + w.rain + ' percent chance of rain or snow' : ''}`);
        const al = (await alertsFor(uid).catch(() => ({ list: [] }))).list.filter(x => x.kind !== 'statement');
        if (al.length) bits.push(al[0].name + ' in effect');
        if (v.phase === 'before' || v.phase === 'soon') bits.push('Work at ' + sayTime(v.shift.start) + ', leave by ' + sayTime(H.hhmm(v.leaveM)) + (v.extra ? ', with ' + v.extra + ' extra minutes for the roads' : '') + (v.scrape ? '. The windshield needs scraping' : ''));
        else if (v.phase === 'working') bits.push('You’re at work until ' + sayTime(H.hhmm(v.endM)));
        else bits.push(v.phase === 'done' ? 'Work is done for today' : 'No work today');
        if (v.events.length) bits.push(v.events.map(e => e.t + (e.time ? ' at ' + sayTime(e.time) : '')).join(', '));
        const m = o.noMoney ? { hidden: true } : await moneyFor(uid).catch(() => ({}));
        if (!m.hidden) { const b = H.billList(s, m.budget && m.budget.bills, today(), 2).filter(x => !x.paid); if (b.length) bits.push(b.map(x => x.n).join(' and ') + (b.length > 1 ? ' are' : ' is') + ' due soon'); }
        const left = s.lists.today.filter(x => !x.d).length; if (left) bits.push(left + ' thing' + (left > 1 ? 's' : '') + ' on your list');
        return { say: bits.join('. ') + '.' };
      }
      if (c.what === 'weather' && c.when) {
        const w = await weatherFor(s.settings); if (!w.ok) return { say: 'I can’t get the weather right now.' };
        if (c.when === 'day') {   // one weekday from the days ahead; today's own weekday is the weather now
          const d = w.days.find(x => x.date && new Date(x.date + 'T12:00').getDay() === c.on);
          if (d) return { say: `${dayName(d.date)}: ${skyWords(d.code)}, high ${d.hi}, low ${d.lo}${d.rain >= 30 ? ', ' + d.rain + ' percent chance of rain or snow' : ''}.` };
          if (new Date(today() + 'T12:00').getDay() !== c.on) return { say: 'I only have the weather for the next ' + w.days.length + ' days.' };
          return { say: `It’s ${w.temp} degrees and ${skyWords(w.code)}, feels like ${w.feels}. High ${w.hi}, low ${w.lo}${w.rain >= 30 ? ', ' + w.rain + ' percent chance of rain or snow' : ''}.` };
        }
        if (c.when === 'tomorrow') { const d = w.days[0] || {}; return { say: `Tomorrow: ${skyWords(d.code)}, high ${d.hi}, low ${d.lo}${d.rain >= 30 ? ', ' + d.rain + ' percent chance of rain or snow' : ''}.` }; }
        return { say: w.days.slice(0, 5).map(d => dayName(d.date) + ' ' + skyWords(d.code) + ', high ' + d.hi).join('. ') + '.' };
      }
      if (c.what === 'alerts') { const al = (await alertsFor(uid).catch(() => ({ list: [] }))).list; return { say: al.length ? al.map(x => x.name + (x.area ? ' for ' + x.area : '')).join('. ') + '.' : 'No weather warnings right now.' }; }
      if (c.what === 'weather') { const w = await weatherFor(s.settings); return { say: w.ok ? `It’s ${w.temp} degrees and ${skyWords(w.code)}, feels like ${w.feels}. High ${w.hi}, low ${w.lo}${w.rain >= 30 ? ', ' + w.rain + ' percent chance of rain or snow' : ''}.` : 'I can’t get the weather right now.' }; }
      if (c.what === 'afford') {   // "can I afford 300": Budget it's money calendar with that purchase today
        const m = await moneyFor(uid).catch(() => ({})); if (m.hidden) return { say: 'Money is hidden in company mode.' };
        const link = linkOf(uid, 'budget'); if (!link) return { say: 'Link Budget it and I can tell you' };
        try {
          const r = await askApp(link, 'can_i_afford', { amount: c.amount }), d = r.data, low = d && d.low;
          if (!d || !low || typeof low.bal !== 'number' || !H.okDate(low.date)) return { say: r.text.split('\n')[0].slice(0, 200) };
          const far = Math.round((new Date(low.date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);   // a day more than a week out is said with its month
          const on = far <= 0 ? 'today' : far < 7 ? 'on ' + dayName(low.date) : 'on ' + new Date(low.date + 'T12:00').toLocaleDateString('en-CA', { month: 'long' }) + ' ' + ordinal(+low.date.slice(8)), at = (low.bal < 0 ? 'minus ' : '') + sayDollars(Math.abs(Math.round(low.bal)));
          return { say: d.comfy ? 'Yes, comfortably. After it, the lowest your chequing gets is ' + at + ', ' + on : d.ok ? 'Yes, but it gets tight. Your chequing would dip to ' + at + ' ' + on : 'Not without going below zero. Your chequing would be at ' + at + ' ' + on };
        } catch { return { say: 'I can’t reach Budget it right now' }; }
      }
      if (c.what === 'money') {
        const m = await moneyFor(uid); if (m.hidden) return { say: 'Money is hidden in company mode.' };
        const bits = []; if (m.split && m.split.ok) bits.push('Split it: ' + m.split.big + ' ' + (m.split.sub || '')); if (m.budget && m.budget.ok) bits.push('Budget it: ' + m.budget.big + ' ' + (m.budget.sub || '').split(' · ')[0]);
        return { say: bits.length ? bits.join('. ') : 'Split it and Budget it aren’t linked yet.' };
      }
      if (c.what === 'lights') {
        const v = await lights.view(uid);
        if (!v.bulbs.length) return { say: 'No lights set up yet.' };
        // asked about one room or one light ("is the kitchen light off?"): the answer is about that one
        const t = c.target || 'all', room = t.startsWith('room:') ? t.slice(5) : '', one = t.startsWith('mac:') ? v.bulbs.find(b => b.mac === t.slice(4)) : null;
        const mine = room ? v.bulbs.filter(b => (b.room || '').toLowerCase() === room.toLowerCase()) : one ? [one] : null;
        if (mine && mine.length) {
          const on = mine.filter(b => b.now && b.now.on), name = one ? one.name : 'The ' + room + ' light' + (mine.length > 1 ? 's' : '');
          if (mine.every(b => b.gone)) return { say: name + (mine.length > 1 ? ' aren’t' : ' isn’t') + ' answering.' };
          return { say: !on.length ? name + (mine.length > 1 ? ' are' : ' is') + ' off.' : on.length === mine.length ? name + (mine.length > 1 ? ' are' : ' is') + ' on.' : on.map(b => b.name).join(', ') + (on.length > 1 ? ' are' : ' is') + ' on in the ' + room + '.' };
        }
        const on = v.bulbs.filter(b => b.now && b.now.on);
        return { say: on.length ? on.map(b => b.name).join(', ') + (on.length > 1 ? ' are' : ' is') + ' on.' : 'All the lights are off.' };
      }
      const v = await dayNow(uid), left = s.lists.today.filter(x => !x.d).length, bits = [];
      if (v.phase === 'working') bits.push('You’re at work until ' + sayTime(H.hhmm(v.endM)));
      else if (v.phase === 'before' || v.phase === 'soon') bits.push('Work at ' + sayTime(v.shift.start) + ', leave by ' + sayTime(H.hhmm(v.leaveM)));
      else bits.push(v.phase === 'done' ? 'Work is done for today' : 'No work today');
      if (v.events.length) bits.push(v.events.map(e => e.t + (e.time ? ' at ' + sayTime(e.time) : '')).join(', '));
      bits.push(left ? left + ' thing' + (left > 1 ? 's' : '') + ' on your list' : 'Your list is clear');
      return { say: bits.join('. ') + '.' };
    }
  }
  // A word Jar doesn't know: it goes on the My words list (and the Inbox), and when it's the only one, Jar asks
  // what it means right away ("Did you mean light?"), learns the answer and does what you asked.
  if (o.laptop && words) {
    const ctx = voiceCtx(uid), s0 = CMD.norm(words), unk = MW.unknownIn(MW.apply(s0, ctx.mine), CMD.known(ctx));
    for (const u of unk.slice(0, 3)) noteWord(uid, u, s0);
    if (unk.length === 1) {
      const u = unk[0], g = MW.soundsLike(u, CMD.candidates(ctx));
      return { say: g ? 'I don’t know the word “' + u + '”. Did you mean “' + g + '”? Say yes, or say the word you meant.' : 'I don’t know the word “' + u + '” yet. What does it mean? Say the word you meant, or say skip.',
        missed: true, follow: { k: 'teach', w: u, guess: g, words: s0 } };
    }
  }
  const near = words && CMD.closest(words);
  if (near) return { say: 'I heard “' + words + '”. Did you mean “' + near + '”? Say yes, or try again.', missed: true, follow: { k: 'suggest', words: CMD.norm(near) } };
  return { say: 'Sorry, I didn’t catch that. Say “' + (CMD.WAKE_NAMES[stateOf(uid).settings.wake] || 'Jarvis') + ', help” for ideas.', missed: true };
}

// ---------- your own words (mywords.js): Jar learning how you talk ----------
function teachWord(uid, heard, means, from) {
  const set = stateOf(uid).settings, h = CMD.norm(heard), m = CMD.norm(means);
  const wakes = (CMD.WAKES[set.wake] || CMD.WAKES.jar).concat(['jar', 'jarvis', 'the wake word', 'wake word', 'your name']);
  const role = wakes.includes(m) ? 'call' : MW.roleOf(m, voiceCtx(uid));
  try { const msg = applyOp(uid, 'words.teach', { heard: h, means: m, role, from }); changed(uid); return msg; } catch (e) { return e.message; }
}
// A word it didn't know: on the list, and the first few in the Inbox too, so you can teach it later
function noteWord(uid, w, said) {
  let r = ''; try { r = applyOp(uid, 'words.heard', { w, said }); } catch { return; }
  if (r === 'new' && (stateOf(uid).inbox || []).filter(x => !x.done && /^jar-word:/.test(x.key || '')).length < 5) {
    try { applyOp(uid, 'inbox.add', { t: 'What does “' + w + '” mean?', kind: 'todo', from: 'Jar', key: 'jar-word:' + w,
      note: (CMD.WAKE_NAMES[stateOf(uid).settings.wake] || 'Jarvis') + ' heard “' + said + '” and didn’t know “' + w + '”. Teach it in Settings, Voice, My words, or say: ' + (CMD.WAKE_NAMES[stateOf(uid).settings.wake] || 'Jarvis') + ', ' + w + ' means …' }); } catch {}
  }
  if (r) changed(uid);
}
// Voice training: twelve everyday sentences, read out the way you talk. What whisper wrote is compared with what the
// sentence says, and every difference becomes one of your words ("lights of" -> "lights off", "jaw" wakes Jar).
// Nothing is recorded: only the words whisper wrote, and (when the model is here) the voice print numbers.
function trainPhrases(uid) {
  const ctx = voiceCtx(uid), W = CMD.WAKE_NAMES[stateOf(uid).settings.wake] || 'Jar', room = (ctx.rooms || [])[0] || 'bedroom';
  return ['turn on the lights', 'turn off the ' + room.toLowerCase() + ' lights', 'set the lights to fifty percent', 'make the lights warm white', 'what’s the weather tomorrow',
    'set an alarm for six thirty', 'remind me in twenty minutes to check the oven', 'play some music', 'turn off the TV', 'what’s on my shopping list', 'when do I work next', 'good night']
    .map(x => W + ', ' + x);
}
const trainView = t => t ? { i: t.i, of: t.list.length, say: t.list[t.i], learned: t.learned.length } : null;
const noWake = x => x.replace(/^\w+, /, '');
function trainStart(uid) {
  const w = heardWait.get(uid) || {}; heardWait.set(uid, w);
  const list = trainPhrases(uid);
  w.train = { i: 0, list, tries: 0, prints: [], right: 0, learned: [], until: Date.now() + 120e3 }; w.follow = null;
  return { say: 'Let’s learn how you talk. Read each sentence out loud, the way you normally talk to me. ' + (screensOf(uid) ? 'The first one is on the screen.' : 'Say the wake word, then: ' + noWake(list[0])), do: { train: trainView(w.train) } };
}
function trainEnd(uid, stopped) {
  const w = heardWait.get(uid) || {}, t = w.train; w.train = null;
  if (!t) return { say: 'There’s no voice training going on.', do: { train: null } };
  if (t.prints.length >= 5) learnVoice(uid, t.prints, false);   // a fresh voice print for "only my voice", which stays as it was
  if (t.i) { applyOp(uid, 'words.trained', { said: t.i, right: t.right, learned: t.learned.length }); changed(uid); }
  const ex = t.learned.slice(0, 2).map(f => f.call ? '“' + f.heard + '” for ' + (CMD.WAKE_NAMES[stateOf(uid).settings.wake] || 'Jarvis') : '“' + f.heard + '” for ' + f.means).join(' and ');
  const what = t.learned.length ? 'I learned ' + t.learned.length + (t.learned.length > 1 ? ' ways' : ' way') + ' you say things, like ' + ex + '. They’re in Settings, Voice, My words.'
    : t.i ? 'I heard you well, so there was nothing to change.' : '';
  return { say: ((stopped ? 'Okay, training stopped. ' : 'All done. ') + what).trim(), do: { train: null } };
}
async function trainStep(uid, w, text, via, print) {
  const t = w.train, set = stateOf(uid).settings, ctx = voiceCtx(uid), now = Date.now();
  const got = CMD.norm(text).replace(/^((hey|hi|ok|okay|oh|um|uh|so) )+/, ''), rest = CMD.wake(got, set.wake, callsOf(uid)).rest;
  const c = CMD.teachIn(rest);
  if ((c && c.kind === 'train' && c.act === 'stop') || /^(stop|cancel|quit|enough|thats enough|never ?mind)$/.test(rest)) return finish(uid, w, Object.assign({ heard: rest }, trainEnd(uid, true)));
  const wake = CMD.norm(CMD.WAKE_NAMES[set.wake] || 'jar');
  let exp = CMD.norm(t.list[t.i]);
  if (via === 'after-wake') exp = exp.split(' ').slice(1).join(' ');   // "Jar", a pause, then the rest: whisper got only the rest
  const next = say => { t.until = now + 120e3; return finish(uid, w, { heard: got, say: say + (screensOf(uid) || t.i >= t.list.length ? '' : ' Say the wake word, then: ' + noWake(t.list[t.i])), do: { train: trainView(t) } }); };
  if (got.split(' ').length < Math.ceil(exp.split(' ').length / 2) && ++t.tries < 2) return next('I didn’t catch all of that. Try that one again.');
  const known = CMD.known(Object.assign({}, ctx, { mine: [] })), fixes = MW.align(exp, got, via === 'after-wake' ? '' : wake, x => known.has(x));
  const learned = [];
  for (const f of fixes) {
    if (f.call) continue;   // never another way to say the wake word: training saved "jum" and "jarl" for Jar, and its own voice with them
    const msg = (() => { try { return applyOp(uid, 'words.teach', { heard: f.heard, means: f.means, role: f.call ? 'call' : MW.roleOf(f.means, ctx), from: 'training' }); } catch (e) { return ''; } })();
    if (msg && !/^Kept/.test(msg) && !t.learned.some(x => x.heard === f.heard)) { t.learned.push(f); learned.push(f); }
  }
  const plural = x => x.replace(/s\b/g, '');
  if (plural(got) === plural(exp)) t.right++;
  if (print) t.prints.push(print);
  t.i++; t.tries = 0;
  if (learned.length) changed(uid);
  if (t.i >= t.list.length) return finish(uid, w, Object.assign({ heard: got }, trainEnd(uid, false)));
  return next(plural(got) === plural(exp) ? 'Perfect. Next one.' : learned.length ? 'Got it. I learned ' + learned.map(f => '“' + f.heard + '”').join(' and ') + '. Next one.' : 'Got it. Next one.');
}

// ---------- the always-on listener: hears every sentence, acts only after the wake word ----------
// It works with the screen dark or the page closed; open screens show what it heard and say the answer.
let listenerSeen = 0, listenerAssist = false;   // assist: it has openWakeWord and whisper running too
const listenerAlive = () => Date.now() - listenerSeen < 90e3;
const heardWait = new Map();   // uid -> { woke: until, confirm: until }
function ownerUid() { const e = Object.entries(users.users); const o = e.find(([, u]) => u.owner) || e[0]; return o ? o[0] : null; }
// Whisper sometimes adds words it wasn't told: its old hint sentences, or Home it's own question heard through the
// speaker. These go before choosing what was said.
const WHISPER_LEAKS = ['jar turn on the lights', 'set an alarm for 6 30 am', 'remind me at 5 pm', 'play music on the tv', 'what time is it'];
// Words whisper writes when it hears "Jar". Only jar-sounding words: "Yeah" or "Okay" from the TV must not wake it.
const WAKE_SLIPS = /^(jar|jarr|jaar|jaw|jah|ja|jor|jure|joe|char|czar|tsar|jarred|jared|jars)$/;
// And when it hears "Jarvis": Jervis, Javis, Jarvus, Garvis, Charvis, Travis, Service. Vosk has already heard
// "Jarvis" by then, so both ears agreeing on a word this shape is enough.
const JARVIS_SLIPS = /^(?:(?:j|g|ch|dj|y)h?[aeiou]+r?[vfb]+[aeiou]+s+|travis|service|jarvis's|jarvises)$/;
// Did whisper hear the wake word at the very start?
// Small words that may come before it ("Okay, Jar"); anything else first and it wasn't said to Jar.
function wakeHeard(uid, text, set) {
  const s = CMD.norm(text).replace(/^((hey|hi|ok|okay|oh|um|uh|so|and|yeah|please) )+/, '');
  if (CMD.wake(s, set.wake, callsOf(uid)).woke) return true;
  return wakeSlip(s.split(' ')[0], set);
}
const wakeSlip = (word, set) => (set.wake || 'jarvis') === 'jarvis' ? JARVIS_SLIPS.test(word) : set.wake === 'jar' ? WAKE_SLIPS.test(word) || JARVIS_SLIPS.test(word) : false;
// The TV: is it on (asked at most every 30 seconds), and turning it down while you talk, like Alexa does
const tvSeen = new Map();   // uid -> { on, at, busy }
function tvOn(uid) {
  const t = tvSeen.get(uid) || { on: false, at: 0 }; tvSeen.set(uid, t);
  if (!t.busy && Date.now() - t.at > 30e3 && devices.has(uid)) { t.busy = true; devices.tvPower(uid).then(p => { t.on = p === 'on'; }).catch(() => {}).finally(() => { t.at = Date.now(); t.busy = false; }); }
  return t.on;
}
const ducked = new Map();   // uid -> timer
// The moment the wake word is heard the TV is muted, so the show isn't talking over you; when Home it has its
// answer (or after 20 seconds, whatever happens) the sound comes back. It used to go down six volume steps, one
// key press at a time, which was slow and still loud enough to be heard as part of the command.
function duck(uid) {
  if (ducked.has(uid) || !tvOn(uid) || stateOf(uid).settings.tvDuck === 'off') return;
  ducked.set(uid, setTimeout(() => unduck(uid), 20000));
  devices.tvDo(uid, 'mute').catch(() => {});
}
function unduck(uid, tvOff) {
  const t = ducked.get(uid); if (!t) return;
  clearTimeout(t); ducked.delete(uid);
  if (!tvOff) devices.tvDo(uid, 'mute').catch(() => {});
}
async function unmuteNow(uid) {   // before the TV is turned off: wait for the sound to be back
  const t = ducked.get(uid); if (!t) return;
  clearTimeout(t); ducked.delete(uid);
  await devices.tvDo(uid, 'mute').catch(() => {});
}
// Is the TV on? Asked every 30 seconds while voice is on, so the answer is already there when the wake word comes
// (it used to be asked only when a sentence arrived, so the first "Jar" with the TV on never turned it down).
setInterval(() => { try { const uid = ownerUid(); if (uid && stateOf(uid).settings.voice !== 'off' && Date.now() - listenerSeen < 10 * 60e3) tvOn(uid); } catch {} }, 30e3).unref();
function sentencesOf(text) { return String(text || '').split(/[.?!]+(?:\s+|$)|\s*,\s+(?=(?:and |then )?(?:jar|turn|set|play|cancel|what|wake|remind|stop)\b)/i).map(x => x.trim()).filter(Boolean); }
function echoOf(sentence, said) {   // most of its words are in what Home it just said
  const a = CMD.norm(sentence).split(' ').filter(Boolean), b = new Set(CMD.norm(said || '').split(' '));
  return a.length > 1 && b.size > 1 && a.filter(x => b.has(x)).length / a.length >= 0.6;
}
// Every way of reading what was heard, scored: a full template match counts most, then the old word rules,
// whisper before Vosk's word-list hearing (whisper was right far more often in Sherry's log).
function readings(uid, text, grammar, set, woke, lastSaid, plain) {
  const ctx = voiceCtx(uid), wakes = (CMD.WAKES[set.wake] || CMD.WAKES.jar).concat(callsOf(uid)).sort((a, b) => b.length - a.length), out = [];
  let kn = null; const known = () => kn || (kn = CMD.known(ctx));
  const raw = sentencesOf(text), leaks = raw.filter(x => WHISPER_LEAKS.includes(CMD.norm(x))).length;
  // two or more of the old hint sentences: whisper made it all up (it did on near silence with its old hint)
  const sents = leaks >= 2 ? [] : raw.filter(x => !echoOf(x, lastSaid));
  const tries = sents.length > 1 ? sents.concat([sents.join(' ')]) : sents;
  const consider = (t, penalty, src) => {
    let s = CMD.norm(t); if (!s) return;
    const wk = CMD.wake(s, set.wake, callsOf(uid));
    if (wk.woke) s = wk.rest;
    else if (woke || plain) { const x = wakes.find(w => (' ' + s + ' ').includes(' ' + w + ' ')); if (x) s = (s + ' ').slice((' ' + s + ' ').indexOf(' ' + x + ' ') + x.length + 1).trim(); }
    else if (!woke) return;
    const f = s.split(' '), slip = woke && f.length > 1 && wakeSlip(f[0], set);
    const variants = slip ? [[f.slice(1).join(' '), 0], [s, 0.25]] : [[s, 0]];   // "Jure, turn on light": the wake word misheard
    for (const [v, p] of variants) {
      if (!v) { out.push({ words: '', c: null, score: -0.5 - penalty - p, src, wakeOnly: true }); continue; }
      // a sentence with a word Jar doesn't know beats a lone "Jar": Jar asks what the word means
      const c = CMD.parse(v, ctx), base = c.kind === 'unknown' ? (v.includes(' ') && MW.unknownIn(MW.apply(v, ctx.mine), known()).length ? -0.4 : -1) : c.score != null ? c.score : 1;
      out.push({ words: v, c, score: base - penalty - p, src, woke: wk.woke });
    }
  };
  for (const t of tries) consider(t, 0, 'whisper');
  if (grammar) consider(grammar, 1.5, 'vosk');
  return out.sort((a, b) => b.score - a.score);
}

// woke: openWakeWord already heard the wake word ("Hey Jarvis"), so the whole sentence is the command.
// What the microphone heard stays out of the system log unless VOICE_DEBUG=1: only the outcome is logged
const VOICE_DEBUG = /^(1|yes|true|on)$/i.test(process.env.VOICE_DEBUG || '');
const heardWords = text => VOICE_DEBUG ? ' ' + JSON.stringify(text) : '';
// ---------- only my voice: a voice print from five sentences (speaker.py makes the prints on the laptop) ----------
// Only the numbers are kept, in data/voice-print.json, never a recording. VOICE_MATCH sets how alike a voice must be.
const PRINT_FILE = path.join(DATA_DIR, 'voice-print.json'), MATCH = +process.env.VOICE_MATCH || 0;
let voicePrints = {}; try { voicePrints = JSON.parse(fs.readFileSync(PRINT_FILE, 'utf8')); } catch {}
const savePrints = () => fs.writeFileSync(PRINT_FILE, JSON.stringify(voicePrints), { mode: 0o600 });
const okPrint = v => Array.isArray(v) && v.length >= 64 && v.length <= 1024 && v.every(x => typeof x === 'number' && isFinite(x)) ? v : null;
const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
function voiceMatch(uid, print) { const p = voicePrints[uid]; return p && p.mean && print && p.mean.length === print.length ? cosine(p.mean, print) : null; }
function learnVoice(uid, list, turnOn = true) {
  const n = list[0].length, mean = new Array(n).fill(0);
  for (const v of list) for (let i = 0; i < n; i++) mean[i] += v[i] / list.length;
  // How alike your own sentences are to each other sets how alike a new one must be (tested on the laptop: own
  // sentences 0.67 to 0.78, other voices up to about 0.6), between 0.4 and 0.6. VOICE_MATCH in home-it.env overrides it.
  const own = list.map((v, k) => { const rest = list.filter((_, j) => j !== k), m = v.map((_, i) => rest.reduce((a, r) => a + r[i], 0) / rest.length); return cosine(m, v); });
  const need = Math.max(0.4, Math.min(0.6, Math.min(...own) - 0.08));
  voicePrints[uid] = { mean: mean.map(x => Math.round(x * 1e5) / 1e5), n: list.length, need: Math.round(need * 100) / 100, at: Date.now() }; savePrints();
  if (turnOn) { applyOp(uid, 'settings.set', { key: 'onlyMe', value: 'on' }); changed(uid); }
}

// via: how the listener started the sentence. 'vosk' or 'oww' (it heard the wake word), 'answer' (Home it asked a
// question), 'after-wake' (the sentence after a lone "Jar"). Older listeners send nothing.
async function listenerHeard(uid, text, free, woke, grammar, via, print) {
  const r = await heard(uid, text, free, woke, grammar, via, print);
  if (!r.listen && !r.listening) unduck(uid, r.do && r.do.tvOff);
  return r;
}
async function heard(uid, text, free, woke, grammar, via, print) {
  const set = stateOf(uid).settings, w = heardWait.get(uid) || {}, now = Date.now();
  heardWait.set(uid, w);
  if (!text || set.voice === 'off') return { ok: true, ignored: true };
  const tv = tvOn(uid);
  // Voice training: every sentence said to Jar is one of the training sentences (no wake word check, no TV rule)
  if (w.train && w.train.until > now && (woke || CMD.wake(text, set.wake, callsOf(uid)).woke)) return trainStep(uid, w, text, via, print);
  if (w.train && !(w.train.until > now)) w.train = null;
  // Only my voice: a sentence that doesn't sound like the voice Home it learned is ignored (not while learning it)
  if (set.onlyMe === 'on' && print && !(w.follow && w.follow.k === 'enroll' && w.follow.until > now)) {
    const m = voiceMatch(uid, print);
    if (m != null && m < (MATCH || voicePrints[uid].need || 0.5)) { console.log('voice: ignored, not your voice (' + m.toFixed(2) + ')' + heardWords(text)); return { ok: true, ignored: true, why: 'voice' }; }
  }
  // An answer to a question nobody asked any more (or the TV talking after it): needs the wake word like anything else
  if (via === 'answer' && !(w.follow && w.follow.until > now) && !(w.confirm > now)) { woke = false; via = ''; }
  // The listener woke on "Jar": whisper must have heard it too, at the very start. The TV saying "far" or "jaw"
  // in the middle of a sentence wakes Vosk now and then; whisper hearing the whole clip catches that.
  // 'oww' is different: the wake-word listener heard "Hey Jarvis" in the sound itself, and what whisper gets is only
  // what came after it, so there is no wake word to look for (asking for one threw every such command away).
  if (woke && via === 'vosk' && !wakeHeard(uid, text, set)) {
    console.log('voice: ignored, no wake word' + heardWords(text) + (tv ? ' (TV on)' : ''));
    return { ok: true, ignored: true, why: 'wake' };
  }
  if (w.confirm > now) {   // "Start the car?" waits for a yes, no wake word needed
    const said = CMD.wake(text, set.wake, callsOf(uid)).rest, k = CMD.parse(said, voiceCtx(uid)).kind;
    // starting the car needs a clear "yes" (or "start it"), never just "okay" or "go" a noisy room might sound like
    const sure = k === 'yes' && /\b(yes|start it)\b/.test(said);
    if (sure || k === 'no' || k === 'cancel') {
      w.confirm = 0;
      const r = { heard: CMD.norm(text), say: sure ? 'Okay, tap Start on the screen' : 'Okay, the car stays off', do: sure ? { car: 'go' } : {} };
      if (k === 'yes' && !screensOf(uid)) r.say = 'Open Home it on a screen to start the car';
      return finish(uid, w, r);   // said in the same voice as every other answer (it used to be left to the screen's robot voice)
    }
  }
  // A question is waiting for its answer ("What time should I set the alarm for?"): no wake word needed
  if (w.follow && w.follow.until > now) {
    const f = w.follow, clean = sentencesOf(text).filter(x => !echoOf(x, w.lastSaid)).join(' ') || text;
    text = clean;
    const said = CMD.wake(text, set.wake, callsOf(uid)).rest || CMD.norm(text), heardG = grammar ? (CMD.wake(grammar, set.wake, callsOf(uid)).rest || CMD.norm(grammar)) : '';
    const k = CMD.parse(said, voiceCtx(uid)).kind;
    let phrase = null;
    // "I don't know the word lite. Did you mean light?": yes, another word, skip, or no
    if (f.k === 'teach' && CMD.wake(text, set.wake, callsOf(uid)).woke && k !== 'unknown') w.follow = null;   // a new command instead of an answer
    else if (f.k === 'teach') {
      const word = f.w;
      if (/^(skip|skip it|ignore|ignore it|ignore that|dont ask|never ask|never ask again)$/.test(said)) { w.follow = null; applyOp(uid, 'words.skip', { w: word }); changed(uid); return finish(uid, w, { heard: said, say: 'Okay, I’ll ignore “' + word + '”.', do: {} }); }
      if (k === 'no' && f.guess && !f.again) { f.guess = ''; f.again = true; f.until = now + 15000; return finish(uid, w, { heard: said, say: 'Okay. What did you mean?', do: {}, listen: true }); }
      if (k === 'cancel' || k === 'no') { w.follow = null; return finish(uid, w, { heard: said, say: 'Okay. It’s in Settings, Voice, My words for later.', do: {} }); }
      const means = k === 'yes' && f.guess ? f.guess : said.replace(/^(it means|i meant|i mean|that means|means|it was|it is|its|i said|the word|i wanted|i want)\s+/, '').replace(/^(the|my) (?=\w+$)/, '');
      if (!means || (k === 'yes' && !f.guess) || means.split(' ').length > 4 || means === word) {
        if (f.again) { w.follow = null; return finish(uid, w, { heard: said, say: 'Okay. You can teach me “' + word + '” in Settings, Voice, My words.', do: {} }); }
        f.again = true; f.until = now + 15000; return finish(uid, w, { heard: said, say: 'Sorry, what does “' + word + '” mean? Say just the word.', do: {}, listen: true });
      }
      w.follow = null;
      const msg = teachWord(uid, word, means, 'jar'), r = await runVoice(uid, f.words, free, { laptop: true });
      return finish(uid, w, { heard: said, say: r.missed ? msg + '.' : 'Got it. ' + (r.say || ''), do: r.missed ? {} : r.do || {} });
    }
    // "Add 40 dollars for groceries to Split it? Say yes or no." / "Split or cash?" / "Which group?"
    if (f.k === 'app-do') {
      if (k === 'yes') { w.follow = null; return finish(uid, w, { heard: said, say: await appDo(uid, f.act), do: {} }); }
      if (k === 'cancel' || k === 'no') { w.follow = null; return finish(uid, w, { heard: said, say: 'Okay, I left it', do: {} }); }
    }
    if (f.k === 'spend-where' || f.k === 'spend-group') {
      let r = null;
      if (k !== 'cancel' && k !== 'no') {
        if (f.k === 'spend-where') {
          const app = /\b(split|split it|shared|share|house|housemates?|group)\b/.test(said) ? 'split' : /\b(cash|budget|budget it|mine|just me|me)\b/.test(said) ? 'budget' : null;
          if (app) r = await spendAsk(uid, Object.assign({}, f.c, { app }));
        } else {
          const n = CMD.norm, g = f.groups.find(x => n(x) === said || said.includes(n(x)) || n(x).startsWith(said));
          if (g) r = await spendAsk(uid, Object.assign({}, f.c, { app: 'split', group: g }));
        }
      } else { w.follow = null; return finish(uid, w, { heard: said, say: 'Okay, I left it', do: {} }); }
      if (r) { w.follow = null; return finish(uid, w, { heard: said, say: r.say || '', do: {}, follow: r.follow }); }
    }
    if (k === 'cancel' || k === 'no') { w.follow = null; return finish(uid, w, { heard: said, say: 'Okay', do: {} }); }
    // learning your voice: each sentence you say adds one print, five in all
    if (f.k === 'enroll') {
      if (!print) return finish(uid, w, { heard: said, say: 'I didn’t hear enough. Say it again, a bit longer.', do: {}, follow: f });
      const list = f.prints.concat([print]);
      if (list.length < 5) return finish(uid, w, { heard: said, say: list.length === 4 ? 'One more.' : 'Got it. ' + (5 - list.length) + ' more.', do: {}, follow: { k: 'enroll', prints: list } });
      w.follow = null; learnVoice(uid, list);
      return finish(uid, w, { heard: said, say: 'Done. I’ll only answer your voice now. To undo it, say: ' + (CMD.WAKE_NAMES[set.wake] || 'Jarvis') + ', listen to everyone.', do: {} });
    }
    // "Did you mean the alarms or the lights?" / "What should I turn off?" / "Which alarm?"
    if (['choose', 'vague', 'which-alarm', 'which-remind'].includes(f.k)) {
      const ctx = voiceCtx(uid), all = /\b(all|both|every|everything|all of them)\b/.test(said);
      let c = null;
      if (f.k === 'choose') {
        c = /\b(first|1st|the first one|former)\b/.test(said) ? f.options[0] : /\b(second|2nd|last|latter)\b/.test(said) ? f.options[1]
          : f.options.find(o => CMD.topicName(o).split(' ').slice(-1)[0].replace(/s$/, '') && new RegExp('\\b' + CMD.topicName(o).split(' ').slice(-1)[0].toLowerCase().replace(/s$/, '') + 's?\\b').test(said)) || null;
      } else if (f.k === 'vague') {
        const own = CMD.parse(said, ctx);
        c = own.kind !== 'unknown' && own.kind !== 'vague' ? own : CMD.parse('turn ' + f.act + ' ' + said.replace(/^(the|my) /, 'the '), ctx);
        if (c.kind === 'unknown' || c.kind === 'vague') c = null;
      } else if (f.k === 'which-alarm') c = all ? { kind: 'alarm', act: 'off', all: true } : (x => x.kind === 'alarm' && x.act === 'off' && x.at ? x : null)(CMD.parse('cancel the ' + said.replace(/^(the|my) /, '').replace(/ (one|1|alarm)$/, '') + ' alarm', ctx));
      else if (f.k === 'which-remind') c = all ? { kind: 'remind', act: 'off', all: true } : { kind: 'remind', act: 'off', all: false, t: said.replace(/^(the|my) /, '').replace(/ (one|1|reminder)$/, '') };
      if (c) { w.follow = null; const r = await runVoice(uid, said, free, { laptop: true, parsed: Object.assign({ heard: said }, c) }); return finish(uid, w, { heard: said, say: r.say || '', do: r.do || {}, follow: r.follow }); }
    }
    const tries = [said, heardG].filter(Boolean);
    for (const t of tries) {
      const p = f.k === 'alarm' ? 'set an alarm for ' + t : f.k === 'timer' ? 'timer ' + t : f.k === 'remind-time' ? 'remind me to ' + f.t + ' ' + (/^(in|at|on|tomorrow|tonight)\b/.test(t) ? t : 'at ' + t) + (f.day && !/\b(tomorrow|tonight|today|morning|afternoon|evening|night)\b/.test(t) ? ' ' + f.day : '') : f.k === 'remind-what' ? 'remind me ' + t : f.k === 'suggest' && k === 'yes' ? f.words : null;
      if (!p) continue;
      // a string of numbers is not a time: whisper wrote "5.48.8.5.45.N" out of noise once, and it became a 5:48 alarm
      if ((f.k === 'alarm' || f.k === 'timer' || f.k === 'remind-time') && (t.match(/\d+/g) || []).length > 4) continue;
      const c = CMD.parse(p, voiceCtx(uid));
      if (f.k === 'alarm' && c.kind === 'alarm' && (c.at || c.inMin != null)) { phrase = p + (f.music ? ' with music' : '') + (f.tomorrow && !/tomorrow/.test(p) ? ' tomorrow' : ''); break; }
      if (f.k === 'timer' && c.kind === 'timer' && c.min) { phrase = p; break; }
      if (f.k === 'remind-time' && c.kind === 'remind' && !c.need) { phrase = p; break; }
      if (f.k === 'remind-what') { phrase = c.kind === 'remind' && !c.need ? p : null; if (!phrase) { w.follow = { k: 'remind-time', t: t.replace(/^(to|that|about)\s+/, ''), until: Date.now() + 15000 }; return finish(uid, w, { heard: t, say: 'When should I remind you?', do: {}, listen: true }); } break; }
      if (f.k === 'suggest') { phrase = p; break; }
    }
    if (phrase) { w.follow = null; const r = await runVoice(uid, CMD.norm(phrase), free, { laptop: true }); return finish(uid, w, { heard: said, say: r.say || '', do: r.do || {}, follow: r.follow }); }
    // not an answer but a new command ("Start the car" while it waits for a timer length): drop the question
    if (CMD.wake(text, set.wake, callsOf(uid)).woke || !['unknown', 'yes', 'no'].includes(k)) w.follow = null;
    else {
    if (!CMD.wake(text, set.wake, callsOf(uid)).woke && f.k !== 'suggest' && !f.again) {   // didn't catch the answer: ask once more
      f.again = true; f.until = now + 15000;
      const again = { alarm: 'Sorry, what time? Like 6 30 am.', timer: 'Sorry, how long? Like 10 minutes.', choose: 'Sorry, which one?', vague: 'Sorry, the lights, the TV, the PS5, or the music?',
        'which-alarm': 'Sorry, which alarm? Say the time, or all of them.', 'which-remind': 'Sorry, which reminder? Or say all of them.',
        'app-do': 'Sorry, yes or no?', 'spend-where': 'Sorry, split or cash?', 'spend-group': 'Sorry, which group? ' + (f.groups || []).slice(0, 4).join(', or ') + '?' }[f.k] || 'Sorry, when? Like at 5 pm, or in 20 minutes.';
      return finish(uid, w, { heard: said, say: again, do: {}, listen: true });
    }
    w.follow = null;
    }
  }
  const wk = CMD.wake(text, set.wake, callsOf(uid));
  if (!woke && !wk.woke && !(w.woke > now)) return { ok: true, ignored: true };
  if (!woke && wk.woke && !wk.rest) { w.woke = now + 7000; tell(uid, 'voice', { listening: true }); return { ok: true, listening: true, screens: screensOf(uid) }; }
  const plain = !woke && !wk.woke;   // the sentence after a lone "Jar"
  w.woke = 0;
  // Choose what was said: whisper's sentences first, Vosk's word-list hearing only when whisper's make no sense
  const all = readings(uid, text, woke ? grammar : '', set, woke, w.lastSaid, plain), best = all[0];
  // "Yeah" right after the wake word, with nothing asked: whisper heard the wake word itself ("Jar" as "Yeah")
  if (!best || best.wakeOnly || (woke && best.score < 0 && CMD.norm(text).split(' ').length <= 1) || (woke && best.c && best.c.kind === 'yes' && best.words.split(' ').length <= 1)) {   // only "Jar" (or "Yeah"): listen for the rest
    if (woke) { w.woke = now + 7000; tell(uid, 'voice', { listening: true }); return { ok: true, listening: true, screens: screensOf(uid) }; }
    return { ok: true, ignored: true };
  }
  let words = best.words, parsed = best.c;
  // With the TV on, only a clear, whole command counts: no guesses and no "did you mean" from TV talk
  if (tv && woke && via && !(parsed && parsed.score != null) && !(parsed && ['car', 'yes', 'no', 'cancel', 'music', 'todo', 'remind'].includes(parsed.kind))) {
    console.log('voice: ignored with the TV on' + heardWords(text));
    return { ok: true, ignored: true, why: 'tv' };
  }
  if (best.src === 'vosk') free = free || text;
  // The car never starts from a guess: both hearings must say so
  if (woke && grammar && parsed && parsed.kind === 'car' && parsed.act === 'start' && ![text, grammar].every(t => /\b(car|engine|elantra|hyundai)\b/.test(CMD.norm(t)))) { words = ''; parsed = null; }
  console.log('voice:', JSON.stringify(VOICE_DEBUG ? { whisper: text, vosk: grammar || '', used: words, from: best.src, kind: parsed ? parsed.intent || parsed.kind : '' } : { from: best.src, kind: parsed ? parsed.intent || parsed.kind : 'none' }));
  const r = await runVoice(uid, words, free, { laptop: true, parsed: parsed && parsed.kind !== 'unknown' ? parsed : null, print });
  return finish(uid, w, { heard: words, say: r.say || '', do: r.do || {}, follow: r.follow });
}
// Says the answer (Piper when it's running), tells the screens, and keeps a question open for its answer.
async function finish(uid, w, out) {
  const set = stateOf(uid).settings, now = Date.now();
  if (out.do.car === 'confirm') {   // the screens get { car: 'go' } only after the yes
    if (screensOf(uid)) { w.confirm = now + 12000; out.do = { car: 'confirm' }; }
    else { out.say = 'Open Home it on a screen to start the car'; out.do = {}; }
  }
  if (out.follow) { w.follow = Object.assign({}, out.follow, { until: now + 15000 }); out.listen = true; }
  if (out.say) w.lastSaid = out.say;
  delete out.follow;
  const screens = screensOf(uid);
  // Piper (the natural voice) answers whenever it's running, screen on or off; open screens then stay quiet.
  // Without Piper, an open screen speaks, and with no screen the laptop's system voice does.
  const talk = out.say && set.talk !== 'off', piper = talk && await piperUp();
  let done = null;
  if (talk && (piper || !screens)) { done = sayAloud(out.say); out.spoken = true; }
  tell(uid, 'voice', out);
  // Let it finish speaking before the listener gets its answer back and listens again, so it never hears itself.
  // (Only questions used to wait. After anything else the microphone was open again 0.3 s later, while Home it
  // was still talking, and its own "Sorry, I didn't catch that" came back in as a new command, over and over.)
  if (done) await Promise.race([done, new Promise(r => setTimeout(r, 15000))]);
  if (out.listen) tell(uid, 'voice', { listening: true });
  return { ok: true, ...out, screens, spoken: !!out.spoken };
}

// ---------- a calendar link (Apple, Google, Outlook): read every 15 minutes, the next 60 days kept ----------
const ICS = require('./ics');
const SAFE = require('./safefetch');
const CAL_PRIVATE = /^(1|yes|true|on)$/i.test((process.env.CAL_PRIVATE || '').trim());
const calCache = new Map();   // uid|url -> { url, at, rows, state: 'ok' | 'wait' | 'fail', busy }
// The first link (Settings, Calendar) and any more added with a name and a colour (H.OPS cal.add)
const calList = uid => { const s = stateOf(uid); return [s.settings.calUrl ? { id: 'main', name: '', url: s.settings.calUrl, color: '' } : null].concat(s.cals || []).filter(Boolean); };
// -> { rows, state (of the first link, as before), cals: [{ id, state }] }
function calFor(uid) {
  const list = calList(uid), rows = [], cals = [];
  for (const c of list) {
    const key = uid + '|' + c.url; let hit = calCache.get(key);
    if (!hit) { calCache.set(key, hit = { url: c.url, at: 0, rows: [], state: 'wait' }); if (calCache.size > 60) calCache.delete(calCache.keys().next().value); }
    if (!hit.busy && Date.now() - hit.at > 15 * 60e3) refreshCal(uid, hit, key);
    for (const r of hit.rows) rows.push(c.name ? { ...r, cal: c.name, color: c.color } : r);
    cals.push({ id: c.id, state: hit.state });
  }
  return { rows, state: list[0] && list[0].id === 'main' ? cals[0].state : '', cals };
}
async function refreshCal(uid, hit, key) {
  hit.busy = true; hit.at = Date.now();
  const before = JSON.stringify(hit.rows) + hit.state;
  try {
    // A typed link is never followed to this computer or the home network (safefetch.js), unless CAL_PRIVATE=yes says the calendar lives there
    const r = await SAFE.getText(hit.url, { timeout: 15000, max: 2e6, allowPrivate: CAL_PRIVATE, headers: { 'User-Agent': 'home-it' } });
    if (!r.ok) throw new Error('calendar ' + r.status);
    const text = r.text;
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('not a calendar');
    hit.rows = ICS.read(text, today(), H.addDays(today(), 60)); hit.state = 'ok';
  } catch (e) { hit.state = hit.rows.length ? 'ok' : 'fail'; hit.at = Date.now() - 13 * 60e3; }   // try again in a couple of minutes
  hit.busy = false;
  if (calCache.get(key) === hit && JSON.stringify(hit.rows) + hit.state !== before) changed(uid);
}

// ---------- weather: asked at most every 15 minutes per place, and the last answer is kept if the internet drops ----------
const weatherCache = new Map();   // 'lat,lon' -> { at, data }
const getJson = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'home-it' } }); if (!r.ok) throw new Error('weather ' + r.status); return r.json(); };
async function weatherFor(set) {
  const key = set.lat + ',' + set.lon, hit = weatherCache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60e3) return hit.data;
  try {
    const q = new URLSearchParams({ latitude: set.lat, longitude: set.lon, timezone: 'auto', forecast_days: '8', past_days: '1',   // yesterday too, for the overnight low the car plan uses
      current: 'temperature_2m,apparent_temperature,weather_code,is_day',
      hourly: 'temperature_2m,weather_code,precipitation_probability',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max' });
    const j = await getJson(WEATHER_URL + '?' + q), c = j.current || {}, d = j.daily || {}, h = j.hourly || {};
    const hm = t => String(t || '').slice(11, 16), now = String(c.time || '').slice(0, 13);
    const from = Math.max(0, (h.time || []).findIndex(t => t.slice(0, 13) >= now));
    // with yesterday in the answer, today is no longer the first day: find it by date
    const d0 = Math.max(0, (d.time || []).indexOf(String(c.time || '').slice(0, 10)));
    const day = k => (d[k] || []).slice(d0);
    const past = (h.temperature_2m || []).slice(Math.max(0, from - 10), from + 1).filter(Number.isFinite);
    const data = {
      ok: true, at: Date.now(), city: set.city,
      temp: Math.round(c.temperature_2m), feels: Math.round(c.apparent_temperature), code: c.weather_code, day: c.is_day !== 0,
      hi: Math.round(day('temperature_2m_max')[0]), lo: Math.round(day('temperature_2m_min')[0]), rain: day('precipitation_probability_max')[0] ?? null,
      nightLo: past.length >= 6 ? Math.round(Math.min(...past)) : null,
      nightLoAgo: past.length >= 6 ? past.length - 1 - past.lastIndexOf(Math.min(...past)) : null,   // hours since that low: the car warms back up with the air
      sunrise: hm(day('sunrise')[0]), sunset: hm(day('sunset')[0]),
      days: day('time').slice(1, 8).map((t, i) => ({ date: t, code: day('weather_code')[i + 1], hi: Math.round(day('temperature_2m_max')[i + 1]), lo: Math.round(day('temperature_2m_min')[i + 1]), rain: day('precipitation_probability_max')[i + 1] ?? null })),
      tomorrow: { code: day('weather_code')[1], hi: Math.round(day('temperature_2m_max')[1]), lo: Math.round(day('temperature_2m_min')[1]) },
      hours: (h.time || []).slice(from, from + 24).map((t, i) => ({ t: hm(t), temp: Math.round(h.temperature_2m[from + i]), code: h.weather_code[from + i], rain: h.precipitation_probability?.[from + i] ?? null }))
    };
    if (!Number.isFinite(data.temp)) throw new Error('weather came back empty');
    weatherCache.set(key, { at: Date.now(), data });
    if (weatherCache.size > 50) weatherCache.delete(weatherCache.keys().next().value);
    return data;
  } catch (e) {
    if (hit) return { ...hit.data, stale: true };
    return { ok: false, city: set.city };
  }
}
async function findCity(name) {
  const j = await getJson(GEOCODE_URL + '?' + new URLSearchParams({ name, count: '1', language: 'en', format: 'json' }));
  const r = j.results && j.results[0]; if (!r) return null;
  return { city: [r.name, r.admin1].filter(Boolean).join(', ').slice(0, 60), lat: Math.round(r.latitude * 1e4) / 1e4, lon: Math.round(r.longitude * 1e4) / 1e4 };
}

// ---------- the bedroom screen: a one-time address that signs it in and keeps it signed in ----------
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
function kioskLink(uid) {
  const t = crypto.randomBytes(24).toString('base64url');
  users.kiosk = users.kiosk || {};
  for (const [k, v] of Object.entries(users.kiosk)) if (v.exp < Date.now() || v.uid === uid) delete users.kiosk[k];
  users.kiosk[sha(t)] = { uid, exp: Date.now() + 30 * 60e3 }; saveUsers();
  return '/kiosk?t=' + t;
}

// The work alarm as the Alarms page shows it: off, set, or removed for that one morning
function workPlan(uid) {
  const s = stateOf(uid), p = plans.nextWork(uid), a = alarms.list(uid, 'alarm').find(x => x.auto === 'work');
  return { on: s.settings.wakeWork === 'on', next: p ? { date: p.date, start: p.start, at: p.at, earlier: p.earlier } : null, alarm: a ? { id: a.id, at: a.at } : null, skipped: !!(p && s.plan && s.plan.skip === p.date) };
}

async function handle(req, res) {
  // Laptop commands (node server.js set-password NAME ...) reach the running app here. Only from this computer,
  // never through a tunnel or proxy, and only with the secret from data/server.lock.
  if (req.url === '/api/local/cli') {
    const tok = Buffer.from(String(req.headers['x-local-token'] || '')), want = Buffer.from(localToken || '');
    const direct = isLocal(req.socket.remoteAddress) && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'];
    if (req.method !== 'POST' || !direct || !want.length || tok.length !== want.length || !crypto.timingSafeEqual(tok, want)) return send(res, 404, { error: 'not found' });
    return send(res, 200, localCommand(await readBody(req)));
  }
  // The always-on listener (voice-listener.py) runs beside the app on this computer and passes on what it heard.
  if (req.url === '/api/local/voice' || req.url === '/api/local/voice/words') {
    const tok = Buffer.from(String(req.headers['x-local-token'] || '')), want = Buffer.from(localToken || '');
    if (!isDirect(req) || !want.length || tok.length !== want.length || !crypto.timingSafeEqual(tok, want)) return send(res, 404, { error: 'not found' });
    const uid = ownerUid(); if (!uid) return send(res, 409, { error: 'No one has signed up yet.' });
    listenerSeen = Date.now(); listenerAssist = req.headers['x-assist'] === '1';
    if (req.url === '/api/local/voice/words') { const set = stateOf(uid).settings; const wake = set.wake || 'jarvis'; tvOn(uid); return send(res, 200, { words: CMD.vocab(voiceCtx(uid)), wake, name: CMD.WAKE_NAMES[wake] || 'Jarvis', wakeWords: (CMD.WAKES[wake] || CMD.WAKES.jar).concat(callsOf(uid)), heyJarvis: wake === 'jarvis' || wake === 'jar', on: set.voice !== 'off', screens: screensOf(uid) }); }
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    const b = await readBody(req);
    if (b.hearing === true) {
      // Home it is talking (an answer, an alarm, a reminder): what the microphone caught is its own voice
      if (isTalking()) return send(res, 200, { ok: true, speaking: true, screens: screensOf(uid), tv: tvOn(uid) });
      tell(uid, 'voice', { listening: true }); duck(uid); return send(res, 200, { ok: true, screens: screensOf(uid), tv: tvOn(uid) });
    }   // whisper is taking in a sentence: screens glow
    return send(res, 200, await listenerHeard(uid, H.text(b.text, 200), H.text(b.free, 200), b.woke === true, H.text(b.grammar, 200), H.text(b.via, 20), okPrint(b.print)));
  }
  if (req.url === '/alexa') return alexa.http(req, res);   // Amazon's Alexa, signed by Amazon (alexa.js)
  if (req.url === '/alexa/home') return alexaHome.http(req, res);   // Alexa devices, from your Lambda (alexa-home.js)
  const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method;
  if (fromElsewhere(req, p)) return send(res, 403, { error: 'That came from another website, so it was stopped. Open Home it itself and try again.' });
  if (await mcp.handle(req, res)) return;   // AI assistants (mcp.js)
  if (await extras.handleKeyed(req, res, p, m, url, readBody)) return;   // the iPhone glance and share sheet, each with its own key (extras.js)
  const ses = sessionOf(req), uid = ses ? ses.uid : null;
  // Tells the updater (and anyone checking on the laptop) that the app is up and can read its data.
  // The version and backup details are for this computer only: the internet just hears that it's up.
  if (p === '/api/health' && m === 'GET') return send(res, 200, isDirect(req) ? { ok: true, version: VERSION, backup: lastBackup } : { ok: true });
  if (PUBLIC_FILES.has(p)) return file(res, p.slice(1), null, p === '/sw.js' ? 'no-cache' : 'public, max-age=86400');
  if (p === '/home.js') return file(res, 'home.js', null, 'no-cache', __dirname);
  if (p === '/voice.js') return file(res, 'voice.js', null, 'no-cache');
  // Home it 2: the screens drawn with the Home iT design system (public/ds holds its tokens, styles, script and fonts)
  if (p === '/screen.js' || p === '/screen.css') return file(res, p.slice(1), null, 'no-cache');
  if (/^\/ds\/(tokens\.css|bundle\.css|bundle\.js)$/.test(p)) return file(res, p.slice(1), null, 'no-cache');
  if (/^\/ds\/fonts\/[A-Za-z-]+\.woff2$/.test(p)) return file(res, p.slice(1), null, 'public, max-age=604800');
  if (p === '/commands.js' || p === '/intents.js' || p === '/mywords.js') return file(res, p.slice(1), null, 'no-cache', __dirname);
  if (p === '/login' && m === 'GET') return file(res, 'login.html');
  if (p === '/api/login' && m === 'POST') {
    const { name, password } = await readBody(req);
    const wait = tooManyTries(req); if (wait) return send(res, 429, { error: wait });
    const id = await checkLogin(req, name, password);
    if (!id) return send(res, 401, { error: 'That name and password don’t match.' });
    // a sign-in code is on for this person: the password was step one, the code is step two (accounts.js)
    if (accounts.needsCode(id)) return send(res, 200, { need: 'code', ticket: accounts.codeTicket(id) });
    signedIn(req, id);
    newSession(req, res, id, SESSION_DAYS);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/logout') {
    const was = cookies(req).hi;
    if (sessionDrop(users, was)) saveUsers();
    // this sign-in's live streams end with it
    if (was) { const k = sessionKey(was); for (const [r2] of listeners) if (streamToken.get(r2) === k) { try { r2.end(); } catch {} listeners.delete(r2); streamToken.delete(r2); } }
    // the phone's offline copy of the screen goes too (Clear-Site-Data, and login.html tells the service worker)
    setCookie(req, res, '', 0); res.writeHead(302, { Location: '/login', 'Clear-Site-Data': '"cache"' }); return res.end();
  }
  if (p === '/kiosk' && m === 'GET') {
    const k = sha(String(url.searchParams.get('t') || '')), hit = users.kiosk && users.kiosk[k];
    // It signs a screen in for ten years, so it only works on this computer itself, never through the tunnel
    if (!isDirect(req)) return send(res, 403, 'Open this link on the Home it computer itself (http://localhost).', 'text/plain; charset=utf-8');
    if (tooManyTries(req) || !hit || hit.exp < Date.now() || !users.users[hit.uid]) { noteMiss(req); return send(res, 404, 'That link has expired or was already used. Make a new one with: node server.js kiosk-link NAME', 'text/plain; charset=utf-8'); }
    delete users.kiosk[k];
    newSession(req, res, hit.uid, KIOSK_DAYS, { kiosk: true });
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }); return res.end();
  }
  // The bedroom screen: what it does only while your phone is home (see kioskNeedsPhone)
  if (ses && ses.kiosk && await kioskNeedsPhone(req, p, m, url)) { const n = await devices.phoneNear(uid); if (!n.near) return send(res, 403, { error: n.why }); }
  // The at-home rule: what the bedroom screen holds back until the PIN (lock.js)
  if (ses && ses.kiosk && p.startsWith('/api/')) {
    const lv = lock.level(uid);
    if (lv !== 'open' && LOCK.heldBack(lv, p, m, m === 'POST' ? await readBody(req) : null)) return send(res, 423, { error: lv === 'locked' ? 'Enter your PIN to use the screen.' : 'That one needs your PIN.', locked: true, level: lv });
  }
  if (await accounts(req, res, url, uid)) return;   // invites, email, Google, password reset (accounts.js)
  if (!uid) {
    if (p.startsWith('/api/')) return send(res, 401, { error: 'signed out' });
    res.writeHead(302, { Location: '/login' }); return res.end();
  }
  const me = users.users[uid];
  if (!me.lastSeen || Date.now() - me.lastSeen > 3600e3) { me.lastSeen = Date.now(); saveUsers(); }
  if (p === '/' || p === '/index.html') return file(res, 'screen.html', null, 'private, no-cache');   // the bedside display
  if (p === '/phone') return file(res, 'remote.html', null, 'private, no-cache');   // the phone's own screen
  // The old screens are gone; old bookmarks land on the new ones
  if (p === '/classic' || p === '/classic-phone') { res.writeHead(302, { Location: p === '/classic' ? '/' : '/phone' }); return res.end(); }
  if (p === '/api/state' && m === 'GET') return send(res, 200, viewFor(uid, req));
  if (p === '/api/op' && m === 'POST') {
    const { op, args } = await readBody(req);
    const msg = applyOp(uid, String(op || ''), args);
    changed(uid);
    return send(res, 200, { ok: true, msg, ...viewFor(uid, req) });
  }
  if (p === '/api/weather' && m === 'GET') {
    const [w, al, ask] = await Promise.all([weatherFor(stateOf(uid).settings), alertsFor(uid).catch(() => ({ list: [] })), plans.earlierAsk(uid).catch(() => null)]);
    return send(res, 200, { ...w, alerts: al.list || [], earlier: levelFor(uid, req) === 'open' ? ask : null });   // warnings for the same place, and the "wake earlier?" question when snow is coming
  }
  // The night check: what Goodnight leaves you with (plans.js)
  if (p === '/api/nightcheck' && m === 'GET') return send(res, 200, await plans.nightCheck(uid));
  if (p === '/api/money' && m === 'GET') return send(res, 200, await moneyFor(uid));
  // The "Your apps" button and the money pages' Open buttons (links.js, public/apps.js)
  if (p === '/apps.js' && m === 'GET') return file(res, 'apps.js', null, 'no-cache');
  if (p === '/api/apps' && m === 'GET') return send(res, 200, appsFor(uid));
  if (p === '/api/apps/open' && m === 'POST') {
    const id = String((await readBody(req)).id || ''), a = appsFor(uid).apps.find(x => x.id === id && !x.here);
    if (!a) return send(res, 404, { error: 'That app isn’t set up here.' });
    // The bedroom screen opens your money apps already signed in only while your phone is home; otherwise their sign-in page
    if (ses.kiosk) { const n = await devices.phoneNear(uid); if (!n.near) return send(res, 200, { url: await openApp(uid, a, req, { signedOut: true }), msg: n.why }); }
    return send(res, 200, { url: await openApp(uid, a, req) });
  }
  if (await car(req, res, uid, p, m)) return;   // start the car (car.js)
  if (await lights.handle(req, res, uid, p, m)) return;    // WiZ lights (lights.js)
  if (await devices.handle(req, res, uid, p, m)) return;   // TV, PS5, Away mode (devices.js)
  if (await spotify.handle(req, res, uid, p, m, url)) return;   // music (spotify.js)
  if (await routines.handle(req, res, uid, p, m)) return;   // simple routines (routines.js)
  // The at-home rule and its PIN (lock.js)
  if (p === '/api/lock' && m === 'GET') return send(res, 200, { ...lock.view(uid), level: levelFor(uid, req) });
  if (p === '/api/lock/unlock' && m === 'POST') {
    const r = lock.unlock(uid, (await readBody(req)).pin);
    if (!r.ok) return send(res, r.wait_minutes ? 429 : 403, { error: r.wait_minutes ? 'Too many wrong tries. Wait ' + r.wait_minutes + ' minute' + (r.wait_minutes > 1 ? 's' : '') + '.' : r.why, wait: r.wait_minutes });
    return send(res, 200, { ok: true, msg: 'Open for 15 minutes', ...viewFor(uid, req) });
  }
  if (p === '/api/lock/now' && m === 'POST') { lock.lockNow(uid); return send(res, 200, { ok: true, msg: 'Locked', ...viewFor(uid, req) }); }
  if (p === '/api/lock/set' && m === 'POST') {
    const b = await readBody(req); let msg = 'Saved';
    if (b.forget) { lock.forget(uid); msg = 'The PIN is gone and the rule is off'; }
    if (b.pin != null && !b.forget) { lock.setPin(uid, b.pin); msg = 'PIN saved'; }
    if (b.on != null && !b.forget) { lock.setOn(uid, !!b.on); msg = b.on ? 'On: the bedroom screen asks for the PIN when your phone is away' : 'Off: the bedroom screen never asks'; }
    return send(res, 200, { ok: true, msg, ...viewFor(uid, req) });
  }
  // Sleep sounds through the laptop's speakers (sounds.js)
  if (p === '/api/sound' && m === 'GET') return send(res, 200, sounds.view());
  if (p === '/api/sound' && m === 'POST') {
    const b = await readBody(req), msg = b.act === 'stop' ? sounds.stop() : sounds.start(String(b.kind || ''), b.minutes, b.vol);
    return send(res, 200, { ok: true, msg, ...sounds.view() });
  }
  // The laptop's own battery, and the switch that stops it charging past 60% (battery.js)
  if (p === '/api/battery' && m === 'GET') return send(res, 200, battery.view());
  if (p === '/api/battery' && m === 'POST') return send(res, 200, { ok: true, msg: (await readBody(req)).on ? 'Battery care on: charging stops at about 60%' : 'Battery care off', ...battery.set(!!(await readBody(req)).on) });
  if (p === '/api/alarms' && m === 'GET') return send(res, 200, { alarms: alarms.list(uid), ringing: alarms.isRinging(uid), work: workPlan(uid) });
  if (p === '/api/alarms' && m === 'POST') {
    const b = await readBody(req), act = String(b.act || '');
    const done = msg => send(res, 200, { ok: true, msg, alarms: alarms.list(uid), work: workPlan(uid) });
    if (act === 'stop') { alarms.stop(uid); return done('Stopped'); }
    if (act === 'snooze') { const a = alarms.snooze(uid, Math.max(1, Math.min(30, +b.min || 9))); return done(a ? 'Snoozed until ' + whenWords(a.at) : 'Nothing is ringing'); }
    if (act === 'del') { alarms.remove(uid, a => a.id === b.id); return done('Removed'); }
    // the work alarm for the next shift: back after it was removed for that morning, or set by hand from the night check
    if (act === 'work') {
      const p = plans.nextWork(uid) || plans.laterWork(uid); if (!p) return send(res, 400, { error: 'No shift coming up by tomorrow.' });
      if (stateOf(uid).settings.wakeWork === 'on') { applyOp(uid, 'plan.skip', { on: false }); changed(uid); return done('The work alarm is back'); }
      if (p.at <= Date.now() + 60e3) return send(res, 400, { error: 'That time has already passed.' });
      try { const a = alarms.add(uid, 'alarm', { when: p.at, t: 'Time to get up. Work at ' + H.fmtTime(p.start) }); return done('Alarm set for ' + whenWords(a.at)); }
      catch (e) { return send(res, e.status || 400, { error: e.message }); }
    }
    if (act === 'add') {
      const c = /^\d{2}:\d{2}$/.test(b.at || '') ? { h: +b.at.slice(0, 2), m: +b.at.slice(3), ampm: '' } : null;
      if (c) c.ampm = c.h >= 12 ? 'pm' : 'am';
      const kind = b.kind === 'remind' ? 'remind' : 'alarm', t = H.text(b.t, 120);
      if (kind === 'remind' && !t) return send(res, 400, { error: 'Say what the reminder is for.' });
      try { const a = alarms.add(uid, kind, { at: c, t, music: !!b.music, days: Array.isArray(b.days) ? b.days : undefined }); return done((kind === 'remind' ? 'Reminder' : 'Alarm') + ' set for ' + whenWords(a.at) + (a.days ? ', and it repeats' : '')); }
      catch (e) { return send(res, e.status || 400, { error: e.message }); }
    }
    return send(res, 400, { error: 'Unknown alarm action.' });
  }
  if (p === '/api/goodnight' && m === 'POST') { const msg = await goodnight(uid); return send(res, 200, { ok: true, msg, check: await plans.nightCheck(uid).catch(() => null) }); }
  // Voice is for the Home it laptop only: its own screen and its always-on listener. Phones and other computers can't use it.
  if ((p.startsWith('/api/voice') || p.startsWith('/voice/')) && !isDirect(req)) return send(res, 403, { error: 'Voice works only on the Home it laptop.' });
  if (p === '/api/voice' && m === 'POST') {
    const b = await readBody(req), heard = H.text(b.text, 200);
    if (!heard) return send(res, 400, { error: 'I didn’t hear anything.' });
    const r = await runVoice(uid, heard, undefined, { laptop: true });
    return send(res, 200, { ok: true, heard: CMD.norm(heard), ...r });
  }
  // The laptop's own screen dims its backlight on the idle clock and the night clock, and comes back on a tap
  if (p === '/api/screen/backlight' && m === 'POST') {
    if (!isDirect(req)) return send(res, 403, { error: 'Only the Home it laptop’s own screen can change its brightness.' });
    const b = await readBody(req), level = ['full', 'idle', 'sleep', 'dark'].includes(b.level) ? b.level : 'full';
    // the sleep log: dark at bedtime with everything off is in bed; the screen back to full in the morning is up
    if (level === 'dark') extras.bed(uid, 'dark');
    else if (level === 'full') { const hr = new Date().getHours(); if (hr >= 4 && hr < 12) { try { applyOp(uid, 'sleep.up', {}); } catch {} } }
    return send(res, 200, await backlight.set(stateOf(uid).settings.dimScreen === 'off' ? 'full' : level));
  }
  if (p === '/api/voice/train' && m === 'POST') {   // Settings, Voice: start or stop voice training
    const b = await readBody(req), w = heardWait.get(uid) || {}; heardWait.set(uid, w);
    const r = b.act === 'stop' ? trainEnd(uid, true) : trainStart(uid);
    const out = await finish(uid, w, { heard: '', say: r.say, do: r.do });
    return send(res, 200, { ok: true, say: out.say, train: trainView(w.train) });
  }
  if (p === '/api/voice/say' && m === 'POST') {   // the laptop screen asks for its answer in Piper's voice
    const b = await readBody(req), text = H.text(b.text, 300);
    if (!text || !(await piperUp())) return send(res, 200, { spoken: false });
    sayAloud(text); return send(res, 200, { spoken: true });
  }
  if (p === '/api/voice/wake' && m === 'POST') {   // the mic button while the laptop listener has the mic: take the next sentence
    if (!listenerAlive()) return send(res, 409, { error: 'The laptop isn’t listening right now.' });
    const w = heardWait.get(uid) || {}; w.woke = Date.now() + 7000; heardWait.set(uid, w); tell(uid, 'voice', { listening: true }); return send(res, 200, { ok: true });
  }
  if (p === '/api/voice/words' && m === 'GET') return send(res, 200, { words: CMD.vocab(voiceCtx(uid)), listener: listenerAlive(), assist: listenerAlive() && listenerAssist, ready: fs.existsSync(path.join(DATA_DIR, 'voice', 'model.tar.gz')) && fs.existsSync(path.join(DATA_DIR, 'voice', 'vosk.js')) });
  if ((p === '/voice/vosk.js' || p === '/voice/model.tar.gz') && m === 'GET') {
    const f = path.join(DATA_DIR, 'voice', path.basename(p));
    if (!fs.existsSync(f)) return send(res, 404, { error: 'Voice isn’t set up yet. Run: bash voice-setup.sh' });
    res.writeHead(200, { ...SECURITY, 'Content-Type': p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/gzip', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'private, max-age=604800' });
    return fs.createReadStream(f).pipe(res);
  }
  if (p === '/api/city' && m === 'POST') {
    const name = H.text((await readBody(req)).city, 60);
    if (!name) return send(res, 400, { error: 'Type a town or city.' });
    let hit; try { hit = await findCity(name); } catch { return send(res, 502, { error: 'Couldn’t look that up right now. Try again in a bit.' }); }
    if (!hit) return send(res, 400, { error: 'Couldn’t find that place. Try the town and province, like “Belleville, Ontario”.' });
    Object.assign(stateOf(uid).settings, hit); saveDb(); changed(uid);
    return send(res, 200, { ok: true, msg: 'Weather set to ' + hit.city, ...viewFor(uid, req) });
  }
  // Turn the screen you're on into the bedroom screen (or back): it stays signed in and gets night and idle modes.
  if (p === '/api/kiosk' && m === 'POST') {
    const { on } = await readBody(req), t = cookies(req).hi;
    // A bedroom screen stays signed in for ten years, so only the screen on this computer can become one.
    if (on && !isDirect(req)) return send(res, 403, { error: 'Only the screen on the Home it computer itself can be the bedroom screen.' });
    // Turning it off is done on the screen itself too (and, from kioskNeedsPhone, only while your phone is home)
    if (!on && ses.kiosk && !isDirect(req)) return send(res, 403, { error: 'Turn this off on the Home it computer itself.' });
    if (on) { ses.kiosk = true; ses.exp = Date.now() + KIOSK_DAYS * 864e5; setCookie(req, res, t, KIOSK_DAYS * 86400); }
    else { delete ses.kiosk; ses.exp = Date.now() + SESSION_DAYS * 864e5; setCookie(req, res, t, SESSION_DAYS * 86400); }
    saveUsers();
    return send(res, 200, { ok: true, msg: on ? 'This is now the bedroom screen' : 'This is an ordinary screen again', ...viewFor(uid, req) });
  }
  if (p === '/api/assistant' && m === 'GET') return send(res, 200, { connected: mcp.connected(uid), prompts: mcp.prompts(), address: mcp.address(req) });
  // Your assistants only: the keys Split it and Budget it use to reach Home it stay (they are made on the laptop: node server.js mcp-revoke removes them)
  // Alexa: the skill ID, linking an Echo with the code it says, the voice code for the car and money (alexa.js)
  const alexaView = () => ({ ...alexa.view(uid, mcp.address(req).replace(/\/mcp$/, '')), devicesReady: alexa.view(uid).devicesReady && mcp.alexaReady() });
  if (p === '/api/alexa' && m === 'GET') return send(res, 200, alexaView());
  // The Alexa sign-in details and the Lambda key, shown once. Making them again stops the old ones.
  if (p === '/api/alexa/devices' && m === 'POST') {
    if (!(me.owner || ownerUid() === uid)) return send(res, 403, { error: 'Only the owner can do this.' });
    const c = mcp.alexaClient(), key = alexa.newLambdaKey(), b = mcp.address(req).replace(/\/mcp$/, '');
    return send(res, 200, { ok: true, msg: 'Made. Copy these now: they show only once.', ...alexaView(), details: { clientId: c.id, clientSecret: c.secret, lambdaKey: key, authUrl: b + '/oauth/authorize', tokenUrl: b + '/oauth/token', homeUrl: b, scope: 'home-it' } });
  }
  if (p.startsWith('/api/alexa/') && m === 'POST') {
    const b = await readBody(req, 4000), A = p.slice(11);
    try {
      const msg = A === 'skill' ? (me.owner || ownerUid() === uid ? alexa.setSkill(b.id) : (() => { throw new Error('Only the owner can set the skill ID.'); })())
        : A === 'link' ? alexa.link(uid, b.code) : A === 'code' ? alexa.setCode(uid, b.code) : A === 'money' ? alexa.setMoney(uid, b.open === true) : A === 'car' ? alexa.setCarMode(uid, b.mode)
        : A === 'forget' ? (mcp.alexaSignOut(uid), alexa.forget(uid, String(b.id || ''))) : null;
      if (msg === null) return send(res, 404, { error: 'not found' });
      return send(res, 200, { ok: true, msg, ...alexaView() });
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (p === '/api/assistant/signout' && m === 'POST') return send(res, 200, { ok: true, signedOut: mcp.revoke(uid, { keepKeys: true }) });
  if (p === '/api/events' && m === 'GET') {
    // at most 20 open screens a person: the oldest closes when one more opens
    const open = [...listeners].filter(([, who]) => who === uid).map(([r2]) => r2);
    for (const old of open.slice(0, Math.max(0, open.length - 19))) { try { old.end(); } catch {} listeners.delete(old); streamToken.delete(old); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff' });
    res.write('retry: 5000\n\n'); listeners.set(res, uid); streamToken.set(res, cookies(req).hi ? sessionKey(cookies(req).hi) : null);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); listeners.delete(res); streamToken.delete(res); });
    return;
  }
  if (await extras.handle(req, res, p, m, uid, url, readBody, ses)) return;   // v2.20.0: notifications, laptop health, keys, photos, points (extras.js)
  send(res, 404, { error: 'not found' });
}

// ---------- command line ----------
const ask = q => new Promise(res => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); let got = false;
  rl.question(q, a => { got = true; rl.close(); res(a); }); rl.on('close', () => { if (!got) res(''); }); });
async function cli([cmd, ...rest]) {
  const name = rest.join(' ').trim();
  if (mcp.cli(cmd, name)) return;
  // update.sh: a note in the owner's Inbox (a release that was skipped, and why)
  if (cmd === 'update-note') { const job = { cmd, text: name.slice(0, 200) }; const a = await askServer(job); if (a && a.text) return; localCommand(job); flushDb(); return; }
  if (cmd === 'list-users') { for (const [id, u] of Object.entries(users.users)) console.log(`${u.name}${u.owner ? ' (owner)' : ''}  ${id}`); return; }
  const link = /^(un)?link-(split|budget|drive)$/.exec(cmd || '');
  if (!link && !['add-user', 'set-password', 'kiosk-link', 'sample'].includes(cmd)) return console.log('Commands: add-user NAME, set-password NAME, kiosk-link NAME, sample NAME, list-users, link-split NAME, link-budget NAME, link-drive NAME, unlink-split NAME, unlink-budget NAME, unlink-drive NAME, mcp-key NAME, mcp-revoke NAME');
  if (!name) return console.log(`Usage: node server.js ${cmd} NAME`);
  const found = findUser(name), job = { cmd, name };
  if (cmd === 'add-user' && found) return console.log(`${name} already exists. Use set-password to change it.`);
  if (cmd !== 'add-user' && !found) return console.log(`No user called ${name}.`);
  if (cmd === 'add-user' || cmd === 'set-password') {
    job.password = process.env.NEW_PASSWORD || await ask(`Password for ${name} (8+ characters): `);
    if (job.password.length < 8) return console.log('Too short, nothing saved.');
  }
  if (link && !link[1]) {
    const app = link[2] === 'drive' ? 'Drive it' : APPS[link[2]].name;
    job.url = (process.env.APP_URL || await ask(`${app} address (like http://localhost:8090): `)).trim();
    job.key = (process.env.APP_KEY || await ask(`${app} key (from "node server.js mcp-key NAME" in the ${app} folder): `)).trim();
    if (!/^https?:\/\/\S+$/.test(job.url) || !job.key) return console.log('That needs an address starting with http and a key. Nothing saved.');
  }
  // A running app keeps everything in memory and would write its own copy back over ours, so it does the job itself.
  const answer = await askServer(job);
  if (answer && answer.text) return console.log(answer.text);
  const r = localCommand(job); flushDb();
  console.log(r.text + (answer ? ' The app is running but didn’t answer, so restart it to pick this up.' : ''));
}
// What those commands do. Used here when the app is stopped, and by the running app when it is asked (see /api/local/cli).
function localCommand({ cmd, name, password, url, key, text }) {
  if (cmd === 'ping') return { text: 'running' };
  if (cmd === 'update-note') {
    const uid = ownerUid(); if (!uid || !text) return { text: 'Nobody to tell.' };
    try { applyOp(uid, 'inbox.add', { t: String(text).slice(0, 200), kind: 'info', from: 'Home it', key: 'update:' + H.ymd(new Date()) + ':' + String(text).slice(0, 40) }); changed(uid); } catch (e) { return { text: e.message }; }
    return { text: 'Noted' };
  }
  const found = findUser(name || '');
  const link = /^(un)?link-(split|budget|drive)$/.exec(cmd || '');
  if (link) {
    if (!found) return { text: `No user called ${name}.` };
    const u = found[1], kind = link[2]; u.apps = u.apps || {};
    if (link[1]) delete u.apps[kind]; else u.apps[kind] = { url: String(url), key: vault.seal(String(key)) };
    for (const k of moneyCache.keys()) if (k.startsWith(found[0] + ':')) moneyCache.delete(k);
    saveUsers(); changed(found[0]);
    if (kind === 'drive') return { text: link[1] ? `Drive it is unlinked for ${u.name}.` : `Drive it is linked. Alexa can answer about ${u.name}’s driving.` };
    return { text: link[1] ? `${APPS[kind].name} is no longer shown on ${u.name}’s screen.` : `${APPS[kind].name} is linked. Its card shows on ${u.name}’s screen within a minute.` };
  }
  if (cmd === 'add-user') {
    if (found) return { text: `${name} already exists. Use set-password to change it.` };
    if (String(password || '').length < 8) return { text: 'Too short, nothing saved.' };
    const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 30);
    users.users['u_' + crypto.randomBytes(11).toString('hex')] = { name: clean, owner: !Object.keys(users.users).length, createdAt: Date.now(), ...hashPw(String(password)) };
    saveUsers();
    return { text: `Added ${clean}. They can sign in now.` };
  }
  if (!found) return { text: `No user called ${name}.` };
  const [id, u] = found;
  if (cmd === 'set-password') {
    if (String(password || '').length < 8) return { text: 'Too short, nothing saved.' };
    Object.assign(u, hashPw(String(password)));
    const n = endSessions(id, { assistants: true });
    return { text: `New password saved for ${u.name}. Signed out ${n} session${n === 1 ? '' : 's'} and any AI assistant, the bedroom screen included (kiosk-link signs it back in).` };
  }
  if (cmd === 'kiosk-link') return { text: `Open this on the bedroom screen within 30 minutes. It works once and keeps that screen signed in as ${u.name}:\nhttp://localhost:${PORT}${kioskLink(id)}` };
  if (cmd === 'sample') {
    const s = stateOf(id);
    if (s.shifts.length || s.rules.length || s.events.length || H.LISTS.some(k => s.lists[k].length)) return { text: `${u.name} already has things saved, so nothing was changed.` };
    db.people[id] = H.sample(today()); saveDb(); changed(id);
    return { text: `Filled ${u.name}'s home with sample data.` };
  }
  return { text: 'Unknown command.' };
}
// The running app writes data/server.lock: where it listens and a secret only this computer's user can read.
const LOCK_FILE = path.join(DATA_DIR, 'server.lock');
let localToken = null;
function claimLock() {
  localToken = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, port: PORT, token: localToken }), { mode: 0o600 });
}
const dropLock = () => { try { if (JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')).pid === process.pid) fs.unlinkSync(LOCK_FILE); } catch {} };
async function askServer(job) {   // -> the running app's answer, null when none is running, {} when it didn't answer
  let lk; try { lk = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')); process.kill(lk.pid, 0); } catch { return null; }
  try {
    const r = await fetch(`http://127.0.0.1:${lk.port}/api/local/cli`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Local-Token': lk.token },
      body: JSON.stringify(job), signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}

if (require.main === module) {
  if (process.argv[2]) cli(process.argv.slice(2));
  else {
    if (!Object.keys(users.users).length) console.log('No users yet. Add one with: node server.js add-user YOURNAME');
    if (+process.versions.node.split('.')[0] < 22) console.log(`Heads-up: this is Node ${process.version}. Home it is tested on Node 22 and 24; older ones no longer get security fixes.`);
    claimLock(); process.on('exit', dropLock);
    try { if (sealLinkKeys() || sessionsMoved) saveUsers(); } catch (e) { console.error('Couldn’t lock the saved keys:', e.message); }
    backup(); setInterval(backup, 6 * 3600e3);
    setInterval(planTick, +process.env.PLAN_TICK_MS || 60e3); setTimeout(planTick, 3000);
    const watch = () => watchApps().catch(e => console.error('Watching the other apps:', e.message));
    setInterval(watch, +process.env.APP_WATCH_MS || 5 * 60e3); setTimeout(watch, +process.env.APP_WATCH_MS || 60e3);
    http.createServer((req, res) => handle(req, res).catch(e => {
      if (!e.status) console.error(e);
      if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the laptop. Try again.' });
    })).listen(PORT, HOST, () => console.log(`Home it ${VERSION} running at http://${HOST}:${PORT}`));
  }
}
module.exports = { applyOp, stateOf, weatherFor, moneyFor };
