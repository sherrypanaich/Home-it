// Home it 2: the bedside display and the phone, drawn with the Home iT design system (ds/bundle.css, ds/bundle.js).
// One file for both: window.HI_MODE is 'display' (1280 x 720, scaled to fit) or 'phone' (one column, tabs at the bottom).
// Every number comes from the laptop: /api/state (home.js rules), /api/weather, /api/money, /api/lights, /api/devices, /api/car.
(function(){
  'use strict';
  var H = window.H, I = window.HomeIT, MODE = window.HI_MODE === 'phone' ? 'phone' : 'display', DEMO = !!window.HOMEIT_DEMO;
  var root = document.documentElement, stage = document.getElementById('stage');
  var S = null, ME = { name: '', kiosk: false }, VERSION = '', WX = null, MONEY = {}, LIGHTS = null, DEV = null, CAR = null, V = null, MUSIC = null, ALARMS = null, WORK = null, LK = null, CALS = [], SOUND = null, BATT = null, ROUT = null, ASSIST = null, ALEXA = null, CHECK = null;
  var store = { get: function(k){ try { return localStorage.getItem('homeit2.' + k); } catch(e){ return null; } }, set: function(k, v){ try { localStorage.setItem('homeit2.' + k, v); } catch(e){} } };
  var ui = { screen: store.get('screen') || 'today', priv: store.get('private') === '1', sheet: null, carArm: 0, goodnight: +store.get('goodnight') || 0, peek: 0, added: '', dragging: false, offline: false, minute: -1, busy: {},
    page: null, stack: [], f: {}, arm: '', armAt: 0, week: 0, set: store.get('set') || 'lights', osk: store.get('osk') !== '0', idleAt: Date.now(), kbLift: 0, carAsk: false, wasOffline: 0 };
  // the phone's layout, kept on each phone: 'a' one screen (the default), 'b' two tabs (Today and House)
  var PLAY = store.get('playout') === 'b' ? 'b' : 'a';
  // the phone's look, kept on each phone: 'auto' follows the time of day like the bedroom screen, or always Day / always Night
  var PLOOK = ({ day: 'day', night: 'night' })[store.get('plook')] || 'auto';
  if (MODE === 'phone') ui.screen = PLAY === 'b' && store.get('pscreen') === 'house' ? 'house' : 'today';
  else if (['today', 'room', 'money'].indexOf(ui.screen) < 0) ui.screen = 'today';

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
  function minsShort(m){ m = Math.max(0, Math.round(m)); var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + (r < 10 ? '0' : '') + r : '') : r + ' min'; }
  function minsWords(m){ m = Math.max(0, Math.round(m)); var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min'; }
  function deg(n){ return n == null ? '–' : (n < 0 ? '−' + Math.abs(Math.round(n)) : Math.round(n)) + '°'; }
  function money(s){ return '<span class="hi-amount">' + esc(s) + '</span>'; }
  var toastT;
  function toast(msg){
    if (!msg) return; var t = document.getElementById('toast');
    t.innerHTML = '<span class="hi-disc hi-disc--cool">' + ico('check', 'bold') + '</span><div class="hi-notice__text"><p class="hi-notice__title">' + esc(msg) + '</p></div>';
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function(){ t.hidden = true; }, 3200);
  }
  function oops(e){ if (e && e.locked) return askPin(e.message); toast(e && e.message ? e.message : 'That didn’t work. Try again.'); }

  // ---------- weather words and icons (WMO codes) ----------
  function sky(code, day){
    if (code === 0 || code === 1) return [day === false ? 'moon' : 'sun', code ? 'Mostly clear' : 'Clear'];
    if (code === 2) return [day === false ? 'cloud' : 'cloud-sun', 'Partly cloudy'];
    if (code === 3) return ['cloud', 'Cloudy'];
    if (code === 45 || code === 48) return ['waves', 'Foggy'];
    if (code >= 51 && code <= 57) return ['cloud-rain', 'Drizzle'];
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ['cloud-rain', 'Rain'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['cloud-snow', 'Snow'];
    if (code >= 95) return ['lightning', 'Storms'];
    return ['cloud', 'Cloudy'];
  }

  // ---------- talking to the laptop ----------
  function api(path, body){
    if (DEMO) return window.HI_DEMO_API(path, body);
    return fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' })
      .then(function(r){
        if (r.status === 401){ location.href = 'login'; throw new Error('Signed out'); }
        return r.json().then(function(j){ if (!r.ok){ var er = new Error(j.error || 'Something went wrong'); if (r.status === 423) er.locked = true; throw er; } return j; });
      }, function(){ throw new Error('Can’t reach Home it right now'); });
  }
  function op(name, args){ return api('api/op', { op: name, args: args }).then(function(j){ take(j); toast(j.msg); return j; }, oops); }
  function take(j){
    if (VERSION && j.version !== VERSION) return location.reload();   // the laptop updated itself
    var was = level();
    S = j.state; ME = j.me; VERSION = j.version; LK = j.lock || null; CALS = j.cals || []; ui.calState = j.cal || ''; ui.lastOk = Date.now(); PARTNER = j.partner || null;
    var lv = level();
    // the at-home rule is holding things back on this screen: what it may not show is dropped, not left over from before
    if (lv !== 'open'){ MONEY = {}; CAR = null; CHECK = lv === 'locked' ? null : CHECK; if (lv === 'locked'){ ui.page = null; ui.stack = []; if (ui.sheet !== 'pin' && ui.sheet !== 'ring') ui.sheet = null; } }
    else if (ui.sheet === 'pin') ui.sheet = null;
    render();
    if (was !== lv) setTimeout(loadRest, 0);
  }
  // What this screen may do right now: 'open', 'house' (your partner is home, you are not) or 'locked' (see lock.js). Only the bedroom screen is ever held back.
  function level(){ return (LK && LK.level) || 'open'; }
  function askPin(msg){
    if (level() === 'open'){ loadState().catch(function(){}); return; }   // the laptop says no but this screen thought it was open: ask again what is true
    ui.sheet = 'pin'; ui.pin = ''; ui.pinMsg = msg || ''; ui.idleAt = Date.now(); ui.peek = Math.max(ui.peek, Date.now() + 60e3); render();
  }
  function loadState(){ return api('api/state').then(take); }
  function loadWeather(){ return api('api/weather').then(function(w){ WX = w; render(); }, function(){}); }
  function loadMoney(){ return api('api/money').then(function(m){ MONEY = m || {}; render(); }, function(){}); }
  function loadLights(){ return api('api/lights').then(function(l){ LIGHTS = l; render(); }, function(){ LIGHTS = LIGHTS || { bulbs: [] }; render(); }); }
  function loadDevices(){ return api('api/devices').then(function(d){ DEV = d; render(); }, function(){ DEV = DEV || {}; render(); }); }
  function loadCar(){ return api('api/car').then(function(c){ CAR = c; render(); }, function(){}); }
  function loadMusic(){ return api('api/music').then(function(m){ MUSIC = m; render(); }, function(){}); }
  function loadAlarms(){ return api('api/alarms').then(function(a){ ALARMS = a.alarms || []; WORK = a.work || null; render(); }, function(){}); }
  function loadSound(){ return api('api/sound').then(function(x){ SOUND = x; render(); }, function(){}); }
  function loadBattery(){ return api('api/battery').then(function(x){ BATT = x; render(); }, function(){}); }
  function loadRoutines(){ return api('api/routines').then(function(x){ ROUT = x; render(); }, function(){}); }
  function loadAssist(){ api('api/alexa').then(function(x){ ALEXA = x; render(); }, function(){}); return api('api/assistant').then(function(x){ ASSIST = x; render(); }, function(){}); }
  function loadRest(){ loadWeather(); loadMoney(); loadLights(); loadDevices(); loadCar(); loadMusic(); loadAlarms(); loadSound(); if (level() === 'open'){ loadPoints(); if (MODE === 'display') loadPhotos(); } }
  function loadAll(){ return loadState().then(loadRest); }

  // ---------- what is true right now ----------
  function sun(){ var m = function(t){ return t ? H.mins(t) : null; }; return WX && WX.ok ? { rise: m(WX.sunrise), set: m(WX.sunset), wx: WX } : null; }
  function view(){ V = H.dayView(S, now(), sun()); return V; }
  function bulbs(){ return LIGHTS && LIGHTS.bulbs ? LIGHTS.bulbs : []; }
  function lit(){ return bulbs().filter(function(b){ return !b.gone && b.now && b.now.on; }); }
  // What the screen shows: lights in the same room are one light (see H.lightGroups)
  function lights(){ return H.lightGroups(bulbs()); }
  function litLights(){ return lights().filter(function(g){ return g.on; }); }
  function tvOn(){ return !!(DEV && DEV.tv && DEV.tv.power === 'on'); }
  function onCount(){ return litLights().length + (tvOn() ? 1 : 0); }
  function away(){ return DEV && DEV.away && DEV.away.state === 'away'; }
  function company(){ return V && V.company; }
  // Night look by day and night, Day look in daylight, Sleep while the bedside clock shows
  function themeFor(){
    if (MODE === 'phone' && PLOOK !== 'auto') return PLOOK;
    var look = S.settings.look;
    if (look === 'light') return 'day';
    if (look === 'dark') return 'night';
    return V.dark ? 'night' : 'day';
  }
  function sleeping(){
    if (MODE !== 'display') return false;
    // A sheet keeps the screen up while it's in use: an alarm ringing, a timer counting, or a touch in the last two minutes.
    // (Before, any sheet left open kept the bright screen on all night.)
    if (ui.sheet && (ui.sheet === 'ring' || (ui.sheet === 'timer' && TM && (TM.paused != null || Date.now() - TM.end < 5 * 60e3)) || Date.now() - ui.idleAt < 2 * 60e3)) return false;
    if (Date.now() < ui.peek) return false;
    return Date.now() < ui.goodnight || V.night;
  }

  // ---------- pieces ----------
  var NAV = [['today', 'house-simple', 'Today'], ['room', 'lightbulb', 'Room'], ['money', 'wallet', 'Money'], ['inbox', 'bell-ringing', 'Inbox'], ['week', 'calendar-blank', 'Week']];
  // Tabs that open a page instead of a home screen
  var TAB_PAGES = { inbox: ['inbox'], week: ['week', 'pay'] };
  function curTab(){ if (!ui.page) return ui.screen; var root = ui.stack.length ? ui.stack[0] : ui.page; for (var k in TAB_PAGES) if (TAB_PAGES[k].indexOf(root) >= 0) return k; return ''; }
  function tabBadge(k){ if (k !== (MODE === 'phone' ? 'today' : 'inbox')) return ''; var n = needsYou().length; return n ? '<span class="nav__badge" aria-label="' + n + ' need you">' + (n > 9 ? '9+' : n) + '</span>' : ''; }
  var PNAV = [['today', 'check-circle', 'Today'], ['house', 'house-line', 'House']];
  function nav(rail){
    if (MODE === 'phone' && PLAY === 'a') return '';   // one screen: no tabs
    var items = MODE === 'phone' ? PNAV : NAV;
    var a = items.map(function(x){
      var cur = x[0] === curTab();
      return '<a class="hi-nav__item' + (cur ? ' is-current' : '') + '" href="#' + x[0] + '" data-go="' + x[0] + '"' + (cur ? ' aria-current="page"' : '') + '>' + ico(x[1], cur ? 'fill' : '') + x[2] + tabBadge(x[0]) + '</a>';
    }).join('');
    // the time stays in sight on every page but Today, which has the big clock
    var clk = rail && MODE === 'display' && (ui.page || ui.screen !== 'today') ? (function(){ var c = hm(H.hhmm(nowM())); return '<span class="hi-nav__clock" role="img" aria-label="' + esc(c[0] + ' ' + c[1]) + '"><b>' + c[0] + '</b><small>' + c[1] + '</small></span><span class="hi-nav__spacer"></span>'; })() : '';
    if (rail) a += '<span class="hi-nav__spacer"></span>' + clk + (S && S.settings.voice !== 'off' && (DEMO || (ME && ME.laptop)) ? '<button class="hi-nav__ear" data-mic type="button">' + ico('microphone') + '<span data-voicestate-short>Voice</span></button>' : '') + '<a class="hi-nav__item" href="#more" data-sheet="more">' + ico('sliders-horizontal') + 'More</a>';
    return '<nav class="hi-nav' + (rail ? ' hi-nav--rail' : '') + '" aria-label="Screens">' + a + '</nav>';
  }
  function pill(kind, icon, text){ return '<span class="hi-pill' + (kind ? ' hi-pill--' + kind : '') + '">' + (icon ? ico(icon, '', 'hi-ico--sm') : '') + esc(text) + '</span>'; }
  function reading(caption, value, note, glow){
    return '<div class="hi-reading' + (glow ? ' hi-reading--glow' : '') + '"><p class="hi-caption">' + esc(caption) + '</p><p class="hi-reading__value">' + value + '</p>' + (note ? '<p class="hi-reading__note">' + esc(note) + '</p>' : '') + '</div>';
  }
  function wakeWord(){ var w = S.settings.wake || 'jarvis'; return w.charAt(0).toUpperCase() + w.slice(1); }
  function voiceHint(phrase){
    if (S.settings.voice === 'off' || !(DEMO || ME.laptop)) return '';   // voice is on the Home it laptop only
    return '<button class="hi-voice" data-mic type="button"><span class="hi-voice__mic">' + ico('microphone') + '</span><span class="hi-voice__lines"><span class="hi-voice__say">Say “' + esc(wakeWord()) + ', ' + esc(phrase) + '”</span><span class="hi-voice__state" data-voicestate>Checking the mic…</span></span></button>';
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
    (V.events || []).forEach(function(e){ rows.push({ time: e.time || '', title: e.t, where: e.cal ? (e.from || 'Calendar') : e.d ? 'Done' : e.time ? '' : 'Any time today', end: e.time ? H.mins(e.time) + 60 : 1440, done: e.d, id: e.id, color: e.cal ? e.color || '' : '', hol: !!e.hol }); });
    rows.sort(function(a, b){ return (a.time || '99').localeCompare(b.time || '99'); });
    // a shift you are in the middle of says Now; Next is the first thing still ahead
    rows.forEach(function(r){ if (r.shift && r.time && H.mins(r.time) <= m && r.end > m) r.now = true; });
    var next = rows.filter(function(r){ return !r.done && r.time && H.mins(r.time) >= m; })[0] || rows.filter(function(r){ return !r.done && !r.now && r.end > m; })[0];
    if (next) next.next = true;
    return rows;
  }
  function agendaRow(r){
    return '<div class="hi-agenda' + (r.next || r.now ? ' is-next' : '') + (r.done ? ' is-done' : '') + '"><span class="hi-agenda__time">' + (r.time ? timeHtml(r.time) : 'All<small>day</small>') + '</span><div><p class="hi-agenda__title">' + esc(r.title) + '</p>'
      + (r.where ? '<p class="hi-agenda__where">' + (r.color ? '<span class="cal__dot cal__dot--' + esc(r.color) + '"></span>' : '') + esc(r.where) + '</p>' : '') + '</div>' + (r.now ? pill('glow', '', 'Now') : r.next ? pill('glow', '', 'Next') : '') + '</div>';
  }
  // Priority: High and Low show a small tag on the row; Medium shows nothing
  function prioTag(x){ var p = H.prio(x); return p === 'med' ? '' : '<span class="pri pri--' + p + '">' + H.PRIO_NAMES[p] + '</span>'; }
  function prioSeg(act, cur){
    return '<div class="hi-seg hi-seg--block" role="group" aria-label="Priority">' + [['low', 'Low'], ['med', 'Medium'], ['high', 'High']].map(function(o){ return '<button class="hi-seg__item" type="button" data-act="' + act + '" data-k="prio" data-v="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function todoRow(x, list){
    // a to-do with a time that has passed shows late, like Needs you does
    var late = !x.d && /^\d\d:\d\d$/.test(x.due || '') && H.mins(x.due) < V.nowM;
    return '<button class="hi-check' + (x.d ? ' is-done' : '') + (late ? ' is-late' : '') + '" aria-pressed="' + !!x.d + '" data-todo="' + esc(x.id) + '" data-list="' + list + '"><span class="hi-check__box">' + ico('check', 'bold') + '</span><span class="hi-check__text">' + esc(x.t) + '</span>'
      + (x.due || prioTag(x) ? '<span class="hi-check__meta">' + prioTag(x) + (x.due ? esc(H.fmtTime(x.due)) : '') + '</span>' : '') + '</button>';
  }
  // What Split it and Budget it say is waiting on you (a payment to confirm, a bill amount, your chore, new charges).
  // It comes with the money cards, so company mode hides it, and "Hide amounts" turns its figures into dots.
  function appNeeds(){ if (company() || !MONEY) return []; return ((MONEY.split && MONEY.split.needs) || []).concat((MONEY.budget && MONEY.budget.needs) || []); }
  function dots(t){ return ui.priv ? String(t || '').replace(/\$[\d,]+(?:\.\d+)?/g, '••••') : t; }
  function earlierAsk(){ var e = WX && WX.earlier; return e && level() === 'open' ? e : null; }
  function needsYou(){
    var e = earlierAsk(), first = e ? [{ ask: 'earlier', t: e.why + ' before you leave. Wake ' + e.min + ' min earlier?' }] : [];
    // high priority first, then medium (things waiting in Split it and Budget it count as medium), then low
    return first.concat(H.byPrio((S.inbox ? H.inboxView(S, Date.now(), V.date).open : []).concat(appNeeds())));
  }
  // Weather warnings in effect for your place (Environment Canada). Statements are listed on the Weather page only.
  function alertsNow(){ return S.settings.alerts === 'off' ? [] : ((WX && WX.alerts) || []); }
  function alertPill(){
    var a = alertsNow().filter(function(x){ return x.kind !== 'statement'; })[0]; if (!a) return '';
    return pill('alert', 'warning', a.name).replace('<span class="hi-pill', '<span data-page="weather" role="button" tabindex="0" class="pg__ppill hi-pill');
  }
  function housePill(){ return level() === 'house' ? pill('', 'lock-key', 'Private things need your PIN').replace('<span class="hi-pill', '<span data-act="pinask" role="button" tabindex="0" class="pg__ppill hi-pill') : ''; }
  function inboxRow(x){
    // one from another app can't be ticked here: a tap opens that app, where it's done
    if (x.ask) return '<button class="hi-check hi-check--go" type="button" data-act="sheet" data-v="earlier"><span class="hi-check__box">' + ico('alarm', '', 'hi-ico--sm') + '</span><span class="hi-check__text">' + esc(x.t) + '</span><span class="hi-check__meta">Answer</span></button>';
    if (x.app) return '<button class="hi-check hi-check--go" type="button" data-app="' + esc(x.app) + '" aria-label="' + esc(dots(x.t) + ', open ' + H.APP_NAMES[x.app]) + '"><span class="hi-check__box">' + ico('arrow-square-out', '', 'hi-ico--sm') + '</span><span class="hi-check__text">' + esc(dots(x.t)) + '</span>'
      + '<span class="hi-check__meta">' + esc(H.APP_NAMES[x.app]) + '</span></button>';
    var due = x.due ? H.dueLabel(x.due, V.date) : '';
    return '<button class="hi-check' + (due === 'late' ? ' is-late' : '') + '" aria-pressed="false" data-inbox="' + esc(x.id) + '"><span class="hi-check__box">' + ico('check', 'bold') + '</span><span class="hi-check__text">' + esc(x.t) + '</span>'
      + (due || prioTag(x) ? '<span class="hi-check__meta">' + prioTag(x) + esc(!due ? '' : due === 'late' ? 'Late' : due.charAt(0).toUpperCase() + due.slice(1)) + '</span>' : '') + '</button>';
  }

  // The leave card: when to go, the shift, and the car
  function leaveCard(cls){
    var out = '', ph = V.phase, sh = V.shift;
    if (sh && (ph === 'before' || ph === 'soon')){
      var left = V.toLeave, start = hm(sh.start);
      out += reading(left > 0 ? 'Leave in' : 'Time to go', left > 0 ? (left >= 60 ? Math.floor(left / 60) + '<span class="hi-reading__unit">h</span> ' + (left % 60) + '<span class="hi-reading__unit">min</span>' : left + '<span class="hi-reading__unit">min</span>') : 'Now', 'To make your ' + start[0] + ' ' + start[1] + ' shift', true);
      out += '<dl class="' + cls + '__plan"><div><dt>Leave</dt><dd>' + hm(H.hhmm(V.leaveM))[0] + '</dd></div><div><dt>Shift</dt><dd>' + start[0] + '</dd></div><div><dt>Ends</dt><dd>' + hm(H.hhmm(V.endM))[0] + '</dd></div></dl>';
      // snow or freezing rain around the time you leave: the extra minutes are already in "Leave"; frost means scraping
      if (V.extra || V.scrape) out += '<div class="wx__road">' + (V.extra ? pill('alert', 'cloud-snow', (V.risk && V.risk.why ? V.risk.why : 'Snow') + ': ' + V.extra + ' min extra') : '') + (V.scrape ? pill('', 'thermometer-simple', 'Frost: scrape the windshield') : '') + '</div>';
    } else if (sh && ph === 'working'){
      // how far through the shift, and when you are home again (the end plus your travel time)
      var leftM = V.endM - V.nowM + (V.endM < V.nowM ? 1440 : 0), totM = Math.max(1, +sh.mins || leftM), doneM = Math.min(totM, Math.max(0, totM - leftM)), trav = +S.settings.travel || 0;
      out += reading('At work', minsWords(leftM) + '', 'Until ' + H.fmtTime(H.hhmm(V.endM)), true);
      out += '<div class="work__bar" role="img" aria-label="' + esc(minsWords(doneM) + ' of ' + minsWords(totM) + ' done') + '"><span style="width:' + Math.round(doneM / totM * 100) + '%"></span></div>';
      out += '<dl class="' + cls + '__plan"><div><dt>Started</dt><dd>' + hm(sh.start)[0] + '</dd></div><div><dt>Worked</dt><dd>' + esc(minsShort(doneM)) + '</dd></div><div><dt>' + (trav ? 'Home' : 'Ends') + '</dt><dd>' + hm(H.hhmm((V.endM + trav) % 1440))[0] + '</dd></div></dl>';
    } else {
      var n = V.next;
      out += reading(n ? 'Next shift' : 'No shifts', n ? (n.date === H.addDays(V.date, 1) ? 'Tomorrow' : H.DAYS_LONG[H.dow(n.date)]) : 'Day off', n ? H.fmtTime(n.start) + ' to ' + H.fmtTime(H.hhmm(H.mins(n.start) + n.mins)) + (n.place && n.place !== 'Work' ? ' · ' + n.place : '') : 'Nothing booked yet');
      // nothing booked at all: the way to add a shift is right here, not three taps away on Week
      if (!n && !company()) out += '<div class="' + cls + '__shift">' + btn('secondary hi-btn--block', 'Add a shift', 'data-act="addshift" data-d="' + V.date + '"', 'plus') + '</div>';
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
    // A calmer Today: the big button only close to leave time (45 minutes before), a small one the rest of the day
    var near = V && V.shift && (V.phase === 'before' || V.phase === 'soon') && V.toLeave <= 45;
    if (S.settings.calm !== 'off' && !near && !busy && !on && !armed && cls === 'door') return '<div class="' + cls + '__start ' + cls + '__start--calm">' + '<button class="hi-btn hi-btn--secondary hi-btn--sm" data-car="start">' + ico('car-profile') + '<span>Start car</span></button></div>';
    var note = run && run.msg && (busy || on || run.state === 'failed') ? run.msg : CAR.plan ? 'Warms up for ' + CAR.plan.minutes + ' min to ' + CAR.plan.temp + '°, then shuts off' : 'Warms up, then shuts off';
    var btn = on ? '<button class="hi-btn hi-btn--secondary hi-btn--lg hi-btn--block" data-car="stop">' + ico('power', '', 'hi-ico--lg') + '<span>Turn car off</span></button>'
      : '<button class="hi-btn hi-btn--primary hi-btn--lg hi-btn--block" data-car="start" aria-pressed="' + (armed || busy) + '"' + (busy ? ' disabled' : '') + '>' + ico('car-profile', armed || busy ? 'fill' : '', 'hi-ico--lg') + '<span>' + label + '</span></button>';
    return '<div class="' + cls + '__start">' + btn + '<p class="' + cls + '__note">' + esc(note) + '</p></div>';
  }

  // Tiles for lights and the TV
  function bulbTile(g, compact){
    var on = g.on, lvl = on && g.dimming ? g.dimming : null, some = on && g.nOn < g.n;
    if (g.gone) return '<div class="hi-tile' + (compact ? ' hi-tile--compact' : '') + ' is-offline"><span class="hi-tile__icon">' + ico('wifi-slash') + '</span><span class="hi-tile__name">' + esc(g.name) + '</span><span class="hi-tile__state">Not answering</span></div>';
    return '<button class="hi-tile' + (compact ? ' hi-tile--compact' : '') + (on ? ' is-on' : '') + '" data-light="' + esc(g.key) + '" aria-pressed="' + on + '"><span class="hi-tile__icon">' + ico('lightbulb') + ico('lightbulb', 'fill') + '</span>'
      + '<span class="hi-tile__value"' + (lvl ? '' : ' style="visibility:hidden"') + '>' + (lvl || 0) + '%</span><span class="hi-tile__name">' + esc(g.name) + '</span><span class="hi-tile__state">' + (some ? g.nOn + ' of ' + g.n + ' on' : on ? 'On' : 'Off') + '</span></button>';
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
  function slider(g, label){
    var v = g.dimming || 100;
    return '<div class="hi-slider" data-level="' + esc(g.key) + '" style="--value:' + v + '"><div class="hi-slider__head">' + ico('lightbulb') + esc(label || g.name) + '<span class="hi-slider__value">' + v + '%</span></div>'
      + '<div class="hi-slider__track"><div class="hi-slider__fill"></div><input type="range" min="10" max="100" value="' + v + '" aria-label="' + esc(g.name) + ' brightness"></div></div>';
  }
  function sleepLine(){
    var sl = LIGHTS && LIGHTS.sleep; if (!sl) return '';
    return '<div class="hi-setting room__sleep"><span>Turning off at ' + esc(new Date(sl.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) + '</span>' + btn('quiet', 'Cancel', 'data-act="lnosleep"', '', true) + '</div>';
  }
  var WHITES = [['2200', 'Candle'], ['2700', 'Warm'], ['3000', 'Soft'], ['4000', 'Neutral'], ['5000', 'Cool'], ['6500', 'Day']];
  var SWATCH = { red: '#FF2B2B', orange: '#FF7A1A', yellow: '#FFD21A', green: '#2BD45A', teal: '#18C4A6', cyan: '#2AD6FF', blue: '#2F5BFF', purple: '#8C2BFF', pink: '#FF4FA8', magenta: '#FF2BD2' };
  var TOP_SCENES = [6, 16, 15, 18, 14, 10, 9, 3, 5, 4, 1, 2];
  function tvCard(cls){
    if (!DEV || !DEV.tv) return '';
    var on = tvOn();
    return '<div class="hi-card ' + cls + '__card' + (on ? ' is-on' : '') + '"><div class="' + cls + '__tvhead"><span class="hi-disc' + (on ? ' hi-disc--on' : '') + '">' + ico('television-simple', on ? 'fill' : '') + '</span><div><p class="' + cls + '__name">' + esc(DEV.tv.name || 'TV') + '</p><p class="' + cls + '__state">' + (on ? 'On' : DEV.tv.power === 'standby' ? 'Standby' : 'Off') + '</p></div>'
      + '<button class="hi-switch" role="switch" aria-checked="' + on + '" aria-label="TV" data-tv="' + (on ? 'off' : 'on') + '"></button></div>'
      + (on ? '<div class="' + cls + '__keys"><button class="hi-btn hi-btn--quiet hi-btn--icon" data-tvkey="mute" aria-label="Mute">' + ico('speaker-x') + '</button><button class="hi-btn hi-btn--quiet" data-tvkey="voldown">Quieter</button><button class="hi-btn hi-btn--quiet" data-tvkey="volup">Louder</button><button class="hi-btn hi-btn--quiet" data-act="sheet" data-v="tv">' + ico('squares-four') + 'Apps</button></div>' : '')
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
    return bu.more.lines.map(function(l){ var i = l.indexOf(': '); return i > 0 ? { name: l.slice(0, i), note: l.slice(i + 2).replace(/ - /g, ', ').replace(/ OVER\b/g, ' over') } : { name: l, note: '' }; });
  }
  // Budget it's lines read as numbers: "Dining out: $195.85 of $300.00, $104.15 left ($4.01/day)", and the month's
  // total "2026-12: $2,094.74 left of $2,750.93. About $29.13 a day for everyday spending."
  var MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function num$(t){ return +String(t).replace(/,/g, ''); }
  function budgetParsed(){
    var total = null, rows = [];
    budgetRows().forEach(function(r){
      var ym = /^(\d{4})-(\d\d)$/.exec(r.name), m, pd = /\$([\d,]+(?:\.\d+)?)(?:\/day| a day)/.exec(r.note);
      if (ym && (m = /\$([\d,]+(?:\.\d+)?) left of \$([\d,]+(?:\.\d+)?)/.exec(r.note))){
        var lim = num$(m[2]), left = num$(m[1]);
        total = { name: MONTHS_LONG[+ym[2] - 1] || r.name, limit: lim, left: left, spent: Math.max(0, lim - left), perDay: pd ? num$(pd[1]) : null, over: false };
        return;
      }
      if (ym && (m = /\$([\d,]+(?:\.\d+)?) over(?: of| on)? \$([\d,]+(?:\.\d+)?)/i.exec(r.note))){
        total = { name: MONTHS_LONG[+ym[2] - 1] || r.name, limit: num$(m[2]), left: -num$(m[1]), spent: num$(m[2]) + num$(m[1]), perDay: null, over: true }; return;
      }
      m = /\$([\d,]+(?:\.\d+)?) of \$([\d,]+(?:\.\d+)?)/.exec(r.note);
      if (!m){ rows.push({ name: ym ? MONTHS_LONG[+ym[2] - 1] : r.name, note: r.note }); return; }
      var used = num$(m[1]), of = num$(m[2]), over = / over\b/i.test(r.note) || used > of;
      rows.push({ name: r.name, spent: used, limit: of, left: of - used, over: over, near: !over && /nearly/i.test(r.note), perDay: pd ? num$(pd[1]) : null });
    });
    // over first, then nearly used up, then the most used: what needs a look is at the top
    rows.sort(function(a, b){ var k = function(r){ return r.limit == null ? 3 : r.over ? 0 : r.near ? 1 : 2; }; return k(a) - k(b) || ((b.spent / b.limit) || 0) - ((a.spent / a.limit) || 0); });
    return { total: total, rows: rows };
  }
  function budgetIcon(n){
    n = String(n).toLowerCase();
    return /din|eat|restaurant|food|take ?out|coffee|lunch/.test(n) ? 'fork-knife' : /grocer|superstore|costco/.test(n) ? 'shopping-cart' : /shop|cloth/.test(n) ? 'coat-hanger'
      : /gas|fuel|car|transport|transit|uber|parking/.test(n) ? 'car-profile' : /fun|entertain|movie|game|hobb/.test(n) ? 'popcorn' : /home|house|rent/.test(n) ? 'house-simple'
      : /util|hydro|electric|power/.test(n) ? 'lightning' : /phone|mobile/.test(n) ? 'device-mobile' : /subscri|stream/.test(n) ? 'arrows-clockwise' : 'piggy-bank';
  }
  // one budget at a glance: name, what's left (or over) on the right, the bar, and spent of limit under it
  function budgetMeter(r, big){
    if (r.limit == null) return '<div class="bud bud--text"><p class="bud__name">' + esc(r.name) + '</p><p class="bud__note">' + esc(r.note) + '</p></div>';
    var pct = r.limit ? Math.min(100, r.spent / r.limit * 100) : 100, kind = r.over ? 'alert' : r.near || pct >= 90 ? 'glow' : big ? 'cool' : '';
    var right = r.over ? money(cents2(-r.left).replace('-', '')) + ' over' : money(cents2(r.left)) + ' left';
    var note = money(cents2(r.spent)) + ' of ' + money(cents2(r.limit)) + (r.perDay != null && !r.over ? ' · ' + money(cents2(r.perDay)) + (big ? ' a day' : '/day') : '');
    return '<div class="bud' + (big ? ' bud--big' : '') + (r.over ? ' bud--over' : '') + '">' + (big ? '' : '<span class="hi-disc hi-disc--sm' + (r.over ? ' hi-disc--alert' : '') + '">' + ico(budgetIcon(r.name)) + '</span>')
      + '<div class="hi-meter' + (kind ? ' hi-meter--' + kind : '') + '" style="--value:' + Math.round(pct) + '"><div class="hi-meter__head"><span class="bud__name">' + esc(r.name) + '</span><span class="bud__left">' + right + '</span></div><div class="hi-meter__bar"></div><p class="bud__note">' + note + '</p></div></div>';
  }
  // "Rogers bill $56.50 auto-pays Dec 14" (typed or sent by Muse) shows as "Rogers", with "Auto-pays" beside the date:
  // the amount and the date already have their own places in the row.
  function billName(n){
    var t = String(n || ''), auto = /auto[- ]?pa(y|id)/i.test(t);
    t = t.replace(/\s*\(?\$\s?[\d,]+(?:\.\d\d)?\)?/g, ' ')
      .replace(/\s*\b(auto[- ]?pays?|auto[- ]?paid|due|pays?|on)\b(\s+(on|by))?\s+((mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}|\d{4}-\d\d-\d\d|\d{1,2}(st|nd|rd|th)?)\b.*$/i, '')
      .replace(/\s*\bauto[- ]?pa(ys?|id)\b/i, '').replace(/\s+bill$/i, '').replace(/\s{2,}/g, ' ').trim();
    return { name: t || String(n || ''), auto: auto };
  }
  function billIcon(n, sub){
    n = String(n).toLowerCase();
    return /loan|mortgage|line of credit|\bloc\b/.test(n) ? 'bank' : /visa|mastercard|amex|credit|card/.test(n) ? 'credit-card' : /rent|condo|property|strata/.test(n) ? 'house-simple'
      : /rogers|bell|telus|fido|koodo|freedom|virgin|chatr|phone|mobile|cell/.test(n) ? 'device-mobile' : /internet|wi-?fi|shaw|teksavvy|cable/.test(n) ? 'wifi-high'
      : /hydro|electric|power|enbridge|\bgas\b|heat/.test(n) ? 'lightning' : /water/.test(n) ? 'waves' : /netflix|disney|prime|crave|youtube|apple tv|paramount|\btv\b/.test(n) ? 'television-simple'
      : /spotify|music|audible|podcast/.test(n) ? 'speaker-high' : /playstation|\bps\b|xbox|nintendo|game/.test(n) ? 'game-controller' : /car|auto insur|lease|presto|parking/.test(n) ? 'car-profile'
      : /gym|fitness|yoga/.test(n) ? 'person-simple-walk' : /insur/.test(n) ? 'lock-key' : sub ? 'arrows-clockwise' : 'receipt';
  }
  // the Money screen's budgets: the month on top, then the budgets that need a look first
  function budgetCard(most){
    var bp = budgetParsed(), bu = MONEY.budget, over = bp.rows.filter(function(r){ return r.over; }).length, shown = bp.rows.slice(0, most), rest = bp.rows.length - shown.length;
    return '<div class="hi-card money__card money__budgets"><div class="money__head"><p class="hi-caption">' + esc(bu.more.title || 'Budgets') + '</p>' + (over ? pill('alert', '', over + ' over') : '<p class="hi-caption">' + bp.rows.length + (bp.rows.length === 1 ? ' budget' : ' budgets') + '</p>') + '</div>'
      + (bp.total ? budgetMeter(bp.total, true) : '') + shown.map(function(r){ return budgetMeter(r); }).join('')
      + (rest > 0 ? '<button class="money__more" type="button" data-page="money2">' + rest + ' more in Details' + ico('caret-right') + '</button>' : '') + '</div>';
  }
  function bills(){ var bu = MONEY.budget; return H.billList(S, bu && bu.bills, V.date, 30).filter(function(b){ return !b.paid; }); }
  // "REAL CDN SUPERSTORE #1520 BRAMPTON ON, you paid $84.32" from Split it reads "Real Canadian Superstore, you paid $84.32"
  function plainLine(l){ var m = /^(.*?)(, (?:you|[^,]{1,40}) paid .*)$/.exec(String(l || '')); return m ? H.nice(m[1]) + m[2] : l; }
  function moneyRow(icon, kind, name, note, amt, cls){
    return '<div class="hi-money' + (cls ? ' ' + cls : '') + '"><span class="hi-disc' + (kind ? ' hi-disc--' + kind : '') + '">' + ico(icon) + '</span><div><p class="hi-money__name">' + esc(name) + '</p>' + (note ? '<p class="hi-money__note">' + esc(note) + '</p>' : '') + '</div>' + (amt ? '<span class="hi-money__amount">' + money(amt) + '</span>' : '') + '</div>';
  }
  // a column of amounts lines up: always the cents ($55.00 beside $16.49, not $55)
  function cents2(n){ return (n < 0 ? '-' : '') + '$' + Math.abs(+n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function billRow(b, short){
    var when = b.days < 0 ? 'Late, was due ' + H.fmtDate(b.due) : b.days === 0 ? (short ? 'Today' : 'Due today') : b.days === 1 ? (short ? 'Tomorrow' : 'Due tomorrow') : short ? H.fmtDate(b.due).replace(/^(\S+) /, '$1, ') : H.DAYS_LONG[H.dow(b.due)] + ', ' + H.fmtDate(b.due).replace(/^\S+ /, '');
    var late = b.days < 0, bn = billName(b.n);
    return moneyRow(billIcon(bn.name, b.sub), late ? 'alert' : b.days <= 1 ? 'glow' : '', bn.name, when + (bn.auto ? ' · auto-pays' : b.sub ? ' · subscription' : ''), b.a != null ? cents2(b.a) : '', late ? 'hi-money--late' : b.days <= 1 ? 'hi-money--soon' : '');
  }
  // under the Safe to spend figure: what the next seven days take, and the very next bill
  function safeTiles(bl){
    if (!bl.length) return '';
    var week = bl.filter(function(b){ return b.days <= 7 && b.a != null; }), sum = week.reduce(function(t, b){ return t + (+b.a || 0); }, 0), nx = bl.filter(function(b){ return b.days >= 0; })[0] || bl[0];
    var when = nx.days < 0 ? 'late' : nx.days === 0 ? 'today' : nx.days === 1 ? 'tomorrow' : H.fmtDate(nx.due);
    return '<div class="money__tiles"><div class="money__tile"><p class="hi-caption">Due in 7 days</p><p class="money__tilev">' + money(cents2(sum)) + '</p><p class="money__tilen">' + week.length + (week.length === 1 ? ' bill' : ' bills') + '</p></div>'
      + '<div class="money__tile"><p class="hi-caption">Next bill</p><p class="money__tilev">' + (nx.a != null ? money(cents2(nx.a)) : '–') + '</p><p class="money__tilen">' + esc(billName(nx.n).name) + ', ' + esc(when) + '</p></div></div>';
  }
  // the foot of Coming up: how many bills and what they add up to; the fit pass adds "N more" when the card is full
  function billTotal(bl){
    var sum = bl.reduce(function(t, b){ return t + (+b.a || 0); }, 0);
    return '<div class="money__total"><span>' + bl.length + (bl.length === 1 ? ' bill' : ' bills') + '<span data-fit-more data-all="' + bl.length + '"></span></span><span class="money__totalv">' + money(cents2(sum)) + '</span></div>';
  }
  function updatedAgo(){
    var at = Math.max((MONEY.split && MONEY.split.at) || 0, (MONEY.budget && MONEY.budget.at) || 0); if (!at) return '';
    var m = Math.round((Date.now() - at) / 60e3); return m < 1 ? 'Updated just now' : 'Updated ' + m + ' min ago';
  }
  function bigOf(card){ return card && card.ok ? card.big : null; }
  // A long amount (ten thousand and up) steps its size down so it stays inside its card instead of running off the edge.
  function fitBig(t){ var n = String(t || '').length; return n <= 7 ? '' : ' style="font-size:' + (n === 8 ? 50 : n === 9 ? 44 : n === 10 ? 40 : 36) + 'px"'; }

  // ---------- the display's screens ----------
  function dToday(){
    var rows = agenda(), list = H.byPrio(S.lists.today), open = list.filter(function(x){ return !x.d; }), need = needsYou();
    var c = clockText(), w = WX && WX.ok ? WX : null, s = w ? sky(w.code, w.day) : null;
    var pills = [];
    if (need.length) pills.push(pill(need.some(function(x){ return x.due && x.due < V.date; }) ? 'alert' : '', 'bell-ringing', need.length + ' need' + (need.length === 1 ? 's' : '') + ' you'));
    if (onCount()) pills.push(pill('glow', 'lightbulb', onCount() + ' on'));
    if (away()) pills.push(pill('cool', 'person-simple-walk', 'Away'));
    if (company()) pills.push(pill('', 'eye-slash', 'Company'));
    if (vTimer()) pills.unshift(vtPill());
    if (TM) pills.unshift(tmPill());
    if (alertPill()) pills.unshift(alertPill());
    if (housePill()) pills.push(housePill());
    if (weekAheadTime() && level() === 'open') pills.push(pill('glow', 'briefcase', 'Your week').replace('<span class="hi-pill', '<span data-page="weekahead" role="button" tabindex="0" class="pg__ppill hi-pill'));
    var showAg = shown('today'), showTodo = shown('todo'), showWx = shown('forecast'), showOn = shown('room') && hasHome(), showComing = shown('coming');
    if (!showAg) rows = [];
    // the card holds about seven rows: plans first, then what needs you, then the to-dos still open
    // what's still ahead comes first: by the afternoon, the morning's gym and dentist no longer push the 2:00 shift off the card
    var gone = function(r){ return r.done || (r.time && r.end <= V.nowM); }, ahead = rows.filter(function(r){ return !gone(r); });
    var shownRows = (ahead.length ? ahead : rows).slice(0, need.length ? 2 : 3), more = (ahead.length ? ahead.length : rows.length) - shownRows.length, earlier = ahead.length ? rows.length - ahead.length : 0, needShown = need.slice(0, 2);
    // in the evening, once today is over, the card looks ahead to tomorrow: from bed, the one thing you want is what's next
    var tom = V.tomorrow, tomRows = [];
    if (showAg && V.nowM >= 18 * 60 && !ahead.length && tom) {
      tom.shifts.forEach(function(x){ tomRows.push({ time: x.start, title: x.place === 'Work' ? 'Work shift' : x.place, where: 'Leave ' + H.fmtTime(H.hhmm(H.mins(x.start) - (S.settings.travel || 0))) + ' · until ' + H.fmtTime(H.hhmm(H.mins(x.start) + x.mins)) }); });
      (tom.events || []).forEach(function(e){ tomRows.push({ time: e.time || '', title: e.t, where: e.cal ? (e.from || 'Calendar') : e.time ? '' : 'Any time tomorrow', color: e.cal ? e.color || '' : '' }); });
      tomRows.sort(function(a, b){ return (a.time || '99').localeCompare(b.time || '99'); });
      if (tomRows.length) { shownRows = tomRows.slice(0, need.length ? 2 : 3); more = tomRows.length - shownRows.length; earlier = 0; }
    }
    var todos = list.filter(function(x){ return !x.d; }).slice(0, Math.max(1, 6 - shownRows.length - needShown.length)), todoMore = open.length - todos.length;
    var fresh = open.filter(function(x){ return x.id === ui.added; })[0];
    if (fresh && todos.indexOf(fresh) < 0) todos[todos.length - 1] = fresh;   // the one just added is always in sight
    var still = litLights().slice(0, 4).map(function(b){ return bulbTile(b, true); }).join('') + (tvOn() ? tvTile(true) : '');
    return '<div class="door">' + nav(true)
      + '<section class="door__now"><p class="hi-caption">' + esc(dayCaption()) + '</p><p class="door__clock">' + c[0] + '<small>' + c[1] + '</small></p><h1 class="door__hello">' + esc(hello()) + '</h1>' + ptsLine()
      + (pills.length ? '<div class="door__pills">' + pills.join('') + '</div>' : '') + (showWx ? dayArc() : '')
      + (w && showWx ? '<div class="door__weather pg__tap" role="button" tabindex="0" data-page="weather" aria-label="Weather, tap for more">' + reading('Outside', deg(w.temp), s[1] + ', feels ' + deg(w.feels)) + reading('Today', deg(w.hi) + '<span class="hi-reading__unit">/ ' + deg(w.lo) + '</span>', w.rain != null ? w.rain + '% chance of rain' : '') + '</div>' : '<div class="door__weather"></div>')
      + '<div class="door__voice">' + voiceHint(lights().length ? 'lights off' : 'set a timer for ten minutes') + '</div></section>'
      + '<section class="hi-card door__day">' + (showAg ? '<div class="door__head"><p class="hi-caption">' + (tomRows.length ? 'Tomorrow' : 'Today') + '</p>' + headLink('week', tomRows.length ? tomRows.length + (tomRows.length === 1 ? ' thing' : ' things') : rows.length ? rows.length + (rows.length === 1 ? ' thing' : ' things') : 'Nothing booked', 'Week') + '</div>'
      + '<div class="door__list">' + (rows.length || tomRows.length ? shownRows.map(agendaRow).join('') + (more > 0 || earlier > 0 || (tomRows.length && rows.length) ? '<p class="door__more">' + [more > 0 ? more + ' more later' : '', earlier > 0 ? earlier + ' earlier today' : '', tomRows.length && rows.length ? 'Nothing left today' : ''].filter(Boolean).join(' · ') + '</p>' : '') : '<p class="door__quiet">No shift and no plans today.</p>') + '</div>' : '')
      + (need.length ? '<div class="door__head"><p class="hi-caption">Needs you</p>' + headLink('inbox', need.length > needShown.length ? needShown.length + ' of ' + need.length : String(need.length), 'Inbox') + '</div><div class="door__list">' + needShown.map(inboxRow).join('') + '</div>' : '')
      + (showTodo ? '<div class="door__head"><p class="hi-caption">To-do</p>' + headLink('lists', list.length ? (list.length - open.length) + ' of ' + list.length + ' done' : 'All clear', 'Lists') + '</div>'
      + '<div class="door__todos">' + (todos.length ? todos.map(function(x){ return todoRow(x, 'today'); }).join('') + (todoMore > 0 ? '<p class="door__more">' + todoMore + ' more on the list</p>' : '') : '<p class="door__quiet">' + (list.length ? 'All done for today.' : 'Nothing on the list.') + '</p>') + '</div>'
      + '<button class="hi-btn hi-btn--quiet hi-btn--block door__add" data-sheet="todo">' + ico('plus', 'bold') + 'Add a to-do</button>' : '<p class="door__quiet">' + (showAg ? '' : 'Agenda and to-dos are hidden. Turn them back on in Settings.') + '</p>') + '</section>'
      + '<section class="door__go"><div class="hi-card door__leave">' + (CAR && CAR.linked ? iconBtn('car-profile', 'Car details', 'data-page="car"', true).replace('hi-btn--sm"', 'hi-btn--sm door__carlink"') : '') + leaveCard('door') + (!showComing ? '' : !(CAR && CAR.linked) ? comingUp(showOn ? 2 : 4) : !showOn ? comingUp(2) : '') + '</div>'
      + (showOn ? '<div class="hi-card door__on"><p class="hi-caption">' + (still ? 'Still on' : 'All off') + '</p>' + (still ? '<div class="door__tiles">' + still + '</div>' : '<p class="door__quiet">Lights and TV are off.</p>')
        + (away() ? scene('home', 'house-line', 'I’m home', 'Back from away', true) : scene('out', 'person-simple-walk', 'Heading out', 'Lights and TV off')) + '</div>' : '')
      + '</section></div>';
  }

  function headLink(page, text, name){ return '<button class="door__link" type="button" data-page="' + page + '" aria-label="' + esc(text) + ', open ' + esc(name) + '">' + esc(text) + ico('caret-right', '', 'hi-ico--sm') + '</button>'; }
  function dRoom(){
    var b = lights(), on = litLights();
    var sub = (onCount() ? onCount() + ' on' : 'Everything off') + (WX && WX.ok ? ' · ' + deg(WX.temp) + ' outside' : '');
    var calmB = S.settings.calm !== 'off' ? b.filter(function(x){ return !x.gone; }) : b;   // a calmer Today: an offline light is said once, in the notice below, not also as a tile
    var tiles = calmB.map(function(x){ return bulbTile(x, calmB.length > 4); }).join('') + ps5Tile(calmB.length > 4);   // the TV has its own card on the right
    var gone = bulbs().filter(function(x){ return x.gone; });
    var auto = DEV && DEV.away;
    return '<div class="room">' + nav(true)
      + '<section class="room__side"><h1 class="room__title">Room</h1><p class="room__sub">' + esc(sub) + '</p>'
      + '<p class="hi-caption">Scenes</p>' + scene('goodnight', 'moon-stars', 'Goodnight', hasHome() ? 'Everything off, screen dims' : 'The screen dims to the clock')
      + (hasHome() ? (b.length ? scene('bright', 'sun', 'Lights on', 'Every light at full') + scene('relax', 'lamp', 'Relax', 'Warm and low, 30%') : '')
        + (away() ? scene('home', 'house-line', 'I’m home', 'Away since ' + (auto.since ? H.fmtTime(H.hhmm(new Date(auto.since).getHours() * 60 + new Date(auto.since).getMinutes())) : 'earlier'), true) : scene('out', 'person-simple-walk', 'Heading out', 'Lights and TV off'))
        + (auto && auto.hasPhone ? '<div class="hi-setting room__away"><span>Off when I leave<span class="hi-setting__note">All off once ' + esc(auto.phone || 'your phone') + ' leaves the house</span></span><button class="hi-switch" role="switch" aria-checked="' + !!auto.auto + '" aria-label="Turn everything off when I leave" data-awayauto></button></div>' : '') : '')
      + '<div class="room__voice">' + voiceHint(b.length ? 'lights off' : 'goodnight') + '</div></section>'
      + (hasHome() ? '<section class="room__mid"><div class="room__tiles' + (b.length > 4 ? ' room__tiles--many' : '') + '">' + tiles + '</div>' + musicCard()
        + (gone.length ? notice('wifi-slash', 'alert', gone.length > 1 ? gone.length + ' lights aren’t answering' : gone[0].name + ' is offline', 'Check the switch on the wall', '<button class="hi-btn hi-btn--secondary" data-find>Retry</button>') : '') + '</section>'
        + '<section class="room__panel">' + (on.length || (LIGHTS && LIGHTS.sleep) ? '<div class="hi-card room__card"><div class="room__cardhead"><p class="hi-caption">Brightness</p>' + btn('quiet', 'Colour and timer', 'data-act="sheet" data-v="lightc"', 'lightbulb', true) + '</div>' + on.slice(0, 3).map(function(x){ return slider(x); }).join('') + sleepLine() + '</div>' : '')
        + tvCard('room') + soundRow()
        + '<div class="room__setup">' + btn('quiet', 'Set up lights and devices', 'data-act="set" data-v="lights"', 'sliders-horizontal', true) + '</div></section>'
        : '<section class="hi-card room__none">' + (LIGHTS === null ? empty('lightbulb', '', 'Looking for your lights…', 'This takes a few seconds.') : empty('lightbulb', '', 'No lights or TV yet', 'Home it looks for WiZ lights and a Samsung TV on your Wi-Fi.', '<button class="hi-btn hi-btn--secondary" data-find>' + ico('arrows-clockwise') + 'Look for them</button>')) + '</section>')
      + '</div>';
  }

  function dMoney(){
    var priv = ui.priv ? ' is-private' : '';
    if (company()) return '<div class="money' + priv + '">' + nav(true) + '<section class="money__side"><h1 class="money__title">Money</h1></section><section class="hi-card money__none">' + empty('eye-slash', '', 'Hidden while you have company', 'Money comes back tomorrow, or turn Company off under More.') + '</section></div>';
    if (!moneyLinked()) return '<div class="money' + priv + '">' + nav(true) + '<section class="money__side"><h1 class="money__title">Money</h1></section><section class="hi-card money__none">' + empty('wallet', '', 'Split it and Budget it aren’t linked yet', 'Once they are, what you can spend, who owes what and the bills coming up show here.') + '</section></div>';
    var bu = MONEY.budget, sp = MONEY.split, bl = bills(), sr = splitRows(), br = budgetRows();
    return '<div class="money' + priv + '">' + nav(true)
      + '<section class="money__side"><h1 class="money__title">Money</h1><p class="money__sub">' + esc(updatedAgo()) + '</p>'
      + (bu ? '<div class="money__safe' + (!bu.ok ? ' money__safe--quiet' : bu.owe ? ' money__safe--over' : '') + '">' + reading('Safe to spend', bigOf(bu) ? '<span class="hi-amount hi-amount--left"' + fitBig(bu.big) + '>' + esc(bu.big) + '</span>' : '–', bu.ok ? dots(String(bu.sub || '').replace(/^safe to spend · /, '').replace(/^./, function(c){ return c.toUpperCase(); })) : 'Budget it isn’t answering') + (bu.ok ? safeTiles(bl) : '') + '</div>' : '')
      + (sp ? '<div class="money__owed">' + reading(sp.owe ? 'You owe' : 'Owed to you', bigOf(sp) ? '<span class="hi-amount hi-amount--left">' + esc(sp.big) + '</span>' : '–', sp.ok ? (sp.big === 'All square' ? 'Nobody owes anything' : 'In Split it') : 'Split it isn’t answering') + '</div>' : '')
      + '<div class="hi-setting money__hide"><span>Hide amounts<span class="hi-setting__note">Dots until you turn it off</span></span><button class="hi-switch" role="switch" aria-checked="' + ui.priv + '" aria-label="Hide amounts" data-private></button></div>'
      + '<div class="money__keys">' + btn('quiet', 'Details', 'data-page="money2"', 'chart-bar') + btn('quiet', 'Apps', 'data-act="sheet" data-v="apps"', 'squares-four') + '</div></section>'
      + '<section class="money__col">'
      + (br.length ? budgetCard(sp ? 3 : 6) : '')
      + (sp ? '<div class="hi-card money__card money__card--fill"><div class="money__head"><p class="hi-caption">Friends</p><p class="hi-caption">From Split it</p></div>' + (sr.length ? sr.slice(0, 4).map(function(r){ return moneyRow(r.in ? 'arrow-clockwise' : 'credit-card', r.in ? 'cool' : '', r.name, r.note, r.amt, r.in ? 'hi-money--in' : ''); }).join('') : '<p class="money__foot">Everyone is square.</p>') + '</div>' : '')
      + '</section>'
      + '<section class="hi-card money__card money__card--fill"><div class="money__head"><p class="hi-caption">Coming up</p><p class="hi-caption">Next 30 days</p></div>'
      + (bl.length ? '<div class="money__list" data-fit>' + bl.slice(0, 10).map(function(b){ return billRow(b, true); }).join('') + '</div>' + billTotal(bl) : '<p class="money__foot">No bills due in the next 30 days.</p>') + '</section>'
      + '</div>';
  }

  function dSleep(){
    var c = clockText(), tom = V.tomorrow, sh = tom && tom.shifts[0];
    var line = V.shift && V.phase !== 'done' && V.phase !== 'working' && V.nowM < 720 ? 'Shift ' + H.fmtTime(V.shift.start) + ' · leave ' + H.fmtTime(H.hhmm(V.leaveM))
      : sh ? 'Tomorrow: shift ' + H.fmtTime(sh.start) + ' · leave ' + H.fmtTime(H.hhmm(H.mins(sh.start) - S.settings.travel)) : 'Nothing booked tomorrow';
    var pills = [];
    if (!onCount()) pills.push(pill('', 'check', 'Everything is off')); else pills.push(pill('', 'lightbulb', onCount() + ' still on'));
    if (CAR && CAR.status && CAR.status.locked === false) pills.push(pill('alert', 'lock-key', 'Car is unlocked'));
    if (vTimer()) pills.unshift(vtPill());
    if (TM) pills.unshift(tmPill());
    if (alertPill()) pills.push(alertPill());
    var al = nextAlarm(); if (al) line = 'Alarm ' + at12(al.at) + ' · ' + line.replace(/^Tomorrow: s/, 's').replace(/^Shift/, 'shift').replace(/^Nothing booked tomorrow$/, 'nothing booked tomorrow');
    else if (WORK && WORK.on && WORK.skipped) line += ' · no alarm';
    return '<div class="bedside" data-theme="sleep"><div class="bedside__top"><p class="hi-caption">' + esc(dayCaption()) + '</p><div class="bedside__pills">' + pills.join('') + '</div></div>'
      + '<div class="bedside__mid"><p class="bedside__clock">' + c[0] + '</p><p class="bedside__alarm">' + ico(al ? 'alarm' : 'briefcase') + esc(line) + '</p></div>'
      + '<div class="bedside__bottom">' + (SOUND && SOUND.playing ? soundRow() : '') + (bulbs().some(function(b){ return !b.gone; }) ? '<button class="hi-btn hi-btn--quiet" data-scene="nightlight">' + ico('lamp') + 'Lamp, low</button>' : '') + '<button class="hi-btn hi-btn--secondary" data-wake>' + ico('sun-horizon') + 'Show the screen</button></div></div>';
  }

  // ---------- the phone's screens ----------
  // The phone is a small remote for leaving, being out and coming home; the bedroom laptop keeps everything else.
  // Each phone picks its own layout (kept on that phone only): 'a' is one screen with no tabs, 'b' is two tabs, Today and House.
  function pTop(pillHtml){ var c = clockText(); return '<div class="p__top"><span class="p__time">' + c[0] + ' ' + c[1] + '</span>' + (pillHtml || '') + '</div>'; }
  function needPill(){ var n = needsYou().length; return n ? pill(needsYou().some(function(x){ return x.due && x.due < V.date; }) ? 'alert' : '', 'bell-ringing', n + ' need' + (n === 1 ? 's' : '') + ' you') : ''; }
  // one line under the title: the day, the weather now, and the next shift (or the next plan today)
  function pDayLine(){
    var d = now(), date = H.ymd(d), parts = [H.DAYS[H.dow(date)] + ', ' + H.MONTHS[d.getMonth()] + ' ' + d.getDate()];
    if (WX && WX.ok) parts.push(deg(WX.temp) + ' ' + sky(WX.code, WX.day)[1].toLowerCase());
    var sh = V.shift, ph = V.phase, n = V.next;
    if (sh && (ph === 'before' || ph === 'soon')) parts.push((V.toLeave > 0 ? 'leave by ' : 'time to go for ') + H.fmtTime(H.hhmm(V.leaveM)));
    else if (sh && ph === 'working') parts.push('at work until ' + H.fmtTime(H.hhmm(V.endM)));
    else if (n) parts.push('shift ' + (n.date === V.date ? 'at ' : n.date === H.addDays(V.date, 1) ? 'tomorrow ' : H.DAYS[H.dow(n.date)] + ' ') + H.fmtTime(n.start));
    else { var nx = agenda().filter(function(r){ return r.next; })[0]; if (nx) parts.push(nx.title + (nx.time ? ' at ' + H.fmtTime(nx.time) : '')); }
    return parts.join(' · ');
  }
  // the car: start (tap twice) and lock, with the lock and fuel in one line
  function pCarCard(){
    if (!CAR || !CAR.linked) return '';
    var t = CAR.status, run = CAR.run, l = CAR.lock, lockBusy = l && l.state === 'sending';
    var busy = run && (run.state === 'sending' || run.state === 'waiting'), on = run && run.state === 'on', armed = Date.now() - ui.carArm < 5000;
    var state = t ? [t.locked === false ? 'Unlocked' : t.locked ? 'Locked' : '', t.fuel != null ? 'fuel ' + t.fuel + '%' : ''].filter(Boolean).join(' · ') : '';
    var start = on ? '<button class="hi-btn hi-btn--secondary hi-btn--lg" type="button" data-car="stop">' + ico('power') + 'Turn car off</button>'
      : '<button class="hi-btn hi-btn--primary hi-btn--lg" type="button" data-car="start" aria-pressed="' + (armed || busy) + '"' + (busy ? ' disabled' : '') + '>' + ico('car-profile', 'fill') + (busy ? 'Starting…' : armed ? 'Tap again' : 'Start car') + '</button>';
    var lock = '<button class="hi-btn hi-btn--secondary hi-btn--lg" type="button" data-act="carlock" data-v="1"' + (lockBusy ? ' disabled' : '') + '>' + ico('lock-key') + (lockBusy ? 'Locking…' : 'Lock') + '</button>';
    var note = run && run.msg && (busy || on || run.state === 'failed') ? run.msg : l && l.msg && l.state !== 'done' ? l.msg : '';
    return '<div class="hi-card ps__card"><div class="p__head"><p class="hi-caption">Car</p>' + (state ? '<p class="hi-caption' + (t.locked === false ? ' ps__warn' : '') + '">' + esc(state) + '</p>' : '') + '</div>'
      + '<div class="ps__car">' + start + lock + '</div>' + (note ? '<p class="p__note">' + esc(note) + '</p>' : '') + '</div>';
  }
  function outTile(){
    return away() ? '<button class="hi-tile hi-tile--compact is-on" type="button" data-scene="home"><span class="hi-tile__icon">' + ico('house-line') + ico('house-line', 'fill') + '</span><span class="hi-tile__name">I’m home</span><span class="hi-tile__state">You’re set as away</span></button>'
      : '<button class="hi-tile hi-tile--compact" type="button" data-scene="out"><span class="hi-tile__icon">' + ico('person-simple-walk') + ico('person-simple-walk', 'fill') + '</span><span class="hi-tile__name">Heading out</span><span class="hi-tile__state">Lights and TV off</span></button>';
  }
  // Layout A: one switch for every light, and Heading out
  function pHouseRow(){
    var any = bulbs().some(function(b){ return !b.gone; }), n = litLights().length;
    var lt = any ? '<button class="hi-tile hi-tile--compact' + (n ? ' is-on' : '') + '" type="button" data-act="lightsall" aria-pressed="' + !!n + '"><span class="hi-tile__icon">' + ico('lightbulb') + ico('lightbulb', 'fill') + '</span><span class="hi-tile__name">Lights</span><span class="hi-tile__state">' + (n ? n + ' on · tap for off' : 'All off · tap for on') + '</span></button>' : '';
    return '<div class="p__two' + (lt ? '' : ' ps__one') + '">' + lt + outTile() + '</div>';
  }
  function pNeedCard(){
    var need = needsYou(); if (!need.length) return '';
    return '<div class="hi-card p__list"><div class="p__head"><p class="hi-caption">Needs you</p><p class="hi-caption">' + need.length + '</p></div>' + need.map(inboxRow).join('') + '</div>';
  }
  function pTodoCard(){
    if (!shown('todo')) return '';
    var list = H.byPrio(S.lists.today), left = list.filter(function(x){ return !x.d; }).length;
    return '<div class="hi-card p__list"><div class="p__head"><p class="hi-caption">To-do</p><p class="hi-caption">' + (list.length ? (left ? left + ' left' : 'All done') : '') + '</p></div>'
      + (list.length ? list.map(function(x){ return todoRow(x, 'today'); }).join('') : '<p class="p__quiet">Nothing on the list.</p>')
      + '<button class="hi-btn hi-btn--quiet hi-btn--block" type="button" data-sheet="todo">' + ico('plus', 'bold') + 'Add a to-do</button></div>';
  }
  function pFoot(){ return '<button class="ps__foot" type="button" data-page="phone">' + ico('sliders-horizontal', '', 'hi-ico--sm') + 'This phone · PIN · Sign out</button>'; }
  function pHello(title){ var al = alertsNow().filter(function(x){ return x.kind !== 'statement'; })[0]; return '<div><h1 class="p__title">' + esc(title) + '</h1><p class="p__sub">' + esc(pDayLine()) + '</p>' + ptsLine() + '</div>'
      + (weekAheadTime() && level() === 'open' ? weekAheadHtml(true).replace(' data-page="weekahead" role="button" tabindex="0"', '') : '') + (TM || al ? '<div class="p__pills">' + (TM ? tmPill() : '') + (al ? pill('alert', 'warning', al.name) : '') + '</div>' : ''); }
  // A: everything on one screen, no tabs
  function pOne(){
    return '<div class="p p--one">' + pTop(needPill() || (onCount() ? pill('glow', 'lightbulb', onCount() + ' on') : ''))
      + pHello(hello()) + pCarCard() + pHouseRow() + pNeedCard() + pTodoCard() + pFoot() + '</div>';
  }
  // B, first tab: the lists
  function pToday(){ return '<div class="p">' + pTop(needPill()) + pHello(hello()) + pNeedCard() + pTodoCard() + pFoot() + nav() + '</div>'; }
  // B, second tab: the car, each light, the TV and PS5, Heading out and Goodnight
  function pHouse(){
    var b = lights(), n = litLights().length;
    var sub = (b.length ? (n ? n + ' light' + (n === 1 ? '' : 's') + ' on' : 'Lights off') : '') + (DEV && DEV.tv ? (b.length ? ' · ' : '') + 'TV ' + (tvOn() ? 'on' : 'off') : '') + (WX && WX.ok ? ' · ' + deg(WX.temp) + ' outside' : '');
    return '<div class="p">' + pTop(away() ? pill('cool', 'person-simple-walk', 'Away') : onCount() ? pill('glow', 'lightbulb', onCount() + ' on') : '')
      + '<div><h1 class="p__title">House</h1><p class="p__sub">' + esc(sub.replace(/^ · /, '')) + '</p></div>' + pCarCard()
      + (hasHome() ? '<div class="p__two">' + b.map(function(x){ return bulbTile(x, true); }).join('') + tvTile(true) + ps5Tile(true) + '</div>'
        + '<div class="p__two">' + (away() ? btn('secondary', 'I’m home', 'data-scene="home"', 'house-line') : btn('secondary', 'Heading out', 'data-scene="out"', 'person-simple-walk')) + btn('secondary', 'Goodnight', 'data-scene="goodnight"', 'moon-stars') + '</div>'
        : '<div class="hi-card">' + (LIGHTS === null ? empty('lightbulb', '', 'Looking for your lights…', '') : empty('lightbulb', '', 'No lights or TV yet', 'Home it looks for WiZ lights and a Samsung TV on your Wi-Fi.', '<button class="hi-btn hi-btn--secondary" type="button" data-find>Look for them</button>')) + '</div>')
      + nav() + '</div>';
  }
  // This phone: its layout, whether it's yours (for Away), the bedroom screen PIN, and signing out
  function pPhone(){
    var a = (DEV && DEV.away) || {};
    var lay = '<div class="hi-seg hi-seg--block" role="group" aria-label="Layout on this phone">' + [['a', 'One screen'], ['b', 'Two tabs']].map(function(o){ return '<button class="hi-seg__item" type="button" data-act="playout" data-v="' + o[0] + '" aria-pressed="' + (PLAY === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    var lk = '<div class="hi-seg hi-seg--block" role="group" aria-label="Look on this phone">' + [['auto', 'Auto'], ['day', 'Day'], ['night', 'Night']].map(function(o){ return '<button class="hi-seg__item" type="button" data-act="plook" data-v="' + o[0] + '" aria-pressed="' + (PLOOK === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    var c0 = card('Look', '', lk + '<p class="pg__quiet">Auto is light by day and dark in the evening, like the bedroom screen.</p>');
    var c1 = card('Layout on this phone', '', lay + '<p class="pg__quiet">' + (PLAY === 'a' ? 'Car, lights, Heading out, Needs you and your to-dos on one screen.' : 'Today for your lists. House for the car, each light, the TV, PS5, Heading out and Goodnight.') + ' Each phone keeps its own choice.</p>');
    var c2 = card('Your phone', '', ready(true, a.hasPhone ? (a.phone || 'Your phone') : 'No phone picked yet', a.hasPhone ? 'Away and the bedroom screen PIN go by this phone being on the home Wi-Fi' : 'Away and the PIN need to know which phone is yours', a.hasPhone ? '' : 'is-waiting')
      + btn('secondary hi-btn--block', a.hasPhone ? 'Use this phone instead' : 'Use this phone', 'data-act="thisphone"', 'device-mobile'));
    var c3 = '<div class="more__foot"><a class="hi-btn hi-btn--secondary" href="api/logout">' + ico('sign-out') + 'Sign out</a><p class="hi-caption">Home it ' + esc(VERSION) + '</p></div>'
      + '<p class="pg__quiet">Money, the week, weather, light colours, the TV remote, music and the other settings are on the bedroom screen.</p>';
    return pageFrame('This phone', '', '', c0 + c1 + pushCard() + c2 + photosCard() + shareCard() + pinCard() + c3);
  }
  // More: every other place in the app, and the settings people reach for most
  function moreHtml(){
    var link = function(icon, name, note, attrs){ return '<button class="more__link" type="button" ' + attrs + '><span class="hi-disc">' + ico(icon) + '</span><span><span class="more__name">' + esc(name) + '</span>' + (note ? '<span class="more__note">' + esc(note) + '</span>' : '') + '</span></button>'; };
    var need = needsYou().length, w = H.week(S, V.date);
    return '<div class="more__grid">' + link('check-circle', 'Lists', H.listKeys(S).length + ' lists', 'data-page="lists"') + link('calendar-blank', 'Week', w.mins ? H.fmtHours(w.mins) + ' of shifts' : 'Shifts and plans', 'data-page="week"')
      + link('bell-ringing', 'Inbox', need ? need + ' need you' : 'All clear', 'data-page="inbox"') + link('cloud-sun', 'Weather', WX && WX.ok ? deg(WX.temp) + ' now' : '', 'data-page="weather"')
      + link('car-profile', 'Car', CAR && CAR.linked ? 'Start, lock, check' : 'Connect it', 'data-page="' + (CAR && CAR.linked ? 'car' : 'carlink') + '"') + link('clock-countdown', 'Timer', TM ? (TM.name || 'Timer') + ' ' + tmText(tmLeft()) : 'Kitchen timer', 'data-act="sheet" data-v="timer"')
      + link('calendar-blank', 'Add an event', '', 'data-page="event"') + link('squares-four', 'Apps', 'Split it, Budget it', 'data-act="sheet" data-v="apps"') + '</div>'
      + '<div class="hi-card more__card">' + setting('Hide amounts', 'Money shows as dots until you turn it off', swHtml(ui.priv, 'Hide amounts', 'data-private'))
      + setting('Company', 'Hides money and pay until tomorrow', swHtml(company(), 'Company', 'data-company')) + '</div>'
      + (LK && LK.rule === 'on' && LK.openUntil ? btn('secondary hi-btn--block', 'Lock this screen now', 'data-act="locknow"', 'lock-key') : '')
      + btn('secondary hi-btn--block', 'Settings', 'data-act="set" data-v="' + esc(ui.set || 'lights') + '"', 'sliders-horizontal')
      + '<div class="more__foot"><a class="hi-btn hi-btn--quiet hi-btn--sm" href="api/logout">Sign out</a><p class="hi-caption">Home it ' + esc(VERSION) + '</p></div>';
  }

  // ---------- detail pages: everything else the app does opens from a card, with the rail kept and a back button ----------
  // ui.page names the page, ui.stack the pages behind it, ui.f holds what the person has typed or picked on it so far.
  var PAGES = { points: 'Points', weekahead: 'Your week', sleep: 'Sleep', laptop: 'Laptop', whatsnew: 'What’s new', lists: 'Lists', week: 'Week', pay: 'Hours and pay', event: 'Add an event', inbox: 'Inbox', weather: 'Weather', car: 'Car', carlink: 'Connect the car', phone: 'This phone', money2: 'Money details', settings: 'Settings', timer: 'Kitchen timer' };
  function openPage(p, f){ if (ui.page && ui.page !== p) ui.stack.push(ui.page); ui.page = p; ui.f = f || {}; ui.sheet = null; ui.arm = ''; render(); if (MODE === 'phone') window.scrollTo(0, 0); if (p === 'car' && CAR && CAR.linked) carStatus(false); if (p === 'settings') { loadLights(); loadDevices(); loadSet(ui.set); } if (p === 'phone'){ loadDevices(); loadSet('who'); loadPush(); loadPhotos(); loadPeople(); checkPushHere(); } if (p === 'points') loadPoints(); if (p === 'laptop') loadLaptop(); if (p === 'whatsnew') loadNews(); if (p === 'sleep') loadSleep(); if (p === 'week') loadChores(); if (p === 'pay') loadX3(); }
  // what a settings page needs that the rest of the app doesn't keep fresh
  function loadSet(k){ if (k === 'phoneset'){ loadPush(); loadKeys(); } if (k === 'home') loadPhotos(); if (k === 'general') loadX3(); if (k === 'who') loadPeople(); if (k === 'health') loadBattery(); if (k === 'routines') loadRoutines(); if (k === 'assist') loadAssist(); if (k === 'alarms') loadAlarms(); if (k === 'who') api('api/lock').then(function(l){ LK = l; render(); }, function(){}); }
  function back(){ ui.page = ui.stack.pop() || null; ui.f = {}; ui.sheet = null; ui.arm = ''; render(); }
  function placeName(){ if (MODE === 'phone') return PLAY === 'a' ? 'Home' : ui.screen === 'house' ? 'House' : 'Today'; return { today: 'Today', room: 'Room', money: 'Money', more: 'More' }[ui.screen] || 'Today'; }
  function pageFrame(title, sub, keys, body){
    var isTab = !ui.stack.length && TAB_PAGES[curTab()];
    var head = (isTab ? '' : '<button class="hi-btn hi-btn--quiet hi-btn--icon" type="button" data-back aria-label="Back to ' + esc(ui.stack.length ? PAGES[ui.stack[ui.stack.length - 1]] : placeName()) + '">' + ico('caret-left') + '</button>')
      + '<div class="pg__titles"><h1 class="hi-page__title">' + esc(title) + '</h1>' + (sub ? '<p class="hi-page__sub">' + sub + '</p>' : '') + '</div>';
    if (MODE === 'display') return '<div class="hi-page">' + nav(true) + '<div class="hi-page__body"><header class="hi-page__head">' + head + (keys ? '<div class="hi-page__keys">' + keys + '</div>' : '') + '</header>' + body + '</div></div>';
    return '<div class="p p--page"><header class="pp__head">' + head + '</header>' + (keys ? '<div class="pp__keys">' + keys + '</div>' : '') + body + nav() + '</div>';
  }
  function cols(tpl, inner, cls){ return '<div class="hi-page__cols' + (cls ? ' ' + cls : '') + '" style="grid-template-columns:' + tpl + '">' + inner + '</div>'; }
  function card(caption, right, inner, cls, scroll){
    return '<section class="hi-card hi-card--list' + (cls ? ' ' + cls : '') + '"' + (scroll ? ' data-scroll="' + scroll + '"' : '') + '><div class="hi-card__head"><p class="hi-caption">' + esc(caption) + '</p>' + (right || '') + '</div>' + inner + '</section>';
  }
  function cap(t){ return '<span class="hi-caption">' + esc(t) + '</span>'; }
  function btn(kind, label, attrs, icon, small){ return '<button class="hi-btn hi-btn--' + kind + (small ? ' hi-btn--sm' : '') + (label ? '' : ' hi-btn--icon') + '" type="button" ' + (attrs || '') + '>' + (icon ? ico(icon, kind === 'primary' ? 'fill' : '') : '') + esc(label || '') + '</button>'; }
  function iconBtn(icon, label, attrs, small){ return '<button class="hi-btn hi-btn--quiet hi-btn--icon' + (small ? ' hi-btn--sm' : '') + '" type="button" aria-label="' + esc(label) + '" ' + (attrs || '') + '>' + ico(icon) + '</button>'; }
  function swHtml(on, label, attrs){ return '<button class="hi-switch" type="button" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(label) + '" ' + (attrs || '') + '></button>'; }
  function setting(name, note, ctl){ return '<div class="hi-setting"><span>' + esc(name) + (note ? '<span class="hi-setting__note">' + esc(note) + '</span>' : '') + '</span>' + ctl + '</div>'; }
  function chipsHtml(key, opts, cur, label, cls){
    return '<div class="hi-chips' + (cls ? ' ' + cls : '') + '" data-one role="group" aria-label="' + esc(label) + '">' + opts.map(function(o){ return '<button class="hi-chip" type="button" data-act="f" data-k="' + key + '" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(cur) === String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
  }
  function segHtml(key, opts, cur, label){
    return '<div class="hi-seg hi-seg--block" role="group" aria-label="' + esc(label) + '">' + opts.map(function(o){ return '<button class="hi-seg__item" type="button" data-act="f" data-k="' + key + '" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(cur) === String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
  }
  function stepperHtml(key, val, unit, min, max, step, label, act){
    return '<div class="hi-stepper" role="group" aria-label="' + esc(label) + '"><button class="hi-stepper__key" type="button" aria-label="Less" data-act="' + (act || 'step') + '" data-k="' + key + '" data-d="' + (-step) + '" data-min="' + min + '" data-max="' + max + '">' + ico('minus') + '</button>'
      + '<span class="hi-stepper__value"><span data-value>' + esc(val) + '</span><small>' + esc(unit) + '</small></span><button class="hi-stepper__key" type="button" aria-label="More" data-act="' + (act || 'step') + '" data-k="' + key + '" data-d="' + step + '" data-min="' + min + '" data-max="' + max + '">' + ico('plus', 'bold') + '</button></div>';
  }
  function input(key, label, value, attrs, hint){
    return '<label class="hi-field"><span class="hi-field__label">' + esc(label) + '</span><input class="hi-field__input" data-f="' + key + '" value="' + esc(value == null ? '' : value) + '" autocomplete="off" ' + (attrs || '') + '>' + (hint ? '<span class="hi-field__hint">' + esc(hint) + '</span>' : '') + '</label>';
  }
  function fv(k, d){ return ui.f[k] !== undefined ? ui.f[k] : d; }
  function meter(name, amount, pct, kind){ return '<div class="hi-meter' + (kind ? ' hi-meter--' + kind : '') + '" style="--value:' + Math.max(0, Math.min(100, Math.round(pct))) + '"><div class="hi-meter__head"><span>' + esc(name) + '</span><span class="hi-meter__amount">' + amount + '</span></div><div class="hi-meter__bar"></div></div>'; }
  function ready(ok, name, note, cls, button){ return '<div class="hi-ready' + (cls ? ' ' + cls : ok ? '' : ' is-wrong') + '"><span class="hi-ready__mark">' + ico(cls === 'is-waiting' ? 'clock' : ok ? 'check' : 'warning', ok ? 'bold' : '') + '</span><div><p class="hi-ready__name">' + esc(name) + '</p>' + (note ? '<p class="hi-ready__note">' + esc(note) + '</p>' : '') + '</div>' + (button || '') + '</div>'; }
  function armed(key){ return ui.arm === key && Date.now() - ui.armAt < 5000; }
  function arm(key){ ui.arm = key; ui.armAt = Date.now(); render(); setTimeout(function(){ if (ui.arm === key) { ui.arm = ''; render(); } }, 5100); }
  function at12(ms){ var d = new Date(ms); return H.fmtTime(H.hhmm(d.getHours() * 60 + d.getMinutes())); }
  function whenText(ms){
    var d = new Date(ms), today = H.ymd(now()), day = H.ymd(d);
    return (day === today ? 'Today' : day === H.addDays(today, -1) ? 'Yesterday' : H.DAYS_LONG[H.dow(day)]) + ', ' + at12(ms);
  }
  function repName(r){ return r === 'daily' ? 'Every day' : r === 'weekly' ? 'Every week' : r === 'monthly' ? 'Every month' : r === 'yearly' ? 'Every year' : ''; }

  // Lists: every list side by side; tick, add (once, every day, every week), edit, clear, add and remove lists
  // one list as a card: its rows to tick, and a box to add to it. head: what sits at the right of the card's heading.
  function listCard(k, caption, head, scroll){
      var l = H.byPrio(S.lists[k] || []), typed = fv('add_' + k, '');
      var rows = l.map(function(x){
        return '<div class="pg__li">' + '<button class="hi-check' + (x.d ? ' is-done' : '') + '" type="button" aria-pressed="' + !!x.d + '" data-todo="' + esc(x.id) + '" data-list="' + k + '"><span class="hi-check__box">' + ico('check', 'bold') + '</span><span class="hi-check__text">' + esc(x.t) + '</span>'
          + ((x.rep || x.due) ? '<span class="hi-check__meta">' + esc(x.rep ? repName(x.rep) : H.fmtTime(x.due)) + '</span>' : '') + '</button>'
          + '<button class="pri pri--btn pri--' + H.prio(x) + '" type="button" data-act="tprio" data-k="' + k + '" data-v="' + esc(x.id) + '" aria-label="' + esc(H.PRIO_NAMES[H.prio(x)] + ' priority for ' + x.t + ', tap to change') + '">' + (H.prio(x) === 'med' ? 'Med' : H.PRIO_NAMES[H.prio(x)]) + '</button>'
          + iconBtn('pencil-simple', 'Edit ' + x.t, 'data-act="tedit" data-k="' + k + '" data-v="' + esc(x.id) + '"', true) + '</div>';
      }).join('') || '<p class="pg__quiet">Nothing here yet.</p>';
      var foot = '<form class="pg__add" data-addto="' + k + '"><label class="hi-field"><input class="hi-field__input" data-f="add_' + k + '" value="' + esc(typed) + '" placeholder="Add to ' + esc(H.listName(S, k)) + '" aria-label="Add to ' + esc(H.listName(S, k)) + '" maxlength="80" autocomplete="off"></label>'
        + '<button class="hi-btn hi-btn--' + (typed ? 'primary' : 'secondary') + '"' + (typed ? '' : ' aria-label="Add"') + '>' + ico('plus', 'bold') + (typed ? 'Add' : '') + '</button>'
        + '<div class="pg__rep"' + (typed ? '' : ' hidden') + '>' + segHtml('rep_' + k, [['', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week']], fv('rep_' + k, ''), 'How often') + '</div></form>';
      return card(caption, head, '<div class="pg__rows">' + rows + '</div><div class="hi-card__foot">' + foot + '</div>', 'pg__list', scroll || 'l' + k);
  }
  function pLists(){
    var keys = H.listKeys(S), all = 0, done = 0;
    keys.forEach(function(k){ (S.lists[k] || []).forEach(function(x){ all++; if (x.d) done++; }); });
    var body = keys.map(function(k){
      var l = S.lists[k] || [], d = l.filter(function(x){ return x.d; }).length, mine = (S.myLists || []).some(function(x){ return x.id === k; });
      var right = '<span class="pg__headr">' + cap(l.length ? d + ' of ' + l.length : 'Empty') + (mine ? iconBtn(armed('ldel' + k) ? 'warning' : 'trash', armed('ldel' + k) ? 'Tap again to remove ' + H.listName(S, k) : 'Remove the ' + H.listName(S, k) + ' list', 'data-act="ldel" data-v="' + k + '"', true) : '') + '</span>';
      return listCard(k, H.listName(S, k), right);
    }).join('');
    var keysHtml = (done ? btn('quiet', 'Clear done', 'data-act="lclear"', 'broom') : '') + btn('secondary', 'New list', 'data-act="sheet" data-v="newlist"', 'plus');
    return pageFrame('Lists', keys.length + ' lists · ' + done + ' of ' + all + ' done', keysHtml, '<div class="hi-page__cols pg__lists">' + body + '</div>');
  }

  // Week: shifts with a leave-by time and events, day by day; back and next; copy last week; add a shift
  function weekDate(){ return H.addDays(V.date, 7 * (ui.week || 0)); }
  function shiftText(x){ return hm(x.start)[0] + ' – ' + hm(H.hhmm(H.mins(x.start) + x.mins))[0]; }
  // Your partner's shifts and plans (H6) and this week's chores from Split it (X7), on each day of Week
  function partnerDay(date){
    if (!PARTNER) return '';
    var ps = { shifts: PARTNER.shifts || [], rules: PARTNER.rules || [], events: PARTNER.events || [] }, nm = PARTNER.name || 'Partner';
    return H.shiftsOn(ps, date).map(function(x){ return '<div class="hi-shift hi-shift--partner"><span>' + esc(nm) + ' · ' + shiftText(x) + '</span><small>' + esc(x.place) + '</small></div>'; }).join('')
      + H.eventsOn(ps, date).map(function(e){ return '<div class="hi-shift hi-shift--partner hi-shift--event"><span>' + esc(nm) + ': ' + esc(e.t) + '</span><small>' + esc(e.time ? H.fmtTime(e.time) : 'Any time') + '</small></div>'; }).join('');
  }
  function choresOn(date){
    if (!CHORES || !CHORES.list) return '';
    return CHORES.list.filter(function(c){ return c.due === date; }).map(function(c){ return '<div class="hi-shift hi-shift--chore"><span>' + esc(c.t) + '</span><small>' + esc(c.mine ? 'Your turn' : (c.who || 'Chore')) + (c.group ? ' · ' + esc(c.group) : '') + '</small></div>'; }).join('');
  }
  function pWeek(){
    var w = H.week(S, weekDate()), shifts = 0, travel = S.settings.travel || 0;
    var days = w.days.map(function(d, i){
      var isToday = d.date === V.date, past = d.date < V.date, evs = H.eventsOn(S, d.date);
      // the forecast for today and the days ahead sits beside the date: the sky, the high and the low
      var f = isToday && WX && WX.ok !== false && WX.hi != null ? { code: WX.code, hi: WX.hi, lo: WX.lo } : (WX && WX.days || []).filter(function(x){ return x.date === d.date; })[0];
      var wx = f && !past ? '<span class="wk__wx" aria-label="' + esc(sky(f.code, true)[1] + ', high ' + deg(f.hi) + ', low ' + deg(f.lo)) + '">' + ico(sky(f.code, true)[0], '', 'hi-ico--sm') + '<b>' + deg(f.hi) + '</b> ' + deg(f.lo) + '</span>' : '';
      var inner = d.shifts.map(function(x){ shifts++; return '<button class="hi-shift" type="button" data-act="shift" data-v="' + esc(x.id) + '" data-d="' + d.date + '"><span>' + shiftText(x) + '</span><small>' + esc(x.place) + ' · ' + H.fmtHours(x.real || x.mins) + (x.rule ? ' · every week' : '') + '</small>' + (past ? '' : '<span class="hi-shift__leave">Leave by ' + hm(H.hhmm(H.mins(x.start) - travel))[0] + '</span>') + '</button>'; }).join('')
        + evs.map(function(e){ return '<' + (e.cal ? 'div' : 'button type="button" data-act="ev" data-v="' + esc(e.id) + '"') + ' class="hi-shift hi-shift--event' + (e.d ? ' is-done' : '') + '"><span>' + esc(e.t) + '</span><small>' + esc(e.time ? H.fmtTime(e.time) : 'Any time') + (e.cal ? ' · ' + esc(e.from || 'calendar') : '') + '</small></' + (e.cal ? 'div' : 'button') + '>'; }).join('')
        + partnerDay(d.date) + choresOn(d.date);
      return '<div class="hi-week__day' + (isToday ? ' is-today' : past ? ' is-past' : '') + '"><p class="hi-caption">' + (isToday ? 'Today' : H.DAYS[i]) + '</p><p class="hi-week__date">' + +d.date.slice(8) + wx + '</p>' + (inner || '<p class="wk__off">' + (past ? 'Off' : 'Day off') + '</p>')
        + (past ? '' : '<button class="pg__dayadd" type="button" data-act="addshift" data-d="' + d.date + '" aria-label="Add a shift on ' + esc(H.fmtDate(d.date, true)) + '">' + ico('plus') + '</button>') + '</div>';
    }).join('');
    var from = w.days[0].date, to = w.days[6].date, same = from.slice(5, 7) === to.slice(5, 7);
    var sub = H.MONTHS[+from.slice(5, 7) - 1] + ' ' + +from.slice(8) + ' – ' + (same ? '' : H.MONTHS[+to.slice(5, 7) - 1] + ' ') + +to.slice(8);
    var hours = H.fmtHours(w.mins).replace(' h', ''), pay = w.pay != null && !company() && !ui.priv ? 'About ' + H.money(w.pay) + ' before tax · ' : '';
    var keys = iconBtn('caret-left', 'Last week', 'data-act="wk" data-d="-1"') + (ui.week ? btn('quiet', 'This week', 'data-act="wk" data-d="0"') : '') + iconBtn('caret-right', 'Next week', 'data-act="wk" data-d="1"')
      + btn('quiet', 'Sleep', 'data-page="sleep"', 'moon')
      + btn('secondary', 'Copy last week', 'data-act="copyweek"', 'copy') + btn('primary', 'Add shift', 'data-act="addshift" data-d="' + (from <= V.date && V.date <= to ? V.date : from) + '"', 'plus');
    var foot = notice('briefcase', '', (w.mins ? hours + ' hours ' : 'No shifts ') + (ui.week ? (ui.week < 0 ? 'that week' : 'that week') : 'this week'), w.mins ? pay + shifts + ' shift' + (shifts === 1 ? '' : 's') : 'Copy last week fills it in one tap', btn('secondary', 'Hours and pay', 'data-page="pay"', 'chart-bar') + btn('quiet', 'Add an event', 'data-page="event"', 'calendar-blank'));
    if (PARTNER) sub += ' · ' + esc(PARTNER.name) + '’s in blue';
    var undated = CHORES && CHORES.list ? CHORES.list.filter(function(c){ return !c.due; }) : [];
    return pageFrame('Week', sub, keys, '<div class="hi-page__col"><div class="hi-week">' + days + '</div>' + foot + (undated.length ? '<p class="pg__quiet wk__chores">Chores any day: ' + esc(undated.map(function(c){ return c.t + (c.mine ? ' (you)' : ''); }).join(', ')) + '</p>' : '') + '</div>');
  }

  // This pay period, counted the way the pay stub does (H3): breaks off, overtime, public holidays; and what Budget it expects (X3)
  function payPeriodHtml(rate, hide){
    var pp = H.payHours(S, MONEY && MONEY.budget && MONEY.budget.payday, V.date, V.nowM), bits = [];
    if (pp.ot) bits.push(H.fmtHours(pp.ot) + ' overtime');
    if (pp.hol) bits.push(H.fmtHours(pp.hol) + ' on a holiday');
    if (pp.holPay && rate && !hide) bits.push(H.money(pp.holPay) + ' holiday pay');
    if (pp.breaks) bits.push(H.fmtHours(pp.breaks) + ' unpaid breaks off');
    var X = X3 && X3.ok && X3.data && X3.data.expected && !hide ? 'Budget it expects about ' + H.money(X3.data.expected) + (X3.data.payday ? ' on ' + H.fmtDate(X3.data.payday) : '') : '';
    return reading('This pay period', rate && !hide ? H.money(pp.gross) : H.fmtHours(pp.paid), H.fmtHours(pp.paid) + ' paid · ' + H.fmtDate(pp.from) + ' to ' + H.fmtDate(H.addDays(pp.until, -1)))
      + (bits.length ? '<p class="pg__quiet">' + esc(bits.join(' · ')) + '</p>' : '') + (X ? '<p class="pg__quiet">' + esc(X) + '</p>' : '');
  }
  // Hours and pay: this year, this week, week by week, month by month
  function pPay(){
    var rate = S.settings.rate, hide = company() || ui.priv, months = H.months(S, V.date, 12), year = V.date.slice(0, 4);
    var yr = months.filter(function(m){ return m.ym.slice(0, 4) === year; }).reduce(function(a, m){ return a + m.mins; }, 0);
    var tw = H.week(S, V.date), weeks = [];
    for (var i = 0; i < 6; i++){ var w = H.week(S, H.addDays(V.date, -7 * i)); weeks.push(w); }
    var cash = function(n){ return rate && !hide ? money(H.money(n)) : ''; };
    var left = '<section class="hi-card pg__stack">' + reading('This year', rate && !hide ? H.money(yr / 60 * rate) : H.fmtHours(yr), (rate && !hide ? H.fmtHours(yr) + ' since January' : 'Since January'), true)
      + reading('This week', rate && !hide ? H.money(tw.pay) : H.fmtHours(tw.mins), H.fmtHours(tw.mins) + ' · ' + tw.days.reduce(function(a, d){ return a + d.shifts.length; }, 0) + ' shifts')
      + payPeriodHtml(rate, hide)
      + (rate ? '' : '<p class="pg__quiet">Add your pay rate in Settings to see pay as well as hours.</p>') + btn('secondary', rate ? 'Pay rules' : 'Pay rate and rules', 'data-act="set" data-v="general"', 'sliders-horizontal')
      + (hide ? '<p class="pg__quiet">' + (company() ? 'Pay is hidden while you have company.' : 'Pay is hidden. Turn off Hide amounts under Money to see it.') + '</p>' : '') + '</section>';
    var wk = weeks.map(function(w, i){
      var f = w.days[0].date, t = w.days[6].date;
      return moneyRow('calendar-blank', i === 0 ? 'glow' : '', H.MONTHS[+f.slice(5, 7) - 1] + ' ' + +f.slice(8) + ' – ' + (f.slice(5, 7) === t.slice(5, 7) ? '' : H.MONTHS[+t.slice(5, 7) - 1] + ' ') + +t.slice(8), (i === 0 ? 'This week · ' : '') + (w.mins ? H.fmtHours(w.mins) : 'No shifts'), rate && !hide && w.mins ? H.money(w.pay) : '');   // a week off says so, without a row of zeros
    }).join('');
    var top = months.reduce(function(a, m){ return Math.max(a, m.mins); }, 1);
    var mo = months.slice(0, 7).map(function(m, i){
      var name = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+m.ym.slice(5) - 1] + (i === 0 && m.ym === V.date.slice(0, 7) ? ' so far' : m.ym.slice(0, 4) !== year ? ' ' + m.ym.slice(0, 4) : '');
      return meter(name, H.fmtHours(m.mins) + (rate && !hide ? ' · ' + money(H.money(m.pay)) : ''), m.mins / top * 100, i === 0 ? 'glow' : '');
    }).join('') || '<p class="pg__quiet">No shifts in the last year.</p>';
    return pageFrame('Hours and pay', rate && !hide ? 'At ' + H.cents(rate) + ' an hour, before tax' : 'Hours from your shifts', btn('secondary', 'Week', 'data-back', 'calendar-blank'),
      cols('300px 1fr 1fr', '<div class="hi-page__col">' + left + '</div>' + card('Week by week', '', wk, '', 'pw') + card('Month by month', cap('Hours'), '<div class="pg__meters">' + mo + '</div>', '', 'pm')));
  }

  // What the day you picked looks like, so an event can be planned around it: the weather, shifts (with when you leave and
  // get back), what is already on, bills due that day. A time typed in the form that lands inside a shift says so.
  function dayCard(day, at, skipId){
    ui.evDay = [day, skipId];
    var isToday = day === V.date, travel = S.settings.travel || 0, hide = company() || ui.priv;
    var wd = (H.week(S, day).days || []).filter(function(d){ return d.date === day; })[0], shifts = wd ? wd.shifts : [];
    var evs = H.eventsOn(S, day).filter(function(x){ return x.id !== skipId; }).sort(function(a, b){ return (a.time || '') < (b.time || '') ? -1 : 1; });
    var due = bills().filter(function(b){ return b.due === day; });
    var f = isToday && WX && WX.ok !== false && WX.hi != null ? { code: WX.code, hi: WX.hi, lo: WX.lo } : (WX && WX.days || []).filter(function(x){ return x.date === day; })[0];
    var wx = f ? '<span class="wk__wx" aria-label="' + esc(sky(f.code, true)[1] + ', high ' + deg(f.hi) + ', low ' + deg(f.lo)) + '">' + ico(sky(f.code, true)[0], '', 'hi-ico--sm') + '<b>' + deg(f.hi) + '</b> ' + deg(f.lo) + '</span>' : '';
    var rows = [];
    shifts.forEach(function(x){ var end = H.mins(x.start) + x.mins;
      rows.push([H.mins(x.start), '<div class="hi-agenda"><span class="hi-agenda__time">' + timeHtml(x.start) + '</span><div><p class="hi-agenda__title">' + esc(x.place || 'Work') + ' until ' + esc(H.fmtTime(H.hhmm(end % 1440))) + '</p><p class="hi-agenda__where">' + H.fmtHours(x.real || x.mins) + ' · leave by ' + esc(H.fmtTime(H.hhmm(Math.max(0, H.mins(x.start) - travel)))) + (travel ? ' · home about ' + esc(H.fmtTime(H.hhmm((end + travel) % 1440))) : '') + '</p></div>' + pill('glow', 'briefcase', 'Shift') + '</div>']); });
    evs.forEach(function(x){ rows.push([x.time ? H.mins(x.time) : -1, '<div class="hi-agenda"><span class="hi-agenda__time">' + (x.time ? timeHtml(x.time) : 'All<small>day</small>') + '</span><div><p class="hi-agenda__title">' + esc(x.t) + '</p><p class="hi-agenda__where">' + esc(x.cal ? (x.from || 'Calendar') : x.rep ? repName(x.rep) : 'Event') + '</p></div></div>']); });
    rows.sort(function(a, b){ return a[0] - b[0]; });
    var body = rows.map(function(r){ return r[1]; }).join('');
    due.forEach(function(b){ var bn = billName(b.n); body += '<div class="hi-agenda"><span class="hi-agenda__time ev__bill">' + ico('receipt') + '</span><div><p class="hi-agenda__title">' + esc(bn.name) + ' is due</p><p class="hi-agenda__where">' + (bn.auto ? 'Auto-pays' : b.sub ? 'Subscription' : 'Bill') + (hide || b.a == null ? '' : ' · ' + esc(H.cents(b.a))) + '</p></div></div>'; });
    // does the time typed in the form land inside a shift, or on top of something else?
    var clash = '';
    if (/^\d\d:\d\d$/.test(at || '')){ var m = H.mins(at);
      shifts.forEach(function(x){ var st = H.mins(x.start); if (!clash && m >= st - travel && m < st + x.mins) clash = m < st ? 'You are on your way to work at ' + H.fmtTime(at) + '.' : 'You are at work at ' + H.fmtTime(at) + ' (' + shiftText(x) + ').'; });
      if (!clash) evs.forEach(function(x){ if (!clash && x.time && Math.abs(H.mins(x.time) - m) < 60) clash = '“' + x.t + '” is at ' + H.fmtTime(x.time) + ', close to this.'; });
    }
    var free = !shifts.length && !evs.length ? '<p class="pg__quiet">' + (isToday ? 'Nothing else on today.' : 'A free day: no shift and nothing planned.') + '</p>' : !shifts.length ? '<p class="pg__quiet ev__free">No shift this day.</p>' : '';
    var title = isToday ? 'Today' : day === H.addDays(V.date, 1) ? 'Tomorrow' : H.DAYS_LONG[H.dow(day)];
    return '<section class="hi-card hi-card--list ev__day" data-scroll="evd"><div class="hi-card__head"><p class="hi-caption">' + esc(title + ' · ' + H.fmtDate(day).replace(/^\S+ /, '')) + '</p>' + wx + '</div>'
      + (clash ? '<p class="ev__clash">' + ico('warning', '', 'hi-ico--sm') + esc(clash) + '</p>' : '') + body + free + '</section>';
  }
  // Add or change an event, with the day you picked beside it and the events coming up under that
  function pEvent(){
    var id = ui.f.id, e = id ? S.events.filter(function(x){ return x.id === id; })[0] : null;
    var day = fv('date', e ? e.date : V.date), opts = [[V.date, 'Today'], [H.addDays(V.date, 1), 'Tomorrow']];
    for (var i = 2; i < 5; i++){ var d = H.addDays(V.date, i); opts.push([d, H.DAYS[H.dow(d)] + ' ' + +d.slice(8)]); }
    var picked = opts.some(function(o){ return o[0] === day; });
    var form = '<section class="hi-card pg__form">' + input('t', 'What', fv('t', e ? e.t : ''), 'maxlength="80" placeholder="Dentist, birthday, oil change"')
      + '<div class="hi-field"><span class="hi-field__label">Day</span>' + chipsHtml('date', opts.concat([[picked ? 'pick' : day, picked ? 'Pick a day' : H.fmtDate(day)]]), picked ? day : day, 'Day', 'hi-chips--even')
      + (ui.f.pickDay || !picked ? '<input class="hi-field__input pg__date" type="date" data-f="date" value="' + esc(day) + '" aria-label="Pick a day">' : '') + '</div>'
      + '<div class="pg__two"><label class="hi-field"><span class="hi-field__label">Time</span><input class="hi-field__input hi-field__input--time" type="time" data-f="time" value="' + esc(fv('time', e ? e.time || '' : '')) + '"><span class="hi-field__hint">Empty means any time that day</span></label></div>'
      + '<div class="hi-field"><span class="hi-field__label">Repeats</span>' + segHtml('rep', [['', 'Once'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']], fv('rep', e ? e.rep || '' : ''), 'Repeats') + '</div>'
      + '<div class="pg__formkeys">' + (e ? btn(armed('edel') ? 'danger' : 'quiet', armed('edel') ? 'Tap again to remove' : 'Remove', 'data-act="edel"', 'trash') : '') + '<button class="hi-btn hi-btn--primary hi-btn--block" type="button" data-act="esave">' + ico(e ? 'check' : 'plus', 'bold') + (e ? 'Save' : 'Add event') + '</button></div></section>';
    var up = (H.eventsOn(S, V.date).filter(function(x){ return !x.d && (!x.time || H.mins(x.time) >= V.nowM); }).map(function(x){ return { date: V.date, label: 'Today', kind: 'event', time: x.time || '', t: x.t, id: x.cal ? '' : x.id, rep: x.rep }; }))
      .concat(H.eventList(S, H.addDays(V.date, 1)).filter(function(x){ return x.date <= H.addDays(V.date, 30); }).map(function(x){ return { date: x.date, label: H.fmtDate(x.date, true), kind: 'event', time: x.time || '', t: x.t, id: x.id, rep: x.rep }; })).slice(0, 4);
    var list = up.map(function(r, i){
      return '<' + (r.id ? 'button type="button" data-act="ev" data-v="' + esc(r.id) + '"' : 'div') + ' class="hi-agenda' + (i === 0 ? ' is-next' : '') + (r.id === id ? ' is-current' : '') + '"><span class="hi-agenda__time">' + (r.time ? timeHtml(r.time) : 'All<small>day</small>') + '</span><div><p class="hi-agenda__title">' + esc(r.t) + '</p><p class="hi-agenda__where">' + esc(r.label) + '</p></div>'
        + (r.rep ? pill('', 'repeat', repName(r.rep)) : i === 0 ? pill('glow', '', 'Next') : '') + '</' + (r.id ? 'button' : 'div') + '>';
    }).join('') || '<p class="pg__quiet">Nothing coming up in the next month.</p>';
    return pageFrame(e ? 'Change event' : 'Add an event', 'It shows on Today and in your week', '', cols('1fr 1fr', form + '<div class="hi-page__col ev__side">' + dayCard(day, fv('time', e ? e.time || '' : ''), id) + card('Events coming up', cap('Next 30 days'), list, '', 'ev') + '</div>'));
  }

  // Inbox: messages from her assistants that need her, then her lists (To-do and Shopping behind a switch). Bills stay on Money.
  function pInbox(){
    var iv = H.inboxView(S, Date.now(), V.date), open = iv.open, bl = bills();
    var items = open.map(function(x){
      var due = x.due ? H.dueLabel(x.due, V.date) : '', late = due === 'late';
      // what it is about on its own line; under it the priority, when, how much and who sent it
      var note = [due ? (late ? 'Late' : due.charAt(0).toUpperCase() + due.slice(1)) + (x.time ? ' at ' + H.fmtTime(x.time) : '') : '', x.amt != null ? dots(H.cents(x.amt)) : '', x.from ? 'From ' + x.from : ''].filter(Boolean).join(' · ');
      return '<div class="hi-notice"><span class="hi-disc' + (late || H.prio(x) === 'high' ? ' hi-disc--alert' : '') + '">' + ico({ bill: 'receipt', reply: 'arrow-clockwise', remind: 'bell-ringing', info: 'sparkle' }[x.kind] || 'check') + '</span><div class="hi-notice__text"><p class="hi-notice__title">' + esc(x.t) + '</p>' + (x.note ? '<p class="hi-notice__note">' + esc(x.note) + '</p>' : '') + (note || prioTag(x) ? '<p class="hi-notice__note ib__meta' + (late ? ' is-late' : '') + '">' + prioTag(x) + esc(note) + '</p>' : '') + '</div>'
        + '<span class="pg__nkeys">' + (x.url ? '<a class="hi-btn hi-btn--quiet hi-btn--sm" href="' + esc(x.url) + '" target="_blank" rel="noopener">Open</a>' : '') + iconBtn('pencil-simple', 'More for ' + x.t, 'data-act="sheet" data-v="ib" data-k="' + esc(x.id) + '"', true) + btn('quiet', 'Later', 'data-act="snooze" data-v="' + esc(x.id) + '"', '', true) + btn('secondary', x.kind === 'bill' ? 'Paid' : 'Done', 'data-inbox="' + esc(x.id) + '"', 'check', true) + '</span></div>';
    }).join('');
    // no typing box here: what she adds herself goes on the To-do list beside the messages
    // what's waiting in Split it and Budget it: nothing to tick here, Open goes to the app and it clears itself once done there
    var an = appNeeds(), apps = an.map(function(x){
      return '<div class="hi-notice"><span class="hi-disc' + (x.kind === 'over' || x.kind === 'alert' ? ' hi-disc--alert' : '') + '">' + ico({ pay: 'arrow-clockwise', bill: 'receipt', chore: 'broom', charges: 'credit-card', over: 'chart-bar', alert: 'warning' }[x.kind] || 'wallet') + '</span><div class="hi-notice__text"><p class="hi-notice__title">' + esc(dots(x.t)) + '</p>'
        + (x.note ? '<p class="hi-notice__note">' + esc(dots(x.note)) + '</p>' : '') + '</div><span class="pg__nkeys">' + btn('secondary', 'Open ' + H.APP_NAMES[x.app], 'data-app="' + esc(x.app) + '"', 'arrow-square-out', true) + '</span></div>';
    }).join('');
    var left = '<div class="hi-page__col pg__scroll" data-scroll="ib"><div class="ib__cap"><p class="hi-caption">From your assistants</p>' + (iv.done.length ? btn('quiet', 'Clear done', 'data-act="iclear"', 'broom', true) : '') + '</div>' + (items || empty('check-circle', 'cool', 'Nothing needs you', 'When an assistant sends something in, it shows here until you tick it.'))
      + (iv.snoozed.length ? '<p class="pg__quiet">' + iv.snoozed.length + ' put off until later.</p>' : '')
      + (apps ? '<p class="hi-caption pg__appcap">Waiting in your other apps</p>' + apps : '') + '</div>';
    // beside the messages: her lists, one at a time, with a switch between To-do and Shopping (and any list of her own). Bills live on Money.
    var lk = H.listKeys(S), cur = ui.iblist || store.get('iblist') || 'today'; if (lk.indexOf(cur) < 0) cur = 'today';
    var left1 = function(k){ return (S.lists[k] || []).filter(function(x){ return !x.d; }).length; };
    var sw = '<div class="hi-seg hi-seg--block ib__sw" role="group" aria-label="Which list">' + lk.map(function(k){ var n = left1(k); return '<button class="hi-seg__item" type="button" data-act="iblist" data-v="' + esc(k) + '" aria-pressed="' + (k === cur) + '">' + esc(H.listName(S, k)) + (n ? '<small>' + n + '</small>' : '') + '</button>'; }).join('') + '</div>';
    var cl = S.lists[cur] || [], cd = cl.filter(function(x){ return x.d; }).length;
    var right = '<div class="hi-page__col ib__lists">' + sw + listCard(cur, H.listName(S, cur), '<span class="pg__headr">' + cap(cl.length ? left1(cur) ? left1(cur) + ' left' : 'All done' : 'Empty') + (cd ? btn('quiet', 'Clear done', 'data-act="ibclear" data-v="' + esc(cur) + '"', 'broom', true) : '') + '</span>', 'ibl') + '</div>';
    var keys = '';
    var all = open.length + an.length;
    return pageFrame('Inbox', all ? all + (all === 1 ? ' thing needs you' : ' things need you') : 'All clear', keys, cols('1.25fr 1fr', left + right));
  }

  // Weather: now, what to wear, the next 12 hours and the next days
  function wearTip(){
    var f = WX.feels, hs = (WX.hours || []).slice(0, 12), codes = [WX.code].concat(hs.map(function(q){ return q.code; }));
    var has = function(fn){ return codes.some(fn); }, wet = hs.length ? Math.max.apply(null, hs.map(function(q){ return q.rain || 0; })) : (WX.rain || 0);
    var t = f <= -20 ? ['Heavy coat, hat, mitts and a scarf', 'Bitter cold. Cover your face.'] : f < -10 ? ['Heavy coat, hat and mitts', 'Bundle up.'] : f < 0 ? ['Winter coat, hat and gloves', ''] : f < 8 ? ['A warm coat', ''] : f < 15 ? ['A light jacket', ''] : f < 20 ? ['Long sleeves', ''] : f < 27 ? ['T-shirt weather', ''] : ['Dress light and bring water', 'It’s a hot one.'];
    if (has(function(c){ return c >= 95; })) t[1] += ' Storms around, so check before you head out.';
    else if (has(function(c){ return c === 56 || c === 57 || c === 66 || c === 67; })) t[1] += ' Freezing rain: steps and roads will be icy.';
    else if (has(function(c){ return (c >= 71 && c <= 77) || c === 85 || c === 86; })) t[1] += ' Snow, so wear boots and leave a little early.';
    else if (wet >= 40) t[1] += f < 1 ? ' Could snow, so wear boots.' : ' Bring an umbrella.';
    else if (WX.temp - f >= 6 && f < 10) t[1] += ' The wind makes it feel colder.';
    return [t[0], t[1].trim()];
  }
  function pWeather(){
    if (!WX || !WX.ok) return pageFrame('Weather', esc(S.settings.city || ''), btn('quiet', 'Change city', 'data-act="set" data-v="general"', 'map-pin'), '<section class="hi-card">' + empty('cloud', '', WX ? 'Can’t reach the weather right now' : 'Getting the weather…', 'It tries again every 15 minutes.') + '</section>');
    var s = sky(WX.code, WX.day), wear = wearTip(), hs = (WX.hours || []).slice(0, 12);
    var warn = alertsNow().map(function(a){
      var txt = String(a.text || '').replace(/\s+/g, ' ').trim();
      return notice(a.kind === 'statement' ? 'cloud' : 'warning', a.kind === 'statement' ? 'cool' : 'alert', a.name + (a.until ? ', until ' + whenText(a.until).replace(/^Today, /, '') : ''), (a.area ? a.area + '. ' : '') + (txt.length > 170 ? txt.slice(0, 167) + '…' : txt));
    }).join('');
    var left = '<div class="hi-page__col"><section class="hi-card pg__stack">' + reading('Now', deg(WX.temp), s[1] + ' · feels like ' + deg(WX.feels))
      + '<div class="wx__facts"><div><p class="hi-caption">High</p><p class="hi-agenda__time">' + deg(WX.hi) + '</p></div><div><p class="hi-caption">Low</p><p class="hi-agenda__time">' + deg(WX.lo) + '</p></div>'
      + (WX.sunrise ? '<div><p class="hi-caption">Sunrise</p><p class="hi-agenda__time">' + H.fmtTime(WX.sunrise).replace(/ ?([AP]M)$/, '<small>$1</small>') + '</p></div><div><p class="hi-caption">Sunset</p><p class="hi-agenda__time">' + H.fmtTime(WX.sunset).replace(/ ?([AP]M)$/, '<small>$1</small>') + '</p></div>' : '') + '</div></section>'
      + '<section class="hi-card pg__stack"><div class="pg__iconhead"><span class="hi-disc hi-disc--glow">' + ico('coat-hanger') + '</span><p class="hi-caption">What to wear</p></div><p class="hi-notice__title">' + esc(wear[0]) + '</p>' + (wear[1] ? '<p class="hi-notice__note">' + esc(wear[1]) + '</p>' : '') + '</section></div>';
    var snow = hs.some(function(h){ return (h.code >= 71 && h.code <= 77) || h.code === 85 || h.code === 86; });
    var hours = hs.length ? '<div class="hi-hours">' + hs.map(function(h, i){ var k = sky(h.code, true), hr = +h.t.slice(0, 2);
      return '<div class="hi-hour' + (i === 0 ? ' is-now' : '') + '"><span class="hi-hour__t">' + (i === 0 ? 'Now' : (hr % 12 || 12) + (i === 1 || hr === 0 || hr === 12 ? (hr < 12 ? ' AM' : ' PM') : '')) + '</span>' + ico(k[0]) + '<span class="hi-hour__deg">' + deg(h.temp) + '</span><span class="hi-hour__wet">' + (h.rain >= 20 ? h.rain + '%' : '&nbsp;') + '</span></div>'; }).join('') + '</div>' : '<p class="pg__quiet">No hour by hour forecast right now.</p>';
    // the next days side by side, so the whole week reads without scrolling
    var dl = (WX.days || []).slice(0, 6), days = dl.length ? '<div class="wx__days" style="--n:' + dl.length + '">' + dl.map(function(d, i){ var k = sky(d.code, true);
      return '<div class="wx__day"><span class="hi-hour__t">' + (i === 0 ? 'Tomorrow' : H.DAYS_LONG[H.dow(d.date)].slice(0, 3)) + '</span>' + ico(k[0]) + '<span class="wx__sky">' + esc(k[1]) + '</span><span class="wx__hilo"><b>' + deg(d.hi) + '</b> ' + deg(d.lo) + '</span><span class="hi-hour__wet">' + (d.rain >= 30 ? d.rain + '%' : '&nbsp;') + '</span></div>'; }).join('') + '</div>' : '<p class="pg__quiet">No forecast for the next days right now.</p>';
    var right = '<div class="hi-page__col">' + (warn ? '<div class="wx__alerts">' + warn + '</div>' : '') + card('Next 12 hours', cap(snow ? 'Chance of snow' : 'Chance of rain'), hours, 'pg__keep') + card('Next days', cap('High and low'), days, 'pg__keep') + '</div>';
    return pageFrame('Weather', esc(WX.city || S.settings.city || '') + (WX.stale ? ' · showing the last forecast' : ''), btn('quiet', 'Change city', 'data-act="set" data-v="general"', 'map-pin'), cols('340px 1fr', left + right));
  }

  // Car: locks, fuel, doors and tires, the history, and changing the next start
  function carProblems(t){
    var a = [];
    if (t.locked === false) a.push('The car is unlocked');
    if (t.doorsOpen) a.push(t.doorsOpen === 1 ? 'A door is open' : t.doorsOpen + ' doors are open');
    if (t.trunkOpen) a.push('The trunk is open');
    if (t.hoodOpen) a.push('The hood is open');
    if (t.lowFuel || (t.range != null && t.range < 80)) a.push('Fuel is low');
    if (t.tires) a.push('Check the tire pressure');
    if (t.washer) a.push('Washer fluid is low');
    return a;
  }
  function carStatus(fresh){ if (!CAR || !CAR.linked) return; ui.carAsk = true; render(); return api('api/car/status' + (fresh ? '?fresh=1' : '')).then(function(c){ CAR = c; ui.carAsk = false; render(); }, function(e){ ui.carAsk = false; oops(e); render(); }); }
  // what the next start will do, in one line above the Start button: minutes, heat, and what else comes on
  function planLine(){
    var pl = CAR && CAR.plan; if (!pl) return '';
    var extra = [pl.defrost ? (pl.rear ? 'front and rear defrost' : 'defrost') : pl.rear ? 'rear defrost' : '', pl.wheel ? 'heated wheel' : '', pl.seats && pl.seats !== 'off' ? 'seat ' + pl.seats : ''].filter(Boolean);
    return '<div class="car__plan"><span class="hi-disc hi-disc--sm hi-disc--glow">' + ico('thermometer-simple') + '</span><div><p class="car__plant">Next start: ' + esc(pl.minutes + ' min to ' + pl.temp + '°') + '</p><p class="hi-money__note">' + esc(extra.length ? extra.join(' · ').replace(/^./, function(c){ return c.toUpperCase(); }) : 'Heat only') + '</p></div></div>';
  }
  function pCar(){
    if (!CAR || !CAR.linked) return pCarLink();
    var t = CAR.status, c = CAR.car || {}, probs = t ? carProblems(t) : [], l = CAR.lock, lockBusy = l && l.state === 'sending';
    var sub = esc([c.year, c.name || c.model].filter(Boolean).join(' ')) + (t ? ' · checked ' + esc(agoText(t.at)) : ui.carAsk ? ' · asking the car…' : '');
    var now1 = t ? '<div class="pg__fuel">' + reading('Fuel', t.fuel != null ? t.fuel + '<span class="hi-reading__unit">%</span>' : '–', t.range != null ? 'About ' + t.range + ' km' : '')
        + (t.fuel != null ? meter('Tank', t.fuel + '%', t.fuel, probs.indexOf('Fuel is low') >= 0 ? 'alert' : '') : '') + '</div>'
        + ready(t.locked !== false, t.locked === false ? 'Unlocked' : t.locked == null ? 'Locks' : 'Locked', l && l.state !== 'done' ? l.msg : t.locked === false ? 'Lock it before bed' : t.locked == null ? 'The car hasn’t said. Lock it to be sure.' : '', t.locked == null ? 'is-waiting' : '', t.locked === false ? btn('primary', 'Lock', 'data-act="carlock" data-v="1"' + (lockBusy ? ' disabled' : ''), 'lock-key', true) : '')
        + ready(!t.doorsOpen && !t.trunkOpen && !t.hoodOpen, 'Doors, trunk and hood', t.doorsOpen || t.trunkOpen || t.hoodOpen ? probs.filter(function(p){ return /open/.test(p); }).join(', ') : 'All closed')
        + ready(!t.tires, t.tires ? 'Check the tire pressure' : 'Tires', t.tires ? 'One or more tires are low' : 'Pressure is fine')
        + (t.washer ? ready(false, 'Washer fluid is low', 'Top it up soon') : '')
      : '<div class="hi-skel hi-skel--lg" aria-hidden="true"></div>' + empty('car-profile', '', ui.carAsk ? 'Asking the car…' : 'Not checked yet', 'Checking is free and takes a few seconds.', btn('secondary', 'Check now', 'data-act="carcheck"', 'arrows-clockwise'));
    var run = CAR.run, on = run && run.state === 'on', moving = run && (run.state === 'sending' || run.state === 'waiting');
    var startBtn = on ? btn('secondary', 'Turn car off', 'data-car="stop"', 'power') : '<button class="hi-btn hi-btn--primary" type="button" data-car="start"' + (moving ? ' disabled' : '') + '>' + ico('car-profile', 'fill') + (moving ? 'Starting…' : Date.now() - ui.carArm < 5000 ? 'Tap again to start' : 'Start car') + '</button>';
    var left = card('Right now', probs.length ? pill('alert', 'warning', probs.length === 1 ? '1 thing needs you' : probs.length + ' things need you') : t ? pill('cool', 'check', 'All good') : '', '<div class="pg__rows">' + now1 + '</div>'
      + '<div class="hi-card__foot">' + (run && run.msg && (moving || on || run.state === 'failed') ? '<p class="pg__quiet">' + esc(run.msg) + '</p>' : planLine()) + '<div class="pg__two">' + startBtn + btn('secondary', 'Change this start', 'data-act="sheet" data-v="carstart"', 'sliders-horizontal') + '</div></div>', '', 'cn');
    var log = (CAR.log || []).map(function(x){
      var what = x.kind === 'lock' ? 'Locked' : x.kind === 'unlock' ? 'Unlocked' : 'Started';
      var from = x.from === 'phone' ? ' from your phone' : x.from === 'voice' ? ' by voice' : x.from === 'night check' ? ' by the night check' : ' from the display';
      return moneyRow(x.kind === 'lock' ? 'lock-key' : x.kind === 'unlock' ? 'lock-key-open' : 'car-profile', '', what + from, whenText(x.at) + (x.minutes ? ' · ' + x.minutes + ' min at ' + x.temp + '°' : ''), '');
    }).join('') || '<p class="pg__quiet">Nothing yet. Starts, locks and unlocks show up here.</p>';
    var right = card('History', cap('Starts and locks'), log + '<div class="hi-card__foot"><p class="pg__quiet">Home it allows 3 starts an hour. Hyundai allows about 24 commands a day.</p></div>', '', 'ch');
    var keys = (t && t.locked !== false ? btn('secondary', 'Lock', 'data-act="carlock" data-v="1"' + (lockBusy ? ' disabled' : ''), 'lock-key') : '') + btn('quiet', ui.carAsk ? 'Checking…' : 'Check again', 'data-act="carcheck"' + (ui.carAsk ? ' disabled' : ''), 'arrows-clockwise') + iconBtn('sliders-horizontal', 'Car settings', 'data-act="set" data-v="car"');
    return pageFrame('Car', sub, keys, cols('1fr 1fr', left + right));
  }
  function agoText(ms){ var m = Math.round((Date.now() - ms) / 60e3); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : 'at ' + at12(ms); }
  function pCarLink(){
    var a = CAR && CAR.adding, form;
    if (a && a.step === 'how') form = '<div><p class="hi-notice__title">Hyundai wants to check it’s you</p><p class="hi-notice__note">The first time this screen signs in, Hyundai sends a code. Where should it go?</p></div>'
      + btn('primary hi-btn--block', 'Email it to ' + a.email, 'data-act="carsend" data-v="E"', 'check') + (a.phone ? btn('secondary hi-btn--block', 'Text it to ' + a.phone, 'data-act="carsend" data-v="S"', 'device-mobile') : '') + btn('quiet', 'Cancel', 'data-act="carcancel"');
    else if (a && a.step === 'code') form = '<div><p class="hi-notice__title">Type the code Hyundai sent</p><p class="hi-notice__note">It came by ' + (a.phone ? 'text or email' : 'email') + '.</p></div>' + input('code', 'Code', fv('code', ''), 'inputmode="numeric" maxlength="8" autocomplete="one-time-code"')
      + btn('primary hi-btn--block', 'Confirm', 'data-act="carcode"') + btn('quiet', 'Cancel', 'data-act="carcancel"');
    else if (a && a.step === 'pick') form = '<div><p class="hi-notice__title">Which car?</p></div>' + a.cars.map(function(c){ return btn('secondary hi-btn--block', c.name + ' · ' + [c.year, c.model].filter(Boolean).join(' '), 'data-act="carpick" data-v="' + esc(c.id) + '"', 'car-profile'); }).join('') + btn('quiet', 'Cancel', 'data-act="carcancel"');
    else form = '<div><p class="hi-notice__title">Sign in with your Hyundai Bluelink account</p><p class="hi-notice__note">The same email, password and PIN you use in the MyHyundai app.</p></div>'
      + (CAR && CAR.needPin ? notice('warning', 'alert', 'The PIN was wrong', 'Home it stopped before Bluelink locked it. Add the car again.') : '')
      + input('email', 'Email', fv('email', ''), 'type="email" maxlength="120" placeholder="you@example.com"') + input('pw', 'Password', fv('pw', ''), 'type="password" maxlength="200"')
      + input('pin', 'Bluelink PIN', fv('pin', ''), 'type="password" inputmode="numeric" maxlength="4" placeholder="4 digits"', 'Needed to lock and start the car')
      + '<button class="hi-btn hi-btn--primary hi-btn--block" type="button" data-act="carlink"' + (ui.busy.carlink ? ' disabled' : '') + '>' + (ui.busy.carlink ? 'Connecting…' : 'Connect car') + '</button>';
    var right = '<div class="hi-page__col">' + card('Once it’s connected, Home it can', '', ready(true, 'Check locks, doors, fuel and tires', 'When you open this page, and when you ask', 'is-waiting') + ready(true, 'Lock and start the car', 'From the display, your phone or by voice', 'is-waiting') + ready(true, 'Pick the warm-up from the weather', 'Longer and warmer on cold mornings', 'is-waiting'))
      + notice('lock-key', '', 'Your sign-in stays at home', 'It’s kept on the laptop and sent only to Hyundai. The car needs an active Bluelink plan.') + '</div>';
    return pageFrame('Connect the car', 'Hyundai Bluelink', '', cols('1fr 1fr', '<section class="hi-card pg__form">' + form + '</section>' + right));
  }

  // A line from Split it's "recent" list as a row: what it was and how much, then the day, who paid, your share and where.
  // The line arrives as text (2026-12-09: "Walmart" $7.44, paid by you, your share $0.00 [one-on-one with Mohit]); one that
  // doesn't fit that shape is shown as it came.
  function splitLine(l){
    l = String(l || '');
    var day = function(d){ return d === V.date ? 'Today' : d === H.addDays(V.date, -1) ? 'Yesterday' : H.MONTHS[+d.slice(5, 7) - 1] + ' ' + +d.slice(8); };
    var where = function(w){ w = String(w || '').replace(/^"|"$/g, '').replace(/^one-on-one with /, 'with ').replace(/^one-on-one$/, ''); return w; };
    var up = function(t){ return t.charAt(0).toUpperCase() + t.slice(1); };
    var x = /^(\d{4}-\d\d-\d\d): "(.*)" (\$[\d,]+(?:\.\d\d)?)(?: \([^)]*\))?, paid by (.+?), your share (\$[\d,]+(?:\.\d\d)?)(?: \[(.*?)(?:\]|…|$))?/.exec(l);
    if (x) return moneyRow('receipt', '', dots(H.nice(x[2])), dots([day(x[1]), up(x[4]) + ' paid', 'your share ' + x[5], where(x[6])].filter(Boolean).join(' · ')), x[3]);
    var y = /^(\d{4}-\d\d-\d\d): (.+?) paid (.+?) (\$[\d,]+(?:\.\d\d)?)( \(not confirmed yet\))?(?: \[(.*?)(?:\]|…|$))?/.exec(l);
    if (y) return moneyRow('arrow-clockwise', y[3] === 'you' ? 'cool' : '', dots(up(y[2]) + ' paid ' + y[3]), dots([day(y[1]), y[5] ? 'not confirmed yet' : '', where(y[6])].filter(Boolean).join(' · ')), y[4], y[3] === 'you' ? 'hi-money--in' : '');
    return moneyRow('receipt', '', dots(plainLine(l)), '', '');
  }
  // Money details: budgets with meters, who owes who, and what happened lately in Split it
  function pMoney2(){
    var priv = ui.priv ? ' is-private' : '';
    if (company()) return pageFrame('Money details', '', '', '<section class="hi-card">' + empty('eye-slash', '', 'Hidden while you have company', 'Money comes back tomorrow.') + '</section>');
    var bp = budgetParsed(), br = bp.rows, over = br.filter(function(r){ return r.over; }).length;
    var meters = (bp.total ? budgetMeter(bp.total, true) : '') + br.map(function(r){ return budgetMeter(r); }).join('');
    var bu = MONEY.budget, sp = MONEY.split, sr = splitRows();
    var c1 = card(bu && bu.more ? bu.more.title : 'Budget this month', over ? pill('alert', '', over + ' over') : '', br.length || bp.total ? '<div class="pg__meters">' + meters + '</div>' : '<p class="pg__quiet">' + (bu ? 'Budget it has no budgets set for this month.' : 'Budget it isn’t linked yet.') + '</p>', '', 'mb');
    var c2 = card('Who owes who', cap('From Split it'), (sr.length ? sr.map(function(r){ return moneyRow(r.in ? 'arrow-clockwise' : 'credit-card', r.in ? 'cool' : '', r.name, r.note, r.amt, r.in ? 'hi-money--in' : ''); }).join('') : '<p class="pg__quiet">' + (sp ? 'Everyone is square.' : 'Split it isn’t linked yet.') + '</p>')
      + (sp ? '<div class="hi-card__foot">' + (sp.ok && sp.big ? '<p class="pg__quiet">' + esc(sp.big === 'All square' ? 'All square' : (sp.owe ? 'You owe ' : 'Owed to you ') + '') + (sp.big === 'All square' ? '' : money(sp.big)) + '</p>' : '') + btn('secondary hi-btn--block', 'Settle up in Split it', 'data-app="split"') + '</div>' : ''), '', 'mw');
    var lately = sp && sp.more && sp.more.lines || [];
    var c3 = card('Recent in Split it', '', lately.length ? lately.map(splitLine).join('') : '<p class="pg__quiet">' + (sp ? 'Nothing new lately.' : 'Split it isn’t linked yet.') + '</p>', '', 'ml');
    return pageFrame('Money details', esc(updatedAgo()), btn('quiet', ui.priv ? 'Show amounts' : 'Hide amounts', 'data-private', ui.priv ? 'eye' : 'eye-slash') + btn('secondary', 'Apps', 'data-act="sheet" data-v="apps"', 'squares-four'), '<div class="pg__wrap' + priv + '">' + cols('1fr 1fr 1fr', c1 + c2 + c3) + '</div>');
  }

  // Settings: a menu on the left, one group of settings at a time on the right
  var SETS = [['lights', 'lightbulb', 'Lights'], ['devices', 'television-simple', 'TV, PS5 and away'], ['health', 'wifi-high', 'Device health'], ['home', 'squares-four', 'Home and night'], ['car', 'car-profile', 'Car'], ['voice', 'microphone', 'Voice and look'], ['music', 'speaker-high', 'Music'], ['alarms', 'alarm', 'Alarms and reminders'], ['routines', 'repeat', 'Scenes and routines'], ['cals', 'calendar-blank', 'Calendars'], ['who', 'lock-key', 'Who’s home and PIN'], ['phoneset', 'bell-ringing', 'Notifications and iPhone'], ['assist', 'sparkle', 'Assistant'], ['general', 'sliders-horizontal', 'General']];
  function pSettings(){
    var cur = ui.set || 'lights';
    var pick = '<nav class="hi-card pg__pick" aria-label="Settings">' + SETS.map(function(s){ var on = s[0] === cur; return '<button class="hi-pick' + (on ? ' is-current' : '') + '" type="button" data-act="set" data-v="' + s[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + ico(s[1], on ? 'fill' : '') + esc(s[2]) + '</button>'; }).join('')
      + '<div class="pg__pickfoot"><a class="hi-btn hi-btn--quiet hi-btn--sm" href="api/logout">Sign out</a><p class="hi-caption">Home it ' + esc(VERSION) + '</p></div></nav>';
    var body = cur === 'lights' ? setLights() : cur === 'devices' ? setDevices() : cur === 'health' ? setHealth() : cur === 'home' ? setHome() : cur === 'car' ? setCar() : cur === 'voice' ? setVoice() : cur === 'music' ? setMusic() : cur === 'alarms' ? setAlarms() : cur === 'routines' ? setRoutines() : cur === 'cals' ? setCals() : cur === 'who' ? setWho() : cur === 'assist' ? setAssist() : cur === 'phoneset' ? setPhoneSet() : setGeneral();
    return pageFrame('Settings', ME.name ? 'Signed in as ' + esc(ME.name) : '', '', cols('260px 1fr', pick + body, 'pg__set'));
  }
  function setLights(){
    var b = bulbs(), L = LIGHTS || {}, sch = L.schedules || [], rooms = (L.rooms || []).slice();
    var list = b.map(function(x){ return moneyRow(x.gone ? 'wifi-slash' : 'lightbulb', x.gone ? 'alert' : '', x.name, (x.room || 'No room') + (x.gone ? ' · not answering' : ''), '').replace('</div></div>', '</div>' + iconBtn('pencil-simple', 'Rename ' + x.name, 'data-act="sheet" data-v="bulb" data-k="' + esc(x.mac) + '"', true) + '</div>'); }).join('')
      || '<p class="pg__quiet">' + (LIGHTS === null ? 'Looking for your lights…' : 'No lights found yet. Home it looks for WiZ lights on your Wi-Fi.') + '</p>';
    var c1 = card('Your lights', btn('secondary', 'Find new lights', 'data-find', 'magnifying-glass', true), list, '', 'sl');
    var DAYN = [[1, 'M', 'Monday'], [2, 'T', 'Tuesday'], [3, 'W', 'Wednesday'], [4, 'T', 'Thursday'], [5, 'F', 'Friday'], [6, 'S', 'Saturday'], [0, 'S', 'Sunday']];
    var dayWord = function(d){ return d.length === 7 ? 'Every day' : d.slice().sort().join() === '1,2,3,4,5' ? 'Weekdays' : d.slice().sort().join() === '0,6' ? 'Weekends' : DAYN.filter(function(x){ return d.indexOf(x[0]) >= 0; }).map(function(x){ return x[2].slice(0, 3); }).join(' '); };
    var targetWord = function(t){ return t === 'all' ? 'All lights' : t.indexOf('room:') === 0 ? t.slice(5) : ((b.filter(function(x){ return 'mac:' + x.mac === t; })[0] || {}).name || 'A light'); };
    var have = sch.map(function(s){ return '<div class="hi-setting"><span>' + esc(H.fmtTime(s.at)) + ' · ' + esc(s.act === 'wake' ? 'Wake-up light' : s.act === 'on' ? 'On' : 'Off') + '<span class="hi-setting__note">' + esc((s.act === 'wake' ? 'Over ' + (s.fade || 15) + ' min · ' : '') + targetWord(s.target) + ' · ' + dayWord(s.days) + (s.off ? ' · paused' : '')) + '</span></span><span class="pg__ctl">' + swHtml(!s.off, 'On or paused', 'data-act="stog" data-v="' + esc(s.id) + '"') + iconBtn('trash', 'Remove', 'data-act="sdel" data-v="' + esc(s.id) + '"', true) + '</span></div>'; }).join('');
    var days = fv('sdays', [1, 2, 3, 4, 5]), act = fv('sact', 'wake'), tgt = fv('starget', 'all');
    var form = '<div class="pg__sform"><p class="hi-caption">' + (sch.length ? 'Add another' : 'Set one up') + '</p>' + segHtml('sact', [['wake', 'Wake-up light'], ['on', 'On'], ['off', 'Off']], act, 'What it does')
      + setting(act === 'wake' ? 'Starts at' : 'At', act === 'wake' ? 'Fades up from dim and warm' : '', '<input class="hi-field__input hi-field__input--time pg__time" type="time" data-f="sat" value="' + esc(fv('sat', '06:30')) + '" aria-label="Time">')
      + (act === 'wake' ? setting('Fades up over', '', stepperHtml('sfade', fv('sfade', 15), 'min', 5, 60, 5, 'Fades up over')) : '')
      + '<div class="hi-field"><span class="hi-field__label">Which lights</span>' + chipsHtml('starget', [['all', 'All lights']].concat(rooms.map(function(r){ return ['room:' + r, r]; })), tgt, 'Which lights') + '</div>'
      + '<div class="hi-field"><span class="hi-field__label">On these days</span><div class="hi-alarm__days">' + DAYN.map(function(d){ var on = days.indexOf(d[0]) >= 0; return '<button class="hi-day' + (on ? ' is-on' : '') + '" type="button" aria-pressed="' + on + '" aria-label="' + d[2] + '" data-act="sday" data-v="' + d[0] + '">' + d[1] + '</button>'; }).join('') + '</div></div>'
      + btn('primary hi-btn--block', 'Save', 'data-act="ssave"', 'check') + '</div>';
    var c2 = card('Wake-up light and timers', '', (have ? '<div>' + have + '</div>' : '<p class="pg__quiet">A wake-up light starts dim and warm and slowly gets bright, like a sunrise.</p>') + form, '', 'ss');
    return cols('1fr 1fr', c1 + c2);
  }
  function setDevices(){
    var D = DEV || {}, w = D.away || {};
    var tv = D.tv ? ready(true, D.tv.name || 'Samsung TV', 'Found on Wi-Fi · ' + (D.tv.power === 'on' ? 'on' : 'standby') + (D.tv.allowed === false ? ' · allow Home it on the TV' : '')) : ready(true, 'TV', 'Not found yet. It shows up when it’s on or resting', 'is-waiting');
    var ps = D.ps5 ? ready(true, D.ps5.name || 'PlayStation 5', D.ps5.state === 'on' ? 'On' : D.ps5.state === 'rest' ? 'Resting' : 'Off or unplugged') : ready(true, 'PlayStation 5', 'Not found yet. It shows up when it’s on or resting', 'is-waiting');
    var psin = D.tv ? '<div class="hi-field"><span class="hi-field__label">PS5 is plugged into</span><div class="hi-chips">' + [1, 2, 3, 4].map(function(n){ var on = D.tv.ps5Input === 'KEY_HDMI' + n; return '<button class="hi-chip" type="button" aria-pressed="' + on + '" data-act="psin" data-v="' + n + '">HDMI ' + n + '</button>'; }).join('') + '</div><p class="pg__quiet">Waking the PS5 switches the TV here.</p></div>' : '';
    var c1 = card('TV and PS5', '', tv + ps + psin + '<div class="hi-card__foot">' + btn('quiet hi-btn--block', 'Search again', 'data-act="dfind"', 'arrows-clockwise') + '</div>');
    var phone = w.hasPhone ? ready(true, w.phone || 'Your phone', (w.state === 'away' ? 'Away' : 'Home now') + ' · Home it only sees whether it’s on the home Wi-Fi') : ready(true, 'No phone picked yet', 'Away needs to know which phone is yours', 'is-waiting');
    var c2 = card('Away', '', '<div class="hi-field"><span class="hi-field__label">Which phone is yours</span>' + phone + '</div>'
      + (MODE === 'phone' ? btn('secondary hi-btn--block', w.hasPhone ? 'Use this phone instead' : 'Use this phone', 'data-act="thisphone"', 'device-mobile') : '')
      + '<form class="pg__inline" data-act-form="mac">' + input('mac', 'Phone’s Wi-Fi address', fv('mac', ''), 'maxlength="17" placeholder="3a:1f:9c:22:7b:e0"', 'iPhone: Settings, Wi-Fi, ⓘ, Wi-Fi Address. Android: About phone, Wi-Fi MAC address.') + '<button class="hi-btn hi-btn--secondary">Save</button></form>'
      + setting('Go away automatically', w.hasPhone ? 'When your phone has been gone this long' : 'Add your phone first', swHtml(w.auto, 'Automatic away', 'data-awayauto'))
      + (w.auto ? setting('Away after', '', stepperHtml('after', w.after || 20, 'min', 5, 120, 5, 'Away after', 'awayafter')) : '')
      + setting('Welcome home light', 'Lights come on when you’re back after dark', swHtml(w.welcome, 'Welcome home light', 'data-act="welcome"')), '', 'sa');
    return cols('1fr 1fr 1fr', c1 + c2 + awayDaysCard());
  }
  // Device health: every light, the TV and the PS5, whether it answers right now, when it last did, and where it is on the Wi-Fi
  function setHealth(){
    var D = DEV || {}, rows = [], quiet = 0;
    var when = function(t){ if (!t) return 'Hasn’t answered since Home it started'; var d = new Date(t), same = d.toDateString() === new Date(now()).toDateString(); return 'Last answered ' + (same ? '' : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) + ', ') + H.fmtTime(H.hhmm(d.getHours() * 60 + d.getMinutes())); };
    var row = function(icon, name, ok, okWord, t, ip, restOk){
      if (!ok && !restOk) quiet++;
      rows.push(moneyRow(ok ? icon : restOk ? icon : 'wifi-slash', ok || restOk ? '' : 'alert', name, (ok ? okWord : restOk ? okWord + ' · ' + when(t) : 'Not answering · ' + when(t)) + (ip ? ' · ' + (ok ? 'at ' : 'was at ') + ip : ''), ''));
    };
    bulbs().forEach(function(x){ row('lightbulb', x.name + (x.room ? ' · ' + x.room : ''), !x.gone, 'Answering now', x.seen, x.ip); });
    // a TV or PlayStation that is switched off doesn't answer, and that is normal, so it isn't counted as a problem
    if (D.tv) row('television-simple', D.tv.name || 'Samsung TV', D.tv.power === 'on' || D.tv.power === 'standby', D.tv.power === 'on' ? 'On' : D.tv.power === 'standby' ? 'Standby, answering' : 'Off or not answering', D.tv.seen, D.tv.ip, true);
    if (D.ps5) row('game-controller', D.ps5.name || 'PlayStation 5', D.ps5.state === 'on' || D.ps5.state === 'rest', D.ps5.state === 'on' ? 'On' : D.ps5.state === 'rest' ? 'Resting, answering' : 'Off or not answering', D.ps5.seen, D.ps5.ip, true);
    var head = !rows.length ? '' : notice(quiet ? 'wifi-slash' : 'check', quiet ? 'alert' : 'cool', quiet ? (quiet > 1 ? quiet + ' lights aren’t answering' : '1 light isn’t answering') : 'Everything that should answer does', quiet ? 'Check the switch on the wall, then Find again. Home it also looks again by itself.' : 'Checked just now.');
    var c1 = card('Lights, TV and PlayStation', btn('secondary', 'Find again', 'data-act="hfind"', 'arrows-clockwise', true), head + (rows.join('') || '<p class="pg__quiet">' + (LIGHTS === null ? 'Looking for your devices…' : 'Nothing found yet. Find again looks for WiZ lights, a Samsung TV and a PlayStation on your Wi-Fi.') + '</p>'), '', 'sh');
    var c2 = card('If addresses keep changing', '', '<p class="pg__quiet">Your router hands each device an address and can change it. Home it finds a device again when that happens, but it takes a moment and a light can look offline meanwhile.</p><p class="pg__quiet">To stop it for good, open the router’s page and reserve an address for each device listed here (often called “DHCP reservation” or “static lease”), and for this laptop.</p>');
    return cols('1fr 1fr', c1 + '<div class="set__col">' + batteryCard() + c2 + '</div>');
  }
  var TODAY_CARDS = [['points', 'sparkle', 'Points', 'One line with this week’s points from your apps'], ['weekahead', 'briefcase', 'Your week', 'Sunday evening: shifts, pay, bills and weather'], ['today', 'calendar-blank', 'Agenda', 'Today’s shifts and plans'], ['todo', 'check-circle', 'To-do', 'Your to-dos for today'], ['forecast', 'sun', 'Weather and daylight', ''], ['coming', 'clock', 'Coming up', 'The next few days'], ['room', 'lightbulb', 'Still on', 'Lights and devices left on'], ['split', 'wallet', 'Money', 'On the phone’s Today']];
  function shown(k){ return (S.settings.hide || []).indexOf(k) < 0; }
  function setHome(){
    var c1 = card('Cards on Today', '', TODAY_CARDS.map(function(c){ return '<div class="hi-setting"><span class="pg__sico">' + ico(c[1]) + '</span><span>' + esc(c[2]) + (c[3] ? '<span class="hi-setting__note">' + esc(c[3]) + '</span>' : '') + '</span>' + swHtml(shown(c[0]), 'Show ' + c[2], 'data-act="card" data-v="' + c[0] + '"') + '</div>'; }).join(''), '', 'sc');
    var idle = S.settings.idle || 0;
    var c2 = card('Night and this screen', '', setting('Goes dark at', 'Switches to the sleep clock', '<input class="hi-field__input hi-field__input--time pg__time" type="time" data-setting="nightFrom" value="' + esc(S.settings.nightFrom) + '" aria-label="Goes dark at">')
      + setting('Wakes at', 'Back to Today', '<input class="hi-field__input hi-field__input--time pg__time" type="time" data-setting="nightTo" value="' + esc(S.settings.nightTo) + '" aria-label="Wakes at">')
      + setting('Big clock when idle', idle ? 'After ' + idle + ' minutes without a touch' : 'Off', swHtml(idle > 0, 'Big clock when idle', 'data-act="idle"'))
      + (idle ? setting('Show it after', '', stepperHtml('idle', idle, 'min', 1, 60, idle < 5 ? 1 : 5, 'Show the big clock after', 'idlestep')) : '')
      + (DEMO || (ME && ME.laptop) ? setting('Dim the screen', 'Lower brightness on the idle clock and at night, darker still when the lights are off. A tap brings it back', swHtml(S.settings.dimScreen !== 'off', 'Dim the screen', 'data-dimscreen')) : '')
      + setting('This is the bedroom laptop', 'Stays signed in and goes dark at night', swHtml(ME.kiosk, 'This is the bedroom laptop', 'data-act="kiosk"'))
      + (MODE === 'display' ? setting('Keyboard on the screen', 'Keys to tap when you touch a typing box', swHtml(ui.osk, 'Keyboard on the screen', 'data-act="osk"')) : '')
      + setting('A calmer Today', 'The big Start car button only close to leave time', swHtml(S.settings.calm !== 'off', 'A calmer Today', 'data-act="tog" data-k="calm"'))
      + setting('Home it points', 'Off hides Home it’s own points everywhere', swHtml(S.settings.points !== 'off', 'Home it points', 'data-act="tog" data-k="points"')), '', 'sn');
    return cols('1fr 1fr 1fr', c1 + c2 + photosCard());
  }
  function setCar(){
    if (!CAR || !CAR.linked) return '<section class="hi-card">' + empty('car-profile', '', 'No car yet', 'Connect a Hyundai with Bluelink to start, lock and check it from here.', btn('primary', 'Connect the car', 'data-page="carlink"', 'car-profile')) + '</section>';
    var p = CAR.prefs || {}, c = CAR.car || {};
    var c1 = card('What your car has', '', setting('Heated seats', '', swHtml(p.seats, 'The car has heated seats', 'data-act="cpref" data-k="seats"')) + setting('Heated wheel', '', swHtml(p.wheel, 'The car has a heated wheel', 'data-act="cpref" data-k="wheel"')) + setting('Cooled seats', '', swHtml(p.vented, 'The car has cooled seats', 'data-act="cpref" data-k="vented"'))
      + '<div class="hi-field"><span class="hi-field__label">Warmth</span>' + segHtml('cwarm', [['-2', 'Cooler'], ['0', 'Normal'], ['2', 'Warmer']], String(p.warmer || 0), 'Warmth') + '</div>'
      + '<div class="hi-field"><span class="hi-field__label">Run time</span>' + segHtml('cextra', [['-1', 'Shorter'], ['0', 'Normal'], ['1', 'Longer']], String(p.extra || 0), 'Run time') + '<span class="hi-field__hint">' + (CAR.plan ? 'Right now: ' + CAR.plan.minutes + ' min to ' + CAR.plan.temp + '°. ' : '') + 'The weather picks, these nudge it by 2° or a minute.</span></div>');
    var ps = CAR.passenger;
    var c3 = card('Passenger seat', '', '<p class="pg__quiet">' + esc(ps ? 'When ' + ps.name + '’s phone is on the home Wi-Fi, their seat warms with yours. Otherwise only your seat does. The back seats stay off.' : 'Only your seat warms. Add someone’s phone and their seat warms too, but only when that phone is on the home Wi-Fi. The back seats stay off.') + '</p>'
      + '<form class="set__form" data-act-form="cpass">' + input('cpname', 'Name', fv('cpname', ps ? ps.name : ''), 'maxlength="30"') + input('cpmac', 'Phone’s Wi-Fi address', fv('cpmac', ps ? ps.mac : ''), 'maxlength="17" placeholder="3a:1f:9c:22:7b:e0"')
      + (ps ? '<div class="set__pair">' + btn('quiet', 'Remove', 'data-act="cpassoff" aria-label="Remove ' + esc(ps.name) + '"', 'trash') + '<button class="hi-btn hi-btn--secondary">Save</button></div>' : '<button class="hi-btn hi-btn--secondary">Save</button>') + '</form>');
    var c2 = card('Account', '', ready(true, [c.year, c.name, c.model && String(c.name || '').toLowerCase().indexOf(String(c.model).toLowerCase()) < 0 ? c.model : ''].filter(Boolean).join(' '), 'Signed in to Bluelink as ' + (CAR.email || 'you') + '. The sign-in stays on this laptop.')
      + '<div class="hi-card__foot">' + btn(armed('cforget') ? 'danger hi-btn--block' : 'quiet hi-btn--block', armed('cforget') ? 'Tap again to remove the car' : 'Remove the car', 'data-act="cforget"', 'trash') + '</div>');
    return cols('1fr 1fr', c1 + '<div class="set__col">' + c3 + c2 + '</div>');
  }
  function setVoice(){
    var look = S.settings.look, wake = S.settings.wake || 'jarvis';
    var c1 = card('Voice', '', (DEMO || ME.laptop ? '' : '<p class="pg__quiet">Voice works only on the Home it laptop. These settings are for it.</p>') + setting('Voice commands', 'Listens for the wake word, then does what you say', swHtml(S.settings.voice !== 'off', 'Voice commands', 'data-act="voice"'))
      + '<div class="hi-field"><span class="hi-field__label">Wake word</span>' + segHtml('wake', [['jarvis', 'Jarvis'], ['jar', 'Jar'], ['oye', 'Oye'], ['computer', 'Computer']], wake, 'Wake word') + '</div>'
      + setting('Speak replies', 'Answers out loud after a command', swHtml(S.settings.talk !== 'off', 'Speak replies', 'data-talk'))
      + setting('Mute the TV', 'The moment it hears the wake word, then the sound comes back', swHtml(S.settings.tvDuck !== 'off', 'Mute the TV', 'data-tvduck'))
      + setting('Only my voice', S.settings.onlyMe === 'on' ? '' + wakeWord() + ' answers only the voice it learned. Say “' + wakeWord() + ', listen to everyone” to undo' : 'Say “' + wakeWord() + ', only listen to me” to set it up', swHtml(S.settings.onlyMe === 'on', 'Only my voice', 'data-onlyme')));
    var c2 = card('Look', '', '<div class="hi-field"><span class="hi-field__label">Colours</span><div class="hi-seg hi-seg--block" role="group" aria-label="Colours">' + [['auto', 'Auto'], ['dark', 'Night'], ['light', 'Day']].map(function(o){ return '<button class="hi-seg__item" type="button" data-look="' + o[0] + '" aria-pressed="' + (look === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div><span class="hi-field__hint">Auto is Day from sunrise and Night from sunset</span></div>'
      + setting('Hide amounts', 'Money shows as dots until you turn it off', swHtml(ui.priv, 'Hide amounts', 'data-private'))
      + setting('Company', 'Hides money and pay until tomorrow', swHtml(company(), 'Company', 'data-company')));
    return cols('1fr 1fr', '<div class="set__col">' + c1 + trainCard() + '</div><div class="set__col">' + wordsCard() + c2 + '</div>');
  }
  // Voice training: read twelve sentences, Jar learns from how it heard you (nothing is recorded)
  function trainCard(){
    var t = (S.voice || {}).trained, wk = wakeWord();
    var last = t ? 'Last time: ' + t.right + ' of ' + t.said + ' heard just right, ' + t.learned + ' new word' + (t.learned === 1 ? '' : 's') + ' learned, ' + whenText(t.at).toLowerCase() : '';
    return card('Learn my voice', '', '<p class="pg__quiet">Read twelve short sentences out loud, the way you normally talk. ' + wakeWord() + ' compares what it heard with what each sentence says and learns the words it gets wrong, so your accent stops tripping it up. Nothing is recorded; it keeps only the words. You can also say “' + esc(wk) + ', learn my voice”.</p>'
      + (last ? '<p class="pg__quiet">' + esc(last) + '</p>' : '')
      + '<div class="hi-card__foot">' + btn('primary hi-btn--block', t ? 'Train again' : 'Start voice training', 'data-act="vtrain"', 'microphone') + '</div>');
  }
  // My words: what Jar learned, by kind (Call, Where, Action, Other), and the words it heard and didn't know
  var ROLE_LABEL = { call: 'Call', where: 'Where', action: 'Action', other: 'Other' };
  function wordsCard(){
    var v = S.voice || { words: [], unknown: [] }, wk = wakeWord(), rows = '';
    (v.unknown || []).slice(0, 8).forEach(function(u){
      var k = 'wm_' + u.w, g = window.MYWORDS && window.CMD && CMD.candidates ? MYWORDS.soundsLike(u.w, CMD.candidates({ rooms: (LIGHTS && LIGHTS.rooms) || [], lights: ((LIGHTS && LIGHTS.bulbs) || []).map(function(b){ return { name: b.name }; }) })) : '';
      rows += '<div class="hi-setting"><span>“' + esc(u.w) + '”<span class="hi-setting__note">' + esc((u.said ? 'In “' + u.said + '”' : '') + (u.n > 1 ? ' · heard ' + u.n + ' times' : '')) + '</span></span>'
        + '<span class="pg__headr">' + (g ? btn('secondary', '“' + g + '”', 'data-act="wyes" data-v="' + esc(u.w) + '" data-g="' + esc(g) + '" aria-label="It means ' + esc(g) + '"', 'check', true) : '') + btn('quiet', 'Ignore', 'data-act="wskip" data-v="' + esc(u.w) + '"', '', true) + '</span></div>'
        + '<form class="pg__inline" data-act-form="wteach" data-w="' + esc(u.w) + '">' + input(k, g ? 'Or it means' : 'It means', fv(k, ''), 'maxlength="40" placeholder="lights, off, bedroom…"') + '<button class="hi-btn hi-btn--secondary">Teach</button></form>';
    });
    var unk = rows ? '<p class="hi-caption">Words ' + wakeWord() + ' didn’t know</p>' + rows : '';
    var known = ['call', 'where', 'action', 'other'].map(function(r){
      var l = (v.words || []).filter(function(x){ return x.role === r; });
      if (!l.length) return '';
      return '<p class="hi-caption">' + ROLE_LABEL[r] + '</p>' + l.map(function(x){
        return '<div class="hi-setting"><span>“' + esc(x.heard) + '”<span class="hi-setting__note">' + esc(r === 'call' ? 'wakes ' + wk : 'means ' + x.means) + (x.from === 'training' ? ' · from training' : x.from === 'jar' ? ' · you told ' + wakeWord() + '' : '') + '</span></span>'
          + iconBtn('trash', 'Forget ' + x.heard, 'data-act="wforget" data-v="' + esc(x.id) + '"', true) + '</div>';
      }).join('');
    }).join('');
    var role = fv('wrole', 'auto');
    var add = '<form class="set__form" data-act-form="wadd"><p class="hi-caption">Teach a word</p>' + input('wheard', 'When ' + wakeWord() + ' hears', fv('wheard', ''), 'maxlength="30" placeholder="lite"')
      + (role === 'call' ? '' : input('wmeans', 'It means', fv('wmeans', ''), 'maxlength="40" placeholder="lights"'))
      + '<div class="hi-field"><span class="hi-field__label">Kind of word</span>' + segHtml('wrole', [['auto', 'Guess'], ['call', 'Call'], ['where', 'Where'], ['action', 'Action'], ['other', 'Other']], role, 'Kind of word') + '<span class="hi-field__hint">Call wakes ' + esc(wk) + '. Where is a light, room or device. Action is on, off, dim and the like.</span></div>'
      + '<button class="hi-btn hi-btn--secondary">Teach</button></form>';
    return card('My words', cap((v.words || []).length + ' learned'), '<p class="pg__quiet">When ' + esc(wk) + ' hears a word it doesn’t know, it asks you what it means and puts it here and in your Inbox. Or say “' + esc(wk) + ', lite means lights”.</p>' + unk + (known || '<p class="pg__quiet">No words learned yet.</p>') + add, '', 'sw');
  }
  function teachWord(heard, means, role){
    heard = String(heard || '').trim(); means = String(means || '').trim();
    if (!heard){ toast('Type the word ' + wakeWord() + ' hears.'); return Promise.resolve(); }
    if (role === 'auto' || !role) role = window.MYWORDS ? MYWORDS.roleOf(means, { rooms: (LIGHTS && LIGHTS.rooms) || [], lights: [] }) : 'other';
    return op('words.teach', { heard: heard, means: means, role: role, from: 'you' });
  }
  // ---------- music (Spotify) ----------
  function musicNow(){ return MUSIC && MUSIC.linked && MUSIC.now && MUSIC.now.title ? MUSIC.now : null; }
  function musicCard(){
    var n = musicNow(); if (!n) return '';
    return '<div class="hi-card room__card mu"><div class="room__cardhead"><p class="hi-caption">' + (n.playing ? 'Playing' : 'Paused') + ' on ' + esc(n.device.name) + '</p></div>'
      + '<p class="mu__title">' + esc(n.title) + '</p><p class="mu__by">' + esc(n.by) + '</p>'
      + '<div class="mu__keys">' + btn('quiet', 'Back', 'data-act="mu" data-v="prev"', '', true) + btn(n.playing ? 'secondary' : 'primary', n.playing ? 'Pause' : 'Play', 'data-act="mu" data-v="' + (n.playing ? 'pause' : 'resume') + '"', n.playing ? 'pause' : 'play', true) + btn('quiet', 'Next', 'data-act="mu" data-v="next"', '', true) + '</div></div>';
  }
  var KIND_WORD = { tv: 'TV', computer: 'Laptop', phone: 'Phone', speaker: 'Speaker' };
  function setMusic(){
    var M = MUSIC;
    if (!M) return card('Music', '', '<p class="pg__quiet">Checking Spotify…</p>');
    if (!M.linked){
      var steps = '<ol class="mu__steps"><li>On any computer, open <b>developer.spotify.com/dashboard</b>, sign in with your Spotify (it needs Premium) and tap <b>Create app</b>. Call it Home it.</li>'
        + '<li>Under Redirect URIs, add this address exactly:<code class="mu__code">' + esc(M.redirect) + '</code></li>'
        + '<li>Tick <b>Web API</b>, save, and copy the app’s <b>Client ID</b> into the box below.</li></ol>'
        + (location.hostname !== '127.0.0.1' && location.protocol !== 'https:' ? '<p class="pg__quiet">Do this on the Home it laptop’s own screen: Spotify only lets this sign-in come back to the laptop itself or an https address.</p>' : '');
      var form = '<form class="set__form" data-act-form="muid">' + input('muid', 'Client ID', fv('muid', ''), 'maxlength="40" autocomplete="off" placeholder="32 letters and numbers"') + '<button class="hi-btn hi-btn--secondary">Save</button></form>';
      var go = M.hasClient ? '<div class="hi-card__foot"><a class="hi-btn hi-btn--primary hi-btn--block" href="api/music/spotify/start">' + ico('speaker-high', 'fill') + 'Connect Spotify</a></div>' : '';
      return cols('1fr 1fr', card('Set up Spotify', '', '<p class="pg__quiet">Then say “' + esc(wakeWord()) + ', play Taylor Swift”, “play my chill playlist on the TV”, “next song” or “pause”.</p>' + steps)
        + card('Your Spotify app', '', (M.hasClient ? ready(true, 'Client ID saved', M.clientId + ' · now tap Connect Spotify') : '') + form + go));
    }
    var devs = M.devices || [], cur = M.device || '';
    var where = '<div class="hi-field"><span class="hi-field__label">Play on</span>' + segHtml('mudev', [['', 'Auto'], ['tv', 'TV'], ['computer', 'Laptop'], ['phone', 'Phone']], cur, 'Play on')
      + '<span class="hi-field__hint">Where music starts when nothing is playing. Auto uses whatever Spotify you used last. Say “on the TV” to pick for one song. If Spotify isn’t open on the TV, Home it opens it.</span></div>';
    var list = devs.length ? devs.map(function(d){ return moneyRow(d.kind === 'tv' ? 'television-simple' : 'speaker-high', d.active ? 'glow' : '', d.name, (KIND_WORD[d.kind] || 'Speaker') + (d.active ? ' · playing here' : ''), '').replace('</div></div>', '</div>' + (d.active ? '' : btn('quiet', 'Play here', 'data-act="mudev" data-v="' + esc(d.id) + '"', '', true)) + '</div>'); }).join('')
      : '<p class="pg__quiet">' + esc(M.error || 'No Spotify open right now. Open Spotify on the TV, your phone or a computer and it shows here.') + '</p>';
    var n = musicNow();
    var c1 = card('Spotify', '', ready(true, 'Connected', 'Signed in as ' + (M.who || 'you') + '. Home it can play, pause, skip and change the volume.') + where
      + '<div class="hi-card__foot">' + btn(armed('muoff') ? 'danger hi-btn--block' : 'quiet hi-btn--block', armed('muoff') ? 'Tap again to disconnect' : 'Disconnect Spotify', 'data-act="muoff"', 'trash') + '</div>');
    var c2 = card('Spotify open on', '', list + (n ? '<p class="hi-caption mu__now">Now: ' + esc(n.title + (n.by ? ' · ' + n.by : '')) + '</p>' : ''));
    return cols('1fr 1fr', c1 + c2);
  }

  // ---------- alarms and reminders (kept by the laptop, they ring with the screen dark) ----------
  function ringWhen(ms){ var d = new Date(ms), t = H.fmtTime(H.hhmm(d.getHours() * 60 + d.getMinutes())), td = H.ymd(new Date()), day = H.ymd(d);
    return t + (day === td ? ' today' : day === H.addDays(td, 1) ? ' tomorrow' : ' ' + d.toLocaleDateString('en-CA', { weekday: 'long' })); }
  function setAlarms(){
    var s = S.settings, A = (ALARMS || []).filter(function(a){ return a.kind !== 'timer'; }).sort(function(a, b){ return a.at - b.at; }), W = WORK || {};
    var row = function(a){
      var work = a.auto === 'work', rep = a.days && a.days.length ? dayWord(a.days) : '';
      var title = a.kind === 'alarm' ? (work ? 'Work alarm, ' : 'Alarm, ') + ringWhen(a.at) : a.t;
      var note = a.kind === 'alarm' ? (work ? 'Follows your shift' + (a.light ? ' · wake-up light 15 min before' : '') : (rep ? rep + ' · ' : '') + (a.music ? 'With music' : 'Rings on this screen, or the laptop says it')) : 'Reminder, ' + ringWhen(a.at) + (rep ? ' · ' + rep.toLowerCase() : '');
      return moneyRow(a.kind === 'alarm' ? 'alarm' : 'bell-ringing', work ? 'glow' : '', title, note, '')
        .replace('</div></div>', '</div>' + iconBtn('trash', work ? 'Not that morning' : 'Remove', 'data-act="aldel" data-v="' + esc(a.id) + '"', true) + '</div>');
    };
    var list = A.length ? A.map(row).join('') : '<p class="pg__quiet">No alarms or reminders. Say “' + esc(wakeWord()) + ', wake me up at 6:30” or “remind me every day at 9 PM to take my vitamins”.</p>';
    if (W.on && W.skipped && W.next) list = notice('alarm', 'alert', 'No work alarm for your ' + H.fmtTime(W.next.start) + ' shift', 'You removed it for that morning.', btn('secondary', 'Bring it back', 'data-act="alwork"', '', true)) + list;
    var kind = fv('alkind', 'alarm'), days = fv('aldays', []);
    var form = '<form class="set__form" data-act-form="aladd">' + segHtml('alkind', [['alarm', 'Alarm'], ['remind', 'Reminder']], kind, 'Alarm or reminder')
      + '<label class="hi-field"><span class="hi-field__label">At</span><input class="hi-field__input hi-field__input--time pg__time" type="time" data-f="alat" value="' + esc(fv('alat', '07:00')) + '"></label>'
      + (kind === 'remind' ? input('alt', 'What for', fv('alt', ''), 'maxlength="120" placeholder="Take my vitamins"') : '')
      + '<div class="hi-field"><span class="hi-field__label">Repeat on</span>' + dayChips('aldays', days) + '<span class="hi-field__hint">' + esc(days.length ? dayWord(days) : 'No days picked: it rings once, the next time it comes round') + '</span></div>'
      + (kind === 'alarm' && MUSIC && MUSIC.linked ? setting('With music', 'Plays Spotify too', swHtml(fv('almu', false), 'With music', 'data-act="f" data-k="almu" data-v="' + !fv('almu', false) + '"')) : '')
      + '<button class="hi-btn hi-btn--secondary">' + ico(kind === 'remind' ? 'bell-ringing' : 'alarm') + (kind === 'remind' ? 'Set reminder' : 'Set alarm') + '</button></form>';
    var on = function(k, def){ var v = def ? s[k] !== 'off' : s[k] === 'on'; return [v, 'data-act="onoff" data-k="' + k + '" data-on="' + (v ? 1 : 0) + '"']; };
    var ww = on('wakeWork'), wl = on('wakeLight', true), sl = on('sayLeave'), sm = on('sayMorning'), al = on('alerts', true);
    var nextLine = W.alarm ? 'Next: ' + ringWhen(W.alarm.at) + (W.next ? ', for your ' + H.fmtTime(W.next.start) + ' shift' : '') : W.skipped ? 'Removed for the next shift.' : W.next ? 'The next shift is too close to set one now.' : 'No shift in the next 20 hours. It sets itself the evening before.';
    var work = card('Wake me for work', '', setting('Wake me for work', 'One alarm for each shift, and it moves when the shift does', swHtml(ww[0], 'Wake me for work', ww[1]))
      + (ww[0] ? '<p class="pg__quiet">' + esc(nextLine) + '</p>'
        + setting('Getting ready', 'Plus ' + (s.travel || 0) + ' min travel', stepperHtml('ready', s.ready, 'min', 0, 180, 5, 'Getting ready takes', 'numset'))
        + setting('Wake-up light', 'Fades up 15 min before, when it’s dark and you’re home', swHtml(wl[0], 'Wake-up light', wl[1]))
        + setting('Extra for snow', s.snowExtra ? 'Leave earlier on icy mornings' : 'Off', stepperHtml('snowExtra', s.snowExtra || 0, 'min', 0, 60, 5, 'Extra minutes when it snows', 'numset')) : ''));
    var heads = card('Heads-ups', '', (DEMO || ME.laptop ? '' : '<p class="pg__quiet">The laptop says these out loud in the bedroom.</p>')
      + setting('“Leave in ten minutes”', 'Said before a shift, when you’re home', swHtml(sl[0], 'Say leave in ten minutes', sl[1]))
      + setting('Morning summary', 'Your day, out loud, when you stop the morning alarm', swHtml(sm[0], 'Morning summary', sm[1]))
      + setting('Weather warnings', 'Shown on Today and sent to your Inbox once', swHtml(al[0], 'Weather warnings', al[1])));
    return cols('1fr 1fr', '<div class="set__col">' + card('Coming up', '', list) + card('Add one', '', form + '<p class="pg__quiet">Alarms keep ringing until you say “stop” or “snooze”, for up to 10 minutes.</p>') + '</div><div class="set__col">' + work + heads + '</div>');
  }
  var DAYN = [[1, 'M', 'Monday'], [2, 'T', 'Tuesday'], [3, 'W', 'Wednesday'], [4, 'T', 'Thursday'], [5, 'F', 'Friday'], [6, 'S', 'Saturday'], [0, 'S', 'Sunday']];
  function dayWord(d){ d = (d || []).slice().sort(); return d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : d.join() === '0,6' ? 'Weekends' : DAYN.filter(function(x){ return d.indexOf(x[0]) >= 0; }).map(function(x){ return x[2].slice(0, 3); }).join(' '); }
  function dayChips(key, days){ return '<div class="hi-alarm__days">' + DAYN.map(function(d){ var on = days.indexOf(d[0]) >= 0; return '<button class="hi-day' + (on ? ' is-on' : '') + '" type="button" aria-pressed="' + on + '" aria-label="' + d[2] + '" data-act="days" data-k="' + key + '" data-v="' + d[0] + '">' + d[1] + '</button>'; }).join('') + '</div>'; }
  // The next alarm that will ring within 20 hours (the sleep clock shows it)
  function nextAlarm(){ var t = Date.now(), a = (ALARMS || []).filter(function(x){ return x.kind === 'alarm' && x.at > t && x.at - t < 20 * 3600e3; }).sort(function(x, y){ return x.at - y.at; }); return a[0] || null; }
  // An alarm, reminder or timer ringing: a sheet with Stop and Snooze, and a beep every few seconds
  var ringBeep = null;
  function ringOn(d){
    if (!(DEMO || ME.laptop)) return;   // it rings on the laptop only
    if (d.stop){ ui.ring = null; clearInterval(ringBeep); ringBeep = null; if (ui.sheet === 'ring') ui.sheet = null; loadAlarms(); return render(); }
    ui.ring = d; ui.sheet = 'ring'; ui.peek = Date.now() + 10 * 60e3; ui.idleAt = Date.now(); render();
    if (window.Voice && d.first) Voice.say('', d.say);
    if (!ringBeep) ringBeep = setInterval(beep, 2500); beep();
  }
  function ringSheet(){
    var d = ui.ring || {};
    return '<div class="hi-scrim"></div><div class="hi-sheet mu__ring" role="alertdialog" aria-modal="true" aria-label="' + esc(d.say || 'Ringing') + '"><span class="hi-disc hi-disc--alert">' + ico(d.kind === 'alarm' ? 'alarm' : 'bell-ringing') + '</span>'
      + '<p class="mu__ringtitle">' + esc(d.say || '') + '</p><div class="hi-timer__keys">' + btn('danger', d.kind === 'remind' ? 'Done' : 'Stop', 'data-act="alstop"', d.kind === 'remind' ? 'check' : 'bell-ringing') + (d.kind === 'alarm' ? btn('secondary', 'Snooze 9 min', 'data-act="alsnooze"') : '') + '</div></div>';
  }

  // ---------- sleep sounds: rain, a fan or soft noise, made by the laptop and played through its speakers ----------
  function soundName(k){ var x = ((SOUND && SOUND.kinds) || []).filter(function(y){ return y.id === k; })[0]; return x ? x.name : 'Rain'; }
  function minsLabel(m){ return m >= 480 ? 'all night' : m >= 60 ? (m / 60) + (m === 60 ? ' hour' : ' hours') : m + ' min'; }
  function soundRow(){
    if (!SOUND) return '';
    var p = SOUND.playing, kind = p ? p.kind : (store.get('sound') || 'rain'), mins = +store.get('soundmin') || 30;
    return '<div class="hi-sound' + (p ? ' is-playing' : '') + '"><button class="hi-sound__play" type="button" data-act="sndtoggle" aria-label="' + (p ? 'Stop the sleep sound' : 'Play ' + esc(soundName(kind).toLowerCase())) + '">' + ico('play', 'fill') + ico('pause', 'fill') + '</button>'
      + '<button class="hi-sound__text snd__open" type="button" data-act="sheet" data-v="sound"><span class="hi-sound__name">' + esc(p ? p.name : 'Sleep sound') + '</span><span class="hi-sound__note">' + esc(p ? 'Until ' + at12(p.until) : soundName(kind) + ', ' + minsLabel(mins)) + '</span></button></div>';
  }

  // ---------- the night check: what Goodnight leaves you with ----------
  var FIX_WORD = { lock: 'Lock', lights: 'Turn off', tv: 'Turn off', alarm: 'Set it', earlier: 'Yes' };
  function checkRows(){
    var l = CAR && CAR.lock, locking = l && l.on && l.state === 'sending';
    return (CHECK.rows || []).map(function(r){
      if (r.k === 'car' && r.fix === 'lock' && locking) return ready(true, 'Locking the car…', 'This takes up to a minute', 'is-waiting');
      var more = r.fix === 'earlier' ? ' data-d="' + esc(r.date) + '" data-k="' + (+r.min || 0) + '"' : '';
      var keys = r.fix ? '<span class="pg__ctl">' + (r.fix === 'earlier' ? btn('quiet', 'No', 'data-act="fix" data-v="earlier" data-yes="0"' + more, '', true) : '')
        + btn(r.fix === 'earlier' ? 'primary' : 'secondary', FIX_WORD[r.fix] || 'Fix', 'data-act="fix" data-v="' + esc(r.fix) + '" data-yes="1"' + more + (ui.busy['fix' + r.fix] ? ' disabled' : ''), '', true) + '</span>' : '';
      return ready(r.ok === true, r.t, r.sub || '', r.ok === null ? 'is-waiting' : '', keys);
    }).join('');
  }
  function checkSheet(){
    if (!CHECK) return '';
    var bad = (CHECK.rows || []).filter(function(r){ return r.ok === false; }).length;
    return sheetWrap('nc', 'Night check', bad ? (bad === 1 ? 'One thing to look at before you sleep' : bad + ' things to look at before you sleep') : 'All set. Sleep well.',
      '<div class="nc__rows">' + checkRows() + '</div>', btn('primary', ui.checkSleep ? 'Goodnight' : 'Done', 'data-act="ncdone"', ui.checkSleep ? 'moon-stars' : 'check'), 'nc');
  }
  // After Goodnight (a tap or the voice): the check comes up, and the clock follows when it's closed or left alone
  function showCheck(c, sleepAfter){
    clearTimeout(showCheck.t);
    if (!c || !c.rows || level() === 'locked'){ if (sleepAfter) sleepNow(); return; }
    CHECK = c; ui.sheet = 'check'; ui.checkSleep = !!sleepAfter && MODE === 'display'; ui.idleAt = Date.now();
    if (ui.checkSleep) sleepNow(); else render();
    // nothing to fix: the sheet closes by itself
    if (!c.rows.some(function(r){ return r.ok === false; })) showCheck.t = setTimeout(function(){ if (ui.sheet === 'check'){ ui.sheet = null; render(); } }, 8000);
  }
  function recheck(){ return api('api/nightcheck').then(function(c){ CHECK = c; render(); }, function(){}); }

  // ---------- the at-home rule on the bedroom screen: the PIN pad, and the clock while nobody is home ----------
  function pinSheet(){
    var n = (ui.pin || '').length, dots = '', i;
    var why = ui.pinMsg || (level() === 'locked' ? 'Nobody’s phone is home, so this screen is locked.' : 'Your phone isn’t home. Money, the Inbox, the car and Settings need your PIN.');
    for (i = 0; i < Math.max(4, n); i++) dots += '<span class="pin__dot' + (i < n ? ' is-on' : '') + '"></span>';
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(function(k){
      if (!k) return '<span></span>';
      return '<button class="hi-key pin__key" type="button" data-act="pin" data-v="' + k + '"' + (k === 'del' ? ' aria-label="Delete"' : '') + '>' + (k === 'del' ? ico('backspace') : k) + '</button>';
    }).join('');
    return '<div class="hi-scrim" data-close></div><div class="hi-sheet pin" role="dialog" aria-modal="true" aria-labelledby="sh-pin"><div><h2 class="hi-sheet__title" id="sh-pin">Enter your PIN</h2><p class="hi-sheet__note">' + esc(why) + '</p></div>'
      + '<div class="pin__dots" role="status" aria-label="' + n + ' digits entered">' + dots + '</div><div class="pin__pad">' + keys + '</div>'
      + '<div class="hi-sheet__keys">' + btn('secondary', 'Cancel', 'data-close') + '<button class="hi-btn hi-btn--primary" type="button" data-act="pingo"' + (n < 4 || ui.busy.pin ? ' disabled' : '') + '>' + ico('lock-key-open') + 'Unlock</button></div></div>';
  }
  function dLocked(asleep){
    var c = clockText(), w = WX && WX.ok ? WX : null, s = w ? sky(w.code, w.day) : null, warn = alertsNow().filter(function(x){ return x.kind !== 'statement'; })[0];
    if (MODE === 'phone') return '<div class="p"><div class="hi-card">' + empty('lock-key', '', 'Locked', 'Nobody’s phone is home. Enter your PIN to use this screen.', btn('primary', 'Enter PIN', 'data-act="pinask"', 'lock-key-open')) + '</div></div>';
    return '<div class="bedside lockscreen"' + (asleep ? ' data-theme="sleep"' : '') + '><div class="bedside__top"><p class="hi-caption">' + esc(dayCaption()) + '</p><div class="bedside__pills">' + pill('', 'lock-key', 'Locked') + (w ? pill('', s[0], deg(w.temp) + ' ' + s[1].toLowerCase()) : '') + (warn ? pill('alert', 'warning', warn.name) : '') + '</div></div>'
      + '<div class="bedside__mid"><p class="bedside__clock">' + c[0] + '</p><p class="bedside__alarm">' + ico('house-line') + 'Nobody’s phone is home. Enter your PIN to use the screen.</p></div>'
      + '<div class="bedside__bottom"><button class="hi-btn hi-btn--secondary" type="button" data-act="pinask">' + ico('lock-key-open') + 'Enter PIN</button></div></div>';
  }
  // While only your partner is home: these pages stay closed on the bedroom screen until the PIN
  var HELD = { inbox: 1, car: 1, carlink: 1, money2: 1, settings: 1, pay: 1, event: 1, weekahead: 1, sleep: 1, laptop: 1, points: 1 };
  function heldHtml(){
    var title = ui.page ? PAGES[ui.page] || 'This' : 'Money';
    var body = empty('lock-key', '', title + ' needs your PIN', 'Your phone isn’t home, so private things stay closed on this screen. Lights, the TV, music, timers and lists work as usual.', btn('primary', 'Enter PIN', 'data-act="pinask"', 'lock-key-open'));
    if (ui.page) return pageFrame(title, '', '', '<section class="hi-card">' + body + '</section>');
    if (MODE === 'phone') return '<div class="p">' + pTop('') + '<div><h1 class="p__title">Money</h1></div><div class="hi-card">' + body + '</div>' + nav() + '</div>';
    return '<div class="money">' + nav(true) + '<section class="money__side"><h1 class="money__title">Money</h1></section><section class="hi-card money__none">' + body + '</section></div>';
  }

  // ---------- Settings: calendars ----------
  var CAL_STATE = { ok: 'Up to date', wait: 'Reading it…', fail: 'Can’t read it. Check the link' };
  function setCals(){
    var s = S.settings, list = S.cals || [], st = {}; (CALS || []).forEach(function(c){ st[c.id] = c.state; });
    var rows = list.map(function(c){
      return '<div class="hi-setting"><span><span class="cal__dot cal__dot--' + esc(c.color) + '"></span>' + esc(c.name) + '<span class="hi-setting__note">' + esc(CAL_STATE[st[c.id]] || 'Reading it…') + '</span></span><span class="pg__ctl">'
        + iconBtn('pencil-simple', 'Change ' + c.name, 'data-act="sheet" data-v="cal" data-k="' + esc(c.id) + '"', true) + iconBtn(armed('cdel' + c.id) ? 'warning' : 'trash', armed('cdel' + c.id) ? 'Tap again to remove ' + c.name : 'Remove ' + c.name, 'data-act="caldel" data-v="' + esc(c.id) + '"', true) + '</span></div>';
    }).join('');
    var hol = s.holidays !== 'off';
    var c1 = card('Your calendars', '', '<label class="hi-field"><span class="hi-field__label">Main calendar link</span><input class="hi-field__input" type="url" data-setting="calUrl" value="' + esc(s.calUrl) + '" placeholder="webcal:// or https://" maxlength="400"><span class="hi-field__hint">'
        + esc(s.calUrl ? (CAL_STATE[ui.calState] || 'Reading it…') : 'A share link from Apple, Google or Outlook. Its events show on Today and in your week') + '</span></label>'
      + (rows ? '<div>' + rows + '</div>' : '<p class="pg__quiet">Add more calendars, each with a name and a colour: a partner’s, a work one, a sports schedule.</p>')
      + setting('Ontario public holidays', 'All-day rows on Today and in your week', swHtml(hol, 'Ontario public holidays', 'data-act="onoff" data-k="holidays" data-on="' + (hol ? 1 : 0) + '"')), '', 'sk');
    var col = fv('calcolor', H.CAL_COLORS[list.length % H.CAL_COLORS.length]);
    var c2 = card('Add a calendar', cap(list.length + ' of 6'), '<form class="set__form" data-act-form="caladd">' + input('calname', 'Name', fv('calname', ''), 'maxlength="24" placeholder="Work, Family"') + input('calurl', 'Share link', fv('calurl', ''), 'type="url" maxlength="400" placeholder="webcal:// or https://"')
      + '<div class="hi-field"><span class="hi-field__label">Colour</span>' + colorPicks('calcolor', col) + '</div>'
      + '<button class="hi-btn hi-btn--secondary">' + ico('plus', 'bold') + 'Add calendar</button></form>');
    return cols('1fr 1fr', c1 + c2);
  }
  function colorPicks(key, cur){ return '<div class="cal__colors" role="group" aria-label="Colour">' + H.CAL_COLORS.map(function(c){ return '<button class="cal__pick cal__dot--' + c + '" type="button" aria-label="' + c + '" aria-pressed="' + (cur === c) + '" data-act="f" data-k="' + key + '" data-v="' + c + '"></button>'; }).join('') + '</div>'; }

  // ---------- Settings: who's home, and the PIN for the bedroom screen ----------
  function setWho(){
    var D = DEV || {}, w = D.who || {}, a = D.away || {}, pt = D.partner, L = LK || {};
    var word = function(v){ return v === true ? 'Home now' : v === false ? 'Away' : 'Not seen yet'; };
    var c1 = card('Who’s home', '', ready(true, 'You', a.hasPhone ? word(w.me) + ' · ' + (a.phone || 'your phone') : 'No phone saved yet. Add yours under TV, PS5 and away', a.hasPhone && w.me ? '' : 'is-waiting')
      + ready(true, pt ? pt.name : 'Your partner', pt ? word(w.partner) + (pt.fromCar ? ' · the phone saved for the passenger seat' : '') : 'Add their phone, and the house stays usable when only they are home', pt && w.partner ? '' : 'is-waiting')
      + '<form class="set__form" data-act-form="partner">' + input('ptname', 'Their name', fv('ptname', pt ? pt.name : ''), 'maxlength="30"')
      + input('ptmac', 'Their phone’s Wi-Fi address', fv('ptmac', pt ? pt.mac : ''), 'maxlength="17" placeholder="3a:1f:9c:22:7b:e0"', 'iPhone: Settings, Wi-Fi, ⓘ, Wi-Fi Address, with Private Wi-Fi Address off for the home Wi-Fi. Android: About phone, Wi-Fi MAC address.')
      // Forget sits beside Save, so neither hides the other and the card needs no scrolling.
      + (pt && !pt.fromCar ? '<div class="set__pair">' + btn('quiet', 'Forget this phone', 'data-act="ptoff" aria-label="Forget ' + esc(pt.name) + '’s phone"', 'trash') + '<button class="hi-btn hi-btn--secondary">Save</button></div>' : '<button class="hi-btn hi-btn--secondary">Save</button>') + '</form>'
      + '<p class="pg__quiet">Home it only sees whether a phone is on the home Wi-Fi. Nothing switches on or off for your partner’s phone.</p>', '', 'sw');
    return cols('1fr 1fr', c1 + '<div class="set__col">' + pinCard() + shareCard() + '</div>');
  }
  function pinCard(){
    var a = (DEV || {}).away || {}, L = LK || {};
    var base = L.rule === 'on' ? L.base : '';
    var now1 = L.rule !== 'on' ? (L.hasPin ? (a.hasPhone ? 'The rule is off: the bedroom screen never asks.' : (MODE === 'phone' ? 'Tap Use this phone above, then switch this on.' : 'Save your phone under TV, PS5 and away, then switch this on.')) : 'Choose a PIN to switch this on.')
      : base === 'open' ? 'Right now: open, your phone is home.' : base === 'house' ? 'Right now: house controls only. ' + (L.partnerName || 'Your partner') + ' is home and you are not.' : 'Right now: locked, nobody’s phone is home.';
    var c2 = card('PIN for the bedroom screen', '', ready(true, 'Your phone is home', 'Everything works, no PIN', base === 'open' ? '' : 'is-waiting')
      + ready(true, 'Only your partner’s phone is home', 'The house works. Money, Inbox, car and Settings ask for the PIN', base === 'house' ? '' : 'is-waiting')
      + ready(true, 'Nobody’s phone is home', 'Only the clock until the PIN is entered', base === 'locked' ? '' : 'is-waiting')
      + '<form class="pg__inline" data-act-form="pinset">' + input('newpin', L.hasPin ? 'New PIN' : 'Choose a PIN', fv('newpin', ''), 'type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" placeholder="4 to 8 digits"') + '<button class="hi-btn hi-btn--secondary">Save</button></form>'
      + setting('Ask when my phone is away', now1, swHtml(L.on, 'Ask for the PIN when my phone is away', 'data-act="lockon"'))
      + (L.hasPin ? '<div class="hi-card__foot">' + btn(armed('pinoff') ? 'danger hi-btn--block' : 'quiet hi-btn--block', armed('pinoff') ? 'Tap again to remove the PIN' : 'Remove the PIN', 'data-act="pinoff"', 'trash') + '</div>' : '')
      + '<p class="pg__quiet">A right PIN opens the screen for 15 minutes. Five wrong tries mean a 15 minute wait. Your phone and other browsers still sign in with your password, and starting the car here still needs your phone at home.</p>', '', 'sp');
    return c2;
  }

  // ---------- Settings: scenes that do more, and simple routines ----------
  function tvAppName(id){ var a = ((DEV || {}).apps || []).filter(function(x){ return String(x.id) === String(id); })[0]; return a ? a.name : 'an app'; }
  function alsoWords(al){
    var out = []; al = al || {};
    if (al.tv) out.push(al.tv === 'on' ? 'TV on' : al.tv === 'off' ? 'TV off' : 'TV opens ' + tvAppName(al.tv.slice(4)));
    if (al.music) out.push(al.music === 'pause' ? 'music pauses' : al.music.length > 5 ? 'plays ' + al.music.slice(5) : 'music carries on');
    return out.join(', ');
  }
  function thenWords(a){
    var sc = (LIGHTS || {}).saved || [];
    return a.k === 'scene' ? 'Scene: ' + ((sc.filter(function(x){ return x.id === a.id; })[0] || {}).name || 'one that was removed') : a.k === 'lights' ? 'Lights off' : a.k === 'music' ? (a.q ? 'Play ' + a.q : 'Carry on the music') : a.k === 'say' ? 'Say “' + a.t + '”' : 'Inbox note: ' + a.t;
  }
  function whenWords(w){
    if (w.k === 'time') return dayWord(w.days || []) + ' at ' + H.fmtTime(w.at);
    if (w.k === 'sunset') return w.off ? Math.abs(w.off) + ' min ' + (w.off < 0 ? 'before' : 'after') + ' sunset' : 'At sunset';
    if (w.k === 'shift') return w.before + ' min before a shift';
    return { home: 'When I get home', leave: 'When I leave', alarm: 'When my alarm rings' }[w.k] || '';
  }
  function setRoutines(){
    var saved = (LIGHTS || {}).saved || [], R = (ROUT && ROUT.routines) || [], max = (ROUT && ROUT.max) || 12;
    var sc = saved.map(function(x){
      var al = alsoWords(x.also);
      return moneyRow('lamp', '', x.name, x.n + (x.n === 1 ? ' light' : ' lights') + (al ? ' · ' + al : ''), '').replace('</div></div>', '</div><span class="pg__ctl">' + btn('quiet', 'Run', 'data-act="scrun" data-v="' + esc(x.id) + '"', 'play', true)
        + iconBtn('pencil-simple', 'What else ' + x.name + ' does', 'data-act="sheet" data-v="scalso" data-k="' + esc(x.id) + '"', true) + '</span></div>');
    }).join('') || '<p class="pg__quiet">No scenes of your own yet. Set the lights how you like them, open Colour and timer on the Room screen, and save them under a name.</p>';
    var c1 = card('Your scenes', '', sc + '<p class="pg__quiet">A scene can also switch the TV and start or pause music: tap the pencil.' + (saved.length && S.settings.voice !== 'off' ? ' By voice: “' + esc(wakeWord()) + ', ' + esc(saved[0].name.toLowerCase()) + '”.' : '') + '</p>', '', 'rs');
    var rows = R.map(function(r){
      return '<div class="hi-setting"><span>' + esc(r.name) + '<span class="hi-setting__note">' + esc(whenWords(r.when) + (r.home ? ', when I’m home' : '') + ' · ' + r.then.map(thenWords).join(', '))
        + (r.last ? '<br>' + esc('Last ran ' + whenText(r.last.at).toLowerCase() + (r.last.msg ? ': ' + r.last.msg : '')) : '') + '</span></span><span class="pg__ctl">'
        + swHtml(r.on, r.name + ', on or paused', 'data-act="rtog" data-v="' + esc(r.id) + '"') + iconBtn('pencil-simple', 'Change ' + r.name, 'data-act="redit" data-v="' + esc(r.id) + '"', true) + '</span></div>';
    }).join('') || '<p class="pg__quiet">No routines yet. A routine is “when this happens, do that”: a scene at sunset, the lights off when you leave, a note in the Inbox every Sunday.</p>';
    var c2 = card('Routines', ROUT === null ? '' : R.length < max ? btn('secondary', 'New routine', 'data-act="redit" data-v=""', 'plus', true) : cap(max + ' of ' + max), (rows ? '<div>' + rows + '</div>' : '') + '<p class="pg__quiet">A routine never starts, stops, locks or unlocks the car.</p>', '', 'rr');
    return cols('1fr 1fr', c1 + c2);
  }

  // ---------- Settings: your assistant (Muse or Claude through the connector), with routines to copy ----------
  function setAssist(){
    var A = ASSIST;
    if (!A) return card('Assistant', '', '<p class="pg__quiet">Checking…</p>');
    var here = A.address || location.origin + '/mcp';
    var c1 = card('Your assistant', '', ready(A.connected > 0, A.connected ? (A.connected === 1 ? '1 assistant is connected' : A.connected + ' assistants are connected') : 'No assistant connected yet', A.connected ? 'It can read your day and add to your Inbox, lists and shifts. It can’t start the car.' : 'Add Home it as a connector in Muse or Claude with the address below', A.connected ? '' : 'is-waiting')
      + '<div class="hi-field"><span class="hi-field__label">Connector address</span><code class="mu__code">' + esc(here) + '</code></div>'
      + '<p class="pg__quiet">Home it has no AI inside it. These routines run in your own assistant, which then uses the connector.</p>', '', 'as');
    var rows = (A.prompts || []).map(function(p){
      return '<div class="hi-setting"><span>' + esc(p.title) + '<span class="hi-setting__note">' + esc(p.description) + '</span></span><span class="pg__ctl">' + btn('quiet', 'Read', 'data-act="sheet" data-v="prompt" data-k="' + esc(p.name) + '"', '', true) + btn('secondary', 'Copy', 'data-act="prcopy" data-v="' + esc(p.name) + '"', 'copy', true) + '</span></div>';
    }).join('') || '<p class="pg__quiet">No routines to copy yet.</p>';
    var c2 = card('Routines to copy', '', '<div>' + rows + '</div><p class="pg__quiet">Copy one, paste it into your assistant, and ask it to run it on a schedule if it can. Assistants that list a connector’s prompts show these by themselves.</p>', '', 'ap');
    return cols('5fr 7fr', '<div class="set__col">' + c1 + alexaCard() + '</div>' + c2);
  }
  // Alexa (alexa.js): "Alexa, ask Home it to …". The skill ID, the Echo linked with the code Alexa says, and the voice code.
  function alexaCard(){
    var X = ALEXA; if (!X) return card('Alexa', '', '<p class="pg__quiet">Checking…</p>');
    var linked = (X.echos || []).length;
    var steps = !X.skillSet ? ready(false, 'Not set up yet', 'Make your free private Alexa skill (the steps are in Home it’s alexa folder), then paste its skill ID here', 'is-waiting')
      : linked ? ready(true, linked === 1 ? 'Your Alexa is linked' : linked + ' Alexas are linked', 'Say: Alexa, ask Home it to turn off the lights')
      : ready(false, 'Skill saved. Link your Alexa', 'Say “Alexa, open Home it”. It reads out a link code: type it below', 'is-waiting');
    var skill = X.skillFromEnv ? '<p class="pg__quiet">The skill ID is set in home-it.env.</p>'
      : '<form class="pg__inline" data-act-form="axskill">' + input('axskill', X.skillSet ? 'Skill ID (saved: ' + X.skill + ')' : 'Skill ID', fv('axskill', ''), 'maxlength="60" placeholder="amzn1.ask.skill.…"') + '<button class="hi-btn hi-btn--secondary">Save</button></form>';
    var endpoint = '<div class="hi-field"><span class="hi-field__label">Endpoint for the skill</span><code class="mu__code">' + esc(X.endpoint) + '</code></div>';
    var link = X.skillSet ? '<form class="pg__inline" data-act-form="axlink">' + input('axlink', 'Link code from Alexa', fv('axlink', ''), 'inputmode="numeric" maxlength="6" placeholder="6 numbers"') + '<button class="hi-btn hi-btn--secondary">Link</button></form>' : '';
    var code = '<form class="pg__inline" data-act-form="axcode">' + input('axcode', X.hasCode ? 'New voice code' : 'Voice code', fv('axcode', ''), 'type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="4 numbers"', X.hasCode ? 'Saved. Asked for the car and money when your phone isn’t home' : 'Asked for the car and money when your phone isn’t home') + '<button class="hi-btn hi-btn--secondary">Save</button></form>';
    var money = setting('Money needs the code', X.money === 'open' ? 'Off: anyone near the Echo can hear your balances' : 'When your phone isn’t home, balances and bills wait for your voice code', swHtml(X.money !== 'open', 'Money needs the code', 'data-act="axmoney"'));
    var D = X.details, kv = function(k, v){ return '<div class="hi-field"><span class="hi-field__label">' + esc(k) + '</span><code class="mu__code">' + esc(v) + '</code></div>'; };
    var devs = '<p class="hi-caption">Plain phrases</p><p class="pg__quiet">“Alexa, turn off the lights”, “Alexa, turn on the TV”, “Alexa, turn on the car”, with no “ask Home it”. Your lights, scenes, TV, PS5 and car show up in the Alexa app by themselves.</p>'
      + (D ? notice('warning', 'alert', 'Copy these now', 'They show only once. Making new ones stops these.') + kv('Client ID', D.clientId) + kv('Client secret', D.clientSecret) + kv('Lambda key (HOME_IT_KEY)', D.lambdaKey) + kv('Authorization URI', D.authUrl) + kv('Access token URI', D.tokenUrl) + kv('Home it address (HOME_IT_URL)', D.homeUrl) + kv('Scope', D.scope)
        : (X.devicesReady ? ready(true, 'Sign-in details made', 'Link the skill in the Alexa app, then say “Alexa, discover devices”') : ''))
      + btn('secondary hi-btn--block', X.devicesReady ? 'Make new sign-in details' : 'Make sign-in details', 'data-act="axdevices"', 'lock-key')
      + setting('Car in plain Alexa', X.car === 'code' ? 'Off: only “Alexa, ask Home it to start my car”, with your code' : '“Alexa, turn on the car” asks “Are you sure?” and works while your phone is home', swHtml(X.car !== 'code', 'Car in plain Alexa', 'data-act="axcar"'));
    var unlink = linked ? '<div class="hi-card__foot">' + btn('quiet hi-btn--block', linked > 1 ? 'Unlink all Alexas' : 'Unlink Alexa', 'data-act="axforget"', 'trash') + '</div>' : '';
    return card('Alexa', '', steps + endpoint + skill + link + code + money + devs + unlink, '', 'ax');
  }
  function copyText(t){
    var done = function(){ toast('Copied'); }, old = function(){ try { var a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); document.execCommand('copy'); document.body.removeChild(a); done(); } catch(e){ toast('Couldn’t copy. Tap Read and copy it by hand.'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, old); else old();
  }

  // The laptop's own battery, on Device health
  function batteryCard(){
    var B = BATT; if (!B || (!B.has && !B.care && !B.cmd)) return '';
    var on = B.care === 'on';
    return card('This laptop’s battery', B.has && B.percent != null ? cap(B.percent + '% · ' + String(B.status || '').toLowerCase()) : '',
      (B.care || B.cmd ? setting('Battery care', 'Stops charging at about 60%. Kinder to a laptop that is always plugged in', swHtml(on, 'Battery care', 'data-act="battery" data-on="' + (on ? 1 : 0) + '"')) : '<p class="pg__quiet">This laptop has no battery care switch Home it can use.</p>')
      + (B.cmd ? '<p class="pg__quiet">The laptop has to allow this once. Run this one command in its terminal, then use the switch:</p><code class="mu__code">' + esc(B.cmd) + '</code>' : ''), '', 'sb');
  }

  function setGeneral(){
    var s = S.settings;
    var c = '<section class="hi-card pg__general">' + '<form class="pg__inline" data-act-form="city">' + input('city', 'Weather city', fv('city', s.city), 'maxlength="60" placeholder="Belleville, Ontario"') + '<button class="hi-btn hi-btn--secondary">Save</button></form>'
      + '<div class="hi-field"><span class="hi-field__label">Travel time to work</span>' + stepperHtml('travel', s.travel, 'min', 0, 240, 5, 'Travel time to work', 'travel') + '<span class="hi-field__hint">Sets “leave by” on every shift</span></div>'
      + '<div class="hi-field pg__wide"><span class="hi-field__label">Calendars</span>' + btn('secondary', 'Calendar links and holidays', 'data-act="set" data-v="cals"', 'calendar-blank') + '</div>'
      + '<label class="hi-field"><span class="hi-field__label">Split it address</span><input class="hi-field__input" type="url" data-setting="splitUrl" value="' + esc(s.splitUrl) + '" placeholder="https://" maxlength="200"></label>'
      + '<label class="hi-field"><span class="hi-field__label">Budget it address</span><input class="hi-field__input" type="url" data-setting="budgetUrl" value="' + esc(s.budgetUrl) + '" placeholder="https://" maxlength="200"></label>'
      + '<div class="hi-field pg__wide"><span class="hi-field__label">The laptop and your apps</span><span class="pg__ctl">' + btn('secondary', 'Laptop and backups', 'data-page="laptop"', 'hard-drives') + btn('quiet', 'What’s new', 'data-page="whatsnew"', 'sparkle') + '</span></div>'
      + '</section>';
    return cols('1fr 1fr', c + payCard());
  }

  // The kitchen timer: set, count down, ring. It lives in this browser, like the old one did.
  var TM = (function(){ try { return JSON.parse(localStorage.getItem('homeit2.timer') || 'null'); } catch(e){ return null; } })();
  function tmSave(){ try { if (TM) localStorage.setItem('homeit2.timer', JSON.stringify(TM)); else localStorage.removeItem('homeit2.timer'); } catch(e){} }
  function tmLeft(){ return !TM ? 0 : TM.paused != null ? TM.paused : Math.max(0, Math.ceil((TM.end - Date.now()) / 1000)); }
  function tmText(s){ s = Math.max(0, s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2); }
  function tmRinging(){ return TM && TM.paused == null && TM.end <= Date.now(); }
  function tmPill(){ if (!TM) return ''; return pill(tmRinging() ? 'alert' : 'glow', 'clock-countdown', (TM.name || 'Timer') + ' ' + (tmRinging() ? 'is done' : tmText(tmLeft()))).replace('<span class="hi-pill', '<span data-act="sheet" data-v="timer" role="button" tabindex="0" class="pg__tpill hi-pill'); }
  function timerCard(inSheet){
    if (!TM) {
      var mins = fv('tmin', 10);
      return '<section class="hi-card hi-timer"><div class="hi-card__head"><p class="hi-caption">' + esc(fv('tname', '') || 'Kitchen timer') + '</p></div><p class="hi-timer__time">' + mins + ':00</p>'
        + chipsHtml('tmin', [[3, '3 min'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [25, '25 min'], [45, '45 min']], mins, 'Minutes', 'hi-chips--even')
        + input('tname', 'Name, if you like', fv('tname', ''), 'maxlength="20" placeholder="Pasta, laundry"') + '<div class="hi-timer__keys">' + (inSheet ? btn('secondary', 'Close', 'data-close') : '') + btn('primary', 'Start', 'data-act="tstart"', 'play') + '</div></section>';
    }
    var left = tmLeft(), ring = tmRinging(), pct = TM.total ? 100 - left / TM.total * 100 : 0;
    return '<section class="hi-card hi-timer' + (ring ? ' is-ringing' : '') + '"><div class="hi-card__head"><p class="hi-caption">' + esc(TM.name || 'Kitchen timer') + '</p>' + (ring ? pill('alert', 'bell-ringing', 'Ringing') : TM.paused != null ? pill('', 'pause', 'Paused') : pill('glow', '', 'Counting down')) + '</div>'
      + '<p class="hi-timer__time" data-tleft>' + tmText(left) + '</p><div class="hi-meter hi-meter--' + (ring ? 'alert' : 'glow') + '" style="--value:' + Math.round(ring ? 100 : pct) + '"><div class="hi-meter__bar"></div></div>'
      + '<div class="hi-timer__keys">' + (ring ? btn('danger', 'Stop', 'data-act="tstop"', 'bell-ringing') + btn('secondary', '1 more minute', 'data-act="tmore"')
        : (TM.paused != null ? btn('primary', 'Resume', 'data-act="tresume"', 'play') : btn('secondary', 'Pause', 'data-act="tpause"', 'pause')) + btn('quiet', 'Cancel', 'data-act="tstop"')) + '</div></section>';
  }
  // A timer set by voice is kept by the laptop (an alarm of kind 'timer'), not by this page. It shows its countdown here too.
  function vTimer(){ var now = Date.now(); return (ALARMS || []).filter(function(a){ return a.kind === 'timer' && +a.at > now; }).sort(function(a, b){ return a.at - b.at; })[0] || null; }
  function vtPill(){ var v = vTimer(); if (!v) return ''; return pill('glow', 'clock-countdown', 'Timer ' + tmText(Math.ceil((v.at - Date.now()) / 1000))).replace('<span class="hi-pill', '<span data-vat="' + (+v.at) + '" class="pg__vpill hi-pill'); }
  var beepT = 0;
  function tmTick(){
    document.querySelectorAll('.pg__vpill').forEach(function(p){ var left = Math.ceil((+p.getAttribute('data-vat') - Date.now()) / 1000); if (left <= 0) p.remove(); else p.lastChild.textContent = 'Timer ' + tmText(left); });
    if (!TM) return;
    var el = document.querySelector('[data-tleft]'); if (el && !tmRinging()) el.textContent = tmText(tmLeft());
    document.querySelectorAll('.pg__tpill').forEach(function(p){ p.lastChild.textContent = (TM.name || 'Timer') + ' ' + (tmRinging() ? 'is done' : tmText(tmLeft())); });
    if (tmRinging()){
      if (!TM.rang){ TM.rang = true; tmSave(); ui.sheet = 'timer'; ui.peek = Date.now() + 10 * 60e3; ui.idleAt = Date.now(); render(); }
      if (Date.now() - beepT > 2000 && Date.now() - TM.end < 5 * 60e3){ beepT = Date.now(); beep(); }
    }
  }
  function beep(){
    try { var A = window.AudioContext || window.webkitAudioContext; if (!A) return; var c = beep.c || (beep.c = new A());
      [0, .25, .5].forEach(function(t){ var o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(.0001, c.currentTime + t); g.gain.exponentialRampToValueAtTime(.3, c.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + t + .18); o.start(c.currentTime + t); o.stop(c.currentTime + t + .2); });
    } catch(e){}
  }

  // The Apps menu: Split it and Budget it, with the one number you would open them for
  function appsSheet(){
    var sp = MONEY.split, bu = MONEY.budget, hide = ui.priv || company();
    var tile = function(id, icon, kind, name, note){ return '<button class="hi-app" type="button" data-app="' + id + '"><span class="hi-disc hi-disc--' + kind + '">' + ico(icon) + '</span><div><p class="hi-app__name">' + name + '</p><p class="hi-app__note">' + esc(note) + '</p></div></button>'; };
    return '<div class="hi-scrim" data-close></div><div class="hi-sheet" role="dialog" aria-modal="true" aria-labelledby="sh-a"><div><h2 class="hi-sheet__title" id="sh-a">Apps</h2><p class="hi-sheet__note">Split it and Budget it, from this screen.</p></div><div class="pg__two">'
      + tile('split', 'arrows-left-right', 'cool', 'Split it', sp && sp.ok && !hide ? (sp.big === 'All square' ? 'All square' : (sp.owe ? 'You owe ' : 'Owed to you ') + sp.big) : sp ? 'Shared costs' : 'Not linked yet')
      + tile('budget', 'wallet', 'glow', 'Budget it', bu && bu.ok && !hide ? 'Safe to spend ' + bu.big : bu ? 'Your budget' : 'Not linked yet') + '</div>'
      + '<button class="hi-btn hi-btn--quiet hi-btn--block" type="button" data-close>Close</button></div>';
  }

  // The big daytime clock: what shows when nobody has touched the screen for a while
  function idleNow(){
    var m = +(S.settings.idle || 0);
    return MODE === 'display' && m > 0 && !ui.page && !ui.sheet && ui.screen === 'today' && !tmRinging() && Date.now() - ui.idleAt > m * 60e3;
  }
  function dDayClock(){
    var c = clockText(), rows = agenda().filter(function(r){ return !r.done && r.time && H.mins(r.time) >= V.nowM; }), nx = rows[0], w = WX && WX.ok ? WX : null, s = w ? sky(w.code, w.day) : null, on = litLights();
    var ph = photoNow();
    return '<div class="dayclock' + (ph ? ' dayclock--photo' : '') + '"' + (ph ? ' style="--photo:url(\'photo/' + esc(ph) + '\')"' : '') + '><div class="dayclock__top"><p class="hi-caption">' + esc(dayCaption()) + '</p>' + tmPill() + '</div>'
      + '<p class="dayclock__time">' + c[0] + '<span>' + c[1] + '</span></p>'
      + '<div class="dayclock__row">' + (nx ? reading('Next', timeHtml(nx.time).replace('<small>', '<span class="hi-reading__unit">').replace('</small>', '</span>'), nx.title, true) : reading('Next', 'Nothing', 'No more plans today', true))
      + (w ? reading('Outside', deg(w.temp), s[1] + (w.sunset ? ' · sunset at ' + H.fmtTime(w.sunset) : '')) : '')
      + (hasHome() ? reading('Still on', String(onCount()), on.length ? on.slice(0, 2).map(function(b){ return b.name; }).join(' and ') + (tvOn() ? ' and TV' : '') : tvOn() ? 'TV' : 'Everything is off') : '')
      + '<p class="hi-reading__note dayclock__hint">Touch anywhere to wake</p></div></div>';
  }

  // The on-screen keyboard, for the touch screen on the bedside laptop
  var OSK = { shift: false, num: false };
  function oskHtml(){
    var rows = OSK.num ? [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['@', '#', '$', '&', '-', '+', '(', ')', '/'], ['shift', '*', '"', '\'', ':', ';', '!', '?', 'del'], ['abc', ',', ' ', '.', 'done']]
      : [['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'], ['shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'del'], ['123', ',', ' ', '.', 'done']];
    return '<div class="hi-kbd" role="group" aria-label="Keyboard">' + rows.map(function(r){ return '<div class="hi-kbd__row">' + r.map(function(k){
      if (k === 'shift') return '<button class="hi-key hi-key--wide" type="button" data-key="shift" aria-label="Shift" aria-pressed="' + OSK.shift + '">' + ico('arrow-fat-up', OSK.shift ? 'fill' : '') + '</button>';
      if (k === 'del') return '<button class="hi-key hi-key--wide" type="button" data-key="del" aria-label="Delete">' + ico('backspace') + '</button>';
      if (k === '123' || k === 'abc') return '<button class="hi-key hi-key--wide" type="button" data-key="num">' + (k === '123' ? '123' : 'ABC') + '</button>';
      if (k === ' ') return '<button class="hi-key hi-key--space" type="button" data-key=" " aria-label="Space"></button>';
      if (k === 'done') return '<button class="hi-key hi-key--go" type="button" data-key="done">Done</button>';
      var ch = OSK.shift ? k.toUpperCase() : k; return '<button class="hi-key" type="button" data-key="' + esc(ch) + '">' + esc(ch) + '</button>';
    }).join('') + '</div>'; }).join('') + '</div>';
  }
  // Every list that scrolls keeps its place when the screen redraws (each minute, and when news comes in).
  // A list is found again by where it sits on the page, so nothing has to be marked by hand.
  function scrollPath(el, top){ var p = []; while (el && el !== top){ p.unshift(Array.prototype.indexOf.call(el.parentNode.children, el)); el = el.parentNode; } return p.join('.'); }
  function keepScrolls(){
    var out = [];
    [stage, document.getElementById('sheet')].forEach(function(top){ if (!top) return; top.querySelectorAll('*').forEach(function(el){ if (el.scrollTop || el.scrollLeft) out.push({ top: top, path: scrollPath(el, top), y: el.scrollTop, x: el.scrollLeft }); }); });
    return out;
  }
  function putScrolls(kept){
    kept.forEach(function(k){ var el = k.top; k.path.split('.').forEach(function(i){ el = el && el.children[+i]; }); if (el){ el.scrollTop = k.y; el.scrollLeft = k.x; } });
  }
  function oskTarget(){ var a = document.activeElement; return a && a.tagName === 'INPUT' && /^(text|email|password|url|search|number|)$/.test(a.type) ? a : null; }
  function oskShow(){
    var k = document.getElementById('osk'), t = oskTarget(), want = MODE === 'display' && ui.osk && !ui.oskHid && t;
    if (!want){ if (k && !k.hidden){ k.hidden = true; ui.kbLift = 0; scale(); } return; }
    if (!k){ k = document.createElement('div'); k.id = 'osk'; document.body.appendChild(k); }
    k.innerHTML = oskHtml(); k.hidden = false;
    var r = t.getBoundingClientRect(), top = window.innerHeight - k.offsetHeight - 16;
    if (!t.closest('#sheet') && r.bottom > top){ ui.kbLift += r.bottom - top; scale(); }
  }
  function oskKey(key){
    var t = oskTarget(); if (!t) return;
    if (key === 'shift'){ OSK.shift = !OSK.shift; return oskShow(); }
    if (key === 'num'){ OSK.num = !OSK.num; return oskShow(); }
    if (key === 'done'){ var f = t.form; t.blur(); if (f && f.requestSubmit) f.requestSubmit(); else t.dispatchEvent(new Event('change', { bubbles: true })); return; }
    var v = t.value, s = t.selectionStart == null ? v.length : t.selectionStart, e = t.selectionEnd == null ? v.length : t.selectionEnd;
    try { if (key === 'del'){ if (s === e && s > 0) s--; t.value = v.slice(0, s) + v.slice(e); t.setSelectionRange(s, s); } else { t.value = v.slice(0, s) + key + v.slice(e); t.setSelectionRange(s + 1, s + 1); if (OSK.shift){ OSK.shift = false; oskShow(); } } }
    catch(x){ t.value = key === 'del' ? v.slice(0, -1) : v + key; }
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------- v2.20.0: the December 13 ideas ----------
  var PUSH = null, KEYS = null, PTS = null, LAPTOP = null, PHOTOS = null, CHORES = null, NEWS = null, SLEEPV = null, PARTNER = null, PEOPLE = null, X3 = null;
  function loadPoints(){ return api('api/points').then(function(x){ PTS = x; render(); }, function(){}); }
  function loadPush(){ return api('api/push').then(function(x){ PUSH = x; render(); }, function(){}); }
  function loadKeys(){ return api('api/keys').then(function(x){ KEYS = x; render(); }, function(){}); }
  function loadLaptop(){ return api('api/laptop').then(function(x){ LAPTOP = x; render(); }, function(){}); }
  function loadPhotos(){ return api('api/photos').then(function(x){ PHOTOS = x.photos || []; render(); }, function(){}); }
  function loadChores(){ return api('api/chores').then(function(x){ CHORES = x; render(); }, function(){}); }
  function loadNews(){ return api('api/whatsnew').then(function(x){ NEWS = x.apps || []; render(); }, function(){ NEWS = []; render(); }); }
  function loadSleep(){ return api('api/sleep').then(function(x){ SLEEPV = x; render(); }, function(){}); }
  function loadPeople(){ return api('api/partner').then(function(x){ PEOPLE = x; render(); }, function(){}); }
  function loadX3(){ return api('api/pay/budget').then(function(x){ X3 = x; render(); }, function(){}); }
  function hmOf(ms){ var d = new Date(ms); return H.hhmm(d.getHours() * 60 + d.getMinutes()); }

  // Points: one small line on Today, the totals from every app (X9)
  function ptsLine(){
    if (!PTS || !shown('points') || !PTS.apps || !PTS.apps.length || company()) return '';
    var b = PTS.best, txt = PTS.week + ' point' + (PTS.week === 1 ? '' : 's') + ' this week' + (b ? ' · ' + b.count + '-' + b.unit + ' streak' : '');
    if (MODE === 'phone') return '<p class="pts__line">' + ico('sparkle', 'fill', 'hi-ico--sm') + esc(txt) + '</p>';
    return '<button class="pts__line" type="button" data-page="points" aria-label="' + esc(txt + ', open points') + '">' + ico('sparkle', 'fill', 'hi-ico--sm') + esc(txt) + '</button>';
  }
  function pPoints(){
    var P = PTS || { apps: [], week: 0, total: 0 };
    var rows = (P.apps || []).map(function(a){
      var st = (a.streaks || []).map(function(x){ return '<li>' + esc(x.name) + ': <b>' + x.count + ' ' + x.unit + (x.count === 1 ? '' : 's') + '</b></li>'; }).join('');
      return card(a.app, cap(a.week.points + ' this week'), '<p class="pts__big">' + a.week.points + '<span class="hi-reading__unit"> points</span></p><p class="pg__quiet">' + esc(a.total + ' in all') + '</p>' + (st ? '<ul class="pts__list">' + st + '</ul>' : '<p class="pg__quiet">No streaks yet.</p>'));
    }).join('');
    var how = card('How Home it counts', '', '<ul class="pts__list"><li>5 for each to-do you tick (once a day each)</li><li>5 for each Inbox item you finish</li><li>10 for an alarm stopped without a snooze</li><li>10 for a day that ends with the to-do list cleared</li><li>10 for a night in bed by your lights-out time</li></ul><p class="pg__quiet">Plain numbers, counted by each app. Each app has its own switch to hide its points; Home it’s is under Settings, Home and night.</p>');
    return pageFrame('Points', P.week + ' this week · ' + (P.apps || []).length + ' app' + ((P.apps || []).length === 1 ? '' : 's'), btn('quiet', 'Refresh', 'data-act="ptsload"', 'arrows-clockwise'),
      '<div class="hi-page__cols pts__cols">' + (rows || card('Points', '', '<p class="pg__quiet">Points are turned off in every app.</p>')) + how + '</div>');
  }

  // Your week on Sunday evening (H5): Sunday from 4 PM, and Monday until 10 AM
  function weekAheadTime(){ var d = now(), dd = d.getDay(), h = d.getHours(); return shown('weekahead') && ((dd === 0 && h >= 16) || (dd === 1 && h < 10)); }
  function weekAheadData(){ return H.weekAhead(S, V.date, MONEY && MONEY.budget && MONEY.budget.bills, (WX && WX.days) || []); }
  function weekAheadHtml(compact){
    var w = weekAheadData(), hide = company() || ui.priv;
    var rows = w.shifts.map(function(x){ var wd = w.work.filter(function(y){ return y.date === x.date; })[0], wx = wd && wd.wx;
      return moneyRow('briefcase', wd && wd.snow ? 'alert' : '', H.DAYS_LONG[H.dow(x.date)] + ' ' + shiftText(x), (x.place && x.place !== 'Work' ? x.place + ' · ' : '') + H.fmtHours(x.real || x.mins) + (wx ? ' · ' + sky(wx.code, true)[1] + ', ' + deg(wx.hi) + ' / ' + deg(wx.lo) : ''), ''); }).join('') || '<p class="pg__quiet">No shifts booked for the week.</p>';
    var bl = w.bills.map(function(b){ return billRow(b, true); }).join('');
    var head = reading('Your week', H.fmtHours(w.mins), (w.shifts.length ? w.shifts.length + ' shift' + (w.shifts.length === 1 ? '' : 's') : 'No shifts') + (w.pay != null && !hide ? ' · about ' + H.money(w.pay) + ' before tax' : ''), true);
    if (compact) return '<div class="hi-card wk__ahead" data-page="weekahead" role="button" tabindex="0">' + head + '<p class="pg__quiet">' + esc(dots(w.lines.slice(1).join(' '))) + '</p></div>';
    return cols('1fr 1fr', card('Shifts', cap(H.fmtDate(w.from) + ' – ' + H.fmtDate(w.to)), head + rows, '', 'wa1') + card('Bills due that week', '', hide ? '<p class="pg__quiet">Hidden.</p>' : bl || '<p class="pg__quiet">No bills due that week.</p>', '', 'wa2'));
  }
  function pWeekAhead(){ var w = weekAheadData(); return pageFrame('Your week', H.fmtDate(w.from, true) + ' to ' + H.fmtDate(w.to, true), btn('secondary', 'Week', 'data-page="week"', 'calendar-blank'), weekAheadHtml(false)); }

  // Sleep (H7): the last two weeks of nights, and tonight's lights-out
  function pSleep(){
    var X = SLEEPV || { nights: [], goal: S.settings.sleepGoal }, goal = +S.settings.sleepGoal || 450;
    var rows = (X.nights || []).map(function(n){ var bedT = H.fmtTime(hmOf(n.bed)), up = n.up ? H.fmtTime(hmOf(n.up)) : '';
      var dayShift = H.shiftsOn(S, H.addDays(n.d, 1))[0];
      return meter(H.fmtDate(n.d) + ' · ' + bedT + (up ? ' to ' + up : ''), (n.mins ? minsWords(n.mins) : 'No alarm stopped') + (n.onTime === false ? ' · late' : ''), n.mins ? n.mins / goal * 100 : 0, n.onTime === false ? 'alert' : n.mins && n.mins >= goal ? 'glow' : '') + (dayShift ? '<p class="pg__quiet sl__shift">Then work at ' + esc(H.fmtTime(dayShift.start)) + '</p>' : ''); }).join('') || '<p class="pg__quiet">No nights yet. A night starts with Goodnight (or the bedroom screen going dark with everything off) and ends when you stop the alarm.</p>';
    var nx = X.next;
    var left = '<section class="hi-card pg__stack">' + reading('Lights out tonight', nx && nx.lightsOut ? timeHtml(nx.lightsOut).replace('<small>', '<span class="hi-reading__unit">').replace('</small>', '</span>') : '–', nx ? 'For your ' + H.fmtTime(hmOf(nx.at)) + ' alarm' : 'No alarm set for tomorrow', true)
      + setting('Hours of sleep', '', stepperHtml('sleepGoal', goal / 60, 'h', 5, 11, 0.5, 'Hours of sleep', 'sleepgoal'))
      + setting('Say it once in the evening', 'Half an hour before lights out, when you’re home', swHtml(S.settings.bedNudge !== 'off', 'Bedtime nudge', 'data-act="tog" data-k="bedNudge"')) + '</section>';
    return pageFrame('Sleep', 'Goodnight to the alarm, the last two weeks', btn('secondary', 'Week', 'data-back', 'calendar-blank'), cols('320px 1fr', '<div class="hi-page__col">' + left + '</div>' + card('Nights', cap('Goal ' + minsWords(goal)), '<div class="pg__meters">' + rows + '</div>', '', 'sl')));
  }

  // The laptop (H2) and its backups (X1)
  function gb(n){ return (n / 1e9).toFixed(n < 10e9 ? 1 : 0) + ' GB'; }
  function pLaptop(){
    var L = LAPTOP; if (!L) return pageFrame('Laptop', 'Checking…', '', '<section class="hi-card">' + empty('hard-drives', '', 'Asking the laptop…', '') + '</section>');
    var d = L.disk, word = { ok: 'Running', down: 'Not answering', key: 'Not taking Home it’s key', unlinked: 'Not linked', checking: 'Being checked' };
    var c1 = card('This laptop', cap(L.host || ''), (d ? meter('Disk', gb(d.free) + ' free of ' + gb(d.total), d.used * 100, d.used >= 0.9 ? 'alert' : '') : '')
      + (L.mem ? meter('Memory in use', gb(L.mem.total - L.mem.free) + ' of ' + gb(L.mem.total), (1 - L.mem.free / L.mem.total) * 100, '') : '')
      + ready(L.temp == null || L.temp < 85, L.temp == null ? 'Temperature unknown' : 'Temperature ' + L.temp + '°C', L.temp != null && L.temp >= 85 ? 'Running hot. Check that the fan isn’t blocked' : 'Fine')
      + ready(true, 'On for ' + minsWords(Math.round(L.uptime / 60)), 'Since it last started'), '', 'lp1');
    var c2 = card('Your apps', btn('quiet', 'What’s new', 'data-page="whatsnew"', 'sparkle', true), L.apps.map(function(a){ return ready(a.state === 'ok', a.name + (a.version ? ' ' + a.version : ''), (word[a.state] || a.state) + (a.since && a.state !== 'ok' ? ' since ' + at12(a.since) : ''), a.state === 'unlinked' || a.state === 'checking' ? 'is-waiting' : ''); }).join('')
      + (ME && ME.owner ? '<div class="hi-card__foot">' + btn('secondary hi-btn--block', armed('applink') ? 'Tap again to link them' : 'Link my apps', 'data-act="applink"', 'link') + '<p class="pg__quiet">Makes the keys Home it, Split it, Budget it and Drive it use to talk to each other, the same as ./apps link on the laptop. Run it again after a password reset.</p></div>' : ''), '', 'lp2');
    var b = L.backup, t = b.test;
    var c3 = card('Backups', '', ready(!!b.last, b.last ? 'Daily copy ' + H.fmtDate(b.last) : 'No daily copy yet', 'Kept on the laptop, 30 days')
      + ready(b.copyDir && b.copy === 'ok', b.copyDir ? (b.copy === 'ok' ? 'Copy off the laptop' + (b.newest && b.newest.copy ? ' ' + H.fmtDate(b.newest.copy) : '') : b.copy === 'fail' ? 'The copy off the laptop failed' : 'Copy off the laptop waiting') : 'No copy off the laptop', b.copyDir ? 'BACKUP_COPY_DIR' : 'Set BACKUP_COPY_DIR in home-it.env to a USB stick or a synced folder, so a dead disk doesn’t take the copies with it', b.copyDir ? '' : 'is-wrong')
      + ready(!!(t && t.ok), t ? (t.ok ? 'Restore test ' + H.fmtDate(H.ymd(new Date(t.at))) : 'Restore test failed') : 'Not tested yet', t ? (t.ok ? 'The ' + (t.from === 'copy' ? 'copy off the laptop' : 'daily copy') + ' from ' + H.fmtDate(t.day) + ' reads back: ' + t.people + (t.people === 1 ? ' person, ' : ' people, ') + t.items + ' things' : t.why) : 'Home it reads the newest copy back every morning', t ? '' : 'is-waiting')
      + '<div class="hi-card__foot">' + btn('secondary hi-btn--block', 'Test a restore now', 'data-act="restoretest"', 'arrows-clockwise') + '<p class="pg__quiet">Reads the copy the way a restore would and changes nothing. When the whole laptop is off, Cloudflare can email you: in its dashboard, Notifications, add “Tunnel health” for your tunnel.</p></div>', '', 'lp3');
    return pageFrame('Laptop', 'Checked ' + at12(L.at), btn('quiet', 'Check again', 'data-act="laptopload"', 'arrows-clockwise'), cols('1fr 1fr 1fr', c1 + c2 + c3));
  }
  // What's new in all four apps (X7)
  function pWhatsNew(){
    var A = NEWS; if (!A) return pageFrame('What’s new', '', '', '<section class="hi-card">' + empty('sparkle', '', 'Reading the notes…', '') + '</section>');
    var cards = A.map(function(a){ var n = a.notes[0]; return card(a.name, cap(a.installed ? 'You have ' + a.installed : ''), n ? '<p class="hi-caption">' + esc('v' + n.version + ' · ' + n.date) + '</p><p class="wn__lead">' + esc(n.lead) + '</p><ul class="pts__list">' + n.items.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      + (a.installed && n.version !== a.installed ? '<p class="pg__quiet">Newer than yours. The laptop updates by itself when a release is out.</p>' : '') : '<p class="pg__quiet">No notes found.</p>', '', 'wn' + a.id); }).join('');
    return pageFrame('What’s new', 'Home it, Split it, Budget it and Drive it', '', '<div class="hi-page__cols wn__cols">' + cards + '</div>');
  }

  // Settings: notifications, the iPhone glance and share sheet (H1, X4, X5)
  function pushSupported(){ return 'serviceWorker' in navigator && 'PushManager' in window; }
  function b64bytes(s){ var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function pushOn(){
    if (!pushSupported()) return Promise.reject(new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'On an iPhone, add Home it to the Home Screen first (Share, Add to Home Screen), open it from there, then turn this on.' : 'This browser can’t show notifications.'));
    return Notification.requestPermission().then(function(ok){
      if (ok !== 'granted') throw new Error('Notifications are blocked for Home it. Allow them in the phone’s settings.');
      return navigator.serviceWorker.register('sw.js').then(function(){ return navigator.serviceWorker.ready; }).then(function(reg){
        return reg.pushManager.getSubscription().then(function(sub){ return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64bytes(PUSH.key) }); });
      }).then(function(sub){ return api('api/push/subscribe', sub.toJSON()); }).then(function(j){ PUSH = j; ui.pushHere = true; toast(j.msg); render(); });
    });
  }
  function pushOff(){ return navigator.serviceWorker.ready.then(function(reg){ return reg.pushManager.getSubscription(); }).then(function(sub){ if (!sub) return; return api('api/push/unsubscribe', { endpoint: sub.endpoint }).then(function(j){ PUSH = j; return sub.unsubscribe(); }); }).then(function(){ ui.pushHere = false; render(); }); }
  function checkPushHere(){ if (!pushSupported() || DEMO) return; navigator.serviceWorker.getRegistration().then(function(reg){ return reg && reg.pushManager.getSubscription(); }).then(function(sub){ var v = !!sub; if (v !== ui.pushHere){ ui.pushHere = v; render(); } }, function(){}); }
  function pushCard(){
    var P = PUSH; if (!P) return card('Notifications', '', '<p class="pg__quiet">Loading…</p>');
    var here = MODE === 'phone' ? (ui.pushHere ? setting('This phone', 'Gets Home it’s notifications', swHtml(true, 'Notifications on this phone', 'data-act="pushoff"')) : setting('This phone', pushSupported() ? 'Turn on to get them here' : 'Add Home it to the Home Screen first', swHtml(false, 'Notifications on this phone', 'data-act="pushon"')))
      : '<p class="pg__quiet">' + (P.phones ? P.phones + (P.phones === 1 ? ' phone gets' : ' phones get') + ' them.' : 'No phone gets them yet.') + ' Turn them on from your phone: open Home it there, This phone, Notifications. On an iPhone, add Home it to the Home Screen first.</p>';
    return card('Notifications', P.phones ? btn('quiet', 'Send a test', 'data-act="pushtest"', 'bell-ringing', true) : '', here
      + P.kinds.map(function(k){ return setting(k.name, k.k === 'start' ? 'A few minutes before you leave: one tap opens Start car' : '', swHtml(k.on, k.name, 'data-act="pushkind" data-k="' + k.k + '" data-on="' + (k.on ? 0 : 1) + '"')); }).join(''), '', 'np');
  }
  function glanceScript(){
    var base = location.origin;
    return '// Home it glance for Scriptable (a free iPhone app). Paste your key below.\nconst KEY = "PASTE-YOUR-GLANCE-KEY";\nconst r = new Request("' + base + '/api/glance");\nr.headers = { Authorization: "Bearer " + KEY };\nconst g = await r.loadJSON();\nconst w = new ListWidget();\nw.backgroundColor = new Color("#12100e");\nconst line = (t, size, op) => { const x = w.addText(t); x.font = Font.semiboldSystemFont(size); x.textColor = new Color("#f5f1e8", op || 1); };\nif (g.hidden) line("Hidden: company mode", 14);\nelse {\n  if (g.safe) line(g.safe, 22); if (g.safe) line("safe to spend", 11, 0.6);\n  if (g.nextBill) line(g.nextBill.text, 12);\n  if (g.owed) line((g.owe ? "You owe " : "Owed ") + g.owed, 12);\n}\nif (g.nextShift) line("Work " + g.nextShift.text, 12);\nif (g.points != null) line(g.points + " points this week", 11, 0.6);\nw.refreshAfterDate = new Date(Date.now() + 15 * 60e3);\nScript.setWidget(w); Script.complete();';
  }
  function keysCard(){
    var K = KEYS || {}, nk = ui.newKey;
    var row = function(kind, name, note){ var x = K[kind]; return setting(name, x ? 'Made ' + H.fmtDate(H.ymd(new Date(x.at))) + (x.used ? ' · last used ' + H.fmtDate(H.ymd(new Date(x.used))) : ' · not used yet') : note,
      '<span class="pg__ctl">' + btn('secondary', x ? 'New key' : 'Make a key', 'data-act="keymake" data-k="' + kind + '"', '', true) + (x ? iconBtn('trash', 'Remove the ' + name + ' key', 'data-act="keydrop" data-k="' + kind + '"', true) : '') + '</span>'); };
    var shown1 = nk ? '<div class="hi-notice"><div class="hi-notice__text"><p class="hi-notice__title">Your new ' + (nk.kind === 'glance' ? 'glance' : 'add') + ' key. Copy it now: it isn’t shown again.</p><code class="mu__code">' + esc(nk.key) + '</code></div>' + btn('secondary', 'Copy', 'data-act="copy" data-v="' + esc(nk.key) + '"', 'copy', true) + '</div>' : '';
    return card('iPhone', '', shown1
      + row('glance', 'Home Screen glance', 'Safe to spend, the next bill, your next shift, who owes you. Read only')
      + '<p class="pg__quiet">In the free Scriptable app, make a script, paste this in, put your key in it, then add a Scriptable widget to the Home Screen and pick the script.</p>' + btn('quiet', 'Copy the script', 'data-act="copy" data-v="' + esc(glanceScript()) + '"', 'copy', true)
      + row('add', 'Add from the Share sheet', 'Adds a to-do, a shopping item or an Inbox note. Can’t read or change anything else')
      + '<p class="pg__quiet">In Shortcuts: new shortcut, Show in Share Sheet on, receive Text. Add “Get Contents of URL”: ' + esc(location.origin) + '/api/quick, Method POST, header Authorization = Bearer and your key, Request Body JSON with t = Shortcut Input and list = todo (or shop, or inbox). Name it “Add to Home it”. Split it and Budget it have their own.</p>', '', 'ik');
  }
  function setPhoneSet(){ return cols('1fr 1fr', pushCard() + keysCard()); }

  // Settings, Pay: the rules that make the pay match the stub (H3)
  function payCard(){
    var s = S.settings, X = X3 || {};
    return card('Pay rules', '', '<label class="hi-field"><span class="hi-field__label">Pay rate, per hour</span><input class="hi-field__input" type="number" min="0" max="1000" step="0.25" inputmode="decimal" data-setting="rate" value="' + esc(s.rate || '') + '" placeholder="18.00"><span class="hi-field__hint">Before tax. Pay shows once it’s set</span></label>'
      + setting('Unpaid break', 'Taken off each long shift', stepperHtml('brk', +s.brk || 0, 'min', 0, 120, 15, 'Unpaid break', 'paystep'))
      + setting('On shifts longer than', '', stepperHtml('brkAfter', s.brkAfter == null ? 5 : +s.brkAfter, 'h', 0, 12, 0.5, 'On shifts longer than', 'paystep'))
      + setting('Overtime after', 'Time and a half past this many hours a week. 0 is off', stepperHtml('otAfter', +s.otAfter || 0, 'h', 0, 80, 1, 'Overtime after', 'paystep'))
      + setting('Ontario public holidays', 'Time and a half for hours worked, plus public holiday pay', swHtml(s.holPay !== 'off', 'Public holiday pay', 'data-act="tog" data-k="holPay"'))
      + '<label class="hi-field"><span class="hi-field__label">A payday</span><input class="hi-field__input" type="date" data-setting="payDay" value="' + esc(s.payDay || '') + '"><span class="hi-field__hint">Any one, past or coming. Budget it’s payday wins when it knows one</span></label>'
      + '<div class="hi-field"><span class="hi-field__label">Pay comes</span>' + segHtml('payEvery', [['week', 'Weekly'], ['2weeks', 'Every 2 weeks'], ['semi', 'Twice a month'], ['month', 'Monthly']], s.payEvery || '2weeks', 'Pay comes') + '</div>'
      + (X.at ? '<p class="pg__quiet">' + esc(X.ok ? 'Budget it: ' + X.text : 'Budget it didn’t take your hours: ' + X.why) + '</p>' : ''), '', 'pr');
  }

  // Photos behind the idle clock (H12)
  function photoNow(){
    if (!PHOTOS || !PHOTOS.length || S.settings.photos === 'off' || level() !== 'open' || company()) return '';
    var each = (+S.settings.photoMins || 5) * 60e3; return PHOTOS[Math.floor(Date.now() / each) % PHOTOS.length];
  }
  function photosCard(){
    var list = PHOTOS || [];
    var grid = list.length ? '<div class="ph__grid">' + list.slice(-12).reverse().map(function(id){ return '<div class="ph__item"><img src="photo/' + esc(id) + '" alt="" loading="lazy">' + iconBtn(armed('phdel' + id) ? 'warning' : 'trash', armed('phdel' + id) ? 'Tap again to remove' : 'Remove this photo', 'data-act="phdel" data-v="' + esc(id) + '"', true) + '</div>'; }).join('') + '</div>' : '<p class="pg__quiet">No photos yet.</p>';
    return card('Photos on the bedroom screen', cap(list.length ? list.length + ' photo' + (list.length === 1 ? '' : 's') : ''), setting('Behind the idle clock', 'Never at night or while the screen is held back', swHtml(S.settings.photos !== 'off', 'Photos on the idle clock', 'data-act="tog" data-k="photos"'))
      + setting('Each photo stays', '', stepperHtml('photoMins', +S.settings.photoMins || 5, 'min', 1, 60, 1, 'Each photo stays', 'photostep'))
      + '<label class="hi-btn hi-btn--secondary hi-btn--block ph__add">' + ico('folder-simple') + 'Add photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-photos hidden></label>' + grid, '', 'ph');
  }
  // Share my week (H6)
  function shareCard(){
    var X = PEOPLE; if (!X) return '';
    if (!X.people.length) return card('Share my week', '', '<p class="pg__quiet">Once someone else has their own Home it sign-in here (Settings, Who’s home, Invite), you can show your shifts and plans beside theirs on Week.</p>');
    return card('Share my week', '', '<div class="hi-field"><span class="hi-field__label">Show my shifts and plans on</span>' + chipsHtml('share', [['', 'Nobody']].concat(X.people.map(function(p){ return [p.id, p.name + '’s Week']; })), X.shareWith || '', 'Share my week with') + '</div>'
      + (X.mine ? '<p class="pg__quiet">' + esc(X.mine) + ' shares their week with you: it shows on your Week in a second colour.</p>' : '<p class="pg__quiet">Only your shifts and your own events are shown, never your money or lists.</p>'), '', 'sw');
  }
  // Away for days (H11), under Settings, TV, PS5 and away
  function awayDaysCard(){
    return card('Away for days', '', '<p class="pg__quiet">After a whole day away:</p>'
      + setting('Lights that look lived-in', 'All lights on soon after sunset, off around 10:30, a little different each night', swHtml(S.settings.awayLights === 'on', 'Lights that look lived-in', 'data-act="tog" data-k="awayLights"'))
      + setting('All fine at home', 'A note on your phone at 6 PM: lights, weather warnings, your apps', swHtml(S.settings.awayNote !== 'off', 'All fine at home note', 'data-act="tog" data-k="awayNote"'))
      + setting('Quiet alarms', 'Alarms and reminders don’t ring in the empty house. Timers still do', swHtml(S.settings.awayQuiet !== 'off', 'Quiet alarms while away', 'data-act="tog" data-k="awayQuiet"')), '', 'ad');
  }
  // The phone: "Start the car?" from the notification (H4). Two taps, as always: nothing starts by itself.
  function carAskSheet(){
    var sh = V && V.shift && (V.phase === 'before' || V.phase === 'soon') ? V.shift : null, plan = CAR && CAR.plan;
    return sheetWrap('ca', 'Start the car?', (sh ? 'Leave at ' + H.fmtTime(H.hhmm(V.leaveM)) + ' for your ' + H.fmtTime(sh.start) + ' shift. ' : '') + (plan ? 'It warms up for ' + plan.minutes + ' min to ' + plan.temp + '°, then shuts off.' : 'It warms up, then shuts off.'),
      '', btn('secondary', 'Not now', 'data-close') + btn('primary', 'Start car', 'data-act="cstart"', 'car-profile'));
  }

  function upPhotos(files){
    if (!files.length) return;
    toast('Adding ' + files.length + ' photo' + (files.length === 1 ? '' : 's') + '…');
    files.reduce(function(p, f){ return p.then(function(){ return fetch('api/photos', { method: 'POST', headers: { 'Content-Type': f.type || 'application/octet-stream' }, body: f, credentials: 'same-origin' })
      .then(function(r){ return r.json().then(function(j){ if (!r.ok) throw new Error(j.error || 'That photo didn’t go'); PHOTOS = j.photos; }); }); }); }, Promise.resolve())
      .then(function(){ toast('Added to the bedroom screen'); render(); }, oops);
  }

  // ---------- sheets: one small job over the screen ----------
  function sheetWrap(id, title, note, inner, keys, cls){
    return '<div class="hi-scrim" data-close></div><div class="hi-sheet' + (cls ? ' ' + cls : '') + '" role="dialog" aria-modal="true" aria-labelledby="sh-' + id + '"><div><h2 class="hi-sheet__title" id="sh-' + id + '">' + esc(title) + '</h2>' + (note ? '<p class="hi-sheet__note">' + esc(note) + '</p>' : '') + '</div>' + inner + (keys ? '<div class="hi-sheet__keys">' + keys + '</div>' : '') + '</div>';
  }
  function findTodo(k, id){ return (S.lists[k] || []).filter(function(x){ return x.id === id; })[0]; }
  function usualShifts(){
    var seen = {}, out = [];
    (S.rules || []).concat((S.shifts || []).slice(-40).reverse()).forEach(function(x){ var key = x.start + x.end + (x.place || 'Work'); if (!seen[key] && out.length < 4){ seen[key] = 1; out.push(x); } });
    return out;
  }
  function sheetHtml(){
    var sh = ui.sheet;
    if (sh === 'todo'){
      var lists = H.listKeys(S).slice(0, 3);
      return '<div class="hi-scrim" data-close></div><form class="hi-sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t" data-form="todo"><div><h2 class="hi-sheet__title" id="sh-t">New to-do</h2><p class="hi-sheet__note">It stays on your to-do list until you tick it</p></div>'
        + '<label class="hi-field"><span class="hi-field__label">What needs doing</span><input class="hi-field__input" name="t" data-f="t" value="' + esc(fv('t', '')) + '" autocomplete="off" maxlength="80" required></label>'
        + '<div class="hi-field"><span class="hi-field__label">Which list</span>' + segHtml('list', lists.map(function(k){ return [k, H.listName(S, k)]; }), fv('list', 'today'), 'Which list') + '</div>'
        + '<div class="hi-field"><span class="hi-field__label">Priority</span>' + prioSeg('f', fv('prio', 'med')) + '</div>'
        + '<div class="hi-sheet__keys"><button type="button" class="hi-btn hi-btn--secondary" data-close>Cancel</button><button class="hi-btn hi-btn--primary">' + ico('plus', 'bold') + 'Add to-do</button></div></form>';
    }
    if (sh === 'more') return '<div class="hi-scrim" data-close></div><div class="hi-sheet hi-sheet--more" role="dialog" aria-modal="true" aria-labelledby="sh-m"><div class="more__headrow"><h2 class="hi-sheet__title" id="sh-m">More</h2><button class="hi-btn hi-btn--quiet hi-btn--icon" data-close aria-label="Close">' + ico('check', 'bold') + '</button></div>' + moreHtml() + '</div>';
    if (sh === 'apps') return appsSheet();
    if (sh === 'ring') return ringSheet();
    if (sh === 'pin') return pinSheet();
    if (sh === 'check') return checkSheet();
    if (sh === 'earlier'){
      var ea = earlierAsk(); if (!ea) return '';
      return sheetWrap('ea', 'Wake ' + ea.min + ' minutes earlier?', ea.why + ' around the time you leave for your ' + H.fmtTime(ea.start) + ' shift. The alarm is set for ' + at12(ea.at) + '.', '',
        btn('secondary', 'No, keep ' + at12(ea.at), 'data-act="earlier" data-v="0"') + btn('primary', 'Yes, ' + at12(ea.at - ea.min * 60e3), 'data-act="earlier" data-v="1"', 'alarm'));
    }
    if (sh === 'sound'){
      var sp = SOUND && SOUND.playing, sk = fv('sndk', sp ? sp.kind : (store.get('sound') || 'rain')), sm = +fv('sndm', +store.get('soundmin') || 30);
      return sheetWrap('snd', 'Sleep sound', 'Plays through the laptop’s speakers and fades out at the end',
        '<div class="hi-field"><span class="hi-field__label">Sound</span>' + chipsHtml('sndk', ((SOUND && SOUND.kinds) || []).map(function(k){ return [k.id, k.name]; }), sk, 'Sound') + '</div>'
        + '<div class="hi-field"><span class="hi-field__label">For</span>' + chipsHtml('sndm', [[15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours'], [480, 'All night']], sm, 'How long') + '</div>'
        + (sp ? '<p class="pg__quiet">' + esc(sp.name + ' is playing until ' + at12(sp.until) + '.') + '</p>' : '')
        + (S.settings.voice !== 'off' && (DEMO || ME.laptop) ? '<p class="pg__quiet">Or say “' + esc(wakeWord()) + ', play rain sounds for an hour”.</p>' : ''),
        (sp ? btn('secondary', 'Stop', 'data-act="sndstop"', 'pause') : btn('secondary', 'Close', 'data-close')) + btn('primary', sp ? 'Change' : 'Play', 'data-act="sndplay"', 'play'));
    }
    if (sh === 'cal'){
      var cx = (S.cals || []).filter(function(y){ return y.id === ui.f.calid; })[0]; if (!cx) return '';
      return sheetWrap('cl', 'Calendar', 'Its name and colour on Today and in your week', input('cname', 'Name', fv('cname', cx.name), 'maxlength="24"') + '<div class="hi-field"><span class="hi-field__label">Colour</span>' + colorPicks('ccolor', fv('ccolor', cx.color)) + '</div>',
        btn('secondary', 'Cancel', 'data-close') + btn('primary', 'Save', 'data-act="calsave"', 'check'));
    }
    if (sh === 'scalso'){
      var scx = ((LIGHTS || {}).saved || []).filter(function(y){ return y.id === ui.f.scid; })[0]; if (!scx) return '';
      var tvv = fv('sctv', ''), muv = fv('scmu', ''), tapps = ((DEV || {}).apps || []).slice(0, 6);
      return sheetWrap('sa', scx.name, 'What else this scene does, after the lights',
        (DEV && DEV.tv ? '<div class="hi-field"><span class="hi-field__label">TV</span>' + chipsHtml('sctv', [['', 'Leave it'], ['on', 'On'], ['off', 'Off']].concat(tapps.map(function(a){ return ['app:' + a.id, 'Open ' + a.name]; })), tvv, 'TV') + '</div>' : '')
        + '<div class="hi-field"><span class="hi-field__label">Music</span>' + chipsHtml('scmu', [['', 'Leave it'], ['pause', 'Pause'], ['play', 'Play']], muv, 'Music') + '</div>'
        + (muv === 'play' ? input('scq', 'What to play', fv('scq', ''), 'maxlength="60" placeholder="My chill playlist"', 'Leave it empty to carry on what was playing') : ''),
        btn('secondary', 'Cancel', 'data-close') + btn('primary', 'Save', 'data-act="scalso"', 'check'));
    }
    if (sh === 'prompt'){
      var pr = ((ASSIST && ASSIST.prompts) || []).filter(function(y){ return y.name === ui.f.pr; })[0]; if (!pr) return '';
      return sheetWrap('pr', pr.title, pr.description, '<pre class="as__text" tabindex="0">' + esc(pr.text) + '</pre>', btn('secondary', 'Close', 'data-close') + btn('primary', 'Copy', 'data-act="prcopy" data-v="' + esc(pr.name) + '"', 'copy'), 'pg__wsheet');
    }
    if (sh === 'rout'){
      var rk = fv('rk', 'time'), rthen = fv('rthen', []), radd = fv('radd', ''), sv = (LIGHTS || {}).saved || [];
      var whenF = rk === 'time' ? '<div class="hi-field"><span class="hi-field__label">At</span><input class="hi-field__input hi-field__input--time pg__time" type="time" data-f="rat" value="' + esc(fv('rat', '18:00')) + '"></div><div class="hi-field"><span class="hi-field__label">On these days</span>' + dayChips('rdays', fv('rdays', [0, 1, 2, 3, 4, 5, 6])) + '</div>'
        : rk === 'sunset' ? setting('Minutes from sunset', 'Below zero is before sunset', stepperHtml('roff', fv('roff', 0), 'min', -90, 90, 10, 'Minutes from sunset'))
        : rk === 'shift' ? setting('Minutes before the shift starts', '', stepperHtml('rbefore', fv('rbefore', 60), 'min', 5, 180, 5, 'Minutes before the shift')) : '';
      var steps = rthen.map(function(a, i){ return '<div class="hi-setting"><span>' + esc(thenWords(a)) + '</span><span class="pg__ctl">' + iconBtn('trash', 'Remove this step', 'data-act="rstepdel" data-v="' + i + '"', true) + '</span></div>'; }).join('');
      var addF = rthen.length >= 4 ? '' : '<div class="hi-field"><span class="hi-field__label">' + (rthen.length ? 'And then' : 'Do this') + '</span>' + chipsHtml('radd', [['scene', 'Run a scene'], ['lights', 'Lights off'], ['music', 'Play music'], ['say', 'Say something'], ['inbox', 'Inbox note']], radd, 'What it does') + '</div>'
        + (radd === 'scene' ? (sv.length ? '<div class="hi-chips">' + sv.map(function(x){ return '<button class="hi-chip" type="button" data-act="rstep" data-k="scene" data-v="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '<p class="pg__quiet">Save a scene first, from Colour and timer on the Room screen.</p>')
          : radd && radd !== 'lights' ? '<div class="pg__inline">' + input('radv', radd === 'music' ? 'What to play' : radd === 'say' ? 'What the laptop says' : 'The note', fv('radv', ''), 'maxlength="' + (radd === 'music' ? 60 : 140) + '" placeholder="' + (radd === 'music' ? 'My chill playlist' : radd === 'say' ? 'Time to start dinner' : 'Take the bins out') + '"') + btn('secondary', 'Add', 'data-act="rstep" data-k="' + radd + '"') + '</div>' : '');
      return sheetWrap('rt', ui.f.rid ? 'Change routine' : 'New routine', 'When this happens, do that. Never the car.',
        input('rname', 'Name', fv('rname', ''), 'maxlength="30" placeholder="Evening lights"')
        + '<div class="hi-field"><span class="hi-field__label">When</span>' + chipsHtml('rk', [['time', 'At a time'], ['sunset', 'Sunset'], ['home', 'I get home'], ['leave', 'I leave'], ['alarm', 'My alarm rings'], ['shift', 'Before a shift']], rk, 'When') + '</div>' + whenF
        + (rk === 'time' || rk === 'sunset' ? setting('Only when I’m home', '', swHtml(fv('rhome', false), 'Only when I’m home', 'data-act="f" data-k="rhome" data-v="' + !fv('rhome', false) + '"')) : '')
        + (steps ? '<div class="hi-field"><span class="hi-field__label">It does</span><div>' + steps + '</div></div>' : '') + addF,
        (ui.f.rid ? btn(armed('rdel') ? 'danger' : 'quiet', armed('rdel') ? 'Tap again' : 'Remove', 'data-act="rdel"', 'trash') + btn('secondary', 'Run now', 'data-act="rrun"', 'play') : btn('secondary', 'Cancel', 'data-close')) + btn('primary', 'Save', 'data-act="rsave"', 'check'), 'pg__wsheet rt');
    }
    if (sh === 'timer') return '<div class="hi-scrim" data-close></div><div class="hi-sheet pg__tsheet" role="dialog" aria-modal="true" aria-label="Kitchen timer">' + timerCard(true) + (TM ? '<button class="hi-btn hi-btn--quiet hi-btn--block" type="button" data-close>Close</button>' : '') + '</div>';
    if (sh === 'newlist') return sheetWrap('nl', 'New list', 'Up to 8 of your own, like Weekend trip or Hardware store', input('lname', 'Name', fv('lname', ''), 'maxlength="24" placeholder="Weekend trip"'),
      btn('secondary', 'Cancel', 'data-close') + btn('primary', 'Add list', 'data-act="lnew"', 'plus'));
    if (sh === 'tedit'){
      var x = findTodo(ui.f.ek, ui.f.eid); if (!x) return '';
      return sheetWrap('te', 'Edit to-do', 'In ' + H.listName(S, ui.f.ek), input('et', 'What', fv('et', x.t), 'maxlength="80"')
        + '<div class="hi-field"><span class="hi-field__label">List</span>' + chipsHtml('elist', H.listKeys(S).map(function(k){ return [k, H.listName(S, k)]; }), fv('elist', ui.f.ek), 'List') + '</div>'
        + '<div class="hi-field"><span class="hi-field__label">Repeats</span>' + segHtml('erep', [['', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week']], fv('erep', x.rep || ''), 'Repeats') + '</div>'
        + '<div class="hi-field"><span class="hi-field__label">Priority</span>' + prioSeg('f', fv('prio', H.prio(x))) + '</div>',
        btn(armed('tdel') ? 'danger' : 'quiet', armed('tdel') ? 'Tap again' : 'Remove', 'data-act="tdel"', 'trash') + btn('primary', 'Save', 'data-act="tsave"', 'check'));
    }
    if (sh === 'shift'){
      var id = ui.f.sid, wk = H.week(S, ui.f.sday0 || weekDate()), shs = id ? H.shiftsOn(S, ui.f.sday0).filter(function(y){ return y.id === id; })[0] : null;
      var day = fv('sday', ui.f.sday0), st = fv('sst', shs ? shs.start : '09:00'), en = fv('sen', shs ? shs.end : '17:00'), place = fv('splace', shs ? shs.place : (usualShifts()[0] || {}).place || 'Work');
      var leave = H.fmtTime(H.hhmm(H.mins(st) - (S.settings.travel || 0)));
      var dayBtns = wk.days.map(function(d, i){ var on = d.date === day; return '<button class="hi-day' + (on ? ' is-on' : '') + '" type="button" aria-pressed="' + on + '" aria-label="' + esc(H.fmtDate(d.date, true)) + '" data-act="f" data-k="sday" data-v="' + d.date + '">' + 'MTWTFSS'[i] + '<small>' + +d.date.slice(8) + '</small></button>'; }).join('');
      var us = usualShifts();
      return sheetWrap('sh', shs ? 'Change shift' : 'Add a shift', shs && shs.rule ? 'A weekly shift. Changes apply from this day on.' : H.fmtDate(day, true),
        '<div class="hi-field"><span class="hi-field__label">Day</span><div class="hi-alarm__days pg__days">' + dayBtns + '</div></div>'
        + '<div class="pg__two"><label class="hi-field"><span class="hi-field__label">Starts</span><input class="hi-field__input hi-field__input--time" type="time" data-f="sst" value="' + esc(st) + '"></label><label class="hi-field"><span class="hi-field__label">Ends</span><input class="hi-field__input hi-field__input--time" type="time" data-f="sen" value="' + esc(en) + '"></label></div>'
        + input('splace', 'Place', place, 'maxlength="40"')
        + (us.length && !shs ? '<div class="hi-field"><span class="hi-field__label">Usual shifts</span><div class="hi-chips" role="group" aria-label="Usual shifts">' + us.map(function(u){ var on = u.start === st && u.end === en && (u.place || 'Work') === place; return '<button class="hi-chip" type="button" aria-pressed="' + on + '" data-act="usual" data-v="' + u.start + '|' + u.end + '|' + esc(u.place || 'Work') + '">' + hm(u.start)[0] + ' – ' + hm(u.end)[0] + (u.place && u.place !== 'Work' ? ' · ' + esc(u.place) : '') + '</button>'; }).join('') + '</div></div>' : '')
        + (shs ? '' : setting('Every week', 'Leave by ' + leave + ', from your ' + (S.settings.travel || 0) + ' min travel time', swHtml(fv('srep', false), 'Every week', 'data-act="f" data-k="srep" data-v="' + !fv('srep', false) + '"'))),
        (shs ? (shs.rule ? btn(armed('sdel1') ? 'danger' : 'quiet', armed('sdel1') ? 'Tap again' : 'Not this day', 'data-act="sdel1"', 'trash') + btn(armed('sdelall') ? 'danger' : 'quiet', armed('sdelall') ? 'Tap again' : 'Stop repeating', 'data-act="sdelall"')
          : btn(armed('sdel1') ? 'danger' : 'quiet', armed('sdel1') ? 'Tap again' : 'Remove', 'data-act="sdel1"', 'trash')) : btn('secondary', 'Cancel', 'data-close'))
        + btn('primary', shs ? 'Save' : 'Add shift', 'data-act="ssave2"', shs ? 'check' : 'plus'), 'pg__wsheet');
    }
    if (sh === 'carask') return CAR && CAR.linked ? carAskSheet() : '';
    if (sh === 'carstart'){
      var plan = Object.assign({}, CAR && CAR.plan || {}), p = CAR && CAR.prefs || {};
      var v = function(k){ return fv('c_' + k, plan[k]); };
      return sheetWrap('cs', 'Change this start', (plan.why ? plan.why + ' ' : '') + 'Changes here are for this start only. After it, the weather picks again.',
        '<div>' + setting('Run for', '', stepperHtml('c_minutes', v('minutes') || 5, 'min', 2, 8, 1, 'Run for')) + setting('Heat to', '', stepperHtml('c_temp', v('temp') || 21, '°', 16, 28, 1, 'Heat to'))
        + setting('Front defrost', '', swHtml(v('defrost'), 'Front defrost', 'data-act="f" data-k="c_defrost" data-v="' + !v('defrost') + '"'))
        + setting('Rear window', '', swHtml(v('rear'), 'Rear window', 'data-act="f" data-k="c_rear" data-v="' + !v('rear') + '"'))
        + (p.wheel ? setting('Heated wheel', '', swHtml(v('wheel'), 'Heated wheel', 'data-act="f" data-k="c_wheel" data-v="' + !v('wheel') + '"')) : '') + '</div>'
        + (p.seats || p.vented ? '<div class="hi-field"><span class="hi-field__label">' + (CAR.passenger ? 'Front seats (' + esc(CAR.passenger.name) + '’s only when their phone is home)' : 'Your seat') + '</span>' + chipsHtml('c_seats', [['off', 'Off']].concat(p.seats ? [['low', 'Warm'], ['high', 'Hot']] : []).concat(p.vented ? [['medium cool', 'Cool']] : []), v('seats') || 'off', 'Seats') + '</div>' : ''),
        btn('secondary', 'Cancel', 'data-close') + btn('primary', 'Start car', 'data-act="cstart"', 'car-profile'));
    }
    if (sh === 'lightc'){
      var L = LIGHTS || { bulbs: [], rooms: [], scenes: {} }, lt = fv('lt', 'all');
      var targets = [['all', 'All lights']].concat((L.rooms || []).map(function(r){ return ['room:' + r, r]; })).concat(bulbs().filter(function(y){ return !y.gone; }).map(function(y){ return ['mac:' + y.mac, y.name]; }));
      var scenes = TOP_SCENES.filter(function(id){ return L.scenes && L.scenes[id]; });
      if (fv('allsc', false) && L.scenes) scenes = Object.keys(L.scenes).map(Number);
      return sheetWrap('lc', 'Colour and timer', 'Picks change the lights right away',
        '<div class="hi-field"><span class="hi-field__label">Which lights</span>' + chipsHtml('lt', targets, lt, 'Which lights') + '</div>'
        + '<div class="hi-field"><span class="hi-field__label">White</span><div class="hi-chips hi-chips--even">' + WHITES.map(function(w){ return '<button class="hi-chip" type="button" data-act="lset" data-k="temp" data-v="' + w[0] + '">' + w[1] + '</button>'; }).join('') + '</div></div>'
        + '<div class="hi-field"><span class="hi-field__label">Colour</span><div class="pg__swatches">' + Object.keys(SWATCH).map(function(c){ return '<button class="pg__swatch" type="button" style="background:' + SWATCH[c] + '" aria-label="' + c + '" data-act="lset" data-k="color" data-v="' + c + '"></button>'; }).join('') + '</div></div>'
        + (scenes.length ? '<div class="hi-field"><span class="hi-field__label">Scenes</span><div class="hi-chips">' + scenes.map(function(id){ return '<button class="hi-chip" type="button" data-act="lset" data-k="scene" data-v="' + id + '">' + esc(L.scenes[id]) + '</button>'; }).join('') + '<button class="hi-chip" type="button" data-act="f" data-k="allsc" data-v="' + !fv('allsc', false) + '">' + (fv('allsc', false) ? 'Fewer' : 'More') + '</button></div></div>' : '')
        + '<div class="hi-field"><span class="hi-field__label">Your scenes</span>' + ((L.saved || []).length ? '<div class="hi-chips">' + L.saved.map(function(x){ return fv('scrm', false) ? '<button class="hi-chip" type="button" data-act="scdel" data-v="' + esc(x.id) + '" aria-label="Remove ' + esc(x.name) + '">' + ico('trash', '', 'hi-ico--sm') + esc(x.name) + '</button>' : '<button class="hi-chip" type="button" data-act="scrun" data-v="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '<button class="hi-chip" type="button" data-act="f" data-k="scrm" data-v="' + !fv('scrm', false) + '">' + (fv('scrm', false) ? 'Done removing' : 'Remove one') + '</button></div>' : '')
          + '<form class="pg__inline" data-act-form="scsave"><label class="hi-field"><input class="hi-field__input" data-f="scname" value="' + esc(fv('scname', '')) + '" placeholder="Movie, Reading, Dinner" aria-label="Name for a new scene" maxlength="24" autocomplete="off"><span class="hi-field__hint">Set the lights how you like them, then save them under a name. Same name again replaces it.</span></label><button class="hi-btn hi-btn--secondary">Save</button></form></div>'
        + '<div class="hi-field"><span class="hi-field__label">Turn off later</span><div class="hi-chips">' + [15, 30, 60].map(function(m){ return '<button class="hi-chip" type="button" data-act="lsleep" data-v="' + m + '">In ' + m + ' min</button>'; }).join('') + '</div></div>' + sleepLine(),
        btn('primary', 'Done', 'data-close', 'check'), 'pg__lsheet');
    }
    if (sh === 'tv'){
      var D = DEV || {}, apps = (D.apps || []).slice(0, 8);
      return sheetWrap('tvs', 'TV', DEV && DEV.tv ? esc(DEV.tv.name || 'Samsung TV') : '',
        (apps.length ? '<div class="hi-field"><span class="hi-field__label">Open</span><div class="pg__apps">' + apps.map(function(a){ return btn('secondary', a.name, 'data-act="tvapp" data-v="' + esc(a.id) + '"'); }).join('') + '</div></div>' : '')
        + '<div class="hi-field"><span class="hi-field__label">Input</span><div class="hi-chips">' + [1, 2, 3, 4].map(function(n){ return '<button class="hi-chip" type="button" data-act="tvin" data-v="' + n + '">HDMI ' + n + '</button>'; }).join('') + '</div></div>',
        btn('primary', 'Done', 'data-close', 'check'));
    }
    if (sh === 'ib'){
      var it = (S.inbox || []).filter(function(y){ return y.id === ui.f.ib; })[0]; if (!it) return '';
      return sheetWrap('ibs', it.t, it.note || '', '<div class="hi-field"><span class="hi-field__label">Priority</span>' + prioSeg('ibprio', H.prio(it)) + '</div>',
        btn(armed('ibdel') ? 'danger' : 'quiet', armed('ibdel') ? 'Tap again' : 'Remove', 'data-act="ibdel"', 'trash') + btn('secondary', 'Make it a to-do', 'data-act="ibtodo"', 'check-circle') + btn('primary', 'Close', 'data-close'), 'ibs');
    }
    if (sh === 'bulb'){
      var b = bulbs().filter(function(y){ return y.mac === ui.f.mac; })[0]; if (!b) return '';
      var rooms = ((LIGHTS && LIGHTS.rooms) || []).concat(['Bedroom', 'Living room', 'Kitchen', 'Hallway']).filter(function(r, i, a){ return a.indexOf(r) === i; });
      return sheetWrap('bu', 'Light', b.gone ? 'Not answering right now' : 'Tap Blink to see which one it is', input('bname', 'Name', fv('bname', b.name), 'maxlength="24"')
        + '<div class="hi-field"><span class="hi-field__label">Room</span>' + chipsHtml('broom', rooms.map(function(r){ return [r, r]; }), fv('broom', b.room || ''), 'Room') + '</div>' + input('broom', 'Or a new room', rooms.indexOf(fv('broom', b.room || '')) < 0 ? fv('broom', '') : '', 'maxlength="24"'),
        btn(armed('bforget') ? 'danger' : 'quiet', armed('bforget') ? 'Tap again' : 'Remove', 'data-act="bforget"', 'trash') + btn('secondary', 'Blink', 'data-act="blink"', 'lightbulb') + btn('primary', 'Save', 'data-act="bsave"', 'check'));
    }
    return '';
  }

  // ---------- draw ----------
  var PAGEFN = { points: pPoints, weekahead: pWeekAhead, sleep: pSleep, laptop: pLaptop, whatsnew: pWhatsNew, lists: pLists, week: pWeek, pay: pPay, event: pEvent, inbox: pInbox, weather: pWeather, car: pCar, carlink: pCarLink, money2: pMoney2, settings: pSettings, phone: pPhone };
  // The " · " between details never ends a line or starts the next one: each detail becomes a piece that wraps whole.
  function wholeDetails(rootEl){
    var els = rootEl.querySelectorAll('.hi-money__note, .hi-notice__note, .hi-shift small, .hi-setting__note, .pg__quiet');
    for (var i = 0; i < els.length; i++){
      var el = els[i]; if (el.textContent.indexOf(' · ') < 0 || el.querySelector('.hi-dots')) continue;
      var parts = [document.createElement('span')], kids = Array.prototype.slice.call(el.childNodes);
      kids.forEach(function(n){
        if (n.nodeType === 3) n.textContent.split(' · ').forEach(function(b, k){ if (k) parts.push(document.createElement('span')); if (b.trim()) parts[parts.length - 1].appendChild(document.createTextNode(b)); });
        else parts[parts.length - 1].appendChild(n);
      });
      var box = document.createElement('span'); box.className = 'hi-dots';
      parts.forEach(function(x){ if (x.childNodes.length) box.appendChild(x); });
      el.textContent = ''; el.appendChild(box);
    }
  }
  // A list marked data-fit shows only the rows that fit whole; the foot beside it says how many more there are.
  function fitRows(rootEl){
    var lists = rootEl.querySelectorAll('[data-fit]');
    for (var i = 0; i < lists.length; i++){
      var box = lists[i], kids = box.children, end = box.getBoundingClientRect().bottom, hidden = 0;
      for (var k = 0; k < kids.length; k++){ if (kids[k].getBoundingClientRect().bottom > end + 0.5){ kids[k].hidden = true; hidden++; } }
      var shown = kids.length - hidden; if (shown > 0 && shown < kids.length) kids[shown - 1].classList.add('is-last');
      var more = box.parentNode.querySelector('[data-fit-more]');
      if (more){ var rest = (+more.getAttribute('data-all') || kids.length) - shown; more.textContent = rest > 0 ? ' · ' + rest + ' more in Budget it' : ''; }
    }
  }
  function render(){
    if (!S || ui.dragging) return;
    // a finger on the screen, or a list still gliding after a swipe: redraw a moment later, so the swipe isn't cut short
    if (MODE === 'display' && (ui.holding || Date.now() - (ui.scrollAt || 0) < 350)){ if (!ui.later) ui.later = setTimeout(function(){ ui.later = 0; render(); }, 400); return; }
    view();
    if (ui.page && !PAGEFN[ui.page]) ui.page = null;
    if (MODE === 'phone' && ui.page && ui.page !== 'phone'){ ui.page = null; ui.stack = []; }   // the other pages are on the bedroom screen only
    var lv = level(), asleep = sleeping(), idle = !asleep && lv !== 'locked' && idleNow();
    var held = lv === 'house' && (ui.page ? !!HELD[ui.page] : ui.screen === 'money');
    if (asleep) ui.sheet = null;   // a sheet nobody touched for a while closes when the night clock comes up
    // the laptop's own screen: its backlight goes down on the idle and night clocks and back up on a tap
    // At bedtime with every light (and the TV) off, it goes darker still: lower backlight and a darker night clock
    var dark = asleep && S.settings.dimScreen !== 'off' && onCount() === 0;
    if (MODE === 'display' && ME && ME.laptop && !DEMO){ var lit = S.settings.dimScreen === 'off' ? 'full' : dark ? 'dark' : asleep ? 'sleep' : idle ? 'idle' : 'full'; if (lit !== ui.lit){ ui.lit = lit; api('api/screen/backlight', { level: lit }).catch(function(){}); } }
    root.setAttribute('data-theme', asleep ? 'sleep' : themeFor());
    if (dark) root.setAttribute('data-dark', ''); else root.removeAttribute('data-dark');
    // remember focus, caret and scroll positions, so a redraw never takes away what the person is doing
    var a = document.activeElement, fk = a && a.dataset && a.tagName === 'INPUT' ? (a.dataset.f ? '[data-f="' + a.dataset.f + '"]' : a.dataset.setting ? '[data-setting="' + a.dataset.setting + '"]' : a.name ? '[name="' + a.name + '"]' : null) : null, sel = null;
    try { if (fk) sel = [a.selectionStart, a.selectionEnd]; } catch(e){}
    var scrolls = {}; document.querySelectorAll('[data-scroll]').forEach(function(el){ scrolls[el.dataset.scroll] = el.scrollTop; });
    var where = (ui.page || ui.screen) + '|' + (ui.sheet || ''), kept = where === ui.scrollWhere ? keepScrolls() : [];
    var html, pg = ui.page && PAGEFN[ui.page];
    if (lv === 'locked') html = dLocked(asleep);
    else if (MODE === 'display') html = asleep ? dSleep() : idle ? dDayClock() : held ? heldHtml() : pg ? pg() : ui.screen === 'room' ? dRoom() : ui.screen === 'money' ? dMoney() : dToday();
    else html = pg ? pg() : PLAY === 'a' ? pOne() : ui.screen === 'house' ? pHouse() : pToday();
    stage.innerHTML = html; wholeDetails(stage); fitRows(stage);
    var sh = document.getElementById('sheet'), want = asleep || idle ? '' : sheetHtml(), was = sh.hidden ? '' : sh.dataset.k;
    if (!want && ui.sheet && !asleep && !idle) ui.sheet = null;   // what the sheet was about is gone (a to-do ticked from the phone, a light forgotten)
    sh.innerHTML = want; sh.hidden = !want; sh.dataset.k = want ? ui.sheet : ''; if (want) wholeDetails(sh);
    if (fk){ var el = document.querySelector(fk); if (el){ el.focus(); try { if (sel && sel[0] != null) el.setSelectionRange(sel[0], sel[1]); } catch(e){} } }
    else if (want && was !== ui.sheet && (ui.sheet === 'todo' || ui.sheet === 'newlist') && !(MODE === 'display' && !ui.osk && matchMedia('(pointer: coarse)').matches)){ var f1 = sh.querySelector('input'); if (f1) f1.focus(); }
    document.querySelectorAll('[data-scroll]').forEach(function(el){ if (scrolls[el.dataset.scroll]) el.scrollTop = scrolls[el.dataset.scroll]; });
    putScrolls(kept); ui.scrollWhere = where;
    stage.querySelectorAll('.hi-dayarc').forEach(function(el){ I.dayArc(el); });
    stage.querySelectorAll('[data-mic]').forEach(function(b){ if (window.Voice) Voice.mic(b); });
    if (ui.offline) stage.insertAdjacentHTML('afterbegin', '<div class="offline">' + notice('wifi-slash', 'alert', 'Can’t reach the laptop', 'Showing what it last knew' + (ui.lastOk ? ', from ' + at12(ui.lastOk) : '') + '. Lights and the car won’t respond.', '<button class="hi-btn hi-btn--secondary" type="button" data-act="retry">Try again</button>') + '</div>');
    else if (Date.now() - ui.wasOffline < 4000) stage.insertAdjacentHTML('afterbegin', '<div class="offline">' + notice('check', 'cool', 'Back in touch', 'Everything is up to date.') + '</div>');
    root.classList.toggle('is-offline', !!ui.offline);
    oskShow();
  }
  function go(screen){
    if (MODE === 'phone'){ ui.screen = screen === 'house' && PLAY === 'b' ? 'house' : 'today'; store.set('pscreen', ui.screen); ui.sheet = null; ui.page = null; ui.stack = []; ui.f = {}; render(); window.scrollTo(0, 0); return; }
    if (TAB_PAGES[screen]){ ui.sheet = null; ui.stack = []; ui.page = null; openPage(screen); return; }
    ui.screen = screen; store.set('screen', screen); ui.sheet = null; ui.page = null; ui.stack = []; ui.f = {}; render(); if (MODE === 'phone') window.scrollTo(0, 0); }

  // ---------- taps on the detail pages and sheets (data-act) ----------
  function post(path, body){ return api(path, body || {}).then(function(j){ if (j && j.msg) toast(j.msg); return j; }); }
  function refreshCar(j){ if (j && 'linked' in j) { CAR = j; render(); } else loadCar(); return j; }
  function setSetting(key, value){ return op('settings.set', { key: key, value: value }); }
  var ACT = {
    // v2.20.0
    tog: function(t, d){ setSetting(d.k, S.settings[d.k] === 'off' ? 'on' : 'off').then(function(){ if (d.k === 'points') loadPoints(); }); },
    ptsload: function(){ loadPoints(); },
    pushon: function(){ pushOn().catch(oops); },
    pushoff: function(){ pushOff().then(function(){ toast('Notifications off for this phone'); }, oops); },
    pushkind: function(t, d){ post('api/push/kind', { k: d.k, on: d.on === '1' }).then(function(j){ PUSH = j; render(); }, oops); },
    pushtest: function(){ post('api/push/test', {}).catch(oops); },
    keymake: function(t, d){ if (KEYS && KEYS[d.k] && !armed('key' + d.k)) return arm('key' + d.k); ui.arm = ''; post('api/keys', { kind: d.k }).then(function(j){ ui.newKey = { kind: d.k, key: j.key }; KEYS = j; render(); }, oops); },
    keydrop: function(t, d){ if (!armed('kdrop' + d.k)) return arm('kdrop' + d.k); ui.arm = ''; post('api/keys', { kind: d.k, off: true }).then(function(j){ ui.newKey = null; KEYS = j; render(); }, oops); },
    copy: function(t, d){ copyText(d.v); },
    laptopload: function(){ loadLaptop(); },
    restoretest: function(){ post('api/laptop/restore-test', {}).then(loadLaptop, oops); },
    applink: function(){ if (!armed('applink')) return arm('applink'); ui.arm = ''; toast('Linking your apps… this takes up to a minute.'); post('api/apps/link', {}).then(function(){ loadLaptop(); loadMoney(); }, oops); },
    phdel: function(t, d){ if (!armed('phdel' + d.v)) return arm('phdel' + d.v); ui.arm = ''; post('api/photos/del', { id: d.v }).then(function(j){ PHOTOS = j.photos; render(); }, oops); },
    photostep: function(t, d){ var n = Math.max(+d.min, Math.min(+d.max, (+S.settings.photoMins || 5) + +d.d)); S.settings.photoMins = n; render(); clearTimeout(ACT.phT); ACT.phT = setTimeout(function(){ setSetting('photoMins', n); }, 700); },
    paystep: function(t, d){ var cur = S.settings[d.k] == null ? (d.k === 'brkAfter' ? 5 : 0) : +S.settings[d.k], n = Math.max(+d.min, Math.min(+d.max, Math.round((cur + +d.d) * 2) / 2));
      if (d.k === 'otAfter' && n > 0 && n < 30) n = +d.d > 0 ? 30 : 0;   // overtime is off (0) or 30 to 80 hours
      S.settings[d.k] = n; render(); clearTimeout(ACT['pt' + d.k]); ACT['pt' + d.k] = setTimeout(function(){ setSetting(d.k, n).then(loadX3); }, 700); },
    sleepgoal: function(t, d){ var n = Math.max(300, Math.min(660, (+S.settings.sleepGoal || 450) + +d.d * 60)); S.settings.sleepGoal = n; render(); clearTimeout(ACT.slT); ACT.slT = setTimeout(function(){ setSetting('sleepGoal', n).then(loadSleep); }, 700); },
    vtrain: function(){ post('api/voice/train', { act: 'start' }).then(function(){ toast('Voice training started. Read the sentence at the bottom.'); }, oops); },
    wskip: function(t, d){ op('words.skip', { w: d.v }); },
    wyes: function(t, d){ teachWord(d.v, d.g, 'auto'); },
    wforget: function(t, d){ op('words.forget', { id: d.v }); },
    f: function(t, d){
      if (d.k === 'wake') return setSetting('wake', d.v);   // settings that save as soon as they're picked
      if (d.k === 'payEvery') return setSetting('payEvery', d.v);
      if (d.k === 'share') return post('api/partner', { with: d.v }).then(function(j){ PEOPLE = Object.assign({}, PEOPLE, j); render(); }, oops);
      if (d.k === 'mudev') return post('api/music/setup', { device: d.v }).then(function(j){ MUSIC = j; render(); }, oops);
      // Warmth and Run time on Settings > Car save as soon as they are picked (they only changed a draft that nothing read, so a tap did nothing)
      if (d.k === 'cwarm' || d.k === 'cextra'){ var cb = {}; cb[d.k === 'cwarm' ? 'warmer' : 'extra'] = +d.v; if (CAR && CAR.prefs) CAR.prefs[d.k === 'cwarm' ? 'warmer' : 'extra'] = +d.v; render(); return post('api/car/prefs', cb).then(refreshCar, function(e){ loadCar(); oops(e); }); }
      if (d.k === 'radd' && d.v === 'lights') return ACT.rstep(t, { k: 'lights' });
      if (d.k === 'sndm' || d.k === 'roff' || d.k === 'rbefore') d = { k: d.k, v: +d.v };
      ui.f[d.k] = d.v === 'true' ? true : d.v === 'false' ? false : d.v; if (d.k === 'date' && d.v === 'pick') { ui.f.pickDay = true; delete ui.f.date; } render(); },
    step: function(t, d){ var cur = +(fv(d.k, +t.closest('.hi-stepper').querySelector('[data-value]').textContent)); ui.f[d.k] = Math.max(+d.min, Math.min(+d.max, cur + +d.d)); render(); },
    sheet: function(t, d){ ui.sheet = d.v; ui.arm = ''; if (d.v === 'bulb') ui.f = { mac: d.k }; else if (d.v === 'lightc') ui.f = { lt: 'all' }; else if (d.v === 'ib') ui.f = { ib: d.k }; else if (d.v === 'carstart') ui.f = {}; else if (d.v === 'newlist') ui.f.lname = '';
      else if (d.v === 'cal') ui.f = { calid: d.k }; else if (d.v === 'prompt') ui.f = { pr: d.k };
      else if (d.v === 'scalso'){ var sc0 = ((LIGHTS || {}).saved || []).filter(function(y){ return y.id === d.k; })[0], al0 = (sc0 && sc0.also) || {}; ui.f = { scid: d.k, sctv: al0.tv || '', scmu: !al0.music ? '' : al0.music === 'pause' ? 'pause' : 'play', scq: al0.music && al0.music !== 'pause' ? al0.music.slice(5) : '' }; }
      render(); },
    mu: function(t, d){ var b = d.v === 'volup' ? { act: 'volume', step: 10 } : d.v === 'voldown' ? { act: 'volume', step: -10 } : { act: d.v };
      api('api/music/do', b).then(function(j){ MUSIC = j; if (j.msg && j.msg !== 'Paused' && j.msg !== 'Playing') toast(j.msg); render(); setTimeout(loadMusic, 1200); }, oops); },
    mudev: function(t, d){ post('api/music/do', { device: d.v }).then(function(j){ MUSIC = j; render(); }, oops); },
    muoff: function(){ if (!armed('muoff')) return arm('muoff'); ui.arm = ''; post('api/music/setup', { forget: true }).then(function(j){ MUSIC = j; render(); }, oops); },
    alstop: function(){ post('api/alarms', { act: 'stop' }).then(function(){ ringOn({ stop: true }); }, oops); },
    alsnooze: function(){ post('api/alarms', { act: 'snooze' }).then(function(){ ringOn({ stop: true }); }, oops); },
    aldel: function(t, d){ post('api/alarms', { act: 'del', id: d.v }).then(function(j){ ALARMS = j.alarms; WORK = j.work || WORK; render(); }, oops); },
    alwork: function(){ post('api/alarms', { act: 'work' }).then(function(j){ ALARMS = j.alarms; WORK = j.work || WORK; render(); }, oops); },
    days: function(t, d){ var a = (ui.f[d.k] || (d.k === 'rdays' ? [0, 1, 2, 3, 4, 5, 6] : [])).slice(), n = +d.v, i = a.indexOf(n); if (i >= 0) a.splice(i, 1); else a.push(n); ui.f[d.k] = a; render(); },
    onoff: function(t, d){ setSetting(d.k, d.on === '1' ? 'off' : 'on').then(function(){ if (d.k === 'wakeWork' || d.k === 'wakeLight') loadAlarms(); if (d.k === 'alerts') loadWeather(); }); },
    numset: function(t, d){ var n = Math.max(+d.min, Math.min(+d.max, (+S.settings[d.k] || 0) + +d.d)); S.settings[d.k] = n; render(); clearTimeout(ACT['numT' + d.k]); ACT['numT' + d.k] = setTimeout(function(){ setSetting(d.k, n).then(loadAlarms); }, 700); },
    earlier: function(t, d){ var ea = earlierAsk(); ui.sheet = null; if (!ea) return render(); op('plan.earlier', { date: ea.date, min: ea.min, yes: d.v === '1' }).then(function(){ loadWeather(); loadAlarms(); }); },
    // the night check
    ncdone: function(){ clearTimeout(showCheck.t); ui.sheet = null; render(); },
    fix: function(t, d){
      var k = d.v, wait = function(ms){ return function(){ return new Promise(function(ok){ setTimeout(ok, ms); }); }; };
      var b = busy('fix' + k, function(){
        var p = k === 'lock' ? api('api/car/lock', { on: true, from: MODE === 'phone' ? 'phone' : 'big screen' }).then(loadCar)
          : k === 'lights' ? api('api/lights/set', { target: 'all', on: false }).then(loadLights)
          : k === 'tv' ? api('api/tv', { act: 'off' }).then(wait(1500)).then(loadDevices)
          : k === 'alarm' ? api('api/alarms', { act: 'work' }).then(function(j){ ALARMS = j.alarms; WORK = j.work || WORK; })
          : api('api/op', { op: 'plan.earlier', args: { date: d.d, min: +d.k, yes: d.yes === '1' } }).then(function(j){ take(j); loadWeather(); loadAlarms(); });
        clearTimeout(showCheck.t); ui.idleAt = Date.now(); render();
        return p.then(recheck);
      });
      if (b) b.then(render);
    },
    // the at-home rule
    pinask: function(){ askPin(''); },
    pin: function(t, d){ var p = ui.pin || ''; ui.pin = d.v === 'del' ? p.slice(0, -1) : (p + d.v).slice(0, 8); ui.pinMsg = ui.pin ? '' : ui.pinMsg; ui.idleAt = Date.now(); render(); },
    pingo: function(){
      if ((ui.pin || '').length < 4) return;
      var b = busy('pin', function(){ return api('api/lock/unlock', { pin: ui.pin }).then(function(j){ ui.pin = ''; ui.pinMsg = ''; ui.sheet = null; toast(j.msg); take(j); }, function(e){ ui.pin = ''; ui.pinMsg = e.message; }); });
      if (b) b.then(render);
    },
    locknow: function(){ ui.sheet = null; api('api/lock/now', {}).then(function(j){ toast(j.msg); take(j); }, oops); },
    lockon: function(){ post('api/lock/set', { on: !(LK && LK.on) }).then(take, oops); },
    pinoff: function(){ if (!armed('pinoff')) return arm('pinoff'); ui.arm = ''; post('api/lock/set', { forget: true }).then(take, oops); },
    ptoff: function(){ ui.f.ptname = undefined; ui.f.ptmac = undefined; post('api/away/partner', { mac: '' }).then(loadDevices, oops); },
    // sleep sounds
    sndplay: function(){ var sp = SOUND && SOUND.playing, k = fv('sndk', sp ? sp.kind : (store.get('sound') || 'rain')), m = +fv('sndm', +store.get('soundmin') || 30); store.set('sound', k); store.set('soundmin', String(m)); ui.sheet = null; post('api/sound', { kind: k, minutes: m }).then(function(j){ SOUND = j; render(); }, oops); },
    sndstop: function(){ ui.sheet = null; post('api/sound', { act: 'stop' }).then(function(j){ SOUND = j; render(); }, oops); },
    sndtoggle: function(){ if (SOUND && SOUND.playing) return ACT.sndstop(); post('api/sound', { kind: store.get('sound') || 'rain', minutes: +store.get('soundmin') || 30 }).then(function(j){ SOUND = j; render(); }, oops); },
    battery: function(t, d){ post('api/battery', { on: d.on !== '1' }).then(function(j){ BATT = j; render(); }, oops); },
    // calendars
    caldel: function(t, d){ if (!armed('cdel' + d.v)) return arm('cdel' + d.v); ui.arm = ''; op('cal.del', { id: d.v }); },
    calsave: function(){ var id = ui.f.calid, a = { id: id }; if (ui.f.cname !== undefined) a.name = ui.f.cname; if (ui.f.ccolor !== undefined) a.color = ui.f.ccolor; ui.sheet = null; op('cal.edit', a); },
    // scenes that do more, and routines
    scalso: function(){ var mu = fv('scmu', ''); post('api/lights/scene-also', { id: ui.f.scid, tv: fv('sctv', ''), music: mu === 'play' ? 'play:' + String(fv('scq', '')).trim() : mu }).then(function(){ ui.sheet = null; loadLights(); }, oops); },
    redit: function(t, d){
      var r = d.v ? ((ROUT && ROUT.routines) || []).filter(function(x){ return x.id === d.v; })[0] : null;
      ui.f = r ? { rid: r.id, rname: r.name, rk: r.when.k, rat: r.when.at || '18:00', rdays: (r.when.days || [0, 1, 2, 3, 4, 5, 6]).slice(), roff: r.when.off || 0, rbefore: r.when.before || 60, rhome: !!r.home, rthen: r.then.slice() } : { rk: 'time', rthen: [], rdays: [0, 1, 2, 3, 4, 5, 6] };
      ui.sheet = 'rout'; ui.arm = ''; render();
    },
    rstep: function(t, d){
      var a = (ui.f.rthen || []).slice(), k = d.k, v = String(k === 'scene' ? d.v : fv('radv', '')).trim();
      if (a.length >= 4) return;
      if (k === 'scene') a.push({ k: 'scene', id: v }); else if (k === 'lights') a.push({ k: 'lights', on: false }); else if (k === 'music') a.push({ k: 'music', q: v });
      else { if (!v) return toast(k === 'say' ? 'Type what it should say.' : 'Type the note.'); a.push({ k: k, t: v }); }
      ui.f.rthen = a; ui.f.radd = ''; ui.f.radv = ''; render();
    },
    rstepdel: function(t, d){ var a = (ui.f.rthen || []).slice(); a.splice(+d.v, 1); ui.f.rthen = a; render(); },
    rsave: function(){
      var k = fv('rk', 'time'), when = { k: k };
      if (k === 'time'){ when.at = fv('rat', '18:00'); when.days = fv('rdays', [0, 1, 2, 3, 4, 5, 6]); }
      if (k === 'sunset') when.off = +fv('roff', 0);
      if (k === 'shift') when.before = +fv('rbefore', 60);
      post('api/routines', { act: 'save', id: ui.f.rid || '', name: fv('rname', ''), when: when, then: fv('rthen', []), home: !!fv('rhome', false) }).then(function(j){ ROUT = j; ui.sheet = null; ui.f = {}; render(); }, oops);
    },
    rdel: function(){ if (!armed('rdel')) return arm('rdel'); ui.arm = ''; post('api/routines', { act: 'del', id: ui.f.rid }).then(function(j){ ROUT = j; ui.sheet = null; ui.f = {}; render(); }, oops); },
    rrun: function(){ post('api/routines', { act: 'run', id: ui.f.rid }).then(function(j){ ROUT = j; render(); loadLights(); loadDevices(); }, oops); },
    rtog: function(t, d){ post('api/routines', { act: 'toggle', id: d.v }).then(function(j){ ROUT = j; render(); }, oops); },
    axmoney: function(){ post('api/alexa/money', { open: !ALEXA || ALEXA.money !== 'open' }).then(function(j){ ALEXA = j; render(); }, oops); },
    axdevices: function(){ post('api/alexa/devices', {}).then(function(j){ ALEXA = j; render(); }, oops); },
    axcar: function(){ post('api/alexa/car', { mode: ALEXA && ALEXA.car === 'code' ? 'phone' : 'code' }).then(function(j){ ALEXA = j; render(); }, oops); },
    axforget: function(){ post('api/alexa/forget', {}).then(function(j){ ALEXA = j; render(); }, oops); },
    prcopy: function(t, d){ var pr = ((ASSIST && ASSIST.prompts) || []).filter(function(y){ return y.name === d.v; })[0]; if (pr) copyText(pr.text); },
    set: function(t, d){ if (ui.page !== 'settings') openPage('settings'); ui.set = d.v; ui.f = {}; ui.arm = ''; store.set('set', d.v); render(); loadSet(d.v); },
    // lists
    ldel: function(t, d){ if (!armed('ldel' + d.v)) return arm('ldel' + d.v); ui.arm = ''; op('list.del', { id: d.v }); },
    iblist: function(t, d){ ui.iblist = d.v; store.set('iblist', d.v); render(); },
    ibclear: function(t, d){ op('todo.clear', { list: d.v }); },
    lclear: function(){ H.listKeys(S).forEach(function(k){ if ((S.lists[k] || []).some(function(x){ return x.d && !x.rep; })) op('todo.clear', { list: k }); }); },
    lnew: function(){ var n = String(fv('lname', '')).trim(); if (!n) return toast('Give the list a name.'); ui.sheet = null; op('list.add', { name: n }); },
    tedit: function(t, d){ ui.f.ek = d.k; ui.f.eid = d.v; delete ui.f.et; delete ui.f.elist; delete ui.f.erep; delete ui.f.prio; ui.sheet = 'tedit'; ui.arm = ''; render(); },
    tprio: function(t, d){ op('todo.prio', { list: d.k, id: d.v }); },   // a tap steps it on: medium, high, low
    ibprio: function(t, d){ op('inbox.prio', { id: ui.f.ib, p: d.v }); },
    tdel: function(){ if (!armed('tdel')) return arm('tdel'); ui.arm = ''; ui.sheet = null; op('todo.del', { list: ui.f.ek, id: ui.f.eid }); },
    tsave: function(){
      var x = findTodo(ui.f.ek, ui.f.eid); if (!x) return;
      var t = String(fv('et', x.t)).trim(), to = fv('elist', ui.f.ek), rep = fv('erep', x.rep || ''), from = ui.f.ek, id = ui.f.eid, pr = fv('prio', H.prio(x));
      ui.sheet = null;
      op('todo.edit', { list: from, id: id, t: t, rep: rep, p: pr }).then(function(j){ if (j && to !== from) op('todo.move', { list: from, to: to, id: id }); });
    },
    // week and shifts
    wk: function(t, d){ ui.week = +d.d === 0 ? 0 : (ui.week || 0) + +d.d; render(); },
    copyweek: function(){ op('shift.copyweek', { week: weekDate() }); },
    addshift: function(t, d){ ui.f = { sday0: d.d || V.date }; ui.sheet = 'shift'; ui.arm = ''; render(); },
    shift: function(t, d){ ui.f = { sid: d.v, sday0: d.d }; ui.sheet = 'shift'; ui.arm = ''; render(); },
    usual: function(t, d){ var p = d.v.split('|'); ui.f.sst = p[0]; ui.f.sen = p[1]; ui.f.splace = p[2]; render(); },
    ssave2: function(){
      var f = ui.f, a = { start: fv('sst', ''), end: fv('sen', ''), place: fv('splace', '') };
      if (f.sid){
        var cur = H.shiftsOn(S, f.sday0).filter(function(y){ return y.id === f.sid; })[0] || {};
        a.start = a.start || cur.start; a.end = a.end || cur.end; a.place = a.place || cur.place;
        return op('shift.edit', Object.assign(a, { id: f.sid, date: f.sday0, day: fv('sday', f.sday0) !== f.sday0 ? fv('sday', f.sday0) : '' })).then(function(j){ if (j) { ui.sheet = null; render(); } });
      }
      if (!a.start) a.start = '09:00'; if (!a.end) a.end = '17:00'; if (!a.place) a.place = (usualShifts()[0] || {}).place || 'Work';
      op('shift.add', Object.assign(a, { date: fv('sday', f.sday0), repeat: !!fv('srep', false) })).then(function(j){ if (j) { ui.sheet = null; render(); } });
    },
    sdel1: function(){ if (!armed('sdel1')) return arm('sdel1'); ui.arm = ''; ui.sheet = null; op('shift.del', { id: ui.f.sid, date: ui.f.sday0 }); },
    sdelall: function(){ if (!armed('sdelall')) return arm('sdelall'); ui.arm = ''; ui.sheet = null; op('shift.del', { id: ui.f.sid, date: ui.f.sday0, all: true }); },
    // events
    ev: function(t, d){ if (ui.page !== 'event') openPage('event', { id: d.v }); else { ui.f = { id: d.v }; ui.arm = ''; render(); } },
    esave: function(){
      var id = ui.f.id, e = id ? S.events.filter(function(x){ return x.id === id; })[0] : null;
      var a = { t: String(fv('t', e ? e.t : '')).trim(), date: fv('date', e ? e.date : V.date), time: fv('time', e ? e.time || '' : ''), rep: fv('rep', e ? e.rep || '' : '') };
      if (!a.t) return toast('Give it a name.');
      op(e ? 'event.edit' : 'event.add', e ? Object.assign(a, { id: id }) : a).then(function(j){ if (j) { ui.f = {}; render(); } });
    },
    edel: function(){ if (!armed('edel')) return arm('edel'); ui.arm = ''; var id = ui.f.id; ui.f = {}; op('event.del', { id: id }); },
    // inbox
    snooze: function(t, d){ op('inbox.snooze', { id: d.v, until: 'tomorrow' }); },
    iclear: function(){ op('inbox.clear', {}); },
    // car
    carcheck: function(){ carStatus(true); },
    carlock: function(t, d){ busy('carlock', function(){ return post('api/car/lock', { on: d.v === '1', from: MODE === 'phone' ? 'phone' : 'big screen' }).then(refreshCar); }); },
    carlink: function(){ var p = busy('carlink', function(){ render(); return post('api/car/link', { email: fv('email', ''), password: fv('pw', ''), pin: fv('pin', '') }).then(function(j){ ui.f = {}; refreshCar(j); }); }); if (p) p.then(render); },
    carsend: function(t, d){ busy('carsend', function(){ return post('api/car/code-send', { via: d.v }).then(refreshCar); }); },
    carcode: function(){ busy('carcode', function(){ return post('api/car/code', { code: fv('code', '') }).then(refreshCar); }); },
    carpick: function(t, d){ busy('carpick', function(){ return post('api/car/pick', { id: d.v }).then(refreshCar); }); },
    carcancel: function(){ post('api/car/cancel', {}).then(refreshCar); },
    cstart: function(){
      var b = { from: MODE === 'phone' ? 'phone' : 'big screen' };
      ['minutes', 'temp', 'defrost', 'rear', 'wheel', 'seats'].forEach(function(k){ if (ui.f['c_' + k] !== undefined) b[k] = ui.f['c_' + k]; });
      ui.sheet = null; render();
      busy('car', function(){ return post('api/car/start', b).then(refreshCar); });
    },
    cpref: function(t, d){ var p = CAR && CAR.prefs || {}, b = {}; b[d.k] = !p[d.k]; post('api/car/prefs', b).then(refreshCar, oops); },
    cpassoff: function(){ ui.f.cpname = undefined; ui.f.cpmac = undefined; post('api/car/passenger', { mac: '' }).then(refreshCar, oops); },
    cforget: function(){ if (!armed('cforget')) return arm('cforget'); ui.arm = ''; post('api/car/forget', {}).then(refreshCar, oops); },
    // lights
    stog: function(t, d){ post('api/lights/schedule-toggle', { id: d.v }).then(loadLights, oops); },
    sdel: function(t, d){ post('api/lights/schedule-del', { id: d.v }).then(loadLights, oops); },
    sday: function(t, d){ var a = fv('sdays', [1, 2, 3, 4, 5]).slice(), n = +d.v, i = a.indexOf(n); if (i >= 0) a.splice(i, 1); else a.push(n); ui.f.sdays = a; render(); },
    ssave: function(){
      var b = { at: fv('sat', '06:30'), days: fv('sdays', [1, 2, 3, 4, 5]), target: fv('starget', 'all'), act: fv('sact', 'wake'), fade: +fv('sfade', 15) };
      if (!b.days.length) return toast('Pick at least one day.');
      post('api/lights/schedule', b).then(function(){ ui.f = {}; loadLights(); }, oops);
    },
    scrun: function(t, d){ post('api/lights/scene-run', { id: d.v }).then(loadLights, oops); },
    scdel: function(t, d){ post('api/lights/scene-del', { id: d.v }).then(function(){ if (((LIGHTS || {}).saved || []).length <= 1) ui.f.scrm = false; loadLights(); }, oops); },
    lset: function(t, d){ var b = { target: fv('lt', 'all') }; b[d.k] = d.k === 'color' ? d.v : +d.v; post('api/lights/set', b).then(loadLights, oops); },
    lsleep: function(t, d){ post('api/lights/sleep', { target: fv('lt', 'all'), minutes: +d.v }).then(loadLights, oops); },
    lnosleep: function(){ post('api/lights/sleep-cancel', {}).then(loadLights, oops); },
    tvapp: function(t, d){ post('api/tv', { act: 'app', arg: d.v }).then(function(){ setTimeout(loadDevices, 1500); }, oops); },
    tvin: function(t, d){ post('api/tv', { act: 'input', arg: 'KEY_HDMI' + d.v }).catch(oops); },
    psin: function(t, d){ post('api/devices/tv-set', { ps5Input: 'KEY_HDMI' + d.v }).then(loadDevices, oops); },
    ibtodo: function(){ var id = ui.f.ib; ui.sheet = null; op('inbox.todo', { id: id, list: 'today' }); },
    ibdel: function(){ if (!armed('ibdel')) return arm('ibdel'); ui.arm = ''; var id = ui.f.ib; ui.sheet = null; op('inbox.del', { id: id }); },
    blink: function(){ post('api/lights/blink', { mac: ui.f.mac }).catch(oops); },
    bsave: function(){ var b = bulbs().filter(function(y){ return y.mac === ui.f.mac; })[0] || {}; ui.sheet = null; post('api/lights/edit', { mac: ui.f.mac, name: fv('bname', b.name), room: fv('broom', b.room || '') }).then(loadLights, oops); },
    bforget: function(){ if (!armed('bforget')) return arm('bforget'); ui.arm = ''; ui.sheet = null; post('api/lights/forget', { mac: ui.f.mac }).then(loadLights, oops); },
    // devices and away
    dfind: function(){ post('api/devices/find', {}).then(loadDevices, oops); },
    hfind: function(){ toast('Looking for your devices…'); Promise.all([api('api/lights/find', {}).then(function(l){ if (l && l.bulbs) LIGHTS = l; }, function(){}), api('api/devices/find', {}).then(function(d){ if (d && d.away) DEV = d; }, function(){})]).then(function(){ toast('Looked again.'); render(); }); },
    plook: function(t, d){ PLOOK = ({ day: 'day', night: 'night' })[d.v] || 'auto'; store.set('plook', PLOOK); render(); },
    playout: function(t, d){ PLAY = d.v === 'b' ? 'b' : 'a'; store.set('playout', PLAY); ui.screen = 'today'; store.set('pscreen', 'today'); toast(PLAY === 'a' ? 'One screen on this phone' : 'Two tabs on this phone'); render(); },
    lightsall: function(t){ var on = !litLights().length; I.setTile(t, on); busy('lightsall', function(){ return lightsSet('all', { on: on }); }); },
    thisphone: function(){ post('api/away/this-phone', { phone: 'your phone' }).then(loadDevices, oops); },
    welcome: function(){ post('api/away/settings', { welcome: !(DEV && DEV.away && DEV.away.welcome) }).then(loadDevices, oops); },
    awayafter: function(t, d){ var cur = DEV && DEV.away && DEV.away.after || 20, n = Math.max(+d.min, Math.min(+d.max, cur + +d.d)); DEV.away.after = n; render(); clearTimeout(ACT.awayT); ACT.awayT = setTimeout(function(){ post('api/away/settings', { after: n }).then(loadDevices, oops); }, 700); },
    // home screen and night
    card: function(t, d){ op('card.toggle', { card: d.v }).then(function(){ if (d.v === 'split') op('card.toggle', { card: 'budget' }); }); },
    idle: function(){ setSetting('idle', S.settings.idle ? 0 : 10); },
    idlestep: function(t, d){ var n = Math.max(+d.min, Math.min(+d.max, (S.settings.idle || 10) + +d.d)); S.settings.idle = n; render(); clearTimeout(ACT.idleT); ACT.idleT = setTimeout(function(){ setSetting('idle', n); }, 700); },
    kiosk: function(){ post('api/kiosk', { on: !ME.kiosk }).then(function(){ ME.kiosk = !ME.kiosk; render(); }, oops); },
    osk: function(){ ui.osk = !ui.osk; store.set('osk', ui.osk ? '1' : '0'); render(); },
    travel: function(t, d){ var n = Math.max(+d.min, Math.min(+d.max, (S.settings.travel || 0) + +d.d)); S.settings.travel = n; render(); clearTimeout(ACT.travT); ACT.travT = setTimeout(function(){ setSetting('travel', n); }, 700); },
    voice: function(){ setSetting('voice', S.settings.voice === 'off' ? 'on' : 'off'); },
    // the timer
    tstart: function(){ var m = +fv('tmin', 10); TM = { end: Date.now() + m * 60e3, total: m * 60, name: String(fv('tname', '')).trim().slice(0, 20) }; tmSave(); ui.f = {}; render(); },
    tpause: function(){ TM.paused = tmLeft(); tmSave(); render(); },
    tresume: function(){ TM.end = Date.now() + TM.paused * 1000; delete TM.paused; tmSave(); render(); },
    tstop: function(){ TM = null; tmSave(); ui.sheet = null; render(); },
    tmore: function(){ TM.end = Date.now() + 60e3; TM.total = 60; TM.rang = false; tmSave(); render(); }
  };

  // ---------- taps ----------
  function busy(key, p){ if (ui.busy[key]) return; ui.busy[key] = true; return Promise.resolve(p()).catch(oops).then(function(){ ui.busy[key] = false; }); }
  function lightsSet(target, want){ return api('api/lights/set', Object.assign({ target: target }, want)).then(function(j){ toast(j.msg); return loadLights(); }); }
  function runScene(k){
    if (k === 'bright') return lightsSet('all', { on: true, dimming: 100, temp: 4000 });
    if (k === 'relax') return lightsSet('all', { on: true, dimming: 30, temp: 2700 });
    if (k === 'nightlight'){ var b = bulbs().filter(function(x){ return !x.gone; })[0]; return b && lightsSet('mac:' + b.mac, { on: true, dimming: 10, temp: 2200 }); }
    if (k === 'goodnight') return api('api/goodnight', {}).then(function(j){ toast(j.msg); loadLights(); loadDevices(); loadCar(); showCheck(j.check, true); });
    if (k === 'out' || k === 'home') return api('api/away', { on: k === 'out' }).then(function(j){ toast(j.msg); loadLights(); loadDevices(); });
  }
  // After Goodnight the display shows only the clock until the morning (the end of the night hours), at most 12 hours
  function sleepNow(){
    if (MODE !== 'display') return;
    var to = H.mins(S.settings.nightTo || '07:00'), m = nowM(), wait = ((to - m) + 1440) % 1440 || 1440;
    ui.goodnight = Date.now() + Math.min(wait, 720) * 60e3; ui.peek = 0; store.set('goodnight', String(ui.goodnight)); render();
  }
  // "Jar, start the car": the voice brings up the Start button, and after a clear "yes" gets it ready ("Tap again to start").
  // It never presses it: the car starts only with a finger on the screen.
  function carVoice(yes){
    if (!CAR || !CAR.linked) return;
    if (MODE === 'display') ui.peek = Math.max(ui.peek, Date.now() + 60e3);   // wake the night clock so Start can be seen
    ui.sheet = null;
    if (ui.page !== 'car' && !(MODE === 'display' && !ui.page && ui.screen === 'today' && document.querySelector('#stage [data-car="start"]'))) openPage('car');
    if (yes){ ui.carArm = Date.now(); setTimeout(render, 5100); }
    render();
  }
  function carTap(act){
    if (act === 'stop') return busy('car', function(){ return api('api/car/stop', {}).then(function(j){ toast(j.msg); loadCar(); }); });
    var since = Date.now() - ui.carArm;
    if (since > 5000){ ui.carArm = Date.now(); render(); setTimeout(render, 5100); return; }
    if (since < 800) return;   // a quick double tap (or a sleepy one) never starts the car: the second tap must be on purpose
    ui.carArm = 0;
    return busy('car', function(){ return api('api/car/start', { from: MODE === 'phone' ? 'phone' : 'big screen' }).then(function(j){ toast(j.msg); loadCar(); }); });
  }
  // A finger on the screen hides the mouse arrow; moving a real mouse or trackpad brings it back.
  // (A tap also sends made-up mouse moves just after it, so those don't count.)
  var touchedAt = 0;
  document.addEventListener('pointerdown', function(e){ if (e.pointerType === 'touch' || e.pointerType === 'pen'){ touchedAt = Date.now(); document.documentElement.classList.add('is-touch'); } }, true);
  document.addEventListener('pointermove', function(e){ if (e.pointerType === 'mouse' && Date.now() - touchedAt > 1000) document.documentElement.classList.remove('is-touch'); }, true);
  // Swipe to scroll. On the bedside laptop the browser can take a finger for a mouse, and a mouse drag
  // doesn't scroll a list: you had to grab the scroll bar. A drag on any list now moves it like a finger
  // on a phone, keeps gliding a little when you let go, and never counts as a tap on what it started on.
  var DRAG = null, glide = 0;
  function scroller(el){
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement){
      if (el.id === 'osk') return null;
      var cs = getComputedStyle(el), y = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1, x = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (x || y) return { el: el, x: x, y: y };
    }
    return null;
  }
  function zoom(){ var r = stage.getBoundingClientRect(); return MODE === 'display' && r.width ? r.width / 1280 : 1; }
  document.addEventListener('pointerdown', function(e){
    ui.holding = Date.now(); cancelAnimationFrame(glide);
    if (MODE !== 'display' || e.pointerType === 'touch' || e.button !== 0 || e.target.closest('input, select, textarea, .hi-slider, [data-key]')) { DRAG = null; return; }
    var s = scroller(e.target); DRAG = s ? { s: s, x: e.clientX, y: e.clientY, on: false, k: zoom(), t: e.timeStamp, v: 0, vx: 0 } : null;
  }, true);
  document.addEventListener('pointermove', function(e){
    var d = DRAG; if (!d || !(e.buttons & 1)) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on){ if (Math.abs(d.s.y ? dy : dx) < 10 && Math.abs(d.s.x ? dx : dy) < 10) return; d.on = true; root.classList.add('is-dragging'); d.x = e.clientX; d.y = e.clientY; return; }
    var dt = Math.max(1, e.timeStamp - d.t), my = (e.clientY - d.y) / d.k, mx = (e.clientX - d.x) / d.k;
    if (d.s.y) d.s.el.scrollTop -= my; if (d.s.x) d.s.el.scrollLeft -= mx;
    d.v = .8 * (-my / dt) + .2 * d.v; d.vx = .8 * (-mx / dt) + .2 * d.vx; d.t = e.timeStamp; d.x = e.clientX; d.y = e.clientY;
    ui.scrollAt = Date.now(); e.preventDefault();
  }, true);
  function letGo(e){
    var d = DRAG; DRAG = null; ui.holding = 0;
    if (!d || !d.on) return;
    root.classList.remove('is-dragging'); ui.dragEnd = Date.now();
    if (e.timeStamp - d.t > 80) return;   // the finger stopped before it lifted: no glide
    var v = d.v, vx = d.vx, last = performance.now();
    (function step(now){
      var dt = now - last; last = now; v *= Math.pow(.995, dt); vx *= Math.pow(.995, dt);
      if (d.s.y) d.s.el.scrollTop += v * dt; if (d.s.x) d.s.el.scrollLeft += vx * dt; ui.scrollAt = Date.now();
      if (Math.abs(v) > .02 || Math.abs(vx) > .02) glide = requestAnimationFrame(step);
    })(last);
  }
  window.addEventListener('pointerup', letGo, true);
  window.addEventListener('pointercancel', letGo, true);
  // the tap that ends a drag is not a tap on the button it started on
  document.addEventListener('click', function(e){ if (Date.now() - (ui.dragEnd || 0) < 300){ ui.dragEnd = 0; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('scroll', function(){ ui.scrollAt = Date.now(); }, true);
  document.addEventListener('dragstart', function(e){ if (MODE === 'display') e.preventDefault(); });
  document.addEventListener('pointerdown', function(e){
    if (e.target.closest('[data-key]')) e.preventDefault();   // keep the typing box focused while a key is pressed
    var wasIdle = idleNow(); ui.idleAt = Date.now(); if (wasIdle){ e.preventDefault(); ui.swallow = Date.now(); render(); }
  }, true);
  document.addEventListener('click', function(e){
    if (Date.now() - (ui.swallow || 0) < 800) { ui.swallow = 0; return; }   // the touch that woke the screen from the big clock
    var k = e.target.closest('[data-key]'); if (k){ oskKey(k.dataset.key); return; }
    var t = e.target.closest('[data-act],[data-page],[data-back],[data-go],[data-sheet],[data-close],[data-todo],[data-inbox],[data-light],[data-tv],[data-tvkey],[data-ps5],[data-scene],[data-car],[data-private],[data-company],[data-talk],[data-tvduck],[data-dimscreen],[data-onlyme],[data-look],[data-awayauto],[data-find],[data-app],[data-wake],.hi-seg__item');
    if (!t){ if (MODE === 'display' && sleeping()) { ui.peek = Date.now() + 60e3; render(); } return; }
    if (t.disabled) return;
    var d = t.dataset;
    if (d.act){ e.preventDefault(); if (d.act === 'retry') { loadAll().then(function(){ ui.offline = false; render(); }, function(){}); return; } if (ACT[d.act]) ACT[d.act](t, d); return; }
    if (d.page){ e.preventDefault(); if (d.page === 'event') return openPage('event', {}); return openPage(d.page); }
    if (d.back != null){ e.preventDefault(); return back(); }
    if (d.go){ e.preventDefault(); return go(d.go); }
    if (d.sheet){ e.preventDefault(); ui.sheet = d.sheet; if (d.sheet === 'todo') ui.f = {}; return render(); }
    if (d.close != null){ ui.sheet = null; return render(); }
    if (d.wake != null){ ui.peek = Date.now() + 10 * 60e3; ui.goodnight = 0; store.set('goodnight', '0'); return render(); }
    if (d.todo){ t.classList.toggle('is-done'); return op('todo.toggle', { list: d.list, id: d.todo }); }
    if (d.inbox){ t.classList.add('is-done'); return op('inbox.done', { id: d.inbox }); }
    if (d.light){ var g = lights().filter(function(x){ return x.key === d.light; })[0], on = !(g && g.on); I.setTile(t, on); return busy('b' + d.light, function(){ return lightsSet(d.light, { on: on }); }); }
    if (d.tv){ if (t.classList.contains('hi-switch')) I.setSwitch(t, d.tv === 'on'); return busy('tv', function(){ return api('api/tv', { act: d.tv }).then(function(j){ toast(j.msg); setTimeout(loadDevices, 1500); }); }); }
    if (d.tvkey) return busy('tvk', function(){ return api('api/tv', { act: d.tvkey }).then(function(j){ toast(j.msg); }); });
    if (d.ps5) return busy('ps5', function(){ return api('api/ps5', { act: d.ps5 }).then(function(j){ toast(j.msg); setTimeout(loadDevices, 3000); }); });
    if (d.scene){ t.classList.add('is-active'); return busy('scene', function(){ return runScene(d.scene); }); }
    if (d.car) return carTap(d.car);
    if (d.private != null){ ui.priv = !ui.priv; store.set('private', ui.priv ? '1' : '0'); return render(); }
    if (d.company != null) return op('company.set', { on: !company() }).then(function(){ loadMoney(); });
    if (d.talk != null) return op('settings.set', { key: 'talk', value: S.settings.talk === 'off' ? 'on' : 'off' });
    if (d.dimscreen != null) return op('settings.set', { key: 'dimScreen', value: S.settings.dimScreen === 'off' ? 'on' : 'off' });
    if (d.tvduck != null) return op('settings.set', { key: 'tvDuck', value: S.settings.tvDuck === 'off' ? 'on' : 'off' });
    if (d.onlyme != null) return op('settings.set', { key: 'onlyMe', value: S.settings.onlyMe === 'on' ? 'off' : 'on' });
    if (d.look) return op('settings.set', { key: 'look', value: d.look });
    if (d.awayauto != null) return busy('away', function(){ return api('api/away/settings', { auto: !(DEV.away && DEV.away.auto) }).then(function(j){ toast(j.msg); loadDevices(); }); });
    if (d.find != null){ LIGHTS = null; render(); return busy('find', function(){ return api('api/lights/find', {}).then(function(j){ toast(j.msg); }).catch(function(){}).then(function(){ loadLights(); api('api/devices/find', {}).catch(function(){}).then(loadDevices); }); }); }
    if (d.app){ if (level() !== 'open') return askPin(''); ui.sheet = null; render(); if (window.AppLinks) AppLinks.open(d.app); return; }
    if (t.classList.contains('hi-seg__item')) I.setSegment(t);
  });
  // what is typed is kept in ui.f, so a redraw puts it back
  document.addEventListener('input', function(e){
    var s = e.target.closest('.hi-slider');
    if (s){ ui.dragging = true; I.setSlider(s, e.target.value); return; }
    var f = e.target.dataset && e.target.dataset.f; if (!f) return;
    ui.f[f] = e.target.value;
    if (f.indexOf('add_') === 0){   // the Lists page: How often and the Add button come up once something is typed
      var form = e.target.closest('form'), typed = !!e.target.value.trim(), rep = form && form.querySelector('.pg__rep'), add = form && form.querySelector('button:not([data-act])');
      if (rep) rep.hidden = !typed;
      if (add && add.classList.contains('hi-btn--primary') !== typed){ add.className = 'hi-btn hi-btn--' + (typed ? 'primary' : 'secondary'); add.innerHTML = ico('plus', 'bold') + (typed ? 'Add' : ''); }
    }
    if (f === 'date' && e.target.type === 'date') render();
    // Add an event: the day card says at once when the time typed lands inside a shift (drawn in place, so typing keeps its focus)
    if (f === 'time' && ui.page === 'event' && ui.evDay){ var dc = document.querySelector('.ev__day'); if (dc) dc.outerHTML = dayCard(ui.evDay[0], e.target.value, ui.evDay[1]); }
  });
  document.addEventListener('change', function(e){
    if (e.target.hasAttribute && e.target.hasAttribute('data-photos')){ upPhotos(Array.prototype.slice.call(e.target.files || [])); e.target.value = ''; return; }
    var s = e.target.closest('.hi-slider');
    if (s){ ui.dragging = false; busy('dim', function(){ return lightsSet(s.dataset.level, { on: true, dimming: +e.target.value }); }); return; }
    var k = e.target.dataset && e.target.dataset.setting;
    if (k){ var v = e.target.value; if (k === 'rate') v = v === '' ? 0 : v; if ((k === 'nightFrom' || k === 'nightTo') && !v) return; if (String(S.settings[k]) !== String(v)) setSetting(k, v); }
  });
  document.addEventListener('focusin', function(e){ if (e.target.tagName === 'INPUT') { ui.kbLift = 0; ui.oskHid = false; oskShow(); } });
  // typing on a real keyboard (the laptop opened up again) puts the screen's keyboard away until the next typing box
  document.addEventListener('keydown', function(e){ if (e.isTrusted && e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && oskTarget() && !ui.oskHid){ ui.oskHid = true; oskShow(); } }, true);
  document.addEventListener('focusout', function(){ setTimeout(function(){ if (!oskTarget()) oskShow(); }, 0); });
  document.addEventListener('submit', function(e){
    var f = e.target; e.preventDefault();
    if (f.dataset.addto){
      var k = f.dataset.addto, t = String(ui.f['add_' + k] || '').trim(); if (!t) return;
      var rep = ui.f['rep_' + k] || '', args = { list: k, t: t }; if (rep) args.rep = rep;
      ui.f['add_' + k] = ''; ui.f['rep_' + k] = '';
      return op('todo.add', args);
    }
    if (f.dataset.actForm === 'muid') return post('api/music/setup', { clientId: String(fv('muid', '')).trim() }).then(function(j){ ui.f.muid = ''; MUSIC = j; render(); }, oops);
    if (f.dataset.actForm === 'aladd'){
      var ak = fv('alkind', 'alarm') === 'remind' ? 'remind' : 'alarm';
      return post('api/alarms', { act: 'add', kind: ak, at: fv('alat', '07:00'), t: ak === 'remind' ? String(fv('alt', '')).trim() : '', music: ak === 'alarm' && !!fv('almu', false), days: fv('aldays', []) }).then(function(j){ ALARMS = j.alarms; WORK = j.work || WORK; ui.f = {}; render(); }, oops);
    }
    if (f.dataset.actForm === 'caladd') return op('cal.add', { name: String(fv('calname', '')).trim(), url: String(fv('calurl', '')).trim(), color: fv('calcolor', '') }).then(function(j){ if (j){ ui.f = {}; render(); } });
    if (f.dataset.actForm === 'partner') return post('api/away/partner', { name: String(fv('ptname', (DEV && DEV.partner && DEV.partner.name) || '')).trim(), mac: String(fv('ptmac', (DEV && DEV.partner && DEV.partner.mac) || '')).trim() }).then(function(){ ui.f.ptname = undefined; ui.f.ptmac = undefined; loadDevices(); }, oops);
    if (f.dataset.actForm === 'axskill') return post('api/alexa/skill', { id: String(fv('axskill', '')).trim() }).then(function(j){ ui.f.axskill = ''; ALEXA = j; render(); }, oops);
    if (f.dataset.actForm === 'axlink') return post('api/alexa/link', { code: String(fv('axlink', '')).trim() }).then(function(j){ ui.f.axlink = ''; ALEXA = j; render(); }, oops);
    if (f.dataset.actForm === 'axcode') return post('api/alexa/code', { code: String(fv('axcode', '')).trim() }).then(function(j){ ui.f.axcode = ''; ALEXA = j; render(); }, oops);
    if (f.dataset.actForm === 'pinset') return post('api/lock/set', { pin: String(fv('newpin', '')).trim() }).then(function(j){ ui.f.newpin = ''; take(j); }, oops);
    if (f.dataset.actForm === 'city'){ var c = String(fv('city', '')).trim(); if (!c) return; return post('api/city', { city: c }).then(function(j){ if (j && j.state) take(j); WX = null; loadWeather(); }, oops); }
    if (f.dataset.actForm === 'ibadd'){ var it = String(fv('ibt', '')).trim(); if (!it) return; ui.f.ibt = ''; return op('inbox.add', { t: it, kind: 'todo', from: '' }); }
    if (f.dataset.actForm === 'cpass') return post('api/car/passenger', { name: fv('cpname', CAR && CAR.passenger ? CAR.passenger.name : ''), mac: fv('cpmac', CAR && CAR.passenger ? CAR.passenger.mac : '') }).then(function(j){ ui.f.cpname = undefined; ui.f.cpmac = undefined; if (j && j.msg) toast(j.msg); refreshCar(); }, oops);
    if (f.dataset.actForm === 'scsave'){ var sn = String(fv('scname', '')).trim(); if (!sn) return toast('Give the scene a name.'); return post('api/lights/scene-save', { name: sn }).then(function(){ ui.f.scname = ''; loadLights(); }, oops); }
    if (f.dataset.actForm === 'wteach'){ var ww = f.dataset.w, wm = String(fv('wm_' + ww, '')).trim(); if (!wm) return toast('Type what “' + ww + '” means.'); return teachWord(ww, wm, 'auto').then(function(){ ui.f['wm_' + ww] = ''; }); }
    if (f.dataset.actForm === 'wadd'){ var wr = fv('wrole', 'auto'); return teachWord(fv('wheard', ''), wr === 'call' ? '' : fv('wmeans', ''), wr).then(function(j){ if (j){ ui.f.wheard = ''; ui.f.wmeans = ''; render(); } }); }
    if (f.dataset.actForm === 'mac') return post('api/away/settings', { mac: fv('mac', ''), phone: 'your phone' }).then(function(){ ui.f.mac = ''; loadDevices(); }, oops);
    if (f.dataset.form === 'todo'){
      var tt = String(fv('t', '')).trim(); if (!tt) return;
      var list = fv('list', 'today'), pr = fv('prio', 'med');
      ui.sheet = null; ui.f = {};
      op('todo.add', { list: list, t: tt, p: pr }).then(function(j){ var l = j && j.state.lists[list]; if (l && l.length){ ui.added = l[l.length - 1].id; render(); } });
    }
  });
  document.addEventListener('keydown', function(e){
    ui.idleAt = Date.now();   // typing counts as using the screen
    if (ui.sheet === 'pin' && !e.ctrlKey && !e.metaKey){
      if (/^\d$/.test(e.key)){ e.preventDefault(); return ACT.pin(null, { v: e.key }); }
      if (e.key === 'Backspace'){ e.preventDefault(); return ACT.pin(null, { v: 'del' }); }
      if (e.key === 'Enter'){ e.preventDefault(); return ACT.pingo(); }
    }
    if (e.key === 'Escape' && ui.sheet){ ui.sheet = null; render(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.tagName !== 'BUTTON'){ e.preventDefault(); e.target.click(); return; }
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f && !e.target.form){ var b = e.target.closest('.hi-sheet, .pg__form'); var go1 = b && b.querySelector('.hi-btn--primary[data-act]'); if (go1){ e.preventDefault(); go1.click(); } }
  });

  // ---------- fit the 1280 x 720 display to the window ----------
  function scale(){
    if (MODE !== 'display') return;
    var w = window.innerWidth, h = window.innerHeight, k = Math.min(w / 1280, h / 720);
    stage.style.transform = 'translate(' + (w - 1280 * k) / 2 + 'px,' + ((h - 720 * k) / 2 - (ui.kbLift || 0)) + 'px) scale(' + k + ')';
  }
  window.addEventListener('resize', scale);

  // ---------- start ----------
  function tick(){ var m = nowM(), idle = idleNow(); if (m !== ui.minute || idle !== ui.wasIdle){ ui.minute = m; ui.wasIdle = idle; render(); } tmTick(); }
  function start(){
    if (MODE === 'display' && !DEMO && window.innerWidth < 760 && !/[?&]full=1/.test(location.search)) return location.replace('phone');
    scale();
    var mq = /[?&]music=([^&#]*)/.exec(location.search);
    if (mq){ try { history.replaceState(null, '', location.pathname + '#settings'); } catch(e){} ui.set = 'music'; store.set('set', 'music'); setTimeout(function(){ toast(decodeURIComponent(mq[1].replace(/\+/g, ' '))); openPage('settings'); }, 600); }
    if (window.Voice) Voice.init({ api: api, toast: toast, esc: esc, demo: DEMO, phone: MODE === 'phone', settings: function(){ return S ? S.settings : {}; }, kiosk: function(){ return !!(ME && ME.kiosk); }, laptop: function(){ return DEMO || !!(ME && ME.laptop); },
      run: function(d){ if (d.check) showCheck(d.check, !!d.goodnight); else if (d.goodnight) sleepNow(); if (d.page && ['today', 'room', 'money'].indexOf(d.page) >= 0) go(d.page); else if (d.page === 'lights' || d.page === 'devices') go('room'); else if (d.page && PAGEFN[d.page]) openPage(d.page); if (d.car === 'confirm' || d.car === 'go') carVoice(d.car === 'go'); loadLights(); loadDevices(); loadSound(); loadAlarms(); },
      demoRun: function(){ return { say: 'Voice works on the laptop' }; } });
    if (DEMO){ loadMusic(); loadAlarms(); loadSound(); window.HI_DEMO_START({ take: function(j){ take(j); }, set: function(k, v){ if (k === 'WX') WX = v; if (k === 'MONEY') MONEY = v; if (k === 'LIGHTS') LIGHTS = v; if (k === 'DEV') DEV = v; if (k === 'CAR') CAR = v; render(); } }); }
    else {
      var first = function(){ loadAll().then(function(){ if (window.Voice && Voice.sync) Voice.sync(); }, function(){ document.getElementById('wait').innerHTML = '<div class="hi-notice" role="status"><span class="hi-disc hi-disc--alert">' + ico('wifi-slash') + '</span><div class="hi-notice__text"><p class="hi-notice__title">Can’t reach the laptop</p><p class="hi-notice__note">Trying again every few seconds.</p></div></div>'; setTimeout(first, 5000); }); };
      first();
      try {
        var es = new EventSource('api/events');
        es.addEventListener('ring', function(e){ try { ringOn(JSON.parse(e.data)); } catch(x){} });
        es.addEventListener('voice', function(e){ try { if (window.Voice && Voice.remote) Voice.remote(JSON.parse(e.data)); } catch(x){} });
        es.addEventListener('changed', function(){
          loadState().catch(function(){}); loadMoney(); loadCar(); loadLights(); loadDevices(); loadMusic(); loadAlarms(); loadSound();
          if (ui.sheet === 'check' && CHECK) recheck();   // a fix landed (the car locked, a light went off): the night check follows
          if (ui.page === 'settings') loadSet(ui.set);
        });
        es.onopen = function(){ if (ui.offline){ ui.offline = false; ui.wasOffline = Date.now(); loadAll().catch(function(){}); render(); setTimeout(render, 4100); } };   // back after an update: loadState reloads the page if the version changed
        es.onerror = function(){ if (!ui.offline){ ui.offline = true; render(); } };
      } catch(e){}
      document.addEventListener('visibilitychange', function(){ if (!document.hidden) loadState().catch(function(){}); });
      var keepOn = function(){ if (MODE === 'display' && navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(function(){}); };
      keepOn(); document.addEventListener('visibilitychange', keepOn);
      setInterval(function(){ loadState().catch(function(){}); }, 5 * 60e3); setInterval(loadWeather, 15 * 60e3); setInterval(loadMoney, 5 * 60e3); setInterval(loadLights, 60e3); setInterval(loadDevices, 60e3); setInterval(loadCar, 60e3); setInterval(loadAlarms, 5 * 60e3); setInterval(loadSound, 60e3);
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function(){});
    }
    setInterval(tick, 1000);
    // "Start the car?" from a phone notification opens Home it at #carstart: the sheet asks, and you tap (H4)
    var carHash = function(){ if (MODE === 'phone' && location.hash === '#carstart'){ ui.sheet = 'carask'; loadCar(); try { history.replaceState(null, '', location.pathname); } catch(e){} render(); return true; } return false; };
    carHash(); setInterval(function(){ if (!DEMO && level() === 'open') loadPoints(); }, 10 * 60e3);
    window.addEventListener('hashchange', function(){ if (carHash()) return; var h = location.hash.slice(1); if (h && h !== ui.screen && (MODE === 'phone' ? ['today', 'house'] : ['today', 'room', 'money', 'inbox', 'week']).indexOf(h) >= 0) go(h); });
  }
  start();
})();
