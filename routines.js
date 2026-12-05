// Simple routines: "when this happens, do that". Kept in data/routines.json.
//
//   when   { k: 'time', at: 'HH:MM', days: [0..6] }      a clock time on chosen days (Sunday = 0)
//          { k: 'sunset', off: -90..90 }                  minutes before (-) or after sunset
//          { k: 'home' } | { k: 'leave' }                 you get home / you leave (Away mode)
//          { k: 'alarm' }                                 your alarm rings
//          { k: 'shift', before: 5..180 }                 that many minutes before a shift starts
//   then   up to four of: { k: 'scene', id }  one of your scenes       { k: 'lights', on: false }  all lights off
//                         { k: 'music', q }   play this (empty: carry on what was playing)
//                         { k: 'say', t }     the laptop says it         { k: 'inbox', t }  a note in your Inbox
//   home   true: only when you are home (for the clock and sunset ones)
//
// There is no car action, and none can be added here: a routine never starts, stops, locks or unlocks the car.
'use strict';
const fs = require('fs');
const path = require('path');

const MAX = 12, WHEN = ['time', 'sunset', 'home', 'leave', 'alarm', 'shift'], THEN = ['scene', 'lights', 'music', 'say', 'inbox'];
const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const bad = msg => { throw Object.assign(new Error(msg), { status: 400 }); };

