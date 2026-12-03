// Home it 2: the bedside display and the phone, drawn with the Home iT design system (ds/bundle.css, ds/bundle.js).
// One file for both: window.HI_MODE is 'display' (1280 x 720, scaled to fit) or 'phone' (one column, tabs at the bottom).
// Every number comes from the laptop: /api/state (home.js rules), /api/weather, /api/money, /api/lights, /api/devices, /api/car.
// Features move over from the classic screen one at a time; the classic screen stays at /classic until they all have.
(function(){
  'use strict';
  var H = window.H, I = window.HomeIT, MODE = window.HI_MODE === 'phone' ? 'phone' : 'display', DEMO = !!window.HOMEIT_DEMO;
  var root = document.documentElement, stage = document.getElementById('stage');
  var S = null, ME = { name: '', kiosk: false }, VERSION = '', WX = null, MONEY = {}, LIGHTS = null, DEV = null, CAR = null, V = null;
  var store = { get: function(k){ try { return localStorage.getItem('homeit2.' + k); } catch(e){ return null; } }, set: function(k, v){ try { localStorage.setItem('homeit2.' + k, v); } catch(e){} } };
  var ui = { screen: store.get('screen') || 'today', priv: store.get('private') === '1', sheet: null, carArm: 0, goodnight: +store.get('goodnight') || 0, peek: 0, added: '', dragging: false, offline: false, minute: -1, busy: {} };
  if (['today', 'room', 'money', 'more'].indexOf(ui.screen) < 0 || (MODE === 'display' && ui.screen === 'more')) ui.screen = 'today';

  // ---------- small helpers ----------
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(name, weight, cls){ var s = I.icon(name, weight ? { weight: weight } : undefined); return cls ? s.replace('class="hi-ico"', 'class="hi-ico ' + cls + '"') : s; }
  function now(){ return window.HI_FAKE_NOW ? new Date(window.HI_FAKE_NOW) : new Date(); }
  function nowM(){ var d = now(); return d.getHours() * 60 + d.getMinutes(); }
  // '14:05' -> ['2:05', 'PM']
  function hm(t){ var x = H.fmtTime(t); return [x.slice(0, -3), x.slice(-2)]; }
  function timeHtml(t){ var x = hm(t); return esc(x[0]) + '<small>' + x[1] + '</small>'; }
  function clockText(){ var d = now(); return hm(H.hhmm(d.getHours() * 60 + d.getMinutes())); }
  function dayCaption(withTime){
    var d = now(), date = H.ymd(d), long = H.DAYS_LONG[H.dow(date)];
    if (withTime) return long + ' · ' + H.fmtTime(H.hhmm(nowM()));
    return long + ' · ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()] + ' ' + d.getDate();
  }
  function hello(){ var h = now().getHours(), n = ME.name ? ', ' + ME.name : ''; return (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + n; }
  function minsWords(m){ m = Math.max(0, Math.round(m)); var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min'; }
  function deg(n){ return n == null ? '–' : (n < 0 ? '−' + Math.abs(Math.round(n)) : Math.round(n)) + '°'; }
  function money(s){ return '<span class="hi-amount">' + esc(s) + '</span>'; }
  var toastT;
  function toast(msg){
    if (!msg) return; var t = document.getElementById('toast');
    t.innerHTML = '<span class="hi-disc hi-disc--cool">' + ico('check', 'bold') + '</span><div class="hi-notice__text"><p class="hi-notice__title">' + esc(msg) + '</p></div>';
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function(){ t.hidden = true; }, 3200);
  }
  function oops(e){ toast(e && e.message ? e.message : 'That didn’t work. Try again.'); }

  // ---------- weather words and icons (WMO codes) ----------
  function sky(code, day){
    if (code === 0 || code === 1) return [day === false ? 'moon' : 'sun', code ? 'Mostly clear' : 'Clear'];
    if (code === 2) return ['cloud-rain', 'Partly cloudy'];
    if (code === 3) return ['cloud-rain', 'Cloudy'];
    if (code === 45 || code === 48) return ['waves', 'Foggy'];
    if (code >= 51 && code <= 57) return ['cloud-rain', 'Drizzle'];
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ['cloud-rain', 'Rain'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['cloud-rain', 'Snow'];
    if (code >= 95) return ['cloud-rain', 'Storms'];
    return ['cloud-rain', 'Cloudy'];
  }

  // ---------- talking to the laptop ----------
  function api(path, body){
    if (DEMO) return window.HI_DEMO_API(path, body);
    return fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' })
      .then(function(r){
        if (r.status === 401){ location.href = 'login'; throw new Error('Signed out'); }
        return r.json().then(function(j){ if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; });
      }, function(){ throw new Error('Can’t reach Home it right now'); });
  }
  function op(name, args){ return api('api/op', { op: name, args: args }).then(function(j){ take(j); toast(j.msg); return j; }, oops); }
  function take(j){
    if (VERSION && j.version !== VERSION) return location.reload();   // the laptop updated itself
    S = j.state; ME = j.me; VERSION = j.version; render();
  }
  function loadState(){ return api('api/state').then(take); }
  function loadWeather(){ return api('api/weather').then(function(w){ WX = w; render(); }, function(){}); }
  function loadMoney(){ return api('api/money').then(function(m){ MONEY = m || {}; render(); }, function(){}); }
  function loadLights(){ return api('api/lights').then(function(l){ LIGHTS = l; render(); }, function(){ LIGHTS = LIGHTS || { bulbs: [] }; render(); }); }
  function loadDevices(){ return api('api/devices').then(function(d){ DEV = d; render(); }, function(){ DEV = DEV || {}; render(); }); }
  function loadCar(){ return api('api/car').then(function(c){ CAR = c; render(); }, function(){}); }
  function loadAll(){ return loadState().then(function(){ loadWeather(); loadMoney(); loadLights(); loadDevices(); loadCar(); }); }

  // ---------- what is true right now ----------
  function sun(){ var m = function(t){ return t ? H.mins(t) : null; }; return WX && WX.ok ? { rise: m(WX.sunrise), set: m(WX.sunset) } : null; }
  function view(){ V = H.dayView(S, now(), sun()); return V; }
  function bulbs(){ return LIGHTS && LIGHTS.bulbs ? LIGHTS.bulbs : []; }
  function lit(){ return bulbs().filter(function(b){ return !b.gone && b.now && b.now.on; }); }
  function tvOn(){ return !!(DEV && DEV.tv && DEV.tv.power === 'on'); }
  function onCount(){ return lit().length + (tvOn() ? 1 : 0); }
  function away(){ return DEV && DEV.away && DEV.away.state === 'away'; }
  function company(){ return V && V.company; }
  // Night look by day and night, Day look in daylight, Sleep while the bedside clock shows
  function themeFor(){
    var look = S.settings.look;
    if (look === 'light') return 'day';
    if (look === 'dark') return 'night';
    return V.dark ? 'night' : 'day';
  }
  function sleeping(){
    if (MODE !== 'display' || ui.sheet) return false;
    if (Date.now() < ui.peek) return false;
    return Date.now() < ui.goodnight || V.night;
  }

  // ---------- pieces ----------
  var NAV = [['today', 'house-simple', 'Today'], ['room', 'lightbulb', 'Room'], ['money', 'wallet', 'Money']];
  function nav(rail){
    var items = NAV.concat(MODE === 'phone' ? [['more', 'sliders-horizontal', 'More']] : []);
    var a = items.map(function(x){
      var cur = x[0] === ui.screen;
      return '<a class="hi-nav__item' + (cur ? ' is-current' : '') + '" href="#' + x[0] + '" data-go="' + x[0] + '"' + (cur ? ' aria-current="page"' : '') + '>' + ico(x[1], cur ? 'fill' : '') + x[2] + '</a>';
    }).join('');
    if (rail) a += '<span class="hi-nav__spacer"></span><a class="hi-nav__item" href="#more" data-sheet="more">' + ico('sliders-horizontal') + 'More</a>';
    return '<nav class="hi-nav' + (rail ? ' hi-nav--rail' : '') + '" aria-label="Screens">' + a + '</nav>';
  }
  function pill(kind, icon, text){ return '<span class="hi-pill' + (kind ? ' hi-pill--' + kind : '') + '">' + (icon ? ico(icon, '', 'hi-ico--sm') : '') + esc(text) + '</span>'; }
  function reading(caption, value, note, glow){
    return '<div class="hi-reading' + (glow ? ' hi-reading--glow' : '') + '"><p class="hi-caption">' + esc(caption) + '</p><p class="hi-reading__value">' + value + '</p>' + (note ? '<p class="hi-reading__note">' + esc(note) + '</p>' : '') + '</div>';
  }
  function wakeWord(){ var w = S.settings.wake || 'oye'; return w.charAt(0).toUpperCase() + w.slice(1); }
  function voiceHint(phrase){
    if (S.settings.voice === 'off') return '';
    return '<button class="hi-voice" data-mic type="button"><span class="hi-voice__mic">' + ico('microphone') + '</span>Say “' + esc(wakeWord()) + ', ' + esc(phrase) + '”</button>';
  }
  function empty(icon, kind, title, note, button){
    return '<div class="hi-empty"><span class="hi-disc' + (kind ? ' hi-disc--' + kind : '') + '">' + ico(icon) + '</span><p class="hi-empty__title">' + esc(title) + '</p>' + (note ? '<p class="hi-empty__note">' + esc(note) + '</p>' : '') + (button || '') + '</div>';
  }
  function notice(icon, kind, title, note, button){
    return '<div class="hi-notice" role="status"><span class="hi-disc hi-disc--' + kind + '">' + ico(icon) + '</span><div class="hi-notice__text"><p class="hi-notice__title">' + esc(title) + '</p>' + (note ? '<p class="hi-notice__note">' + esc(note) + '</p>' : '') + '</div>' + (button || '') + '</div>';
  }
  function dayArc(){
    if (!WX || !WX.ok || !WX.sunrise || !WX.sunset) return '';
    var r = hm(WX.sunrise), s = hm(WX.sunset);
    return '<div class="hi-dayarc door__arc" data-rise="' + WX.sunrise + '" data-set="' + WX.sunset + '" data-now="' + H.hhmm(nowM()) + '"><div class="hi-dayarc__sky">'
      + '<svg viewBox="0 0 332 120" role="img" aria-label="Daylight today: sunrise ' + r.join(' ') + ', sunset ' + s.join(' ') + '"><path class="hi-dayarc__track" d="M26 110A158.7 158.7 0 0 1 306 110" pathLength="100"/><path class="hi-dayarc__done" d="M26 110A158.7 158.7 0 0 1 306 110" pathLength="100" stroke-dasharray="0 100"/><line class="hi-dayarc__horizon" x1="0" y1="110" x2="332" y2="110"/><circle class="hi-dayarc__halo" cx="26" cy="110" r="16"/><circle class="hi-dayarc__sun" cx="26" cy="110" r="8"/></svg>'
      + '<div class="hi-dayarc__mid"><span class="hi-dayarc__left"></span><span class="hi-dayarc__note"></span></div></div>'
      + '<div class="hi-dayarc__ends"><span>' + ico('sun-horizon', '', 'hi-ico--sm') + r.join(' ') + '</span><span>' + s.join(' ') + ico('moon', '', 'hi-ico--sm') + '</span></div></div>';
  }

  // Today's agenda: shifts, plans and calendar events, earliest first
  function agenda(){
    var date = V.date, m = V.nowM, rows = [];
    H.shiftsOn(S, date).forEach(function(x){ rows.push({ time: x.start, title: x.place === 'Work' ? 'Work shift' : x.place, where: 'Until ' + H.fmtTime(H.hhmm(H.mins(x.start) + x.mins)), end: H.mins(x.start) + x.mins, shift: true }); });
    (V.events || []).forEach(function(e){ rows.push({ time: e.time || '', title: e.t, where: e.d ? 'Done' : e.time ? '' : 'Any time today', end: e.time ? H.mins(e.time) + 60 : 1440, done: e.d, id: e.id }); });
    (S.cal || []).filter(function(c){ return c.date === date; }).forEach(function(c){ rows.push({ time: c.time || '', title: c.t, where: 'Calendar', end: c.time ? H.mins(c.time) + 60 : 1440 }); });
    rows.sort(function(a, b){ return (a.time || '99').localeCompare(b.time || '99'); });
    var next = rows.filter(function(r){ return !r.done && r.time && H.mins(r.time) >= m; })[0] || rows.filter(function(r){ return !r.done && r.end > m; })[0];
    if (next) next.next = true;
    return rows;
  }
  function agendaRow(r){
    return '<div class="hi-agenda' + (r.next ? ' is-next' : '') + (r.done ? ' is-done' : '') + '"><span class="hi-agenda__time">' + (r.time ? timeHtml(r.time) : 'All<small>day</small>') + '</span><div><p class="hi-agenda__title">' + esc(r.title) + '</p>'
      + (r.where ? '<p class="hi-agenda__where">' + esc(r.where) + '</p>' : '') + '</div>' + (r.next ? pill('glow', '', 'Next') : '') + '</div>';
  }
  function todoRow(x, list){
    return '<button class="hi-check' + (x.d ? ' is-done' : '') + '" aria-pressed="' + !!x.d + '" data-todo="' + esc(x.id) + '" data-list="' + list + '"><span class="hi-check__box">' + ico('check', 'bold') + '</span><span class="hi-check__text">' + esc(x.t) + '</span>'
      + (x.due ? '<span class="hi-check__meta">' + esc(H.fmtTime(x.due)) + '</span>' : '') + '</button>';
  }
  function needsYou(){ if (!S.inbox) return []; return H.inboxView(S, Date.now(), V.date).open; }
  function inboxRow(x){
    var due = x.due ? H.dueLabel(x.due, V.date) : '';
    return '<button class="hi-check' + (due === 'late' ? ' is-late' : '') + '" aria-pressed="false" data-inbox="' + esc(x.id) + '"><span class="hi-check__box">' + ico('check', 'bold') + '</span><span class="hi-check__text">' + esc(x.t) + '</span>'
      + (due ? '<span class="hi-check__meta">' + esc(due === 'late' ? 'Late' : due.charAt(0).toUpperCase() + due.slice(1)) + '</span>' : '') + '</button>';
  }

  // The leave card: when to go, the shift, and the car
  function leaveCard(cls){
    var out = '', ph = V.phase, sh = V.shift;
    if (sh && (ph === 'before' || ph === 'soon')){
      var left = V.toLeave, start = hm(sh.start);
      out += reading(left > 0 ? 'Leave in' : 'Time to go', left > 0 ? (left >= 60 ? Math.floor(left / 60) + '<span class="hi-reading__unit">h</span> ' + (left % 60) + '<span class="hi-reading__unit">min</span>' : left + '<span class="hi-reading__unit">min</span>') : 'Now', 'To make your ' + start[0] + ' ' + start[1] + ' shift', true);
      out += '<dl class="' + cls + '__plan"><div><dt>Leave</dt><dd>' + hm(H.hhmm(V.leaveM))[0] + '</dd></div><div><dt>Shift</dt><dd>' + start[0] + '</dd></div><div><dt>Ends</dt><dd>' + hm(H.hhmm(V.endM))[0] + '</dd></div></dl>';
    } else if (sh && ph === 'working'){
      out += reading('At work', minsWords(V.endM - V.nowM + (V.endM < V.nowM ? 1440 : 0)) + '', 'Until ' + H.fmtTime(H.hhmm(V.endM)), true);
    } else {
      var n = V.next;
      out += reading(n ? 'Next shift' : 'No shifts', n ? (n.date === H.addDays(V.date, 1) ? 'Tomorrow' : H.DAYS_LONG[H.dow(n.date)]) : 'Day off', n ? H.fmtTime(n.start) + ' to ' + H.fmtTime(H.hhmm(H.mins(n.start) + n.mins)) + (n.place && n.place !== 'Work' ? ' · ' + n.place : '') : 'Nothing booked yet');
    }
    return out + carBlock(cls);
  }
  // The next few days, for the space under the leave card
  function comingUp(n){
    var rows = H.coming(S, V.date, n, 7);
    if (!rows.length) return '';
    return '<div class="door__coming"><p class="hi-caption">Coming up</p>' + rows.map(function(r){
      var t = r.kind === 'shift' ? r.start : r.time;
      return '<div class="hi-agenda"><span class="hi-agenda__time">' + esc(r.label) + '</span><div><p class="hi-agenda__title">' + esc(r.kind === 'shift' ? (r.t === 'Work' ? 'Work shift' : r.t) : r.t) + '</p><p class="hi-agenda__where">' + esc(t ? H.fmtTime(t) + (r.kind === 'shift' ? ' to ' + H.fmtTime(r.end) : '') : 'Any time') + '</p></div></div>';
    }).join('') + '</div>';
  }
  function carBlock(cls){
    if (!CAR || !CAR.linked) return '';
    var run = CAR.run, busy = run && (run.state === 'sending' || run.state === 'waiting'), on = run && run.state === 'on';
    var armed = Date.now() - ui.carArm < 5000;
    var label = busy ? 'Starting…' : on ? 'Car is warming up' : armed ? 'Tap again to start' : 'Start car';
    var note = run && run.msg && (busy || on || run.state === 'failed') ? run.msg : CAR.plan ? 'Warms up for ' + CAR.plan.minutes + ' min to ' + CAR.plan.temp + '°, then shuts off' : 'Warms up, then shuts off';
    var btn = on ? '<button class="hi-btn hi-btn--secondary hi-btn--lg hi-btn--block" data-car="stop">' + ico('power', '', 'hi-ico--lg') + '<span>Turn car off</span></button>'
      : '<button class="hi-btn hi-btn--primary hi-btn--lg hi-btn--block" data-car="start" aria-pressed="' + (armed || busy) + '"' + (busy ? ' disabled' : '') + '>' + ico('car-profile', armed || busy ? 'fill' : '', 'hi-ico--lg') + '<span>' + label + '</span></button>';
    return '<div class="' + cls + '__start">' + btn + '<p class="' + cls + '__note">' + esc(note) + '</p></div>';
  }

  // Tiles for lights and the TV
  function bulbTile(b, compact){
    var on = !b.gone && b.now && b.now.on, lvl = on && b.now.dimming ? b.now.dimming : null;
    if (b.gone) return '<div class="hi-tile' + (compact ? ' hi-tile--compact' : '') + ' is-offline"><span class="hi-tile__icon">' + ico('wifi-slash') + '</span><span class="hi-tile__name">' + esc(b.name) + '</span><span class="hi-tile__state">Not answering</span></div>';
    return '<button class="hi-tile' + (compact ? ' hi-tile--compact' : '') + (on ? ' is-on' : '') + '" data-bulb="' + esc(b.mac) + '" aria-pressed="' + on + '"><span class="hi-tile__icon">' + ico('lightbulb') + ico('lightbulb', 'fill') + '</span>'
      + '<span class="hi-tile__value"' + (lvl ? '' : ' style="visibility:hidden"') + '>' + (lvl || 0) + '%</span><span class="hi-tile__name">' + esc(b.name) + '</span><span class="hi-tile__state">' + (on ? 'On' : 'Off') + '</span></button>';
  }
  function tvTile(compact){
    if (!DEV || !DEV.tv) return '';
    var on = tvOn();
    return '<button class="hi-tile' + (compact ? ' hi-tile--compact' : '') + (on ? ' is-on' : '') + '" data-tv="' + (on ? 'off' : 'on') + '" aria-pressed="' + on + '"><span class="hi-tile__icon">' + ico('television-simple') + ico('television-simple', 'fill') + '</span><span class="hi-tile__name">TV</span><span class="hi-tile__state">' + (on ? 'On' : 'Off') + '</span></button>';
  }
  function ps5Tile(compact){
    if (!DEV || !DEV.ps5) return '';
    var on = DEV.ps5.state === 'on';
    return '<button class="hi-tile' + (compact ? ' hi-tile--compact' : '') + (on ? ' is-on' : '') + '" data-ps5="' + (on ? 'off' : 'on') + '" aria-pressed="' + on + '"><span class="hi-tile__icon">' + ico('game-controller') + ico('game-controller', 'fill') + '</span><span class="hi-tile__name">PlayStation</span><span class="hi-tile__state">' + (on ? 'On' : DEV.ps5.state === 'rest' ? 'Resting' : 'Off') + '</span></button>';
  }
  function scene(key, icon, name, what, active){
    return '<button class="hi-scene' + (active ? ' is-active' : '') + '" data-scene="' + key + '" aria-pressed="' + !!active + '"><span class="hi-scene__icon">' + ico(icon) + ico(icon, 'fill') + '</span><span><span class="hi-scene__name">' + esc(name) + '</span>' + (what ? '<span class="hi-scene__what">' + esc(what) + '</span>' : '') + '</span></button>';
  }
  function hasHome(){ return bulbs().length || (DEV && (DEV.tv || DEV.ps5)); }
  function slider(b, label){
    var v = b.now && b.now.dimming || 100;
    return '<div class="hi-slider" data-level="' + esc(b.mac) + '" style="--value:' + v + '"><div class="hi-slider__head">' + ico('lightbulb') + esc(label || b.name) + '<span class="hi-slider__value">' + v + '%</span></div>'
      + '<div class="hi-slider__track"><div class="hi-slider__fill"></div><input type="range" min="10" max="100" value="' + v + '" aria-label="' + esc(b.name) + ' brightness"></div></div>';
  }
  function tvCard(cls){
    if (!DEV || !DEV.tv) return '';
    var on = tvOn();
    return '<div class="hi-card ' + cls + '__card' + (on ? ' is-on' : '') + '"><div class="' + cls + '__tvhead"><span class="hi-disc' + (on ? ' hi-disc--on' : '') + '">' + ico('television-simple', on ? 'fill' : '') + '</span><div><p class="' + cls + '__name">' + esc(DEV.tv.name || 'TV') + '</p><p class="' + cls + '__state">' + (on ? 'On' : DEV.tv.power === 'standby' ? 'Standby' : 'Off') + '</p></div>'
      + '<button class="hi-switch" role="switch" aria-checked="' + on + '" aria-label="TV" data-tv="' + (on ? 'off' : 'on') + '"></button></div>'
      + (on ? '<div class="' + cls + '__keys"><button class="hi-btn hi-btn--quiet hi-btn--icon" data-tvkey="mute" aria-label="Mute">' + ico('speaker-x') + '</button><button class="hi-btn hi-btn--quiet" data-tvkey="voldown">Quieter</button><button class="hi-btn hi-btn--quiet" data-tvkey="volup">Louder</button></div>' : '')
      + '</div>';
  }

  // Money: what Split it and Budget it say
  function moneyLinked(){ return MONEY && (MONEY.split || MONEY.budget); }
  function splitRows(){
    var sp = MONEY.split; if (!sp || !sp.ok) return [];
    return (sp.rows || []).map(function(r){
      var a = /^(.*?) owes? you (\$[\d,.]+)/.exec(r), b = /^You owe (.*?) (\$[\d,.]+)/.exec(r);
      if (a) return { name: a[1], amt: '+' + a[2], note: 'Owes you', in: true };
      if (b) return { name: b[1], amt: b[2], note: 'You owe' };
      return { name: r, amt: '', note: '' };
    });
  }
  function budgetRows(){
    var bu = MONEY.budget; if (!bu || !bu.ok || !bu.more) return [];
    return bu.more.lines.map(function(l){ var i = l.indexOf(': '); return i > 0 ? { name: l.slice(0, i), note: l.slice(i + 2).replace(/ - /g, ', ') } : { name: l, note: '' }; });
  }
  function bills(){ var bu = MONEY.budget; return H.billList(S, bu && bu.bills, V.date, 30).filter(function(b){ return !b.paid; }); }
  function moneyRow(icon, kind, name, note, amt, cls){
    return '<div class="hi-money' + (cls ? ' ' + cls : '') + '"><span class="hi-disc' + (kind ? ' hi-disc--' + kind : '') + '">' + ico(icon) + '</span><div><p class="hi-money__name">' + esc(name) + '</p>' + (note ? '<p class="hi-money__note">' + esc(note) + '</p>' : '') + '</div>' + (amt ? '<span class="hi-money__amount">' + money(amt) + '</span>' : '') + '</div>';
  }
  function billRow(b){
    var when = b.days < 0 ? 'Late, was due ' + H.fmtDate(b.due) : b.days === 0 ? 'Due today' : b.days === 1 ? 'Due tomorrow' : H.DAYS_LONG[H.dow(b.due)] + ', ' + H.fmtDate(b.due).replace(/^\S+ /, '');
    var late = b.days < 0;
    return moneyRow(b.sub ? 'arrows-clockwise' : 'receipt', late ? 'alert' : '', b.n, when + (b.sub ? ' · subscription' : ''), b.a != null ? H.cents(b.a) : '', late ? 'hi-money--late' : '');
  }
  function updatedAgo(){
    var at = Math.max((MONEY.split && MONEY.split.at) || 0, (MONEY.budget && MONEY.budget.at) || 0); if (!at) return '';
    var m = Math.round((Date.now() - at) / 60e3); return m < 1 ? 'Updated just now' : 'Updated ' + m + ' min ago';
  }
  function bigOf(card){ return card && card.ok ? card.big : null; }

  // ---------- the display's screens ----------
  function dToday(){
    var rows = agenda(), list = S.lists.today || [], open = list.filter(function(x){ return !x.d; }), need = needsYou();
    var c = clockText(), w = WX && WX.ok ? WX : null, s = w ? sky(w.code, w.day) : null;
    var pills = [];
    if (need.length) pills.push(pill(need.some(function(x){ return x.due && x.due < V.date; }) ? 'alert' : '', 'bell-ringing', need.length + ' need' + (need.length === 1 ? 's' : '') + ' you'));
    if (onCount()) pills.push(pill('glow', 'lightbulb', onCount() + ' on'));
    if (away()) pills.push(pill('cool', 'person-simple-walk', 'Away'));
    if (company()) pills.push(pill('', 'eye-slash', 'Company'));
    // the card holds about seven rows: plans first, then what needs you, then the to-dos still open
    var shownRows = rows.slice(0, need.length ? 2 : 3), more = rows.length - shownRows.length, needShown = need.slice(0, 2);
    var todos = list.filter(function(x){ return !x.d; }).slice(0, Math.max(1, 6 - shownRows.length - needShown.length)), todoMore = open.length - todos.length;
    var fresh = open.filter(function(x){ return x.id === ui.added; })[0];
    if (fresh && todos.indexOf(fresh) < 0) todos[todos.length - 1] = fresh;   // the one just added is always in sight
    var still = lit().slice(0, 4).map(function(b){ return bulbTile(b, true); }).join('') + (tvOn() ? tvTile(true) : '');
    return '<div class="door">' + nav(true)
      + '<section class="door__now"><p class="hi-caption">' + esc(dayCaption()) + '</p><p class="door__clock">' + c[0] + '<small>' + c[1] + '</small></p><h1 class="door__hello">' + esc(hello()) + '</h1>'
      + (pills.length ? '<div class="door__pills">' + pills.join('') + '</div>' : '') + dayArc()
      + (w ? '<div class="door__weather">' + reading('Outside', deg(w.temp), s[1] + ', feels ' + deg(w.feels)) + reading('Today', deg(w.hi) + '<span class="hi-reading__unit">/ ' + deg(w.lo) + '</span>', w.rain != null ? w.rain + '% chance of rain' : '') + '</div>' : '<div class="door__weather"></div>')
      + '<div class="door__voice">' + voiceHint(CAR && CAR.linked ? 'start the car' : 'lights off') + '</div></section>'
      + '<section class="hi-card door__day"><div class="door__head"><p class="hi-caption">Today</p><p class="hi-caption">' + (rows.length ? rows.length + (rows.length === 1 ? ' thing' : ' things') : 'Nothing booked') + '</p></div>'
      + '<div class="door__list">' + (rows.length ? shownRows.map(agendaRow).join('') + (more > 0 ? '<p class="door__more">' + more + ' more later</p>' : '') : '<p class="door__quiet">No shift and no plans today.</p>') + '</div>'
      + (need.length ? '<div class="door__head"><p class="hi-caption">Needs you</p><p class="hi-caption">' + (need.length > needShown.length ? needShown.length + ' of ' + need.length : need.length) + '</p></div><div class="door__list">' + needShown.map(inboxRow).join('') + '</div>' : '')
      + '<div class="door__head"><p class="hi-caption">To-do</p><p class="hi-caption">' + (list.length ? (list.length - open.length) + ' of ' + list.length + ' done' : 'All clear') + '</p></div>'
      + '<div class="door__todos">' + (todos.length ? todos.map(function(x){ return todoRow(x, 'today'); }).join('') + (todoMore > 0 ? '<p class="door__more">' + todoMore + ' more on the list</p>' : '') : '<p class="door__quiet">' + (list.length ? 'All done for today.' : 'Nothing on the list.') + '</p>') + '</div>'
      + '<button class="hi-btn hi-btn--quiet hi-btn--block door__add" data-sheet="todo">' + ico('plus', 'bold') + 'Add a to-do</button></section>'
      + '<section class="door__go"><div class="hi-card door__leave">' + leaveCard('door') + (!(CAR && CAR.linked) ? comingUp(hasHome() ? 2 : 4) : !hasHome() ? comingUp(2) : '') + '</div>'
      + (hasHome() ? '<div class="hi-card door__on"><p class="hi-caption">' + (still ? 'Still on' : 'All off') + '</p>' + (still ? '<div class="door__tiles">' + still + '</div>' : '<p class="door__quiet">Lights and TV are off.</p>')
        + (away() ? scene('home', 'house-line', 'I’m home', 'Back from away', true) : scene('out', 'person-simple-walk', 'Heading out', 'Lights and TV off')) + '</div>' : '')
      + '</section></div>';
  }

  function dRoom(){
    var b = bulbs(), on = lit();
    var sub = (onCount() ? onCount() + ' on' : 'Everything off') + (WX && WX.ok ? ' · ' + deg(WX.temp) + ' outside' : '');
    var tiles = b.map(function(x){ return bulbTile(x, b.length > 4); }).join('') + tvTile(b.length > 4) + ps5Tile(b.length > 4);
    var gone = b.filter(function(x){ return x.gone; });
    var auto = DEV && DEV.away;
    return '<div class="room">' + nav(true)
      + '<section class="room__side"><p class="hi-caption">' + esc(dayCaption(true)) + '</p><h1 class="room__title">Room</h1><p class="room__sub">' + esc(sub) + '</p>'
      + '<p class="hi-caption">Scenes</p>' + scene('goodnight', 'moon-stars', 'Goodnight', hasHome() ? 'Everything off, screen dims' : 'The screen dims to the clock')
      + (hasHome() ? (b.length ? scene('bright', 'sun', 'Lights on', 'Every light at full') + scene('relax', 'lamp', 'Relax', 'Warm and low, 30%') : '')
        + (away() ? scene('home', 'house-line', 'I’m home', 'Away since ' + (auto.since ? H.fmtTime(H.hhmm(new Date(auto.since).getHours() * 60 + new Date(auto.since).getMinutes())) : 'earlier'), true) : scene('out', 'person-simple-walk', 'Heading out', 'Lights and TV off'))
        + (auto && auto.hasPhone ? '<div class="hi-setting room__away"><span>Off when I leave<span class="hi-setting__note">Everything turns off once ' + esc(auto.phone || 'your phone') + ' is out of the house</span></span><button class="hi-switch" role="switch" aria-checked="' + !!auto.auto + '" aria-label="Turn everything off when I leave" data-awayauto></button></div>' : '') : '')
      + '<div class="room__voice">' + voiceHint('lights off') + '</div></section>'
      + (hasHome() ? '<section class="room__tiles' + (b.length > 4 ? ' room__tiles--many' : '') + '">' + tiles + '</section>'
        + '<section class="room__panel">' + (on.length ? '<div class="hi-card room__card"><p class="hi-caption">Brightness</p>' + on.slice(0, 3).map(function(x){ return slider(x); }).join('') + '</div>' : '')
        + tvCard('room')
        + (gone.length ? notice('wifi-slash', 'alert', gone.length > 1 ? gone.length + ' lights aren’t answering' : gone[0].name + ' is offline', 'Check the switch on the wall', '<button class="hi-btn hi-btn--secondary" data-find>Retry</button>') : '')
        + '</section>'
        : '<section class="hi-card room__none">' + (LIGHTS === null ? empty('lightbulb', '', 'Looking for your lights…', 'This takes a few seconds.') : empty('lightbulb', '', 'No lights or TV yet', 'Home it looks for WiZ lights and a Samsung TV on your Wi-Fi.', '<button class="hi-btn hi-btn--secondary" data-find>' + ico('arrows-clockwise') + 'Look for them</button>')) + '</section>')
      + '</div>';
  }

  function dMoney(){
    var priv = ui.priv ? ' is-private' : '';
    if (company()) return '<div class="money' + priv + '">' + nav(true) + '<section class="money__side"><p class="hi-caption"></p><h1 class="money__title">Money</h1></section><section class="hi-card money__none">' + empty('eye-slash', '', 'Hidden while you have company', 'Money comes back tomorrow, or turn Company off under More.') + '</section></div>';
    if (!moneyLinked()) return '<div class="money' + priv + '">' + nav(true) + '<section class="money__side"><p class="hi-caption"></p><h1 class="money__title">Money</h1></section><section class="hi-card money__none">' + empty('wallet', '', 'Split it and Budget it aren’t linked yet', 'Once they are, what you can spend, who owes what and the bills coming up show here.') + '</section></div>';
    var bu = MONEY.budget, sp = MONEY.split, bl = bills(), sr = splitRows(), br = budgetRows();
    return '<div class="money' + priv + '">' + nav(true)
      + '<section class="money__side"><p class="hi-caption">' + esc(updatedAgo()) + '</p><h1 class="money__title">Money</h1>'
      + (bu ? reading('Safe to spend', bigOf(bu) ? '<span class="hi-amount hi-amount--left">' + esc(bu.big) + '</span>' : '–', bu.ok ? String(bu.sub || '').replace(/^safe to spend · /, '').replace(/^./, function(c){ return c.toUpperCase(); }) : 'Budget it isn’t answering') : '')
      + (sp ? '<div class="money__owed">' + reading(sp.owe ? 'You owe' : 'Owed to you', bigOf(sp) ? '<span class="hi-amount hi-amount--left">' + esc(sp.big) + '</span>' : '–', sp.ok ? (sp.big === 'All square' ? 'Nobody owes anything' : 'In Split it') : 'Split it isn’t answering') + '</div>' : '')
      + '<div class="hi-setting money__hide"><span>Hide amounts<span class="hi-setting__note">Dots until you turn it off</span></span><button class="hi-switch" role="switch" aria-checked="' + ui.priv + '" aria-label="Hide amounts" data-private></button></div>'
      + '<div class="money__keys">' + (bu ? '<button class="hi-btn hi-btn--quiet" data-app="budget">' + ico('wallet') + 'Budget it</button>' : '') + (sp ? '<button class="hi-btn hi-btn--quiet" data-app="split">' + ico('receipt') + 'Split it</button>' : '') + '</div></section>'
      + '<section class="money__col">'
      + (br.length ? '<div class="hi-card money__card"><div class="money__head"><p class="hi-caption">' + esc(bu.more.title || 'Budgets') + '</p><p class="hi-caption">' + br.length + '</p></div>' + br.slice(0, 4).map(function(r){ return moneyRow('piggy-bank', /OVER|nearly/i.test(r.note) ? 'alert' : '', r.name, r.note, ''); }).join('') + '</div>' : '')
      + (sp ? '<div class="hi-card money__card money__card--fill"><div class="money__head"><p class="hi-caption">Friends</p><p class="hi-caption">From Split it</p></div>' + (sr.length ? sr.slice(0, 4).map(function(r){ return moneyRow(r.in ? 'arrow-clockwise' : 'credit-card', r.in ? 'cool' : '', r.name, r.note, r.amt, r.in ? 'hi-money--in' : ''); }).join('') : '<p class="money__foot">Everyone is square.</p>') + '</div>' : '')
      + '</section>'
      + '<section class="hi-card money__card money__card--fill"><div class="money__head"><p class="hi-caption">Coming up</p><p class="hi-caption">Next 30 days</p></div>'
      + (bl.length ? bl.slice(0, 7).map(billRow).join('') : '<p class="money__foot">No bills due in the next 30 days.</p>') + '</section>'
      + '</div>';
  }

  function dSleep(){
    var c = clockText(), tom = V.tomorrow, sh = tom && tom.shifts[0];
    var line = V.shift && V.phase !== 'done' && V.phase !== 'working' && V.nowM < 720 ? 'Shift ' + H.fmtTime(V.shift.start) + ' · leave ' + H.fmtTime(H.hhmm(V.leaveM))
      : sh ? 'Tomorrow: shift ' + H.fmtTime(sh.start) + ' · leave ' + H.fmtTime(H.hhmm(H.mins(sh.start) - S.settings.travel)) : 'Nothing booked tomorrow';
    var pills = [];
    if (!onCount()) pills.push(pill('', 'check', 'Everything is off')); else pills.push(pill('', 'lightbulb', onCount() + ' still on'));
    if (CAR && CAR.status && CAR.status.locked === false) pills.push(pill('alert', 'lock-key', 'Car is unlocked'));
    return '<div class="bedside" data-theme="sleep"><div class="bedside__top"><p class="hi-caption">' + esc(dayCaption()) + '</p><div class="bedside__pills">' + pills.join('') + '</div></div>'
      + '<div class="bedside__mid"><p class="bedside__clock">' + c[0] + '</p><p class="bedside__alarm">' + ico('briefcase') + esc(line) + '</p></div>'
      + '<div class="bedside__bottom">' + (bulbs().some(function(b){ return !b.gone; }) ? '<button class="hi-btn hi-btn--quiet" data-scene="nightlight">' + ico('lamp') + 'Lamp, low</button>' : '') + '<button class="hi-btn hi-btn--secondary" data-wake>' + ico('sun-horizon') + 'Show the screen</button></div></div>';
  }

  // ---------- the phone's screens ----------
  function pTop(pillHtml){ var c = clockText(); return '<div class="p__top"><span class="p__time">' + c[0] + ' ' + c[1] + '</span>' + (pillHtml || '') + '</div>'; }
  function pToday(){
    var rows = agenda(), list = S.lists.today || [], need = needsYou(), w = WX && WX.ok ? WX : null, s = w ? sky(w.code, w.day) : null;
    var bu = MONEY.budget, sp = MONEY.split, priv = ui.priv ? ' is-private' : '';
    return '<div class="p">' + pTop(need.length ? pill('', 'bell-ringing', need.length + ' need' + (need.length === 1 ? 's' : '') + ' you') : onCount() ? pill('glow', 'lightbulb', onCount() + ' on') : '')
      + '<div><h1 class="p__title">' + esc(hello()) + '</h1><p class="p__sub">' + esc(dayCaption().replace(' · ', ', ')) + (w ? ' · ' + deg(w.temp) + ' and ' + s[1].toLowerCase() : '') + '</p></div>'
      + '<div class="hi-card p__leave">' + leaveCard('p') + '</div>'
      + '<div class="hi-card p__list">' + (rows.length ? rows.map(agendaRow).join('') : '<p class="p__quiet">No shift and no plans today.</p>') + '</div>'
      + (need.length ? '<div class="hi-card p__list"><p class="hi-caption">Needs you</p>' + need.slice(0, 5).map(inboxRow).join('') + '</div>' : '')
      + '<div class="hi-card p__list"><p class="hi-caption">To-do</p>' + list.map(function(x){ return todoRow(x, 'today'); }).join('') + '<button class="hi-btn hi-btn--quiet hi-btn--block" data-sheet="todo">' + ico('plus', 'bold') + 'Add a to-do</button></div>'
      + (moneyLinked() && !company() ? '<div class="hi-card p__sum' + priv + '">' + (bu ? reading('Safe to spend', bigOf(bu) ? '<span class="hi-amount hi-amount--left">' + esc(bu.big) + '</span>' : '–', '') : '<div></div>')
        + (sp ? reading(sp.owe ? 'You owe' : 'Owed to you', bigOf(sp) ? '<span class="hi-amount hi-amount--left">' + esc(sp.big) + '</span>' : '–', '') : '<div></div>')
        + '<button class="hi-btn hi-btn--quiet hi-btn--icon" data-private aria-label="Hide amounts" aria-pressed="' + ui.priv + '">' + ico(ui.priv ? 'eye-slash' : 'eye') + '</button></div>' : '')
      + nav() + '</div>';
  }
  function pRoom(){
    var b = bulbs(), on = lit();
    return '<div class="p">' + pTop(away() ? pill('cool', 'person-simple-walk', 'Away') : '')
      + '<div><h1 class="p__title">Room</h1><p class="p__sub">' + esc((onCount() ? onCount() + ' on' : 'Everything off') + (WX && WX.ok ? ' · ' + deg(WX.temp) + ' outside' : '')) + '</p></div>'
      + (hasHome() ? (b.length ? '<div class="p__two">' + scene('bright', 'sun', 'Lights on') + scene('relax', 'lamp', 'Relax') + '</div>' : '')
        + '<div class="p__two">' + b.map(function(x){ return bulbTile(x, true); }).join('') + tvTile(true) + ps5Tile(true) + '</div>'
        + on.slice(0, 2).map(function(x){ return slider(x, x.name + ' brightness'); }).join('')
        + tvCard('p')
        + (away() ? scene('home', 'house-line', 'I’m home', 'Back from away', true) : scene('out', 'person-simple-walk', 'Heading out', 'Lights and TV off'))
        + scene('goodnight', 'moon-stars', 'Goodnight', 'Everything off')
        : '<div class="hi-card">' + (LIGHTS === null ? empty('lightbulb', '', 'Looking for your lights…', '') : empty('lightbulb', '', 'No lights or TV yet', 'Home it looks for WiZ lights and a Samsung TV on your Wi-Fi.', '<button class="hi-btn hi-btn--secondary" data-find>Look for them</button>')) + '</div>')
      + nav() + '</div>';
  }
  function pMoney(){
    var priv = ui.priv ? ' is-private' : '', bl = moneyLinked() ? bills() : [], late = bl.filter(function(b){ return b.days < 0; }).length;
    var head = '<div class="p' + priv + '">' + pTop(late ? pill('alert', 'warning', late + ' bill' + (late > 1 ? 's' : '') + ' late') : '') + '<div><h1 class="p__title">Money</h1><p class="p__sub">' + esc(updatedAgo()) + '</p></div>';
    if (company()) return head + '<div class="hi-card">' + empty('eye-slash', '', 'Hidden while you have company', 'Money comes back tomorrow.') + '</div>' + nav() + '</div>';
    if (!moneyLinked()) return head + '<div class="hi-card">' + empty('wallet', '', 'Split it and Budget it aren’t linked yet', 'Once they are, money shows here.') + '</div>' + nav() + '</div>';
    var bu = MONEY.budget, sp = MONEY.split, sr = splitRows(), br = budgetRows();
    return head + '<div class="hi-card p__sum">' + (bu ? reading('Safe to spend', bigOf(bu) ? '<span class="hi-amount hi-amount--left">' + esc(bu.big) + '</span>' : '–', '') : '<div></div>')
      + (sp ? reading(sp.owe ? 'You owe' : 'Owed to you', bigOf(sp) ? '<span class="hi-amount hi-amount--left">' + esc(sp.big) + '</span>' : '–', '') : '<div></div>')
      + '<button class="hi-btn hi-btn--quiet hi-btn--icon" data-private aria-label="Hide amounts" aria-pressed="' + ui.priv + '">' + ico(ui.priv ? 'eye-slash' : 'eye') + '</button></div>'
      + '<div class="hi-card p__list"><div class="p__head"><p class="hi-caption">Coming up</p><p class="hi-caption">Next 30 days</p></div>' + (bl.length ? bl.map(billRow).join('') : '<p class="p__quiet">No bills due.</p>') + '</div>'
      + (sp ? '<div class="hi-card p__list"><div class="p__head"><p class="hi-caption">Friends</p><p class="hi-caption">Split it</p></div>' + (sr.length ? sr.map(function(r){ return moneyRow(r.in ? 'arrow-clockwise' : 'credit-card', r.in ? 'cool' : '', r.name, r.note, r.amt, r.in ? 'hi-money--in' : ''); }).join('') : '<p class="p__quiet">Everyone is square.</p>') + '</div>' : '')
      + (br.length ? '<div class="hi-card p__list"><div class="p__head"><p class="hi-caption">' + esc(bu.more.title || 'Budgets') + '</p></div>' + br.map(function(r){ return moneyRow('piggy-bank', /OVER|nearly/i.test(r.note) ? 'alert' : '', r.name, r.note, ''); }).join('') + '</div>' : '')
      + '<div class="p__two">' + (bu ? '<button class="hi-btn hi-btn--secondary" data-app="budget">' + ico('wallet') + 'Budget it</button>' : '') + (sp ? '<button class="hi-btn hi-btn--secondary" data-app="split">' + ico('receipt') + 'Split it</button>' : '') + '</div>'
      + nav() + '</div>';
  }
  // Settings that the new screens already use; everything else is still on the classic screen
  function moreHtml(){
    var look = S.settings.look, auto = DEV && DEV.away;
    var seg = function(k, label){ return '<button class="hi-seg__item" data-look="' + k + '" aria-pressed="' + (look === k) + '">' + label + '</button>'; };
    return '<div class="hi-card more__card"><p class="hi-caption">Screen</p><div class="more__row"><span id="lk">Look</span><div class="hi-seg hi-seg--block" role="group" aria-labelledby="lk">' + seg('auto', 'Auto') + seg('dark', 'Night') + seg('light', 'Day') + '</div></div>'
      + '<div class="hi-setting"><span>Hide amounts<span class="hi-setting__note">Money shows as dots until you turn it off</span></span><button class="hi-switch" role="switch" aria-checked="' + ui.priv + '" aria-label="Hide amounts" data-private></button></div>'
      + '<div class="hi-setting"><span>Company<span class="hi-setting__note">Hides money and pay until tomorrow</span></span><button class="hi-switch" role="switch" aria-checked="' + !!company() + '" aria-label="Company" data-company></button></div></div>'
      + '<div class="hi-card more__card"><p class="hi-caption">Voice</p><div class="hi-setting"><span>Wake word<span class="hi-setting__note">Say it, then what you want</span></span>' + pill('', '', wakeWord()) + '</div>'
      + '<div class="hi-setting"><span>Speak replies<span class="hi-setting__note">Answers out loud after a command</span></span><button class="hi-switch" role="switch" aria-checked="' + (S.settings.talk !== 'off') + '" aria-label="Speak replies" data-talk></button></div></div>'
      + (auto && auto.hasPhone ? '<div class="hi-card more__card"><p class="hi-caption">Leaving</p><div class="hi-setting"><span>Off when I leave<span class="hi-setting__note">Once ' + esc(auto.phone || 'your phone') + ' is out of the house</span></span><button class="hi-switch" role="switch" aria-checked="' + !!auto.auto + '" aria-label="Turn everything off when I leave" data-awayauto></button></div></div>' : '')
      + notice('sparkle', 'glow', 'The new look is still growing', 'Shifts, lists, the car set-up and the rest of the settings are on the classic screen for now.', '<a class="hi-btn hi-btn--secondary" href="' + (MODE === 'phone' ? 'classic-phone' : 'classic') + '">Open</a>')
      + '<div class="more__foot"><a class="hi-btn hi-btn--quiet" href="api/logout">Sign out</a><p class="hi-caption">Home it ' + esc(VERSION) + '</p></div>';
  }
  function pMore(){ return '<div class="p"><h1 class="p__title">More</h1>' + moreHtml() + nav() + '</div>'; }

  // ---------- sheets: one small job over the screen ----------
  function sheetHtml(){
    if (ui.sheet === 'todo'){
      var lists = H.listKeys(S).slice(0, 3);
      return '<div class="hi-scrim" data-close></div><form class="hi-sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t" data-form="todo"><div><h2 class="hi-sheet__title" id="sh-t">New to-do</h2><p class="hi-sheet__note">It shows on Today until you tick it</p></div>'
        + '<label class="hi-field"><span class="hi-field__label">What needs doing</span><input class="hi-field__input" name="t" autocomplete="off" maxlength="80" required></label>'
        + '<div class="hi-field"><span class="hi-field__label" id="sh-l">Which list</span><div class="hi-seg hi-seg--block" role="group" aria-labelledby="sh-l">' + lists.map(function(k, i){ return '<button type="button" class="hi-seg__item" data-value="' + k + '" aria-pressed="' + (i === 0) + '">' + esc(H.listName(S, k)) + '</button>'; }).join('') + '</div></div>'
        + '<div class="hi-sheet__keys"><button type="button" class="hi-btn hi-btn--secondary" data-close>Cancel</button><button class="hi-btn hi-btn--primary">' + ico('plus', 'bold') + 'Add to-do</button></div></form>';
    }
    if (ui.sheet === 'more') return '<div class="hi-scrim" data-close></div><div class="hi-sheet hi-sheet--more" role="dialog" aria-modal="true" aria-labelledby="sh-m"><div class="more__headrow"><h2 class="hi-sheet__title" id="sh-m">More</h2><button class="hi-btn hi-btn--quiet hi-btn--icon" data-close aria-label="Close">' + ico('check', 'bold') + '</button></div>' + moreHtml() + '</div>';
    return '';
  }

  // ---------- draw ----------
  function render(){
    if (!S || ui.dragging) return;
    view();
    var asleep = sleeping();
    root.setAttribute('data-theme', asleep ? 'sleep' : themeFor());
    var html;
    if (MODE === 'display') html = asleep ? dSleep() : ui.screen === 'room' ? dRoom() : ui.screen === 'money' ? dMoney() : dToday();
    else html = ui.screen === 'room' ? pRoom() : ui.screen === 'money' ? pMoney() : ui.screen === 'more' ? pMore() : pToday();
    var keep = document.activeElement && document.activeElement.closest && document.activeElement.closest('.hi-sheet') ? document.activeElement : null;
    stage.innerHTML = html;
    var sh = document.getElementById('sheet'), want = sheetHtml();
    if (!keep || !want) { sh.innerHTML = want; sh.hidden = !want; if (want){ var f = sh.querySelector('input'); if (f) f.focus(); } }
    stage.querySelectorAll('.hi-dayarc').forEach(function(el){ I.dayArc(el); });
    stage.querySelectorAll('[data-mic]').forEach(function(b){ if (window.Voice) Voice.mic(b); });
    if (ui.offline) stage.insertAdjacentHTML('afterbegin', '<div class="offline">' + pill('alert', 'wifi-slash', 'Can’t reach the laptop. Showing the last update.') + '</div>');
  }
  function go(screen){ ui.screen = screen; store.set('screen', screen); ui.sheet = null; render(); if (MODE === 'phone') window.scrollTo(0, 0); }

  // ---------- taps ----------
  function busy(key, p){ if (ui.busy[key]) return; ui.busy[key] = true; return Promise.resolve(p()).catch(oops).then(function(){ ui.busy[key] = false; }); }
  function lightsSet(target, want){ return api('api/lights/set', Object.assign({ target: target }, want)).then(function(j){ toast(j.msg); return loadLights(); }); }
  function runScene(k){
    if (k === 'bright') return lightsSet('all', { on: true, dimming: 100, temp: 4000 });
    if (k === 'relax') return lightsSet('all', { on: true, dimming: 30, temp: 2700 });
    if (k === 'nightlight'){ var b = bulbs().filter(function(x){ return !x.gone; })[0]; return b && lightsSet('mac:' + b.mac, { on: true, dimming: 10, temp: 2200 }); }
    if (k === 'goodnight') return api('api/goodnight', {}).then(function(j){ toast(j.msg); sleepNow(); loadLights(); loadDevices(); });
    if (k === 'out' || k === 'home') return api('api/away', { on: k === 'out' }).then(function(j){ toast(j.msg); loadLights(); loadDevices(); });
  }
  // After Goodnight the display shows only the clock until the morning (the end of the night hours), at most 12 hours
  function sleepNow(){
    if (MODE !== 'display') return;
    var to = H.mins(S.settings.nightTo || '07:00'), m = nowM(), wait = ((to - m) + 1440) % 1440 || 1440;
    ui.goodnight = Date.now() + Math.min(wait, 720) * 60e3; ui.peek = 0; store.set('goodnight', String(ui.goodnight)); render();
  }
  function carTap(act){
    if (act === 'stop') return busy('car', function(){ return api('api/car/stop', {}).then(function(j){ toast(j.msg); loadCar(); }); });
    if (Date.now() - ui.carArm > 5000){ ui.carArm = Date.now(); render(); setTimeout(render, 5100); return; }
    ui.carArm = 0;
    return busy('car', function(){ return api('api/car/start', { from: MODE === 'phone' ? 'phone' : 'big screen' }).then(function(j){ toast(j.msg); loadCar(); }); });
  }
  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-go],[data-sheet],[data-close],[data-todo],[data-inbox],[data-bulb],[data-tv],[data-tvkey],[data-ps5],[data-scene],[data-car],[data-private],[data-company],[data-talk],[data-look],[data-awayauto],[data-find],[data-app],[data-wake],.hi-seg__item');
    if (!t){ if (MODE === 'display' && sleeping()) { ui.peek = Date.now() + 60e3; render(); } return; }
    var d = t.dataset;
    if (d.go){ e.preventDefault(); return go(d.go); }
    if (d.sheet){ e.preventDefault(); ui.sheet = d.sheet; return render(); }
    if (d.close != null){ ui.sheet = null; return render(); }
    if (d.wake != null){ ui.peek = Date.now() + 10 * 60e3; ui.goodnight = 0; store.set('goodnight', '0'); return render(); }
    if (d.todo){ t.classList.toggle('is-done'); return op('todo.toggle', { list: d.list, id: d.todo }); }
    if (d.inbox){ t.classList.add('is-done'); return op('inbox.done', { id: d.inbox }); }
    if (d.bulb){ var b = bulbs().filter(function(x){ return x.mac === d.bulb; })[0], on = !(b && b.now && b.now.on); I.setTile(t, on); return busy('b' + d.bulb, function(){ return lightsSet('mac:' + d.bulb, { on: on }); }); }
    if (d.tv){ if (t.classList.contains('hi-switch')) I.setSwitch(t, d.tv === 'on'); return busy('tv', function(){ return api('api/tv', { act: d.tv }).then(function(j){ toast(j.msg); setTimeout(loadDevices, 1500); }); }); }
    if (d.tvkey) return busy('tvk', function(){ return api('api/tv', { act: d.tvkey }).then(function(j){ toast(j.msg); }); });
    if (d.ps5) return busy('ps5', function(){ return api('api/ps5', { act: d.ps5 }).then(function(j){ toast(j.msg); setTimeout(loadDevices, 3000); }); });
    if (d.scene){ t.classList.add('is-active'); return busy('scene', function(){ return runScene(d.scene); }); }
    if (d.car) return carTap(d.car);
    if (d.private != null){ ui.priv = !ui.priv; store.set('private', ui.priv ? '1' : '0'); return render(); }
    if (d.company != null) return op('company.set', { on: !company() }).then(function(){ loadMoney(); });
    if (d.talk != null) return op('settings.set', { key: 'talk', value: S.settings.talk === 'off' ? 'on' : 'off' });
    if (d.look) return op('settings.set', { key: 'look', value: d.look });
    if (d.awayauto != null) return busy('away', function(){ return api('api/away/settings', { auto: !(DEV.away && DEV.away.auto) }).then(function(j){ toast(j.msg); loadDevices(); }); });
    if (d.find != null){ LIGHTS = null; render(); return busy('find', function(){ return api('api/lights/find', {}).then(function(j){ toast(j.msg); }).catch(function(){}).then(function(){ loadLights(); api('api/devices/find', {}).catch(function(){}).then(loadDevices); }); }); }
    if (d.app){ if (window.AppLinks) AppLinks.open(d.app); return; }
    if (t.classList.contains('hi-seg__item')) I.setSegment(t);
  });
  document.addEventListener('submit', function(e){
    var f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
    var t = f.querySelector('input[name="t"]').value.trim(); if (!t) return;
    var seg = f.querySelector('.hi-seg__item[aria-pressed="true"]');
    ui.sheet = null;
    op('todo.add', { list: seg ? seg.dataset.value : 'today', t: t }).then(function(j){ var l = j && j.state.lists[seg ? seg.dataset.value : 'today']; if (l && l.length){ ui.added = l[l.length - 1].id; render(); } });
  });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && ui.sheet){ ui.sheet = null; render(); } });
  // brightness: follow the finger, send when it lets go
  document.addEventListener('input', function(e){
    var s = e.target.closest('.hi-slider'); if (!s) return;
    ui.dragging = true; I.setSlider(s, e.target.value);
  });
  document.addEventListener('change', function(e){
    var s = e.target.closest('.hi-slider'); if (!s) return;
    ui.dragging = false; busy('dim', function(){ return lightsSet('mac:' + s.dataset.level, { on: true, dimming: +e.target.value }); });
  });

  // ---------- fit the 1280 x 720 display to the window ----------
  function scale(){
    if (MODE !== 'display') return;
    var w = window.innerWidth, h = window.innerHeight, k = Math.min(w / 1280, h / 720);
    stage.style.transform = 'translate(' + (w - 1280 * k) / 2 + 'px,' + (h - 720 * k) / 2 + 'px) scale(' + k + ')';
  }
  window.addEventListener('resize', scale);

  // ---------- start ----------
  function tick(){ var m = nowM(); if (m !== ui.minute){ ui.minute = m; render(); } }
  function start(){
    if (MODE === 'display' && !DEMO && window.innerWidth < 760 && !/[?&]full=1/.test(location.search)) return location.replace('phone');
    scale();
    if (window.Voice) Voice.init({ api: api, toast: toast, esc: esc, demo: DEMO, phone: MODE === 'phone', settings: function(){ return S ? S.settings : {}; }, kiosk: function(){ return !!(ME && ME.kiosk); },
      run: function(d){ if (d.goodnight) sleepNow(); if (d.page && ['today', 'room', 'money'].indexOf(d.page) >= 0) go(d.page); if (d.car === 'go' || d.car === 'confirm') carTap('start'); loadLights(); loadDevices(); },
      demoRun: function(){ return { say: 'Voice works on the laptop' }; } });
    if (DEMO){ window.HI_DEMO_START({ take: function(j){ take(j); }, set: function(k, v){ if (k === 'WX') WX = v; if (k === 'MONEY') MONEY = v; if (k === 'LIGHTS') LIGHTS = v; if (k === 'DEV') DEV = v; if (k === 'CAR') CAR = v; render(); } }); }
    else {
      var first = function(){ loadAll().then(function(){ if (window.Voice && Voice.sync) Voice.sync(); }, function(){ document.getElementById('wait').textContent = 'Can’t reach Home it. Trying again…'; setTimeout(first, 5000); }); };
      first();
      try {
        var es = new EventSource('api/events');
        es.addEventListener('changed', function(){ loadState().catch(function(){}); loadMoney(); loadCar(); loadLights(); loadDevices(); });
        es.onopen = function(){ if (ui.offline){ ui.offline = false; render(); } };
        es.onerror = function(){ if (!ui.offline){ ui.offline = true; render(); } };
      } catch(e){}
      document.addEventListener('visibilitychange', function(){ if (!document.hidden) loadState().catch(function(){}); });
      var keepOn = function(){ if (MODE === 'display' && navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(function(){}); };
      keepOn(); document.addEventListener('visibilitychange', keepOn);
      setInterval(loadWeather, 15 * 60e3); setInterval(loadMoney, 5 * 60e3); setInterval(loadLights, 60e3); setInterval(loadDevices, 60e3); setInterval(loadCar, 60e3);
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function(){});
    }
    setInterval(tick, 1000);
    window.addEventListener('hashchange', function(){ var h = location.hash.slice(1); if (h && h !== ui.screen && ['today', 'room', 'money', 'more'].indexOf(h) >= 0) go(h); });
  }
  start();
})();
