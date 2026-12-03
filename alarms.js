// Alarms, timed reminders and voice timers, kept by the laptop itself so they ring with the screen dark or
// closed. Kept in data/alarms.json.
//
//   { id, kind: 'alarm' | 'remind' | 'timer', at (ms), t (what to say), music, every: 'daily' | 'weekdays' | '' }
//
// When one is due: every open screen gets a "ring" event (it shows Stop and Snooze and beeps), and when no
// screen is open the laptop says it out loud. An alarm keeps ringing (every 30 seconds) until it's stopped,
// snoozed, or 10 minutes have passed. Reminders and timers say their piece twice and stop.
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function alarms({ DATA_DIR, changed, ring = () => {}, now = () => Date.now(), tickMs = 5000 }) {
  const FILE = path.join(DATA_DIR, 'alarms.json');
  let all = {};
  try { all = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); };
  const mine = uid => (all[uid] = all[uid] || []);
  const ringing = new Map();   // uid -> { a, since, last, count }
  const bad = msg => { throw Object.assign(new Error(msg), { status: 400 }); };
  let n = 0;
  const rid = () => now().toString(36) + (n++).toString(36);

  // The next time a clock time comes round: { h, m, ampm } -> ms. Without am or pm, whichever comes first.
  function nextAt(c, tomorrow) {
    const base = new Date(now()), cands = [];
    const hours = c.ampm === 'am' ? [c.h % 12] : c.ampm === 'pm' ? [(c.h % 12) + 12] : c.h > 12 || c.h === 0 ? [c.h] : [c.h % 12, (c.h % 12) + 12];
    for (const h of hours) for (let d = 0; d <= 2; d++) {
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d, h, c.m || 0, 0, 0).getTime();
      if (t > now() + 30e3) cands.push(t);
    }
    cands.sort((a, b) => a - b);
    if (tomorrow) { const tm = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1).getTime(); return cands.find(t => t >= tm) || cands[0]; }
    return cands[0];
  }

  function add(uid, kind, { at, inMin, t, music, tomorrow }) {
    const when = at ? nextAt(at, tomorrow) : inMin != null ? now() + Math.max(1, Math.round(inMin * 60)) * 1000 : null;
    if (!when) bad('When should it go off?');
    if (when - now() > 8 * 864e5) bad('I can only set those up to a week ahead.');
    const list = mine(uid);
    if (list.length >= 30) bad('That’s a lot of alarms. Cancel some first.');
    const a = { id: rid(), kind, at: when, t: String(t || '').slice(0, 120), music: !!music };
    list.push(a); list.sort((x, y) => x.at - y.at); save(); changed(uid);
    return a;
  }
  function list(uid, kind) { return mine(uid).filter(a => !kind || a.kind === kind); }
  function remove(uid, pick) {
    const l = mine(uid), keep = l.filter(a => !pick(a)), gone = l.length - keep.length;
    all[uid] = keep; if (gone) { save(); changed(uid); }
    return gone;
  }
  function stop(uid) {
    const r = ringing.get(uid); if (!r) return null;
    ringing.delete(uid); ring(uid, { stop: true, id: r.a.id }); return r.a;
  }
  function snooze(uid, mins = 9) {
    const r = ringing.get(uid); if (!r) return null;
    ringing.delete(uid); ring(uid, { stop: true, id: r.a.id });
    const a = Object.assign({}, r.a, { id: rid(), at: now() + mins * 60e3, music: false });
    mine(uid).push(a); mine(uid).sort((x, y) => x.at - y.at); save(); changed(uid);
    return a;
  }
  const isRinging = uid => ringing.has(uid);

  function tick() {
    const t = now();
    for (const uid of Object.keys(all)) {
      const due = mine(uid).filter(a => a.at <= t);
      if (due.length) {
        all[uid] = mine(uid).filter(a => a.at > t); save(); changed(uid);
        for (const a of due) {
          if (t - a.at > 30 * 60e3) continue;   // the laptop was off: don't ring for something long gone
          ringing.set(uid, { a, since: t, last: t, count: 1 });
          ring(uid, { kind: a.kind, id: a.id, t: a.t, music: a.music, first: true });
        }
      }
      const r = ringing.get(uid);
      if (r && t - r.last >= 30e3) {
        if (r.a.kind !== 'alarm' && r.count >= 2 || t - r.since > 10 * 60e3) { ringing.delete(uid); ring(uid, { stop: true, id: r.a.id }); continue; }
        r.last = t; r.count++; ring(uid, { kind: r.a.kind, id: r.a.id, t: r.a.t, again: true });
      }
    }
  }
  const timer = tickMs ? setInterval(tick, tickMs) : null;
  if (timer && timer.unref) timer.unref();

  return { add, list, remove, stop, snooze, isRinging, nextAt, tick, stopAll: () => timer && clearInterval(timer) };
};
