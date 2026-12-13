// Lights: Sherry's WiZ bulbs, controlled from the screen, the phone, a voice command or a schedule.
// Bulbs are found on the home Wi-Fi (wiz.js); names, rooms and schedules live in data/lights.json.
//
// A "target" says which bulbs: 'all', 'room:Bedroom' or 'mac:a8bb50…'.
// A "want" says what to do: { on, dimming, temp, r, g, b, scene, step } (step: +20 brighter, -20 dimmer).
'use strict';
const fs = require('fs');
const path = require('path');

const COLORS = { red: [255, 0, 0], orange: [255, 110, 0], yellow: [255, 200, 0], green: [0, 255, 40], teal: [0, 200, 160], cyan: [0, 220, 255],
  blue: [0, 60, 255], purple: [140, 0, 255], violet: [170, 60, 255], pink: [255, 60, 160], magenta: [255, 0, 200], white: null };
const WHITES = { candle: 2200, warm: 2700, soft: 3000, neutral: 4000, cool: 5000, daylight: 6500 };
const ROOM_MAX = 12, BULB_MAX = 40, SCHED_MAX = 20, SAVED_MAX = 12;

module.exports = function lights({ DATA_DIR, readBody, send, changed, wiz = require('./wiz'), now = () => new Date(), extras = async () => [], tvApps = () => [], log = m => console.log(m) }) {
  const FILE = path.join(DATA_DIR, 'lights.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); };
  const mine = uid => { const me = (all[uid] = all[uid] || { bulbs: [], schedules: [], sleep: null }); me.saved = me.saved || []; return me; };   // saved: your own scenes
  const live = new Map();   // mac -> { at, now, gone }
  let lastFind = 0, finding = null;
  const fades = new Map();  // uid -> { timer, macs } of a running wake-up fade

  const text = (v, n = 30) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const roomsOf = me => [...new Set(me.bulbs.map(b => b.room).filter(Boolean))];
  function pick(me, target = 'all') {
    if (target === 'all') return me.bulbs;
    if (target.startsWith('all-but:')) { const keep = new Set(pick(me, target.slice(8)).map(b => b.mac)); return me.bulbs.filter(b => !keep.has(b.mac)); }   // "all the lights except the bedroom"
    if (target.startsWith('room:')) { const r = target.slice(5).toLowerCase(); return me.bulbs.filter(b => (b.room || '').toLowerCase() === r); }
    if (target.startsWith('mac:')) return me.bulbs.filter(b => b.mac === target.slice(4));
    return [];
  }
  function label(me, target) {
    if (target === 'all') return me.bulbs.length === 1 ? me.bulbs[0].name : 'All lights';
    if (target.startsWith('all-but:')) return 'All lights except ' + label(me, target.slice(8)).replace(/ lights$/, '');
    if (target.startsWith('room:')) { const r = roomsOf(me).find(x => x.toLowerCase() === target.slice(5).toLowerCase()) || target.slice(5); return r + ' lights'; }
    const b = pick(me, target)[0]; return b ? b.name : 'That light';
  }

  // Look for bulbs (at most once every 20 s); new ones are added, known ones get their new address.
  function find(uid, force) {
    if (finding) return finding;
    if (!force && Date.now() - lastFind < 20e3) return Promise.resolve(0);
    lastFind = Date.now();
    finding = wiz.find().then(found => {
      let added = 0;
      for (const uidKey of uid ? [uid] : Object.keys(all)) {
        const me = mine(uidKey);
        for (const f of found) {
          const had = me.bulbs.find(b => b.mac === f.mac);
          if (had) { had.ip = f.ip; if (f.port) had.port = f.port; else delete had.port; }
          else if (uid && me.bulbs.length < BULB_MAX) { me.bulbs.push({ mac: f.mac, ip: f.ip, ...(f.port ? { port: f.port } : {}), name: 'Light ' + (me.bulbs.length + 1), room: '' }); added++; }
          live.set(f.mac, { at: Date.now(), okAt: Date.now(), now: f.now, gone: false });
        }
      }
      save(); return added;
    }).finally(() => { finding = null; });
    return finding;
  }

  async function check(b, fresh) {
    const c = live.get(b.mac);
    if (!fresh && c && Date.now() - c.at < 5000) return c;
    try { const st = await wiz.get(b); const v = { at: Date.now(), okAt: Date.now(), now: st, gone: false }; live.set(b.mac, v); return v; }
    catch { const v = { at: Date.now(), okAt: c && c.okAt || 0, now: c && c.now || null, gone: true }; live.set(b.mac, v); return v; }
  }

  async function view(uid, fresh) {
    const me = mine(uid);
    const st = await Promise.all(me.bulbs.map(b => check(b, fresh)));
    // a bulb may have a new address: look, and tell the screens when one that wasn't answering is back
    const lost = me.bulbs.filter((b, i) => st[i].gone).map(b => b.mac);
    if (lost.length) find(null).then(() => lost.some(m => live.get(m) && !live.get(m).gone) && changed(uid)).catch(() => {});
    return { bulbs: me.bulbs.map((b, i) => ({ mac: b.mac, name: b.name, room: b.room, gone: st[i].gone, now: st[i].now, ip: b.ip, seen: st[i].okAt || 0 })),
      rooms: roomsOf(me), schedules: me.schedules, sleep: me.sleep && me.sleep.at > Date.now() ? me.sleep : null,
      saved: me.saved.map(x => ({ id: x.id, name: x.name, n: Object.keys(x.bulbs).length, also: x.also || {} })),
      scenes: wiz.SCENES, colors: Object.keys(COLORS), whites: WHITES };
  }

  // ---------- your own scenes: the lights exactly as they are now, under a name you pick ----------
  async function saveScene(uid, name) {
    const me = mine(uid), n = text(name, 24);
    if (!n) bad('Give the scene a name.');
    if (!me.bulbs.length) bad('No lights yet.');
    const st = await Promise.all(me.bulbs.map(b => check(b, true))), bulbs = {};
    me.bulbs.forEach((b, i) => {
      const now = st[i].now; if (st[i].gone || !now) return;
      bulbs[b.mac] = !now.on ? { on: false } : { on: true, ...(now.dimming != null ? { dimming: Math.max(10, Math.min(100, now.dimming)) } : {}),
        ...(now.scene && wiz.SCENES[now.scene] ? { scene: now.scene } : now.temp ? { temp: now.temp } : now.r != null ? { r: now.r, g: now.g, b: now.b } : {}) };
    });
    if (!Object.keys(bulbs).length) bad('The lights aren’t answering, so there is nothing to save.');
    const had = me.saved.find(x => x.name.toLowerCase() === n.toLowerCase());
    if (had) { had.name = n; had.bulbs = bulbs; }
    else { if (me.saved.length >= SAVED_MAX) bad('That is a lot of scenes. Remove one first.'); me.saved.push({ id: 'c' + Math.random().toString(36).slice(2, 9), name: n, bulbs }); }
    save(); changed(uid);
    return (had ? 'Updated ' : 'Saved ') + n;
  }
  // A scene can do more than the lights: the TV (on, off, an app) and music (pause, or play something). Those are done
  // by `extras` (the server knows the TV and Spotify); the lights go first, and a TV or music that doesn't answer
  // never stops the lights from changing.
  async function runScene(uid, idOrName) {
    const me = mine(uid), key = String(idOrName || '').toLowerCase();
    const sc = me.saved.find(x => x.id === idOrName) || me.saved.find(x => x.name.toLowerCase() === key) || bad('That scene is gone.');
    stopFade(uid);
    const list = me.bulbs.filter(b => sc.bulbs[b.mac]); let miss = 0;
    await Promise.all(list.map(async b => {
      const w = sc.bulbs[b.mac], go = () => wiz.set(b, w);
      try { await go(); } catch { try { await find(null, true); await go(); } catch { miss++; return; } }
      live.set(b.mac, { at: Date.now(), okAt: Date.now(), now: { ...w }, gone: false });
    }));
    changed(uid);
    const dark = !list.length || miss === list.length, also = sc.also && (sc.also.tv || sc.also.music) ? await extras(uid, sc.also).catch(() => []) : [];
    if (dark && !also.length) bad('The lights aren’t answering. Are they switched on at the wall?');
    return sc.name + (dark ? ' (the lights didn’t answer)' : miss ? ' (' + miss + ' didn’t answer)' : '') + (also.length ? ' · ' + also.join(' · ') : '');
  }
  // tv: '' | 'on' | 'off' | 'app:<id>'      music: '' | 'pause' | 'play:<what>' ('play:' alone carries on what was playing)
  function sceneAlso(uid, id, b) {
    const sc = mine(uid).saved.find(x => x.id === id) || bad('That scene is gone.'), also = {};
    const tv = String(b.tv || ''), music = String(b.music || '');
    if (tv === 'on' || tv === 'off') also.tv = tv;
    else if (tv.startsWith('app:')) { if (!tvApps().includes(tv.slice(4))) bad('Pick one of the TV’s apps.'); also.tv = tv; }
    else if (tv) bad('The TV can be switched on, off, or opened on an app.');
    if (music === 'pause') also.music = 'pause';
    else if (music.startsWith('play:')) also.music = 'play:' + text(music.slice(5), 60);
    else if (music) bad('Music can be paused, or something can be played.');
    if (Object.keys(also).length) sc.also = also; else delete sc.also;
    save(); changed(uid);
    return 'Saved';
  }

  // Do something to some bulbs. Returns a short sentence for the screen (and for the voice to say).
  async function apply(uid, target, want) {
    const me = mine(uid), list = pick(me, target || 'all');
    if (!me.bulbs.length) throw new Error('No lights yet. Open Lights and tap Find my lights.');
    if (!list.length) throw new Error('I don’t know that light or room.');
    // Anything you do to a light that is waking up ends the wake-up, turning it off included.
    // ("Lights off" used to leave it running, so the lights came back on half a minute later.)
    if (!want.keepFade) stopFade(uid, list);
    let miss = 0;
    await Promise.all(list.map(async b => {
      let w = want;
      if (want.step) {   // brighter / dimmer: from where it is now
        const c = await check(b); const d = c.now && c.now.on && c.now.dimming || 50;
        w = { on: true, dimming: Math.max(10, Math.min(100, d + want.step)) };
      }
      const go = () => wiz.set(b, w);
      try { await go(); } catch { try { await find(null, true); await go(); } catch { miss++; return; } }
      const c = live.get(b.mac) || {}; const prev = c.now || {};
      const next = w.on === false ? { ...prev, on: false } : { on: true, dimming: w.dimming != null ? Math.max(10, Math.min(100, w.dimming)) : prev.dimming,
        ...(w.scene ? { scene: w.scene } : w.r != null ? { r: w.r, g: w.g, b: w.b } : w.temp ? { temp: w.temp } : { scene: prev.scene, temp: prev.temp, r: prev.r, g: prev.g, b: prev.b }) };
      live.set(b.mac, { at: Date.now(), okAt: Date.now(), now: next, gone: false });
    }));
    changed(uid);
    if (miss === list.length) throw new Error(list.length === 1 ? 'That light isn’t answering. Is it switched on at the wall?' : 'The lights aren’t answering. Are they switched on at the wall?');
    const name = label(me, target || 'all');
    let msg = want.on === false ? name + ' off' : want.scene ? name + ': ' + (wiz.SCENES[want.scene] || 'scene') : want.step ? name + (want.step > 0 ? ' brighter' : ' dimmer')
      : want.r != null ? name + ' ' + (want.colorName || 'colour') : want.dimming != null ? name + ' at ' + Math.max(10, Math.min(100, want.dimming)) + '%'
      : want.temp ? name + ' ' + (Object.keys(WHITES).find(k => WHITES[k] === want.temp) || '') + ' white' : name + ' on';
    if (miss) msg += ' (' + miss + ' didn’t answer)';
    return msg.replace(/\s+/g, ' ');
  }

  // "Lights off in 20 minutes"
  function sleepIn(uid, target, minutes) {
    const me = mine(uid); minutes = Math.max(1, Math.min(240, Math.round(minutes)));
    me.sleep = { at: Date.now() + minutes * 60e3, target: target || 'all' }; save(); changed(uid);
    return label(me, target || 'all') + ' off in ' + minutes + ' min';
  }

  // Wake-up: start dim and warm, end bright and cool over `minutes`.
  function stopFade(uid, list) {
    const f = fades.get(uid); if (!f) return;
    if (list && !list.some(b => f.macs.has(b.mac))) return;   // other lights: the wake-up carries on
    clearInterval(f.timer); fades.delete(uid);
  }
  function fade(uid, target, minutes) {
    stopFade(uid);
    const steps = Math.max(1, Math.round(minutes * 2)), t0 = Date.now(), every = +process.env.FADE_STEP_MS || 30e3;
    const run = { timer: null, macs: new Set(pick(mine(uid), target || 'all').map(b => b.mac)) };
    let i = 0;
    const tick = () => {
      const f = Math.min(1, i / steps); i++;
      apply(uid, target, { on: true, dimming: Math.round(10 + 90 * f), temp: Math.round(2200 + 2800 * f), keepFade: true }).catch(() => {});
      if (f >= 1 || Date.now() - t0 > (minutes + 2) * 60e3) stopFade(uid);
    };
    run.timer = setInterval(tick, every); run.timer.unref && run.timer.unref(); fades.set(uid, run); tick();
  }

  // Schedules: { id, at: 'HH:MM', days: [0..6] (Sunday = 0), target, act: 'on' | 'off' | 'wake' | want, fade }
  // A schedule that turns lights on is skipped while Away mode says nobody is home (there is no one to wake, and lights
  // coming on in an empty house every morning looked like a fault). Turning lights off always runs.
  let nobodyHome = () => false;
  const ran = new Set();
  function runSchedules() {
    const d = now(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), day = d.getDay(), key = d.toDateString() + ' ' + hm;
    for (const [uid, me] of Object.entries(all)) {
      if (me.sleep && me.sleep.at <= Date.now()) { const s = me.sleep; me.sleep = null; save(); apply(uid, s.target, { on: false }).catch(() => {}); }
      for (const s of me.schedules || []) {
        if (s.off || s.at !== hm || !(s.days || []).includes(day) || ran.has(uid + s.id + key)) continue;
        ran.add(uid + s.id + key);
        const what = 'Light schedule ' + s.at + ' (' + (typeof s.act === 'string' ? s.act : 'set') + ', ' + (s.target || 'all') + ')';
        if (s.act !== 'off' && nobodyHome(uid)) { log(what + ': skipped, Away mode says nobody is home'); continue; }
        log(what + ': ran');
        if (s.act === 'wake') fade(uid, s.target, s.fade || 15);
        else apply(uid, s.target, s.act === 'off' ? { on: false } : s.act === 'on' ? { on: true } : s.act).catch(() => {});
      }
    }
    if (ran.size > 500) ran.clear();
  }
  const timer = setInterval(runSchedules, 15e3); timer.unref && timer.unref();

  // The words a voice command may use: names of lights and rooms
  const words = uid => { const me = mine(uid); return { rooms: roomsOf(me), lights: me.bulbs.map(b => ({ mac: b.mac, name: b.name })) }; };

  function bad(msg) { throw Object.assign(new Error(msg), { status: 400 }); }
  function cleanWant(b) {
    const w = {};
    if (b.on === false) return { on: false };
    if (b.on === true) w.on = true;
    if (b.dimming != null) { w.dimming = +b.dimming; if (!(w.dimming >= 1 && w.dimming <= 100)) bad('Brightness goes from 10 to 100.'); }
    if (b.scene != null) { w.scene = +b.scene; if (!wiz.SCENES[w.scene]) bad('Pick one of the WiZ scenes.'); }
    else if (b.color) {
      const hex = /^#?([0-9a-f]{6})$/i.exec(b.color), named = COLORS[String(b.color).toLowerCase()];
      if (hex) { const n = parseInt(hex[1], 16); Object.assign(w, { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }); }
      else if (named) Object.assign(w, { r: named[0], g: named[1], b: named[2], colorName: String(b.color).toLowerCase() });
      else if (String(b.color).toLowerCase() === 'white') w.temp = 4000;
      else bad('Pick a colour.');
    } else if (b.temp != null) { w.temp = +b.temp; if (!(w.temp >= 2200 && w.temp <= 6500)) bad('White goes from 2200 K (warm) to 6500 K (daylight).'); }
    if (b.step) w.step = Math.max(-90, Math.min(90, +b.step || 0));
    return w;
  }
  function cleanTarget(me, t) {
    t = String(t || 'all');
    if (t !== 'all' && !pick(me, t).length) bad('I don’t know that light or room.');
    return t;
  }

  async function handle(req, res, uid, p, m) {
    if (!p.startsWith('/api/lights')) return false;
    const me = mine(uid);
    const reply = async (msg, fresh) => send(res, 200, { ok: true, msg, ...(await view(uid, fresh)) });
    try {
      if (p === '/api/lights' && m === 'GET') { if (!me.bulbs.length) await find(uid); return send(res, 200, await view(uid)), true; }
      if (m !== 'POST') return false;
      const b = await readBody(req);
      if (p === '/api/lights/find') {
        const n = await find(uid, true);
        return reply(n ? 'Found ' + n + ' new light' + (n > 1 ? 's' : '') : me.bulbs.length ? 'No new lights. All ' + me.bulbs.length + ' are here.' : 'No lights found. They need to be on the same Wi-Fi as this laptop.', true), true;
      }
      if (p === '/api/lights/set') return reply(await apply(uid, cleanTarget(me, b.target), cleanWant(b))), true;
      if (p === '/api/lights/sleep') return reply(sleepIn(uid, cleanTarget(me, b.target), +b.minutes || 30)), true;
      if (p === '/api/lights/sleep-cancel') { me.sleep = null; save(); return reply('Sleep timer off'), true; }
      if (p === '/api/lights/blink') { const x = pick(me, 'mac:' + b.mac)[0] || bad('That light is gone.'); await wiz.blink(x).catch(() => bad('That light isn’t answering.')); return reply('Blinked ' + x.name), true; }
      if (p === '/api/lights/edit') {
        const x = pick(me, 'mac:' + b.mac)[0] || bad('That light is gone.');
        if (b.name != null) { const n = text(b.name, 24); if (!n) bad('Give the light a name.'); x.name = n; }
        if (b.room != null) { const r = text(b.room, 24); if (r && !roomsOf(me).some(y => y.toLowerCase() === r.toLowerCase()) && roomsOf(me).length >= ROOM_MAX) bad('That is a lot of rooms.'); x.room = roomsOf(me).find(y => y.toLowerCase() === r.toLowerCase()) || r; }
        save(); return reply('Saved'), true;
      }
      if (p === '/api/lights/forget') { me.bulbs = me.bulbs.filter(x => x.mac !== b.mac); save(); return reply('Removed. Find my lights brings it back.'), true; }
      if (p === '/api/lights/schedule') {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.at || '')) bad('Pick a time.');
        const days = [...new Set((b.days || []).map(Number).filter(d => d >= 0 && d <= 6))]; if (!days.length) bad('Pick at least one day.');
        const act = b.act === 'on' || b.act === 'off' || b.act === 'wake' ? b.act : cleanWant(b.act || {});
        const s = { id: b.id || 's' + Math.random().toString(36).slice(2, 9), at: b.at, days: days.sort(), target: cleanTarget(me, b.target), act, ...(b.act === 'wake' ? { fade: Math.max(5, Math.min(60, +b.fade || 15)) } : {}) };
        const i = me.schedules.findIndex(x => x.id === s.id);
        if (i >= 0) me.schedules[i] = s; else { if (me.schedules.length >= SCHED_MAX) bad('That is a lot of schedules. Remove one first.'); me.schedules.push(s); }
        save(); return reply('Schedule saved'), true;
      }
      if (p === '/api/lights/schedule-toggle') { const s = me.schedules.find(x => x.id === b.id) || bad('That schedule is gone.'); s.off = !s.off; save(); return reply(s.off ? 'Schedule paused' : 'Schedule on'), true; }
      if (p === '/api/lights/scene-save') return reply(await saveScene(uid, b.name), true), true;
      if (p === '/api/lights/scene-run') return reply(await runScene(uid, String(b.id || b.name || ''))), true;
      if (p === '/api/lights/scene-also') return reply(sceneAlso(uid, String(b.id || ''), b)), true;
      if (p === '/api/lights/scene-del') { me.saved = me.saved.filter(x => x.id !== b.id); save(); return reply('Scene removed'), true; }
      if (p === '/api/lights/schedule-del') { me.schedules = me.schedules.filter(x => x.id !== b.id); save(); return reply('Schedule removed'), true; }
    } catch (e) { return send(res, e.status || 502, { error: e.message }), true; }
    return false;
  }

  return { handle, apply, saveScene, runScene, sceneAlso, savedNames: uid => mine(uid).saved.map(x => ({ id: x.id, name: x.name })), want: cleanWant, sleepIn, fade, view, words, find, has: uid => mine(uid).bulbs.length > 0, COLORS, WHITES, SCENES: wiz.SCENES, runSchedules, skipWhen: fn => { nobodyHome = uid => { try { return !!fn(uid); } catch { return false; } }; }, stop: () => { clearInterval(timer); for (const f of fades.values()) clearInterval(f.timer); fades.clear(); } };
};
module.exports.COLORS = COLORS;
module.exports.WHITES = WHITES;