// A routine as it was sent -> a clean one, or an error that says what is wrong.
function clean(b, id) {
  const name = text(b.name, 30); if (!name) bad('Give the routine a name.');
  const w = b.when || {}, k = WHEN.includes(w.k) ? w.k : bad('Pick what starts it.');
  const when = { k };
  if (k === 'time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.at || '')) bad('Pick a time.');
    when.at = w.at; when.days = [...new Set((Array.isArray(w.days) ? w.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (!when.days.length) when.days = [0, 1, 2, 3, 4, 5, 6];
  }
  if (k === 'sunset') when.off = Math.max(-90, Math.min(90, Math.round(+w.off) || 0));
  if (k === 'shift') when.before = Math.max(5, Math.min(180, Math.round(+w.before) || 60));
  const then = [];
  for (const a of Array.isArray(b.then) ? b.then.slice(0, 4) : []) {
    if (!a || !THEN.includes(a.k)) bad('A routine can run a scene, switch the lights off, play music, say something or add an Inbox note.');
    if (a.k === 'scene') { const sid = text(a.id, 40); if (!sid) bad('Pick a scene.'); then.push({ k: 'scene', id: sid }); }
    else if (a.k === 'lights') then.push({ k: 'lights', on: false });
    else if (a.k === 'music') then.push({ k: 'music', q: text(a.q, 60) });
    else { const t = text(a.t, a.k === 'say' ? 160 : 140); if (!t) bad(a.k === 'say' ? 'Type what it should say.' : 'Type the Inbox note.'); then.push({ k: a.k, t }); }
  }
  if (!then.length) bad('Pick at least one thing for it to do.');
  return { id: id || 'r' + Math.random().toString(36).slice(2, 9), name, on: b.on !== false, when, then, ...(b.home && (k === 'time' || k === 'sunset') ? { home: true } : {}) };
}
// "Weekdays at 7:00 AM", "20 minutes before sunset", "When I get home"
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function whenWords(w, fmt = t => t) {
  if (w.k === 'time') { const d = w.days || [], days = d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : d.join() === '0,6' ? 'Weekends' : d.map(x => DAYS[x]).join(', '); return days + ' at ' + fmt(w.at); }
  if (w.k === 'sunset') return w.off ? Math.abs(w.off) + ' minutes ' + (w.off < 0 ? 'before' : 'after') + ' sunset' : 'At sunset';
  if (w.k === 'shift') return w.before + ' minutes before a shift';
  return { home: 'When I get home', leave: 'When I leave', alarm: 'When my alarm rings' }[w.k];
}

module.exports = function routines({ DATA_DIR, readBody, send, changed = () => {}, run, isHome = () => true, now = () => new Date() }) {
  const FILE = path.join(DATA_DIR, 'routines.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); };
  const mine = uid => (all[uid] = all[uid] || []);
  const ran = new Set();   // routine + the minute it ran for, so a minute looked at twice runs it once

  // Do everything a routine says, one after the other. `run(uid, action)` does one and returns a short sentence.
  async function go(uid, r, why) {
    const did = [];
    for (const a of r.then) { try { did.push(await run(uid, a, r)); } catch (e) { did.push(e.message || 'That didn’t work'); } }
    r.last = { at: now().getTime(), why: why || '', msg: did.filter(Boolean).join(' · ').slice(0, 200) }; save(); changed(uid);
    return r.last.msg;
  }
  // Every minute. ctx: { sunset: minutes after midnight or null, shifts: [start times in ms] }
  // The timer can drift or the app can be busy for a moment, so every minute since the last look is checked (up to 10
  // back): a routine set for 7:00 still runs when the look comes at 7:01.
  const lastLook = new Map();   // uid -> the minute (ms) last looked at
  async function tick(uid, ctx = {}) {
    const cur = Math.floor(now().getTime() / 60e3) * 60e3, last = lastLook.get(uid);
    lastLook.set(uid, cur);
    const from = last == null || last >= cur ? cur : Math.max(last + 60e3, cur - 9 * 60e3);   // the clock went back: just now
    for (let t = from; t <= cur; t += 60e3) await tickAt(uid, ctx, new Date(t));
  }
  async function tickAt(uid, ctx, d) {
    const nowM = d.getHours() * 60 + d.getMinutes(), stamp = d.toDateString() + ' ' + nowM;
    for (const r of mine(uid)) {
      if (!r.on) continue;
      const w = r.when; let hit = false;
      if (w.k === 'time') hit = +w.at.slice(0, 2) * 60 + +w.at.slice(3) === nowM && (w.days || []).includes(d.getDay());
      else if (w.k === 'sunset') hit = ctx.sunset != null && nowM === ctx.sunset + (w.off || 0);
      else if (w.k === 'shift') hit = (ctx.shifts || []).some(st => { const left = Math.round((st - d.getTime()) / 60e3); return left === w.before; });
      if (!hit || ran.has(r.id + stamp)) continue;
      ran.add(r.id + stamp); if (ran.size > 300) ran.clear();
      if (r.home && !isHome(uid)) continue;
      await go(uid, r, 'time');
    }
  }
  // Something happened: 'home', 'leave' or 'alarm'
  async function fire(uid, k) { for (const r of mine(uid)) if (r.on && r.when.k === k) await go(uid, r, k); }

  const view = uid => ({ routines: mine(uid).map(r => ({ ...r })), max: MAX });
  async function handle(req, res, uid, p, m) {
    if (!p.startsWith('/api/routines')) return false;
    try {
      if (p === '/api/routines' && m === 'GET') return send(res, 200, view(uid)), true;
      if (p !== '/api/routines' || m !== 'POST') return false;
      const b = await readBody(req), list = mine(uid), act = String(b.act || ''), at = list.findIndex(r => r.id === b.id);
      let msg = 'Saved';
      if (act === 'save') {
        const r = clean(b, at >= 0 ? list[at].id : '');
        if (at >= 0) { r.last = list[at].last; list[at] = r; } else { if (list.length >= MAX) bad('That is a lot of routines. Remove one first.'); list.push(r); }
      } else if (at < 0) bad('That routine is gone.');
      else if (act === 'toggle') { list[at].on = !list[at].on; msg = list[at].on ? 'Routine on' : 'Routine paused'; }
      else if (act === 'del') { list.splice(at, 1); msg = 'Routine removed'; }
      else if (act === 'run') { msg = await go(uid, list[at], 'now') || 'Done'; return send(res, 200, { ok: true, msg, ...view(uid) }), true; }
      else bad('Unknown routine action.');
      save(); changed(uid);
      return send(res, 200, { ok: true, msg, ...view(uid) }), true;
    } catch (e) { return send(res, e.status || 502, { error: e.message }), true; }
  }
  return { handle, view, tick, fire, list: uid => mine(uid) };
};
module.exports.clean = clean;
module.exports.whenWords = whenWords;
