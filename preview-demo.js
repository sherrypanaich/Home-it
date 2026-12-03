// Sample data for the preview (node build-preview.js): the new screens with no laptop behind them.
// It answers the same addresses the laptop does, from memory, so every button can be tried.
(function(){
  'use strict';
  var H = window.H, today = H.ymd(new Date()), S = H.sample(today), ME = { name: 'Sherry', kiosk: true }, VERSION = 'preview';
  S.cal = [{ date: H.addDays(today, 1), time: '18:30', t: 'Mum’s birthday dinner' }];
  var at = Date.now() - 3 * 60e3, d = function(n){ return H.addDays(today, n); };
  var MONEY = {
    split: { ok: true, at: at, big: '$42.50', sub: 'owed to you in total', rows: ['Maya owes you $60.00', 'You owe Jordan $17.50'],
      more: { title: 'Lately', lines: ['Costco run, you paid $184.60, your share $46.15', 'Pizza night, Maya paid $62.00', 'Jordan paid you $40.00', 'Hydro, Jo paid $138.60'] },
      needs: H.appNeeds('split', '', { payments: [{ from: 'Maya', amount: 60, date: today, group: 'Maple St' }], bills: [], chores: [{ title: 'Bins out', due: d(1), group: 'Maple St' }] }, today) },
    budget: { ok: true, at: at, big: '$318.00', sub: 'safe to spend · $35.33 a day until ' + H.fmtDate(d(9)), rows: [],
      bills: [{ name: 'Netflix', amount: 16.49, due: d(1), sub: true }, { name: 'Phone', amount: 55, due: d(3) }, { name: 'Rent', amount: 1200, due: d(8) }, { name: 'Internet', amount: 70, due: d(12) },
        { name: 'Spotify', amount: 11.99, due: d(17), sub: true }, { name: 'Car insurance', amount: 162.4, due: d(-1) }],
      more: { title: 'Budgets this month', lines: ['Groceries: $212 of $400, $188 left ($10/day)', 'Eating out: $96 of $120, $24 left - nearly used up', 'Transport: $60 of $150, $90 left', 'Fun: $135 of $120, $15 OVER'] },
      needs: H.appNeeds('budget', '', { newCharges: 4, budgets: [{ name: 'Fun', state: 'over', left: -15 }], alerts: [] }, today) }
  };
  var LIGHTS = { bulbs: [
    { mac: 'a1', name: 'Ceiling', room: 'Bedroom', ip: '192.168.0.28', seen: Date.now(), gone: false, now: { on: true, dimming: 60 } },
    { mac: 'a2', name: 'Bed lamp', room: 'Bedroom', ip: '192.168.0.29', seen: Date.now(), gone: false, now: { on: false, dimming: 40 } },
    { mac: 'a3', name: 'Desk lamp', room: 'Bedroom', ip: '192.168.0.31', seen: Date.now(), gone: false, now: { on: true, dimming: 80 } },
    { mac: 'a4', name: 'LED strip', room: 'Desk', ip: '192.168.0.33', seen: Date.now() - 5 * 3600e3, gone: true, now: null }], rooms: ['Bedroom', 'Desk'], saved: [{ id: 'c1', name: 'Movie', n: 3 }, { id: 'c2', name: 'Reading', n: 3 }], scenes: { 1: 'Ocean', 2: 'Romance', 3: 'Sunset', 4: 'Party', 5: 'Fireplace', 6: 'Cozy', 9: 'Wake up', 10: 'Bedtime', 14: 'Relax', 15: 'Focus', 16: 'Reading', 18: 'TV time', 20: 'Spring', 21: 'Summer' }, sleep: null,
    schedules: [{ id: 's1', at: '06:40', days: [1, 2, 3, 4, 5], target: 'room:Bedroom', act: 'wake', fade: 15 }] };
  var DEV = { tv: { name: 'Samsung TV', ip: '192.168.0.30', seen: Date.now(), power: 'standby', allowed: true, ps5Input: 'KEY_HDMI2' }, apps: [{ id: 'netflix', name: 'Netflix' }, { id: 'youtube', name: 'YouTube' }, { id: 'prime', name: 'Prime Video' }, { id: 'disney', name: 'Disney+' }, { id: 'crave', name: 'Crave' }, { id: 'spotify', name: 'Spotify' }], ps5: { name: 'PS5', state: 'rest' },
    away: { auto: true, after: 20, phone: 'Sherry’s phone', hasPhone: true, state: 'home', since: 0, welcome: true } };
  var CAR = { linked: true, car: { name: 'Kona', model: 'Kona', year: 2022 }, email: 's•••@gmail.com', prefs: { seats: true, wheel: true, vented: false, warmer: 0, extra: 0 },
    plan: { minutes: 6, temp: 22, defrost: true, rear: true, wheel: true, seats: 'medium' }, run: null,
    status: { locked: true, fuel: 62, range: 410, doorsOpen: 0, trunkOpen: false, hoodOpen: false, tires: false, at: Date.now() - 2 * 60e3 },
    log: [{ at: Date.now() - 20 * 3600e3, minutes: 6, temp: 22, from: 'big screen' }, { at: Date.now() - 26 * 3600e3, kind: 'lock', from: 'phone' }, { at: Date.now() - 44 * 3600e3, minutes: 6, temp: 22, from: 'phone' }] };
  function wx(){
    var n = window.HI_FAKE_NOW ? new Date(window.HI_FAKE_NOW) : new Date(), h = n.getHours();
    var hours = [], temps = [-3, -3, -2, -2, -1, -1, -1, -2, -3, -5, -6, -7], codes = [71, 71, 73, 3, 2, 2, 1, 1, 0, 0, 0, 0], rains = [80, 70, 60, 30, 10, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 12; i++) hours.push({ t: ('0' + ((h + i) % 24)).slice(-2) + ':00', temp: temps[i], code: codes[i], rain: rains[i] });
    var days = [[0, -2, -10, 0], [71, -1, -6, 80], [3, 1, -4, 20], [61, 3, 0, 70], [2, 2, -3, 10], [0, 0, -7, 0]].map(function(x, i){ return { date: H.addDays(today, i + 1), code: x[0], hi: x[1], lo: x[2], rain: x[3] }; });
    return { ok: true, city: 'Belleville, Ontario', temp: -3, feels: -8, code: h > 16 || h < 7 ? 0 : 71, day: h >= 7 && h < 17, hi: 1, lo: -6, rain: 40, sunrise: '07:25', sunset: '16:40', hours: hours, days: days };
  }
  var hooks;
  function view(msg){ return { ok: true, msg: msg, me: ME, version: VERSION, today: today, state: S }; }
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
    return [{ id: 'a1', kind: 'remind', at: r.getTime(), t: 'take the laundry out' }, { id: 'a2', kind: 'alarm', at: d.getTime(), t: '', music: true }]; })();
  window.HI_DEMO_API = function(path, body){
    return new Promise(function(ok, no){
      setTimeout(function(){
        try {
          if (path === 'api/state') return ok(view());
          if (path === 'api/music' || path === 'api/music/do' || path === 'api/music/setup'){
            if (path === 'api/music/do' && body){ if (body.act === 'pause') MUSIC.now.playing = false; if (body.act === 'resume') MUSIC.now.playing = true; if (body.act === 'next') MUSIC.now = Object.assign({}, MUSIC.now, { title: 'Cruel Summer', by: 'Taylor Swift' }); if (body.act === 'volume') MUSIC.now.device.volume = Math.max(0, Math.min(100, MUSIC.now.device.volume + body.step)); }
            if (path === 'api/music/setup' && body && body.device != null) MUSIC.device = body.device;
            return ok(Object.assign({ ok: true, msg: path === 'api/music' ? undefined : 'Done (preview)' }, MUSIC));
          }
          if (path === 'api/alarms'){
            if (body && body.act === 'del') ALARMS = ALARMS.filter(function(a){ return a.id !== body.id; });
            if (body && body.act === 'add'){ var p2 = body.at.split(':'), d2 = new Date(); d2.setHours(+p2[0], +p2[1], 0, 0); if (d2 < new Date()) d2.setDate(d2.getDate() + 1); ALARMS.push({ id: 'a' + Date.now(), kind: 'alarm', at: d2.getTime(), t: '', music: !!body.music }); }
            return ok({ ok: true, alarms: ALARMS, msg: body ? 'Saved (preview)' : undefined });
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
          if (path === 'api/goodnight'){ setBulbs('all', { on: false }); DEV.tv.power = 'standby'; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Goodnight: lights off, TV off (preview)' }); }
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
