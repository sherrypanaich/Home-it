// Alarms, timed reminders and voice timers, kept by the laptop itself so they ring with the screen dark or
// closed. Kept in data/alarms.json.
//
//   { id, kind: 'alarm' | 'remind' | 'timer', at (ms), t (what to say), music,
//     days?: [0..6] (Sunday = 0): it comes back on those days at the same time, until it's removed,
//     auto?: 'work' with for: 'YYYY-MM-DD' (the alarm Home it sets from that day's shift), light?: a wake-up light goes with it }
//
// When one is due: every open screen gets a "ring" event (it shows Stop and Snooze and beeps), and when no
// screen is open the laptop says it out loud. An alarm keeps ringing (every 30 seconds) until it's stopped,
// snoozed, or 10 minutes have passed. Reminders and timers say their piece twice and stop.
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function alarms({ DATA_DIR, changed, ring = () => {}, stopped = () => {}, removed = () => {}, skip = () => false, skipped = () => {}, now = () => Date.now(), tickMs = 5000 }) {
  const FILE = path.join(DATA_DIR, 'alarms.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); };
  const mine = uid => (all[uid] = all[uid] || []);
  const ringing = new Map();   // uid -> { a, since, last, count }
  const bad = msg => { throw Object.assign(new Error(msg), { status: 400 }); };
  let n = 0;
  const SMALL_HOURS = 4;   // before 4 AM it is still "tonight": tomorrow means the morning ahead
  const rid =() => now().toString(36) + (n++).toString(36);

  // The next time a clock time comes round: { h, m, ampm } -> ms. Without am or pm, whichever comes first.
  function nextAt(c, tomorrow) {
    const base = new Date(now()), cands = [];
    const hours = c.ampm === 'am' ? [c.h % 12] : c.ampm === 'pm' ? [(c.h % 12) + 12] : c.h > 12 || c.h === 0 ? [c.h] : [c.h % 12, (c.h % 12) + 12];
    for (const h of hours) for (let d = 0; d <= 2; d++) {
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d, h, c.m || 0, 0, 0).getTime();
      if (t > now() + 30e3) cands.push({ t, h });
    }
    cands.sort((a, b) => a.t - b.t);
    // "Tomorrow" said in the small hours (home from a late shift at 12:30) is the coming morning: "wake me up tomorrow at 9"
    // was set for 9 the morning after, 32 hours away, and she slept through the 9 she meant.
    const tm = tomorrow ? new Date(base.getFullYear(), base.getMonth(), base.getDate() + (base.getHours() < SMALL_HOURS ? 0 : 1)).getTime() : 0;
    const pick = (tomorrow && cands.find(x => x.t >= tm)) || cands[0];
    nextAt.hm = pick ? [pick.h, c.m || 0] : null;   // the clock time that was asked for (on the night the clocks go forward, 2:30 comes out as 3:30)
    return pick && pick.t;
  }

  // The next time this clock time falls on one of these weekdays (Sunday = 0), after `from`.
  const okDays = d => Array.isArray(d) ? [...new Set(d.map(Number).filter(x => x >= 0 && x <= 6 && Number.isInteger(x)))].sort() : [];
  function nextOn(h, m, days, from = now()) {
    const base = new Date(from);
    for (let d = 0; d <= 7; d++) {
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d, h, m, 0, 0);
      if (t.getTime() > from + 30e3 && days.includes(t.getDay())) return t.getTime();
    }
    return null;
  }

  // days: it repeats on those weekdays. when: an exact moment (ms), for the alarm Home it sets from a shift.
  // on: one weekday (Sunday = 0), once: the next time this clock time falls on it ("wake me at 7 on monday").
  function add(uid, kind, { at, inMin, t, music, tomorrow, days, on, when: exact, auto, for: forDay, light }) {
    const rep = okDays(days), onDay = okDays([on])[0];
    let when = exact || (at ? nextAt(at, tomorrow) : inMin != null ? now() + Math.max(1, Math.round(inMin * 60)) * 1000 : null);
    if (!when) bad('When should it go off?');
    // The clock time it repeats at is the one that was asked for, kept with the alarm. It used to be read back from the
    // first ring: set on the night the clocks go forward, a 2:30 alarm rang at 3:30 that night and at 3:30 ever after.
    const d0 = new Date(when), hm = !exact && at && nextAt.hm ? nextAt.hm : [d0.getHours(), d0.getMinutes()];
    if (rep.length) when = nextOn(hm[0], hm[1], rep, now() - 30e3);
    else if (onDay != null && !exact && at) when = nextOn(hm[0], hm[1], [onDay], now() - 30e3);
    if (when - now() > 8 * 864e5) bad('I can only set those up to a week ahead.');
    const list = mine(uid);
    if (list.length >= 30) bad('That’s a lot of alarms. Cancel some first.');
    const a = { id: rid(), kind, at: when, t: String(t || '').slice(0, 120), music: !!music };
    if (rep.length) { a.days = rep; a.hm = hm; }
    if (auto) { a.auto = String(auto); a.for = String(forDay || ''); }
    if (light) a.light = true;
    list.push(a); list.sort((x, y) => x.at - y.at); save(); changed(uid);
    return a;
  }
  function list(uid, kind) { return mine(uid).filter(a => !kind || a.kind === kind); }
  // quiet: Home it is replacing its own alarm, so nobody is told a person removed it
  function remove(uid, pick, quiet) {
    const l = mine(uid), keep = l.filter(a => !pick(a)), out = l.filter(a => pick(a));
    all[uid] = keep; if (out.length) { save(); changed(uid); if (!quiet) for (const a of out) removed(uid, a); }
    return out.length;
  }
  function stop(uid) {
    const r = ringing.get(uid); if (!r) return null;
    ringing.delete(uid); ring(uid, { stop: true, id: r.a.id }); stopped(uid, r.a); return r.a;
  }
  function snooze(uid, mins = 9) {
    const r = ringing.get(uid); if (!r) return null;
    ringing.delete(uid); ring(uid, { stop: true, id: r.a.id });
    const a = Object.assign({}, r.a, { id: rid(), at: now() + mins * 60e3, music: false, snoozed: true });
    delete a.days; delete a.auto; delete a.for; delete a.light;   // the snooze rings once; the repeat is already set for its next day
    mine(uid).push(a); mine(uid).sort((x, y) => x.at - y.at); save(); changed(uid);
    return a;
  }
  const isRinging = uid => ringing.has(uid);

  function tick() {
    const t = now();
    for (const uid of Object.keys(all)) {
      const due = mine(uid).filter(a => a.at <= t);
      if (due.length) {
        all[uid] = mine(uid).filter(a => a.at > t);
        // one that repeats comes back for its next day, whether or not this one could ring
        for (const a of due) if (a.days && a.days.length) { const d = new Date(a.at), hm = Array.isArray(a.hm) ? a.hm : [d.getHours(), d.getMinutes()], next = nextOn(hm[0], hm[1], a.days, t); if (next) all[uid].push(Object.assign({}, a, { id: rid(), at: next })); }
        // One rings at a time, so each can be stopped or snoozed: the earliest rings, and the others (two in the same
        // minute, or one that comes while another is ringing) wait a minute and ring after it.
        const live = due.filter(a => t - a.at <= 30 * 60e3);   // the laptop was off: don't ring for something long gone
        // Away for days with quiet alarms on (Home it v2.20.0): an alarm due in the empty house is let go without ringing
        let quietNow = []; try { quietNow = live.filter(a => skip(uid, a)); } catch {}
        for (const a of quietNow) { live.splice(live.indexOf(a), 1); try { skipped(uid, a); } catch {} }
        const first = ringing.has(uid) ? null : live[0];
        for (const a of live) if (a !== first) {
          const later = Object.assign({}, a, { at: t + 60e3 }); delete later.days;   // its repeat is already set for its next day
          all[uid].push(later);
        }
        all[uid].sort((x, y) => x.at - y.at); save(); changed(uid);
        if (first) {
          ringing.set(uid, { a: first, since: t, last: t, count: 1 });
          ring(uid, { kind: first.kind, id: first.id, t: first.t, music: first.music, first: true, repeats: !!(first.days && first.days.length), auto: first.auto || '' });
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

  return { add, list, remove, stop, snooze, isRinging, nextAt, nextOn, tick, stopAll: () => timer && clearInterval(timer) };
};
