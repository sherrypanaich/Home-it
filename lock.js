// The at-home rule: what the bedroom screen (and the laptop's voice) opens without asking.
//
//   your phone is home                      -> 'open'    everything works, no PIN
//   your phone is away, your partner's is home -> 'house'   lights, TV, music, weather, timers and lists work;
//                                                         money, the Inbox, pay, the car, your apps and Settings ask for the PIN
//   nobody's phone is home                  -> 'locked'  only the clock shows until the PIN is entered
//
// It is off until you choose a PIN and switch it on, and it needs your phone saved in Away mode (that is how Home it
// knows you are home). The PIN is 4 to 8 digits, kept only as a salted scrypt hash in data/lock.json. Five wrong tries
// in a row mean a wait that grows each time (15 minutes, an hour, 6 hours, then a day) until a right PIN, and each
// wait puts a note in your Inbox. A right PIN opens the screen for 15 minutes.
//
// Only the bedroom screen and the laptop's own voice are held back. Your phone and other browsers sign in with your
// password as before, and starting or unlocking the car on the bedroom screen still needs your phone at home, PIN or not.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OPEN_MS = 15 * 60e3, WAITS = [15, 60, 360, 1440].map(m => m * 60e3), TRIES = 5;

module.exports = function lock({ DATA_DIR, who, changed = () => {}, lockedOut = () => {}, now = () => Date.now() }) {
  const FILE = path.join(DATA_DIR, 'lock.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 }); fs.renameSync(tmp, FILE); };
  const mine = uid => (all[uid] = all[uid] || { on: false, salt: '', hash: '', misses: 0, until: 0 });
  const bad = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
  const hashOf = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
  const opened = new Map();   // uid -> until: a right PIN was entered on the bedroom screen

  const hasPin = uid => !!mine(uid).hash;
  function setPin(uid, pin) {
    pin = String(pin == null ? '' : pin).trim();
    if (!/^\d{4,8}$/.test(pin)) bad('A PIN is 4 to 8 digits.');
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) bad('Pick a PIN that is harder to guess.');
    const me = mine(uid); me.salt = crypto.randomBytes(16).toString('hex'); me.hash = hashOf(pin, me.salt); me.misses = 0; me.until = 0; save();
  }
  function setOn(uid, on) {
    const me = mine(uid);
    if (on && !me.hash) bad('Choose a PIN first.');
    if (on && who(uid).me === null) bad('Save your phone in Away mode first. That is how Home it knows you are home.');
    me.on = !!on; if (!on) opened.delete(uid); save(); changed(uid);
  }
  function forget(uid) { delete all[uid]; opened.delete(uid); save(); changed(uid); }

  // -> { ok, wait_minutes }. A miss counts; five in a row and the next fifteen minutes are a no, right PIN or not.
  function check(uid, pin) {
    const me = mine(uid), t = now();
    if (!me.hash) return { ok: false, wait_minutes: 0, why: 'No PIN has been chosen yet.' };
    if (me.until > t) return { ok: false, wait_minutes: Math.ceil((me.until - t) / 60e3), why: 'Too many wrong tries.' };
    const a = Buffer.from(hashOf(String(pin == null ? '' : pin), me.salt)), b = Buffer.from(me.hash);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) { if (me.misses || me.lockouts) { me.misses = 0; me.lockouts = 0; save(); } return { ok: true, wait_minutes: 0 }; }
    me.misses = (me.misses || 0) + 1;
    if (me.misses >= TRIES) {
      const ms = WAITS[Math.min(me.lockouts || 0, WAITS.length - 1)];
      me.misses = 0; me.until = t + ms; me.lockouts = (me.lockouts || 0) + 1;
      try { lockedOut(uid, Math.round(ms / 60e3)); } catch {}
    }
    save();
    return { ok: false, wait_minutes: me.until > t ? Math.ceil((me.until - t) / 60e3) : 0, why: me.until > t ? 'Too many wrong tries.' : 'That PIN isn’t right.' };
  }
  // The bedroom screen: a right PIN opens it (and the voice) for 15 minutes
  function unlock(uid, pin) { const r = check(uid, pin); if (r.ok) { opened.set(uid, now() + OPEN_MS); changed(uid); } return r; }
  function lockNow(uid) { opened.delete(uid); changed(uid); }
  const openUntil = uid => { const u = opened.get(uid) || 0; return u > now() ? u : 0; };

  // What the rule says right now, PIN aside. This is what the other apps are told (who_is_home).
  function status(uid) {
    const me = mine(uid), w = who(uid), rule = me.on && me.hash && w.me !== null ? 'on' : 'off';
    const level = rule === 'off' || w.me ? 'open' : w.partner ? 'house' : 'locked';
    return { rule, me_home: w.me, partner_home: w.partner, partner_name: w.partnerName || '', level, hide_money: level !== 'open', checked_at: new Date(w.at || now()).toISOString() };
  }
  // What the bedroom screen and the voice may do right now: the rule, opened by a right PIN
  const level = uid => { const s = status(uid); return s.level !== 'open' && openUntil(uid) ? 'open' : s.level; };
  const view = uid => { const me = mine(uid), s = status(uid); return { on: !!me.on, hasPin: !!me.hash, rule: s.rule, level: level(uid), base: s.level, openUntil: openUntil(uid), wait: me.until > now() ? Math.ceil((me.until - now()) / 60e3) : 0, me: s.me_home, partner: s.partner_home, partnerName: s.partner_name }; };

  return { setPin, setOn, forget, hasPin, check, unlock, lockNow, status, level, view, openUntil };
};
// What each level holds back on the bedroom screen. p: the path, m: the method, op: the rule op for /api/op.
// 'house' keeps the house running; 'locked' leaves the clock, the weather, and stopping an alarm that is ringing.
const ALWAYS = /^\/api\/(lock(\/(unlock|now))?|events|health|weather|screen\/backlight|local\/.*)$/;
const HOUSE = /^\/api\/(state|op|lights(\/.*)?|devices|tv|ps5|away|music(\/do)?|alarms|goodnight|nightcheck|sound|voice(\/.*)?|routines|battery)$/;
module.exports.heldBack = function heldBack(level, p, m, body) {
  if (level === 'open' || !p.startsWith('/api/') || ALWAYS.test(p)) return false;
  if (p === '/api/alarms' && m === 'POST' && body && (body.act === 'stop' || body.act === 'snooze')) return false;
  if (level === 'locked') return p !== '/api/state';
  // locking the car and turning it off are always safe (the night check's Lock button); unlocking and starting are not
  if ((p === '/api/car/lock' && body && body.on !== false) || p === '/api/car/stop') return false;
  if (!HOUSE.test(p)) return true;
  if (p === '/api/op') return !/^(todo|list)\./.test(String(body && body.op || ''));
  if (m !== 'GET' && /^\/api\/(routines|battery)$/.test(p)) return true;
  return false;
};
// The state the screen gets while something is held back: 'house' loses the private parts, 'locked' keeps only how the screen looks.
module.exports.strip = function strip(H, s, level) {
  if (level === 'open') return s;
  const set = { ...s.settings, rate: 0, splitUrl: '', budgetUrl: '', calUrl: s.settings.calUrl ? 'set' : '' };
  if (level === 'house') return { ...s, settings: set, inbox: [], sleep: [], cals: (s.cals || []).map(c => ({ id: c.id, name: c.name, color: c.color, url: '' })) };
  const b = H.blank();
  return { ...b, settings: { ...b.settings, look: set.look, nightFrom: set.nightFrom, nightTo: set.nightTo, idle: set.idle, dimScreen: set.dimScreen, city: set.city, lat: set.lat, lon: set.lon, holidays: 'off', voice: set.voice, wake: set.wake } };
};
module.exports.OPEN_MS = OPEN_MS;
