// Sample data for the preview (node build-preview.js): the new screens with no laptop behind them.
// It answers the same addresses the laptop does, from memory, so every button can be tried.
(function(){
  'use strict';
  var H = window.H, today = H.ymd(new Date()), S = H.sample(today), ME = { name: 'Sherry', kiosk: true }, VERSION = 'preview';
  S.cals = [{ id: 'k1', name: 'Family', url: 'https://example.com/family.ics', color: 'green' }];
  S.cal = [{ date: H.addDays(today, 1), time: '18:30', t: 'Mum’s birthday dinner', cal: 'Family', color: 'green' }, { date: today, time: '19:00', t: 'Call with Mum', cal: 'Family', color: 'green' }];
  S.settings.wakeWork = 'on'; S.settings.sayLeave = 'on';
  // The at-home rule in the preview: the bar at the bottom picks who is home; the PIN is 2468
  var LOCKV = { on: true, hasPin: true, rule: 'on', level: 'open', base: 'open', openUntil: 0, wait: 0, me: true, partner: true, partnerName: 'Maya' }, PIN = '2468';
  window.HI_DEMO_WHO = function(who){
    LOCKV.me = who === 'me'; LOCKV.partner = who !== 'nobody'; LOCKV.base = who === 'me' ? 'open' : who === 'partner' ? 'house' : 'locked'; LOCKV.openUntil = 0;
    LOCKV.level = LOCKV.rule === 'on' ? LOCKV.base : 'open'; if (hooks) hooks.take(view());
  };
  var strip = function(){ if (LOCKV.level === 'open') return S; var b = LOCKV.level === 'house' ? Object.assign({}, S, { inbox: [] }) : H.blank(); if (LOCKV.level === 'locked') b.settings = Object.assign({}, b.settings, { look: S.settings.look, nightFrom: S.settings.nightFrom, nightTo: S.settings.nightTo, idle: S.settings.idle, city: S.settings.city }); return b; };
  var held = function(path, body){
    if (LOCKV.level === 'open' || /^api\/(state|lock|lock\/unlock|lock\/now|weather)$/.test(path) || (path === 'api/alarms' && body && (body.act === 'stop' || body.act === 'snooze'))) return false;
    if (LOCKV.level === 'locked') return true;
    if (path === 'api/op') return !/^(todo|list)\./.test(body.op);
    return !/^api\/(lights(\/.*)?|devices|tv|ps5|away|music(\/do)?|alarms|goodnight|nightcheck|sound|routines|battery)$/.test(path) || (body && /^api\/(routines|battery)$/.test(path));
  };
  var at = Date.now() - 3 * 60e3, d = function(n){ return H.addDays(today, n); };
  var MONEY = {
    split: { ok: true, at: at, big: '$42.50', sub: 'owed to you in total', rows: ['Maya owes you $60.00', 'You owe Jordan $17.50'],
      more: { title: 'Lately', lines: [today + ': "Costco run" $184.60, paid by you, your share $46.15 ["House"]', H.addDays(today, -1) + ': "Pizza night" $62.00, paid by Maya, your share $15.50 ["House"]', H.addDays(today, -3) + ': Jordan paid you $40.00 [one-on-one with Jordan]', H.addDays(today, -5) + ': "Hydro" $138.60, paid by Jo, your share $34.65 ["House"]', H.addDays(today, -7) + ': "WALMART SUPERCENTER #3052 TORONTO ON" $7.44, paid by you, your share $0.00 [one-on-one with Moh'] },
      needs: H.appNeeds('split', '', { payments: [{ from: 'Maya', amount: 60, date: today, group: 'Maple St' }], bills: [], chores: [{ title: 'Bins out', due: d(1), group: 'Maple St' }] }, today) },
    budget: { ok: true, at: at, big: '$318.00', sub: 'safe to spend · $35.33 a day until ' + H.fmtDate(d(9)), rows: [],
      bills: [{ name: 'Netflix', amount: 16.49, due: d(1), sub: true }, { name: 'Phone', amount: 55, due: d(3) }, { name: 'Rent', amount: 1200, due: d(8) }, { name: 'Internet bill $70.00 auto-pays ' + H.fmtDate(d(12)).replace(/^\S+ /, ''), amount: 70, due: d(12) },
        { name: 'Spotify', amount: 11.99, due: d(17), sub: true }, { name: 'Car insurance', amount: 148.2, due: d(-1) }],
      more: { title: 'Budgets this month', lines: [today.slice(0, 7) + ': $1,184.20 left of $1,850.00. About $45.55 a day for everyday spending.', 'Groceries: $212.00 of $400.00, $188.00 left ($7.23/day)', 'Eating out: $96.00 of $120.00, $24.00 left ($0.92/day) - nearly used up', 'Transport: $60.00 of $150.00, $90.00 left ($3.46/day)', 'Fun: $135.00 of $120.00, $15.00 OVER', 'Shopping: $88.40 of $200.00, $111.60 left ($4.29/day)', 'Pets: $40.00 of $80.00, $40.00 left ($1.54/day)'] },
      needs: H.appNeeds('budget', '', { newCharges: 4, budgets: [{ name: 'Fun', state: 'over', left: -15 }], alerts: [] }, today) }
  };
  var LIGHTS = { bulbs: [
    { mac: 'a1', name: 'Ceiling', room: 'Bedroom', ip: '192.168.0.28', seen: Date.now(), gone: false, now: { on: true, dimming: 60 } },
    { mac: 'a2', name: 'Bed lamp', room: 'Bedroom', ip: '192.168.0.29', seen: Date.now(), gone: false, now: { on: false, dimming: 40 } },
    { mac: 'a3', name: 'Desk lamp', room: 'Bedroom', ip: '192.168.0.31', seen: Date.now(), gone: false, now: { on: true, dimming: 80 } },
    { mac: 'a4', name: 'LED strip', room: 'Desk', ip: '192.168.0.33', seen: Date.now() - 5 * 3600e3, gone: true, now: null }], rooms: ['Bedroom', 'Desk'], saved: [{ id: 'c1', name: 'Movie', n: 3, also: { tv: 'app:netflix', music: 'pause' } }, { id: 'c2', name: 'Reading', n: 3, also: {} }], scenes: { 1: 'Ocean', 2: 'Romance', 3: 'Sunset', 4: 'Party', 5: 'Fireplace', 6: 'Cozy', 9: 'Wake up', 10: 'Bedtime', 14: 'Relax', 15: 'Focus', 16: 'Reading', 18: 'TV time', 20: 'Spring', 21: 'Summer' }, sleep: null,
    schedules: [{ id: 's1', at: '06:40', days: [1, 2, 3, 4, 5], target: 'room:Bedroom', act: 'wake', fade: 15 }] };
  var DEV = { tv: { name: 'Samsung TV', ip: '192.168.0.30', seen: Date.now(), power: 'standby', allowed: true, ps5Input: 'KEY_HDMI2' }, apps: [{ id: 'netflix', name: 'Netflix' }, { id: 'youtube', name: 'YouTube' }, { id: 'prime', name: 'Prime Video' }, { id: 'disney', name: 'Disney+' }, { id: 'crave', name: 'Crave' }, { id: 'spotify', name: 'Spotify' }], ps5: { name: 'PS5', state: 'rest' },
    away: { auto: true, after: 20, phone: 'Sherry’s phone', hasPhone: true, state: 'home', since: 0, welcome: true },
    partner: { name: 'Maya', mac: '3a:1f:9c:22:7b:e0', fromCar: false, seen: Date.now() }, who: { me: true, partner: true, partnerName: 'Maya', at: Date.now() } };
  var CAR = { linked: true, car: { name: 'Kona', model: 'Kona', year: 2022 }, email: 's•••@gmail.com', prefs: { seats: true, wheel: true, vented: false, warmer: 0, extra: 0 },
    plan: { minutes: 6, temp: 22, defrost: true, rear: true, wheel: true, seats: 'medium' }, run: null,
    status: { locked: true, fuel: 62, range: 410, doorsOpen: 0, trunkOpen: false, hoodOpen: false, tires: false, at: Date.now() - 2 * 60e3 },
    log: [{ at: Date.now() - 20 * 3600e3, minutes: 6, temp: 22, from: 'big screen' }, { at: Date.now() - 26 * 3600e3, kind: 'lock', from: 'phone' }, { at: Date.now() - 44 * 3600e3, minutes: 6, temp: 22, from: 'phone' }] };
  function wx(){
    var n = window.HI_FAKE_NOW ? new Date(window.HI_FAKE_NOW) : new Date(), h = n.getHours();
    var hours = [], temps = [-3, -3, -2, -2, -1, -1, -1, -2, -3, -5, -6, -7], codes = [71, 71, 73, 3, 2, 2, 1, 1, 0, 0, 0, 0], rains = [80, 70, 60, 30, 10, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 12; i++) hours.push({ t: ('0' + ((h + i) % 24)).slice(-2) + ':00', temp: temps[i], code: codes[i], rain: rains[i] });
    var days = [[0, -2, -10, 0], [71, -1, -6, 80], [3, 1, -4, 20], [61, 3, 0, 70], [2, 2, -3, 10], [0, 0, -7, 0]].map(function(x, i){ return { date: H.addDays(today, i + 1), code: x[0], hi: x[1], lo: x[2], rain: x[3] }; });
    var alerts = S.settings.alerts === 'off' ? [] : [{ id: 'w1', name: 'Snowfall warning', kind: 'warning', colour: 'orange', area: 'Belleville - Quinte - Northumberland', from: Date.now() - 3600e3, until: Date.now() + 9 * 3600e3, text: 'Snowfall with total amounts of 15 to 20 cm is expected, beginning this evening and ending Saturday morning. Roads and walkways will likely be difficult to navigate.' }];
    var wp = S.settings.wakeWork === 'on' ? H.wakePlan(S, new Date()) : null, ask = wp && wp.at - Date.now() > 30 * 60e3 && !(S.plan && S.plan.earlier && S.plan.earlier.date === wp.date) && LOCKV.level === 'open' ? { date: wp.date, min: S.settings.snowExtra || 10, why: 'Snow', at: wp.at, start: wp.start } : null;
    return { ok: true, alerts: alerts, earlier: ask, city: 'Belleville, Ontario', temp: -3, feels: -8, code: h > 16 || h < 7 ? 0 : 71, day: h >= 7 && h < 17, hi: 1, lo: -6, rain: 40, sunrise: '07:25', sunset: '16:40', hours: hours, days: days };
  }
  var hooks;
  function view(msg){ return { ok: true, msg: msg, me: ME, version: VERSION, today: today, state: strip(), cal: LOCKV.level === 'open' ? '' : '', cals: LOCKV.level === 'open' ? [{ id: 'k1', state: 'ok' }] : [], lock: Object.assign({}, LOCKV) }; }
  var SOUNDV = { playing: null, kinds: [{ id: 'rain', name: 'Rain' }, { id: 'fan', name: 'Fan' }, { id: 'noise', name: 'Soft noise' }] };
  var BATT = { has: true, percent: 100, status: 'Full', care: 'off', canSet: true, cmd: '' };
  var ROUT = { max: 12, routines: [
    { id: 'r1', name: 'Evening lights', on: true, when: { k: 'sunset', off: -20 }, then: [{ k: 'scene', id: 'c2' }], home: true, last: { at: Date.now() - 20 * 3600e3, why: 'time', msg: 'Reading' } },
    { id: 'r2', name: 'Out the door', on: true, when: { k: 'leave' }, then: [{ k: 'lights', on: false }, { k: 'inbox', t: 'Did you lock the front door?' }] },
    { id: 'r3', name: 'Sunday reset', on: false, when: { k: 'time', at: '10:00', days: [0] }, then: [{ k: 'say', t: 'Time for the Sunday reset' }, { k: 'music', q: 'my chill playlist' }] }] };
  var ASSIST = { connected: 1, address: 'https://home.example.ca/mcp', prompts: [
    { name: 'morning_brief', title: 'Morning brief to the Inbox', description: 'Replies you owe, bills due and reminders, sent to your Home it Inbox before you wake.', text: 'Build my morning brief and put it on my Home it Inbox.\n1. Call list_updates first, so nothing is sent twice.\n2. From my email and calendar, find the replies I owe, the bills due in the next 3 days, and anything I asked to be reminded of.\n3. Send each one with send_update.' },
    { name: 'schedule_photo', title: 'Here is a photo of my schedule', description: 'Reads a photo of your work schedule and adds the shifts to Home it.', text: 'Here is a photo of my work schedule. Read every shift on it that is mine, show me the list, and ask me to confirm before you add anything.' },
    { name: 'sunday_money_checkin', title: 'Sunday money check-in', description: 'How your week went, what is due, and what needs you, across Home it, Split it and Budget it.', text: 'Do my Sunday money check-in. Call money_today and whats_due (days=7) in Home it, then tell me what needs me this week.' }] };
  function workPlan(){
    var p = S.settings.wakeWork === 'on' ? H.wakePlan(S, new Date()) : null, a = ALARMS.filter(function(x){ return x.auto === 'work'; })[0];
    if (p && p.startAt - Date.now() > 20 * 3600e3) p = null;
    var skip = !!(p && S.plan && S.plan.skip === p.date);
    if (p && !skip && p.at > Date.now() + 60e3){ if (!a || Math.abs(a.at - p.at) > 30e3){ ALARMS = ALARMS.filter(function(x){ return x.auto !== 'work'; }); ALARMS.push(a = { id: 'aw', kind: 'alarm', at: p.at, t: 'Time to get up. Work at ' + H.fmtTime(p.start), auto: 'work', for: p.date, light: S.settings.wakeLight !== 'off' }); } }
    else { ALARMS = ALARMS.filter(function(x){ return x.auto !== 'work'; }); a = null; }
    return { on: S.settings.wakeWork === 'on', next: p ? { date: p.date, start: p.start, at: p.at, earlier: p.earlier } : null, alarm: a ? { id: a.id, at: a.at } : null, skipped: skip };
  }
  function nightCheck(){
    var rows = [], on = LIGHTS.bulbs.filter(function(b){ return !b.gone && b.now && b.now.on; }), w = workPlan(), x = wx();
    rows.push(CAR.status.locked ? { k: 'car', ok: true, t: 'Car locked' } : { k: 'car', ok: false, t: 'The car is unlocked', fix: 'lock' });
    rows.push(on.length ? { k: 'lights', ok: false, t: on.length === 1 ? on[0].name + ' is still on' : on.length + ' lights are still on', fix: 'lights' } : { k: 'lights', ok: true, t: 'Lights off', sub: '1 didn’t answer' });
    rows.push(DEV.tv.power === 'on' ? { k: 'tv', ok: false, t: 'The TV is still on', fix: 'tv' } : { k: 'tv', ok: true, t: 'TV off' });
    var al = ALARMS.filter(function(a){ return a.kind === 'alarm' && a.at > Date.now(); }).sort(function(a, b){ return a.at - b.at; })[0];
    if (w.next) rows.push(w.alarm || (al && al.at < w.next.at + 3600e3) ? { k: 'alarm', ok: true, t: 'Alarm at ' + H.fmtTime(H.hhmm(new Date((w.alarm || al).at).getHours() * 60 + new Date((w.alarm || al).at).getMinutes())), sub: 'Work at ' + H.fmtTime(w.next.start) } : { k: 'alarm', ok: false, t: 'No alarm for work at ' + H.fmtTime(w.next.start), fix: 'alarm', sub: 'Set one?' });
    else rows.push({ k: 'alarm', ok: true, t: al ? 'Alarm set' : 'No work tomorrow, no alarm' });
    rows.push({ k: 'fuel', ok: true, t: 'Fuel for about ' + CAR.status.range + ' km' });
    x.alerts.forEach(function(a){ rows.push({ k: 'alert', ok: false, t: a.name + ' in effect' }); });
    if (x.earlier) rows.push({ k: 'earlier', ok: false, t: 'Snow before you leave. Wake ' + x.earlier.min + ' minutes earlier?', fix: 'earlier', date: x.earlier.date, min: x.earlier.min });
    return { rows: rows, say: '', at: Date.now() };
  }
  function setBulbs(target, b){
    LIGHTS.bulbs.forEach(function(x){
      if (x.gone || !(target === 'all' || target === 'mac:' + x.mac || target === 'room:' + x.room)) return;
      x.now = { on: b.on !== false, dimming: b.dimming || (x.now && x.now.dimming) || 100 };
    });
    hooks.set('LIGHTS', LIGHTS);
  }
  var MUSIC = { linked: true, who: 'Sherry', device: 'tv', redirect: 'http://127.0.0.1:8100/api/music/spotify/back', hasClient: true,
    devices: [{ id: 'tv', name: 'Living room TV', kind: 'tv', active: true }, { id: 'ph', name: 'Sherry’s phone', kind: 'phone', active: false }],
    now: { playing: true, title: 'Anti-Hero', by: 'Taylor Swift', device: { name: 'Living room TV', kind: 'tv', volume: 30 } } };
  var ALARMS = (function(){ var d = new Date(); d.setDate(d.getDate() + 1); d.setHours(6, 30, 0, 0); var r = new Date(Date.now() + 40 * 60e3);
    var v = new Date(); v.setHours(21, 0, 0, 0); if (v < new Date()) v.setDate(v.getDate() + 1);
    return [{ id: 'a1', kind: 'remind', at: r.getTime(), t: 'take the laundry out' }, { id: 'a4', kind: 'remind', at: v.getTime(), t: 'take my vitamins', days: [0, 1, 2, 3, 4, 5, 6] }, { id: 'a2', kind: 'alarm', at: d.getTime(), t: '', music: true, days: [0, 6] }]; })();
  window.HI_DEMO_API = function(path, body){
    return new Promise(function(ok, no){
      setTimeout(function(){
        try {
          if (held(path, body)) return no(Object.assign(new Error(LOCKV.level === 'locked' ? 'Enter your PIN to use the screen.' : 'That one needs your PIN.'), { locked: true }));
          if (path === 'api/state') return ok(view());
          if (path === 'api/lock') return ok(Object.assign({}, LOCKV));
          if (path === 'api/lock/unlock'){ if (String(body.pin) !== PIN) return no(new Error('That PIN isn’t right. (The preview’s PIN is 2468.)')); LOCKV.openUntil = Date.now() + 15 * 60e3; LOCKV.level = 'open'; return ok(view('Open for 15 minutes')); }
          if (path === 'api/lock/now'){ LOCKV.openUntil = 0; LOCKV.level = LOCKV.rule === 'on' ? LOCKV.base : 'open'; return ok(view('Locked')); }
          if (path === 'api/lock/set'){
            if (body.forget){ LOCKV.hasPin = false; LOCKV.on = false; } if (body.pin != null && !body.forget){ if (!/^\d{4,8}$/.test(body.pin)) return no(new Error('A PIN is 4 to 8 digits.')); PIN = String(body.pin); LOCKV.hasPin = true; }
            if (body.on != null && !body.forget){ if (body.on && !LOCKV.hasPin) return no(new Error('Choose a PIN first.')); LOCKV.on = !!body.on; }
            LOCKV.rule = LOCKV.on && LOCKV.hasPin ? 'on' : 'off'; LOCKV.level = LOCKV.rule === 'on' && !LOCKV.openUntil ? LOCKV.base : 'open';
            return ok(view(body.forget ? 'The PIN is gone and the rule is off' : body.pin != null ? 'PIN saved' : body.on ? 'On: the bedroom screen asks for the PIN when your phone is away' : 'Off: the bedroom screen never asks'));
          }
          if (path === 'api/away/partner'){ DEV.partner = body.mac ? { name: body.name || 'Partner', mac: body.mac, fromCar: false, seen: Date.now() } : null; DEV.who.partner = body.mac ? true : null; DEV.who.partnerName = body.mac ? DEV.partner.name : ''; hooks.set('DEV', DEV); return ok({ ok: true, msg: body.mac ? 'Saved (preview)' : 'Forgotten (preview)' }); }
          if (path === 'api/sound'){ if (body){ SOUNDV.playing = body.act === 'stop' ? null : { kind: body.kind, name: SOUNDV.kinds.filter(function(k){ return k.id === body.kind; })[0].name, until: Date.now() + (body.minutes || 30) * 60e3 }; } return ok(Object.assign({ ok: true, msg: body ? (SOUNDV.playing ? SOUNDV.playing.name + ' playing (no sound in the preview)' : 'Sound off') : undefined }, SOUNDV)); }
          if (path === 'api/battery'){ if (body) BATT.care = body.on ? 'on' : 'off'; return ok(Object.assign({ ok: true, msg: body ? (body.on ? 'Battery care on: charging stops at about 60%' : 'Battery care off') : undefined }, BATT)); }
          if (path === 'api/assistant') return ok(ASSIST);
          if (path === 'api/nightcheck') return ok(nightCheck());
          if (path === 'api/routines'){
            if (body){ var ri = ROUT.routines.map(function(r){ return r.id; }).indexOf(body.id);
              if (body.act === 'save'){ if (!String(body.name || '').trim()) return no(new Error('Give the routine a name.')); if (!(body.then || []).length) return no(new Error('Pick at least one thing for it to do.')); var nr = { id: ri >= 0 ? body.id : 'r' + Date.now(), name: body.name, on: true, when: body.when, then: body.then, home: !!body.home }; if (ri >= 0) ROUT.routines[ri] = nr; else ROUT.routines.push(nr); }
              if (body.act === 'toggle' && ri >= 0) ROUT.routines[ri].on = !ROUT.routines[ri].on;
              if (body.act === 'del' && ri >= 0) ROUT.routines.splice(ri, 1);
              if (body.act === 'run' && ri >= 0) ROUT.routines[ri].last = { at: Date.now(), why: 'now', msg: 'Done (preview)' }; }
            return ok(Object.assign({ ok: true, msg: body ? (body.act === 'run' ? 'Done (preview)' : 'Saved (preview)') : undefined }, ROUT));
          }
          if (path === 'api/lights/scene-also'){ LIGHTS.saved.forEach(function(x){ if (x.id === body.id){ x.also = {}; if (body.tv) x.also.tv = body.tv; if (body.music) x.also.music = body.music; } }); hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Saved (preview)' }); }
          if (path === 'api/lights/scene-run'){ setBulbs('all', { on: true, dimming: 40 }); return ok({ ok: true, msg: 'Scene on (preview)' }); }
          if (path === 'api/lights/scene-save'){ LIGHTS.saved.push({ id: 'c' + Date.now(), name: body.name, n: 3, also: {} }); hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Scene saved (preview)' }); }
          if (path === 'api/lights/scene-del'){ LIGHTS.saved = LIGHTS.saved.filter(function(x){ return x.id !== body.id; }); hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Scene removed (preview)' }); }
          if (path === 'api/music' || path === 'api/music/do' || path === 'api/music/setup'){
            if (path === 'api/music/do' && body){ if (body.act === 'pause') MUSIC.now.playing = false; if (body.act === 'resume') MUSIC.now.playing = true; if (body.act === 'next') MUSIC.now = Object.assign({}, MUSIC.now, { title: 'Cruel Summer', by: 'Taylor Swift' }); if (body.act === 'volume') MUSIC.now.device.volume = Math.max(0, Math.min(100, MUSIC.now.device.volume + body.step)); }
            if (path === 'api/music/setup' && body && body.device != null) MUSIC.device = body.device;
            return ok(Object.assign({ ok: true, msg: path === 'api/music' ? undefined : 'Done (preview)' }, MUSIC));
          }
          if (path === 'api/alarms'){
            if (body && body.act === 'del'){ var gone = ALARMS.filter(function(a){ return a.id === body.id; })[0]; if (gone && gone.auto === 'work'){ S.plan = S.plan || {}; S.plan.skip = gone.for; } ALARMS = ALARMS.filter(function(a){ return a.id !== body.id; }); }
            if (body && body.act === 'work' && S.plan) delete S.plan.skip;
            if (body && body.act === 'add'){ if (body.kind === 'remind' && !body.t) return no(new Error('Say what the reminder is for.')); var p2 = body.at.split(':'), d2 = new Date(); d2.setHours(+p2[0], +p2[1], 0, 0); if (d2 < new Date()) d2.setDate(d2.getDate() + 1); ALARMS.push({ id: 'a' + Date.now(), kind: body.kind === 'remind' ? 'remind' : 'alarm', at: d2.getTime(), t: body.t || '', music: !!body.music, days: body.days && body.days.length ? body.days : undefined }); }
            var wpl = workPlan();
            return ok({ ok: true, alarms: ALARMS, work: wpl, msg: body ? (body.act === 'work' ? 'The work alarm is back' : 'Saved (preview)') : undefined });
          }
          if (path === 'api/op'){ var m = H.apply(S, body.op, body.args, { today: today, now: Date.now(), rid: function(p){ return p + Math.random().toString(36).slice(2, 9); } }); return ok(view(m)); }
          if (path === 'api/lights/set'){ setBulbs(body.target, body); return ok({ ok: true, msg: body.on === false ? 'Off' : 'On' }); }
          if (path === 'api/lights' ) return ok(LIGHTS);
          if (path === 'api/lights/sleep'){ LIGHTS.sleep = { at: Date.now() + body.minutes * 60e3, target: body.target }; hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Off in ' + body.minutes + ' min (preview)' }); }
          if (path === 'api/lights/sleep-cancel'){ LIGHTS.sleep = null; hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Timer off' }); }
          if (path === 'api/devices/tv-set'){ DEV.tv.ps5Input = body.ps5Input; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Saved' }); }
          if (path === 'api/lights/find' || path === 'api/devices/find') return ok({ ok: true, msg: 'Looked again (preview)' });
          if (path === 'api/devices') return ok(DEV);
          if (path === 'api/tv'){ if (body.act === 'on' || body.act === 'off') DEV.tv.power = body.act === 'on' ? 'on' : 'standby'; if (body.act === 'app' || body.act === 'input') DEV.tv.power = 'on'; hooks.set('DEV', DEV); return ok({ ok: true, msg: ({ on: 'TV on', off: 'TV off', volup: 'Louder', voldown: 'Quieter', mute: 'Mute pressed', app: 'Opening ' + body.arg, input: 'Switched to ' + String(body.arg).replace('KEY_HDMI', 'HDMI ') })[body.act] + ' (preview)' }); }
          if (path === 'api/ps5'){ DEV.ps5.state = body.act === 'on' ? 'on' : 'rest'; if (body.act === 'on') DEV.tv.power = 'on'; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'PS5 ' + (body.act === 'on' ? 'waking up' : 'resting') + ' (preview)' }); }
          if (path === 'api/away'){ DEV.away.state = body.on ? 'away' : 'home'; DEV.away.since = Date.now(); if (body.on){ setBulbs('all', { on: false }); DEV.tv.power = 'standby'; } hooks.set('DEV', DEV); return ok({ ok: true, msg: body.on ? 'Away: lights off, TV off (preview)' : 'Welcome home (preview)' }); }
          if (path === 'api/away/settings'){ if (body.auto != null) DEV.away.auto = !!body.auto; if (body.after != null) DEV.away.after = body.after; if (body.welcome != null) DEV.away.welcome = !!body.welcome; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Saved' }); }
          if (path === 'api/goodnight'){ var keep = LIGHTS.bulbs[2]; setBulbs('all', { on: false }); if (!window.HI_DEMO_NIGHT){ window.HI_DEMO_NIGHT = 1; keep.now = { on: true, dimming: 80 }; CAR.status.locked = false; hooks.set('CAR', CAR); hooks.set('LIGHTS', LIGHTS); } DEV.tv.power = 'standby'; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Goodnight: lights off, TV off (preview)', check: nightCheck() }); }
          if (path === 'api/car/start'){ CAR.run = { state: 'on', at: Date.now(), until: Date.now() + 600e3, msg: 'The car is running. It turns itself off after 10 minutes. (preview)' }; hooks.set('CAR', CAR); return ok({ ok: true, msg: 'Starting the car (preview)' }); }
          if (path === 'api/car/stop'){ CAR.run = { state: 'stopped', at: Date.now(), msg: 'Asked the car to turn off.' }; hooks.set('CAR', CAR); return ok({ ok: true, msg: 'Turning the car off (preview)' }); }
          if (path === 'api/car' || path.indexOf('api/car/status') === 0){ if (CAR.status) CAR.status.at = Date.now(); return ok(CAR); }
          if (path === 'api/car/lock'){ CAR.status.locked = body.on; CAR.log.unshift({ at: Date.now(), kind: body.on ? 'lock' : 'unlock', from: 'big screen' }); hooks.set('CAR', CAR); return ok(Object.assign({ ok: true, msg: body.on ? 'Locking the car (preview)' : 'Unlocking (preview)' }, CAR)); }
          if (path === 'api/car/prefs'){ Object.assign(CAR.prefs, body); hooks.set('CAR', CAR); return ok(Object.assign({ ok: true, msg: 'Saved' }, CAR)); }
          if (path === 'api/car/forget' || path === 'api/car/link'){ return ok(Object.assign({ ok: true, msg: 'This works once it’s on the laptop' }, CAR)); }
          if (path.indexOf('api/lights/schedule') === 0){ if (path === 'api/lights/schedule') LIGHTS.schedules.push(Object.assign({ id: 's' + Date.now() }, body)); if (path === 'api/lights/schedule-del') LIGHTS.schedules = LIGHTS.schedules.filter(function(x){ return x.id !== body.id; }); if (path === 'api/lights/schedule-toggle') LIGHTS.schedules.forEach(function(x){ if (x.id === body.id) x.off = !x.off; }); hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Saved (preview)' }); }
          if (path === 'api/lights/edit'){ LIGHTS.bulbs.forEach(function(x){ if (x.mac === body.mac){ x.name = body.name || x.name; x.room = body.room || x.room; } }); if (body.room && LIGHTS.rooms.indexOf(body.room) < 0) LIGHTS.rooms.push(body.room); hooks.set('LIGHTS', LIGHTS); return ok({ ok: true, msg: 'Saved' }); }
          if (path === 'api/lights/blink' || path === 'api/lights/forget' || path === 'api/kiosk' || path === 'api/away/this-phone') return ok({ ok: true, msg: 'This works once it’s on the laptop' });
          if (path === 'api/city') return ok(Object.assign(view('Saved (preview)'), {}));
          if (path === 'api/weather') return ok(wx());
          if (path === 'api/money') return ok(MONEY);
          no(new Error('Not in the preview'));
        } catch (e){ no(e); }
      }, 60);
    });
  };
  window.HI_DEMO_START = function(h){
    hooks = h; h.take(view());
    h.set('WX', wx()); h.set('MONEY', MONEY); h.set('LIGHTS', LIGHTS); h.set('DEV', DEV); h.set('CAR', CAR);
  };
})();
