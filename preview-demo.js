// Sample data for the preview (node build-preview.js): the new screens with no laptop behind them.
// It answers the same addresses the laptop does, from memory, so every button can be tried.
(function(){
  'use strict';
  var H = window.H, today = H.ymd(new Date()), S = H.sample(today), ME = { name: 'Sherry', kiosk: true }, VERSION = 'preview';
  S.cal = [{ date: H.addDays(today, 1), time: '18:30', t: 'Mum’s birthday dinner' }];
  var at = Date.now() - 3 * 60e3, d = function(n){ return H.addDays(today, n); };
  var MONEY = {
    split: { ok: true, at: at, big: '$42.50', sub: 'owed to you in total', rows: ['Maya owes you $60.00', 'You owe Jordan $17.50'] },
    budget: { ok: true, at: at, big: '$318.00', sub: 'safe to spend · $35.33 a day until ' + H.fmtDate(d(9)), rows: [],
      bills: [{ name: 'Netflix', amount: 16.49, due: d(1), sub: true }, { name: 'Phone', amount: 55, due: d(3) }, { name: 'Rent', amount: 1200, due: d(8) }, { name: 'Internet', amount: 70, due: d(12) },
        { name: 'Spotify', amount: 11.99, due: d(17), sub: true }, { name: 'Car insurance', amount: 162.4, due: d(-1) }],
      more: { title: 'Budgets this month', lines: ['Groceries: $212 of $400, $188 left ($10/day)', 'Eating out: $96 of $120, $24 left - nearly used up', 'Transport: $60 of $150, $90 left', 'Fun: $135 of $120, $15 OVER'] } }
  };
  var LIGHTS = { bulbs: [
    { mac: 'a1', name: 'Ceiling', room: 'Bedroom', gone: false, now: { on: true, dimming: 60 } },
    { mac: 'a2', name: 'Bed lamp', room: 'Bedroom', gone: false, now: { on: false, dimming: 40 } },
    { mac: 'a3', name: 'Desk lamp', room: 'Bedroom', gone: false, now: { on: true, dimming: 80 } },
    { mac: 'a4', name: 'LED strip', room: 'Bedroom', gone: true, now: null }] };
  var DEV = { tv: { name: 'Samsung TV', power: 'standby', allowed: true }, ps5: { name: 'PS5', state: 'rest' },
    away: { auto: true, after: 20, phone: 'Sherry’s phone', hasPhone: true, state: 'home', since: 0 } };
  var CAR = { linked: true, car: { name: 'Kona' }, plan: { minutes: 10, temp: 22 }, run: null, status: { locked: true } };
  function wx(){
    var n = window.HI_FAKE_NOW ? new Date(window.HI_FAKE_NOW) : new Date(), h = n.getHours();
    return { ok: true, city: 'Belleville, Ontario', temp: -3, feels: -8, code: h > 16 || h < 7 ? 0 : 71, day: h >= 7 && h < 17, hi: 1, lo: -6, rain: 40, sunrise: '07:25', sunset: '16:40' };
  }
  var hooks;
  function view(msg){ return { ok: true, msg: msg, me: ME, version: VERSION, today: today, state: S }; }
  function setBulbs(target, b){
    LIGHTS.bulbs.forEach(function(x){
      if (x.gone || !(target === 'all' || target === 'mac:' + x.mac)) return;
      x.now = { on: b.on !== false, dimming: b.dimming || (x.now && x.now.dimming) || 100 };
    });
    hooks.set('LIGHTS', LIGHTS);
  }
  window.HI_DEMO_API = function(path, body){
    return new Promise(function(ok, no){
      setTimeout(function(){
        try {
          if (path === 'api/state') return ok(view());
          if (path === 'api/op'){ var m = H.apply(S, body.op, body.args, { today: today, now: Date.now(), rid: function(p){ return p + Math.random().toString(36).slice(2, 9); } }); return ok(view(m)); }
          if (path === 'api/lights/set'){ setBulbs(body.target, body); return ok({ ok: true, msg: body.on === false ? 'Off' : 'On' }); }
          if (path === 'api/lights' ) return ok(LIGHTS);
          if (path === 'api/lights/find' || path === 'api/devices/find') return ok({ ok: true, msg: 'Looked again (preview)' });
          if (path === 'api/devices') return ok(DEV);
          if (path === 'api/tv'){ if (body.act === 'on' || body.act === 'off') DEV.tv.power = body.act === 'on' ? 'on' : 'standby'; hooks.set('DEV', DEV); return ok({ ok: true, msg: { on: 'TV on', off: 'TV off', volup: 'Louder', voldown: 'Quieter', mute: 'Mute pressed' }[body.act] + ' (preview)' }); }
          if (path === 'api/ps5'){ DEV.ps5.state = body.act === 'on' ? 'on' : 'rest'; if (body.act === 'on') DEV.tv.power = 'on'; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'PS5 ' + (body.act === 'on' ? 'waking up' : 'resting') + ' (preview)' }); }
          if (path === 'api/away'){ DEV.away.state = body.on ? 'away' : 'home'; DEV.away.since = Date.now(); if (body.on){ setBulbs('all', { on: false }); DEV.tv.power = 'standby'; } hooks.set('DEV', DEV); return ok({ ok: true, msg: body.on ? 'Away: lights off, TV off (preview)' : 'Welcome home (preview)' }); }
          if (path === 'api/away/settings'){ if (body.auto != null) DEV.away.auto = !!body.auto; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Saved' }); }
          if (path === 'api/goodnight'){ setBulbs('all', { on: false }); DEV.tv.power = 'standby'; hooks.set('DEV', DEV); return ok({ ok: true, msg: 'Goodnight: lights off, TV off (preview)' }); }
          if (path === 'api/car/start'){ CAR.run = { state: 'on', at: Date.now(), until: Date.now() + 600e3, msg: 'The car is running. It turns itself off after 10 minutes. (preview)' }; hooks.set('CAR', CAR); return ok({ ok: true, msg: 'Starting the car (preview)' }); }
          if (path === 'api/car/stop'){ CAR.run = { state: 'stopped', at: Date.now(), msg: 'Asked the car to turn off.' }; hooks.set('CAR', CAR); return ok({ ok: true, msg: 'Turning the car off (preview)' }); }
          if (path === 'api/car') return ok(CAR);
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
