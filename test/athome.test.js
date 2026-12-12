// The at-home rule (lock.js), simple routines, sleep sounds, battery care and scenes that do more: each on its own,
// then the whole server: the PIN on the bedroom screen, the new pages' addresses, and the connector's newer way of talking.
// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const H = require('../home');
const LOCK = require('../lock');
const tmp = name => fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-' + name + '-'));

// ---------- the at-home rule ----------
test('the at-home rule: open when you are home, house controls when only your partner is, locked when nobody is', () => {
  const DIR = tmp('lock'); let w = { me: true, partner: null, partnerName: '', at: 1 }, t = 1e12, told = 0;
  const L = LOCK({ DATA_DIR: DIR, who: () => w, changed: () => told++, now: () => t });
  try {
    // off until a PIN is chosen and it is switched on
    assert.equal(L.status('u').rule, 'off'); assert.equal(L.level('u'), 'open');
    assert.throws(() => L.setOn('u', true), /Choose a PIN first/);
    for (const bad of ['12', 'abcd', '1111', '1234', '9876', '123456789']) assert.throws(() => L.setPin('u', bad), /PIN/, bad);
    L.setPin('u', '2580');
    assert.doesNotMatch(fs.readFileSync(path.join(DIR, 'lock.json'), 'utf8'), /2580/, 'the PIN itself is never written down');
    w = { me: null, partner: null, partnerName: '', at: 1 };
    assert.throws(() => L.setOn('u', true), /Save your phone/);
    w = { me: true, partner: false, partnerName: 'Maya', at: 1 };
    L.setOn('u', true);
    // the three levels
    assert.deepEqual(pick(L.status('u')), { rule: 'on', me_home: true, partner_home: false, level: 'open', hide_money: false });
    w = { me: false, partner: true, partnerName: 'Maya', at: 1 };
    assert.deepEqual(pick(L.status('u')), { rule: 'on', me_home: false, partner_home: true, level: 'house', hide_money: true });
    assert.equal(L.status('u').partner_name, 'Maya');
    w = { me: false, partner: false, partnerName: 'Maya', at: 1 };
    assert.deepEqual(pick(L.status('u')), { rule: 'on', me_home: false, partner_home: false, level: 'locked', hide_money: true });
    assert.match(L.status('u').checked_at, /^\d{4}-\d\d-\d\dT/);
    // a right PIN opens the bedroom screen for 15 minutes; what the other apps are told doesn't change
    assert.deepEqual(L.unlock('u', '0000'), { ok: false, wait_minutes: 0, why: 'That PIN isn’t right.' });
    assert.equal(L.unlock('u', '2580').ok, true);
    assert.equal(L.level('u'), 'open'); assert.equal(L.status('u').level, 'locked');
    assert.equal(L.view('u').openUntil, t + LOCK.OPEN_MS);
    t += LOCK.OPEN_MS + 1; assert.equal(L.level('u'), 'locked');
    L.unlock('u', '2580'); L.lockNow('u'); assert.equal(L.level('u'), 'locked');
    // five wrong tries: a 15 minute wait, right PIN or not
    for (let i = 0; i < 4; i++) assert.equal(L.check('u', '1').wait_minutes, 0);
    assert.equal(L.check('u', '1').wait_minutes, 15);
    assert.deepEqual(L.check('u', '2580'), { ok: false, wait_minutes: 15, why: 'Too many wrong tries.' });
    t += 15 * 60e3 + 1; assert.equal(L.check('u', '2580').ok, true);
    // it survives a restart; switching it off or forgetting the PIN opens everything
    const L2 = LOCK({ DATA_DIR: DIR, who: () => w, now: () => t });
    assert.equal(L2.level('u'), 'locked'); assert.equal(L2.check('u', '2580').ok, true);
    L.setOn('u', false); assert.equal(L.level('u'), 'open');
    L.forget('u'); assert.equal(L.hasPin('u'), false); assert.equal(L.status('u').rule, 'off');
    assert.ok(told >= 4, 'screens are told when the level can have changed');
  } finally { fs.rmSync(DIR, { recursive: true, force: true }); }
  function pick(s) { return { rule: s.rule, me_home: s.me_home, partner_home: s.partner_home, level: s.level, hide_money: s.hide_money }; }
});

test('what each level holds back on the bedroom screen', () => {
  const held = (lv, p, m = 'GET', body = null) => LOCK.heldBack(lv, p, m, body);
  for (const p of ['/api/money', '/api/op', '/api/car/start', '/api/lights/set']) assert.equal(held('open', p, 'POST', {}), false, p);
  // always: the PIN itself, the live stream, the weather, the backlight, and stopping an alarm that is ringing
  for (const lv of ['house', 'locked']) {
    for (const p of ['/api/lock', '/api/lock/unlock', '/api/lock/now', '/api/events', '/api/health', '/api/weather', '/api/screen/backlight']) assert.equal(held(lv, p, 'POST', {}), false, lv + ' ' + p);
    assert.equal(held(lv, '/api/alarms', 'POST', { act: 'stop' }), false); assert.equal(held(lv, '/api/alarms', 'POST', { act: 'snooze' }), false);
    assert.equal(held(lv, '/api/lock/set', 'POST', { pin: '1' }), true, 'the PIN is not changed from a held-back screen');
    for (const p of ['/api/money', '/api/apps/open', '/api/car/start', '/api/car', '/api/assistant', '/api/account/password', '/api/kiosk', '/api/city']) assert.equal(held(lv, p, 'POST', {}), true, lv + ' ' + p);
    assert.equal(held(lv, '/screen.js'), false, 'pages and scripts are not the rule’s business');
  }
  // locked: the clock only
  assert.equal(held('locked', '/api/state'), false);
  for (const p of ['/api/lights', '/api/lights/set', '/api/tv', '/api/music', '/api/alarms', '/api/goodnight', '/api/routines', '/api/sound', '/api/car/lock', '/api/car/stop']) assert.equal(held('locked', p, 'POST', { act: 'add', on: true }), true, p);
  // house: the house runs, private things wait for the PIN
  for (const p of ['/api/state', '/api/lights', '/api/lights/set', '/api/lights/scene-run', '/api/devices', '/api/tv', '/api/ps5', '/api/away', '/api/music', '/api/music/do', '/api/alarms', '/api/goodnight', '/api/nightcheck', '/api/sound', '/api/voice', '/api/voice/hear'])
    assert.equal(held('house', p, 'POST', {}), false, p);
  assert.equal(held('house', '/api/op', 'POST', { op: 'todo.add' }), false); assert.equal(held('house', '/api/op', 'POST', { op: 'list.add' }), false);
  for (const op of ['settings.set', 'shift.add', 'inbox.done', 'plan.earlier', 'cal.add', 'company.set']) assert.equal(held('house', '/api/op', 'POST', { op }), true, op);
  assert.equal(held('house', '/api/routines', 'GET'), false); assert.equal(held('house', '/api/routines', 'POST', { act: 'save' }), true);
  assert.equal(held('house', '/api/battery', 'GET'), false); assert.equal(held('house', '/api/battery', 'POST', { on: true }), true);
  assert.equal(held('house', '/api/music/setup', 'POST', {}), true); assert.equal(held('house', '/api/music/spotify/start'), true);
  // the car: locking it and turning it off are always fine while someone is in the house; unlocking and starting are not
  assert.equal(held('house', '/api/car/lock', 'POST', { on: true }), false); assert.equal(held('house', '/api/car/stop', 'POST', {}), false);
  assert.equal(held('house', '/api/car/lock', 'POST', { on: false }), true); assert.equal(held('house', '/api/car/start', 'POST', {}), true);
});

test('what a held-back screen is sent: no Inbox, pay or links at house level, only how it looks when locked', () => {
  const s = H.sample(H.ymd(new Date()));
  s.settings.rate = 21.5; s.settings.splitUrl = 'https://split.example'; s.settings.budgetUrl = 'https://budget.example'; s.settings.calUrl = 'https://cal.example/a.ics';
  s.cals = [{ id: 'k1', name: 'Family', url: 'https://cal.example/secret.ics', color: 'green' }];
  assert.equal(LOCK.strip(H, s, 'open'), s);
  const h = LOCK.strip(H, s, 'house');
  assert.deepEqual(h.inbox, []); assert.equal(h.settings.rate, 0); assert.equal(h.settings.splitUrl, ''); assert.equal(h.settings.budgetUrl, ''); assert.equal(h.settings.calUrl, 'set');
  assert.deepEqual(h.cals, [{ id: 'k1', name: 'Family', color: 'green', url: '' }]);
  assert.deepEqual(h.lists, s.lists, 'lists stay'); assert.deepEqual(h.shifts, s.shifts, 'the week stays');
  assert.ok(s.inbox.length && s.settings.rate === 21.5 && s.cals[0].url, 'the real state is untouched');
  const l = LOCK.strip(H, s, 'locked'), text = JSON.stringify(l);
  assert.deepEqual(l.shifts, []); assert.deepEqual(l.events, []); assert.deepEqual(l.inbox, []);
  for (const secret of ['split.example', 'budget.example', 'cal.example', 'Laundry', 'Maya']) assert.ok(!text.includes(secret), secret + ' is not sent to a locked screen');
  assert.equal(l.settings.look, s.settings.look); assert.equal(l.settings.city, s.settings.city); assert.equal(l.settings.nightFrom, s.settings.nightFrom);
});

// ---------- simple routines ----------
test('routines: clean rules, the clock, sunset, shifts, coming and going, only when home, and never the car', async () => {
  const R = require('../routines'), DIR = tmp('rout');
  let t = new Date(2026, 11, 7, 17, 59), home = true; const ran = [];
  const r = R({ DATA_DIR: DIR, readBody: async req => req.body, send: (res, status, body) => { res.status = status; res.body = body; }, run: async (uid, a) => { ran.push(a.k + ':' + (a.id || a.q || a.t || '')); return a.k; }, isHome: () => home, now: () => t });
  const post = async body => { const res = {}; await r.handle({ body }, res, 'u', '/api/routines', 'POST'); return res; };
  try {
    // what a routine may be
    assert.throws(() => R.clean({ name: '', when: { k: 'home' }, then: [{ k: 'lights' }] }), /name/);
    assert.throws(() => R.clean({ name: 'x', when: { k: 'never' }, then: [{ k: 'lights' }] }), /what starts it/);
    assert.throws(() => R.clean({ name: 'x', when: { k: 'time', at: '25:00' }, then: [{ k: 'lights' }] }), /time/);
    assert.throws(() => R.clean({ name: 'x', when: { k: 'home' }, then: [] }), /at least one/);
    assert.throws(() => R.clean({ name: 'x', when: { k: 'home' }, then: [{ k: 'say', t: ' ' }] }), /say/);
    for (const car of ['car', 'start', 'car.start', 'lock', 'unlock']) assert.throws(() => R.clean({ name: 'x', when: { k: 'home' }, then: [{ k: car }] }), /can run a scene/, 'no ' + car + ' action exists');
    const c = R.clean({ name: '  Evening   lights ', when: { k: 'time', at: '18:00', days: [5, 1, 1, 9, 'x'] }, then: [{ k: 'scene', id: 'c1' }, { k: 'lights', on: true }, { k: 'music', q: '' }, { k: 'say', t: 'hi' }, { k: 'inbox', t: 'dropped: a fifth step' }], home: true });
    assert.equal(c.name, 'Evening lights'); assert.deepEqual(c.when, { k: 'time', at: '18:00', days: [1, 5] }); assert.equal(c.home, true);
    assert.deepEqual(c.then, [{ k: 'scene', id: 'c1' }, { k: 'lights', on: false }, { k: 'music', q: '' }, { k: 'say', t: 'hi' }], 'four steps at most, and lights only ever go off');
    assert.equal(R.clean({ name: 'x', when: { k: 'home' }, then: [{ k: 'lights' }], home: true }).home, undefined, '“only when home” is for the clock and sunset');
    assert.deepEqual(R.clean({ name: 'x', when: { k: 'sunset', off: -500 }, then: [{ k: 'lights' }] }).when, { k: 'sunset', off: -90 });
    assert.equal(R.whenWords({ k: 'time', at: '18:00', days: [1, 2, 3, 4, 5] }), 'Weekdays at 18:00'); assert.equal(R.whenWords({ k: 'sunset', off: -20 }), '20 minutes before sunset'); assert.equal(R.whenWords({ k: 'leave' }), 'When I leave');

    // saved through the page's address; December 7 2026 is a Monday
    let res = await post({ act: 'save', name: 'Evening', when: { k: 'time', at: '18:00', days: [1] }, then: [{ k: 'scene', id: 'c1' }], home: true });
    assert.equal(res.status, 200); const evening = res.body.routines[0].id;
    await post({ act: 'save', name: 'Dusk', when: { k: 'sunset', off: -20 }, then: [{ k: 'say', t: 'dusk' }] });
    await post({ act: 'save', name: 'Shift', when: { k: 'shift', before: 60 }, then: [{ k: 'inbox', t: 'pack lunch' }] });
    await post({ act: 'save', name: 'Back', when: { k: 'home' }, then: [{ k: 'music', q: 'chill' }] });
    await post({ act: 'save', name: 'Out', when: { k: 'leave' }, then: [{ k: 'lights' }] });
    assert.equal((await post({ act: 'save', name: 'Bad', when: { k: 'home' }, then: [{ k: 'car' }] })).status, 400);
    assert.equal(r.view('u').routines.length, 5);

    await r.tick('u', { sunset: 16 * 60 + 40, shifts: [] }); assert.deepEqual(ran, [], '17:59: nothing yet');
    t = new Date(2026, 11, 7, 18, 0); await r.tick('u', {}); await r.tick('u', {});
    assert.deepEqual(ran, ['scene:c1'], 'once at 18:00, even when the minute is looked at twice');
    t = new Date(2026, 11, 8, 18, 0); await r.tick('u', {}); assert.equal(ran.length, 1, 'not on Tuesday');
    t = new Date(2026, 11, 14, 18, 0); home = false; await r.tick('u', {}); assert.equal(ran.length, 1, 'not when nobody is home');
    home = true; t = new Date(2026, 11, 14, 16, 20); await r.tick('u', { sunset: 16 * 60 + 40 }); assert.equal(ran.pop(), 'say:dusk');
    t = new Date(2026, 11, 14, 13, 0); await r.tick('u', { shifts: [new Date(2026, 11, 14, 14, 0).getTime()] }); assert.equal(ran.pop(), 'inbox:pack lunch');
    await r.fire('u', 'home'); assert.equal(ran.pop(), 'music:chill');
    await r.fire('u', 'leave'); assert.equal(ran.pop(), 'lights:');
    assert.match(r.view('u').routines[4].last.msg, /lights/); assert.equal(r.view('u').routines[4].last.why, 'leave');

    // pause, run now, remove; and it is kept for the next start
    await post({ act: 'toggle', id: evening }); t = new Date(2026, 11, 21, 18, 0); const before = ran.length; await r.tick('u', {}); assert.equal(ran.length, before, 'a paused routine stays quiet');
    assert.equal((await post({ act: 'run', id: evening })).body.msg, 'scene');
    assert.equal(R({ DATA_DIR: DIR, readBody: null, send: null, run: null }).list('u').length, 5);
    assert.equal((await post({ act: 'del', id: evening })).body.routines.length, 4);
    assert.equal((await post({ act: 'del', id: 'gone' })).status, 400);
    for (let i = 0; i < 8; i++) await post({ act: 'save', name: 'More ' + i, when: { k: 'alarm' }, then: [{ k: 'lights' }] });
    assert.match((await post({ act: 'save', name: 'One too many', when: { k: 'alarm' }, then: [{ k: 'lights' }] })).body.error, /a lot of routines/);
  } finally { fs.rmSync(DIR, { recursive: true, force: true }); }
});

// ---------- sleep sounds ----------
test('sleep sounds: three kinds at a gentle level, a soft start, a fade at the end, and a timer', () => {
  const S = require('../sounds');
  assert.deepEqual(Object.keys(S.KINDS), ['rain', 'fan', 'noise']);
  for (const kind of Object.keys(S.KINDS)) {
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // the same "random" every run
    const f = S.maker(kind, rand)(S.RATE * 2); let peak = 0, sq = 0;
    for (const x of f) { peak = Math.max(peak, Math.abs(x)); sq += x * x; }
    const rms = Math.sqrt(sq / f.length);
    assert.ok(peak <= 1, kind + ' never clips (peak ' + peak.toFixed(2) + ')');
    assert.ok(rms > 0.05 && rms < 0.6, kind + ' is neither silent nor harsh (level ' + rms.toFixed(2) + ')');
  }
  // 16-bit sound with the loudness going from one level to another
  const flat = n => new Float32Array(n).fill(1), buf = S.chunk(flat, 100, 0, 1, 0.5);
  assert.equal(buf.length, 200); assert.equal(buf.readInt16LE(0), 0);
  assert.ok(Math.abs(buf.readInt16LE(198) - Math.round(0.99 * 0.5 * 32767)) <= 1);
  assert.equal(S.chunk(flat, 4, 1, 1, 9).readInt16LE(0), 32767, 'never past full scale');

  let t = 1e12, told = 0; const s = S({ quiet: true, now: () => t, changed: () => told++ });
  assert.equal(s.view().playing, null); assert.equal(s.stop(), 'No sound is playing');
  assert.throws(() => s.start('whales'), /rain, fan or soft noise/);
  assert.equal(s.start('rain', 30), 'Rain for 30 minutes'); assert.equal(s.start('fan', 60), 'Fan for 1 hour'); assert.equal(s.start('noise', 120), 'Soft noise for 2 hours');
  assert.equal(s.start('rain', 9999), 'Rain for 8 hours', 'eight hours at most');
  s.start('rain', 10);
  assert.deepEqual(s.view().playing, { kind: 'rain', name: 'Rain', until: t + 10 * 60e3 });
  assert.equal(s.level(), 0); t += 1500; assert.ok(Math.abs(s.level() - 0.5) < 0.01, 'half way up after a second and a half');
  t += 5 * 60e3; assert.equal(s.level(), 1);
  t = 1e12 + 9.5 * 60e3; assert.ok(Math.abs(s.level() - 0.5) < 0.01, 'half way down in the last minute');
  assert.equal(s.stop(), 'Rain off'); assert.equal(s.view().playing, null);
  assert.ok(told >= 6);
});

// ---------- battery care ----------
test('battery care: reads the laptop’s battery and its 60% switch, and says the one command when it may not write it', () => {
  const B = require('../battery'), DIR = tmp('bat'), sys = path.join(DIR, 'power'), care = path.join(DIR, 'conservation_mode');
  try {
    assert.deepEqual(B({ SYS: path.join(DIR, 'none'), CARE: '' }).view(), { has: false, percent: null, status: '', care: '', canSet: false, cmd: '' });
    fs.mkdirSync(path.join(sys, 'BAT0'), { recursive: true }); fs.mkdirSync(path.join(sys, 'AC'));
    fs.writeFileSync(path.join(sys, 'BAT0', 'capacity'), '97\n'); fs.writeFileSync(path.join(sys, 'BAT0', 'status'), 'Charging\n'); fs.writeFileSync(care, '0\n');
    const b = B({ SYS: sys, CARE: care });
    assert.deepEqual(b.view(), { has: true, percent: 97, status: 'Charging', care: 'off', canSet: true, cmd: '' });
    assert.equal(b.set(true).care, 'on'); assert.equal(fs.readFileSync(care, 'utf8'), '1');
    assert.equal(b.set(false).care, 'off');
    assert.throws(() => B({ SYS: sys, CARE: path.join(DIR, 'missing') }).set(true), /no battery care switch/);
    if (process.getuid && process.getuid() !== 0) {   // root may write anything, so this part only means something for an ordinary user
      fs.chmodSync(care, 0o444);
      const v = b.view(); assert.equal(v.canSet, false);
      assert.match(v.cmd, /sudo tee \/etc\/tmpfiles\.d\/home-it-battery\.conf/); assert.ok(v.cmd.includes(care));
      assert.throws(() => b.set(true), /allow this once/);
    }
  } finally { fs.rmSync(DIR, { recursive: true, force: true }); }
});

// ---------- scenes that do more ----------
test('a saved scene can also switch the TV and start or pause music', async () => {
  const DIR = tmp('scene'), did = [], sent = [];
  const wiz = { set: async (b, w) => { sent.push(b.mac); }, find: async () => [], get: async () => ({ state: true, dimming: 50 }) };
  fs.writeFileSync(path.join(DIR, 'lights.json'), JSON.stringify({ u: { bulbs: [{ mac: 'a8bb50000001', ip: '10.0.0.5', name: 'Lamp', room: 'Bedroom' }], schedules: [], sleep: null, saved: [{ id: 'c1', name: 'Movie', bulbs: { a8bb50000001: { state: true, dimming: 20 } } }] } }));
  const L = require('../lights')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, wiz, extras: async (uid, also) => { did.push(also); return ['TV on Netflix', 'music paused']; }, tvApps: () => ['netflix', 'youtube'] });
  try {
    assert.throws(() => L.sceneAlso('u', 'nope', {}), /gone/);
    assert.throws(() => L.sceneAlso('u', 'c1', { tv: 'explode' }), /on, off, or opened on an app/);
    assert.throws(() => L.sceneAlso('u', 'c1', { tv: 'app:tiktok' }), /one of the TV’s apps/);
    assert.throws(() => L.sceneAlso('u', 'c1', { music: 'loud' }), /paused, or something can be played/);
    assert.equal(L.sceneAlso('u', 'c1', { tv: 'app:netflix', music: 'pause' }), 'Saved');
    assert.deepEqual((await L.view('u')).saved, [{ id: 'c1', name: 'Movie', n: 1, also: { tv: 'app:netflix', music: 'pause' } }]);
    assert.deepEqual(L.savedNames('u').map(x => x.name), ['Movie']);
    const said = await L.runScene('u', 'movie');
    assert.deepEqual(sent, ['a8bb50000001'], 'the lights first'); assert.deepEqual(did, [{ tv: 'app:netflix', music: 'pause' }], 'then the rest');
    assert.match(said, /Movie/); assert.match(said, /TV on Netflix/);
    L.sceneAlso('u', 'c1', { music: 'play:my chill playlist' }); assert.deepEqual((await L.view('u')).saved[0].also, { music: 'play:my chill playlist' });
    L.sceneAlso('u', 'c1', {}); assert.deepEqual((await L.view('u')).saved[0].also, {}, 'empty takes the extras away');
    did.length = 0; await L.runScene('u', 'c1'); assert.deepEqual(did, [], 'a plain scene touches only the lights');
  } finally { L.stop && L.stop(); fs.rmSync(DIR, { recursive: true, force: true }); }
});

// ---------- the whole server ----------
const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = tmp('athome');
const PORT = 8931, WX = 8932, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, ALERTS_URL: `http://127.0.0.1:${WX}/alerts`,
  BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', CAL_PRIVATE: 'yes', BACKLIGHT_DIR: path.join(DATA, 'no-backlight'), BATTERY_DIR: path.join(DATA, 'power'), CARE_FILE: path.join(DATA, 'conservation_mode'), PLAN_TICK_MS: '200', WHO_HOME_MS: '0' };   // WHO_HOME_MS 0: a phone that isn't on the Wi-Fi counts as out at once
const cli = (args, extra = {}) => execFileSync('node', [SERVER, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
let proc, fake, cookie = '', kiosk = '', key = '';
const call = async (p, body, opts = {}) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(opts.anon ? {} : { Cookie: opts.cookie || cookie }) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const cookieOf = r => (r.headers.get('set-cookie') || '').split(';')[0];
const wait = ms => new Promise(r => setTimeout(r, ms));

test.before(async () => {
  fs.mkdirSync(path.join(DATA, 'power', 'BAT0'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'power', 'BAT0', 'capacity'), '100\n'); fs.writeFileSync(path.join(DATA, 'power', 'BAT0', 'status'), 'Full\n'); fs.writeFileSync(path.join(DATA, 'conservation_mode'), '0\n');
  assert.match(cli(['add-user', 'Sherry'], { NEW_PASSWORD: 'correct horse' }), /Added Sherry/);
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  cookie = cookieOf(await call('/api/login', { name: 'sherry', password: 'correct horse' }, { anon: true }));
  const link = cli(['kiosk-link', 'Sherry']).match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  kiosk = cookieOf(await call(link, null, { anon: true }));
  key = cli(['mcp-key', 'Sherry']).match(/hik_\S+/)[0];
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('the PIN on the bedroom screen: off until set up, then only the clock while no phone is home', async () => {
  // as it comes: no PIN, the rule off, the bedroom screen open
  let v = (await call('/api/state', null, { cookie: kiosk })).json;
  assert.equal(v.me.kiosk, true); assert.deepEqual([v.lock.on, v.lock.hasPin, v.lock.rule, v.lock.level], [false, false, 'off', 'open']);
  assert.equal((await call('/api/lock/set', { on: true })).status, 400);
  assert.match((await call('/api/lock/set', { pin: '1234' })).json.error, /harder to guess/);
  assert.equal((await call('/api/lock/set', { pin: '2580' })).json.lock.hasPin, true);
  assert.match((await call('/api/lock/set', { on: true })).json.error, /Save your phone/);
  // a phone that is saved but nowhere on the Wi-Fi: nobody is home
  assert.equal((await call('/api/away/settings', { mac: '3a:1f:9c:22:7b:e0', phone: 'my phone' })).status, 200);
  const on = await call('/api/lock/set', { on: true });
  assert.equal(on.status, 200); assert.equal(on.json.lock.rule, 'on'); assert.equal(on.json.lock.base, 'locked');
  assert.equal(on.json.lock.level, 'open', 'a phone or another browser is never held back: it signed in with the password');
  await call('/api/op', { op: 'todo.add', args: { t: 'A private to-do' } });
  await call('/api/op', { op: 'inbox.add', args: { t: 'A private note', kind: 'todo', from: '' } });

  // the bedroom screen now gets the clock and nothing else
  v = (await call('/api/state', null, { cookie: kiosk })).json;
  assert.equal(v.lock.level, 'locked'); assert.ok(!JSON.stringify(v.state).includes('private'), 'nothing of yours is sent to a locked screen');
  for (const [p, body] of [['/api/money'], ['/api/lights'], ['/api/alarms'], ['/api/car'], ['/api/op', { op: 'todo.add', args: { t: 'x' } }], ['/api/goodnight', {}], ['/api/assistant'], ['/api/routines']]) {
    const r = await call(p, body, { cookie: kiosk });
    assert.equal(r.status, 423, p); assert.equal(r.json.locked, true); assert.equal(r.json.level, 'locked');
  }
  const wx = await call('/api/weather', null, { cookie: kiosk });
  assert.equal(wx.status, 200); assert.equal(wx.json.earlier, null, 'the weather shows, the question about your shift does not');
  assert.equal((await call('/api/alarms', { act: 'stop' }, { cookie: kiosk })).status, 200, 'a ringing alarm can always be stopped');
  // the PIN can't be changed or switched off from the screen it guards
  assert.ok([403, 423].includes((await call('/api/lock/set', { on: false }, { cookie: kiosk })).status));

  // wrong, then right: open for 15 minutes; Lock now closes it again
  const no = await call('/api/lock/unlock', { pin: '0000' }, { cookie: kiosk });
  assert.equal(no.status, 403); assert.match(no.json.error, /isn’t right/);
  const yes = await call('/api/lock/unlock', { pin: '2580' }, { cookie: kiosk });
  assert.equal(yes.status, 200); assert.equal(yes.json.lock.level, 'open'); assert.ok(yes.json.lock.openUntil > Date.now()); assert.ok(JSON.stringify(yes.json.state).includes('A private to-do'));
  assert.equal((await call('/api/alarms', null, { cookie: kiosk })).status, 200);
  assert.equal((await call('/api/lock/now', {}, { cookie: kiosk })).json.lock.level, 'locked');
  assert.equal((await call('/api/alarms', null, { cookie: kiosk })).status, 423);
  // five wrong tries: wait
  for (let i = 0; i < 5; i++) await call('/api/lock/unlock', { pin: '1' }, { cookie: kiosk });
  const stuck = await call('/api/lock/unlock', { pin: '2580' }, { cookie: kiosk });
  assert.equal(stuck.status, 429); assert.match(stuck.json.error, /Wait 15 minutes/);

  // what the other apps are told, and the PIN check that only a key made on the laptop may use
  const who = (await mcp('tools/call', { name: 'who_is_home', arguments: {} })).json.result;
  // (since v2.17.3 the sentence comes first in the data too, as summary, for assistants that read only the data)
  assert.deepEqual(Object.keys(who.structuredContent).sort(), ['checked_at', 'hide_money', 'level', 'me_home', 'partner_home', 'partner_name', 'rule', 'summary']);
  assert.equal(who.structuredContent.summary, who.content[0].text);
  assert.deepEqual([who.structuredContent.rule, who.structuredContent.me_home, who.structuredContent.level, who.structuredContent.hide_money], ['on', false, 'locked', true]);
  const pin = (await mcp('tools/call', { name: 'check_home_pin', arguments: { pin: '2580' } })).json.result;
  assert.deepEqual(pin.structuredContent, { summary: pin.content[0].text, ok: false, wait_minutes: 15 }, 'the wait counts for everyone who asks');

  // switched off from the phone: everything is open again, and forgetting the PIN leaves nothing behind
  assert.equal((await call('/api/lock/set', { on: false })).json.lock.rule, 'off');
  assert.equal((await call('/api/state', null, { cookie: kiosk })).json.lock.level, 'open');
  assert.equal((await call('/api/lock/set', { forget: true })).json.lock.hasPin, false);
  assert.equal((await call('/api/away/settings', { mac: '' })).status, 200);
});

test('your partner’s phone, sleep sounds, battery care, routines and the assistant page answer', async () => {
  const p = await call('/api/away/partner', { name: 'Maya', mac: '3A-1F-9C-22-7B-E1' });
  assert.equal(p.status, 200);
  const dev = (await call('/api/devices')).json;
  assert.equal(dev.partner.name, 'Maya'); assert.equal(dev.partner.mac, '3a:1f:9c:22:7b:e1'); assert.equal(dev.partner.fromCar, false);
  assert.equal(dev.who.partner, false); assert.equal(dev.who.partnerName, 'Maya'); assert.equal(dev.who.me, null, 'no phone of your own saved: nobody can tell');
  assert.equal((await call('/api/away/partner', { name: 'Maya', mac: 'not a mac' })).status, 400);
  assert.equal((await call('/api/away/partner', { mac: '' })).status, 200); assert.equal((await call('/api/devices')).json.partner, null);

  let s = (await call('/api/sound')).json;
  assert.equal(s.playing, null); assert.deepEqual(s.kinds.map(k => k.id), ['rain', 'fan', 'noise']);
  s = (await call('/api/sound', { kind: 'rain', minutes: 30 })).json;
  assert.equal(s.msg, 'Rain for 30 minutes'); assert.equal(s.playing.kind, 'rain'); assert.ok(s.playing.until > Date.now() + 29 * 60e3);
  assert.equal((await call('/api/sound', { kind: 'thunder' })).status, 400);
  assert.equal((await call('/api/sound', { act: 'stop' })).json.playing, null);

  let b = (await call('/api/battery')).json;
  assert.deepEqual([b.has, b.percent, b.status, b.care, b.canSet], [true, 100, 'Full', 'off', true]);
  b = (await call('/api/battery', { on: true })).json; assert.equal(b.care, 'on'); assert.match(b.msg, /60%/);
  assert.equal(fs.readFileSync(path.join(DATA, 'conservation_mode'), 'utf8'), '1');

  let r = await call('/api/routines', { act: 'save', name: 'Note at night', when: { k: 'time', at: '22:00', days: [0, 1, 2, 3, 4, 5, 6] }, then: [{ k: 'inbox', t: 'Charge the phone' }, { k: 'say', t: 'Time for bed' }] });
  assert.equal(r.status, 200); const id = r.json.routines[0].id;
  r = await call('/api/routines', { act: 'run', id });
  assert.match(r.json.msg, /Inbox/i); assert.ok(r.json.routines[0].last.at);
  assert.ok((await call('/api/state')).json.state.inbox.some(x => x.t === 'Charge the phone'), 'Run now did what the routine says');
  assert.equal((await call('/api/routines', { act: 'save', name: 'Car', when: { k: 'home' }, then: [{ k: 'car', do: 'start' }] })).status, 400);
  assert.equal((await call('/api/routines', { act: 'del', id })).json.routines.length, 0);

  const a = (await call('/api/assistant')).json;
  assert.deepEqual(a.prompts.map(x => x.name), ['morning_brief', 'schedule_photo', 'sunday_money_checkin']);
  assert.ok(a.prompts.every(x => x.title && x.description && x.text.length > 80)); assert.match(a.address, /\/mcp$/); assert.equal(typeof a.connected, 'number');
});

test('alarms that repeat, reminders from the page, more calendars and the night check', async () => {
  let r = await call('/api/alarms', { act: 'add', kind: 'remind', at: '21:00', t: '', days: [1] });
  assert.equal(r.status, 400); assert.match(r.json.error, /what the reminder is for/);
  r = await call('/api/alarms', { act: 'add', kind: 'remind', at: '21:00', t: 'take my vitamins', days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(r.status, 200); assert.match(r.json.msg, /Reminder set for .*, and it repeats/);
  const rem = r.json.alarms.find(x => x.t === 'take my vitamins'); assert.equal(rem.kind, 'remind'); assert.deepEqual(rem.days, [0, 1, 2, 3, 4, 5, 6]);
  r = await call('/api/alarms', { act: 'add', at: '06:30', days: [1, 2, 3, 4, 5] });
  const al = r.json.alarms.find(x => x.kind === 'alarm'); assert.deepEqual(al.days, [1, 2, 3, 4, 5]);
  assert.deepEqual(Object.keys(r.json.work).sort(), ['alarm', 'next', 'on', 'skipped']); assert.equal(r.json.work.on, false);
  for (const x of r.json.alarms) await call('/api/alarms', { act: 'del', id: x.id });
  assert.deepEqual((await call('/api/alarms')).json.alarms, []);

  // two more calendars, each with a name and a colour; the same link twice is refused; the links stay out of a house-level view (tested above)
  r = await call('/api/op', { op: 'cal.add', args: { name: 'Family', url: `webcal://127.0.0.1:${WX}/cal.ics`, color: 'green' } });
  assert.equal(r.status, 200); assert.equal(r.json.state.cals[0].color, 'green'); assert.match(r.json.state.cals[0].url, /^https:\/\//);
  assert.equal((await call('/api/op', { op: 'cal.add', args: { name: 'Again', url: `https://127.0.0.1:${WX}/cal.ics` } })).status, 400);
  assert.equal((await call('/api/op', { op: 'cal.add', args: { name: '', url: 'https://x.example/a.ics' } })).status, 400);
  const cid = r.json.state.cals[0].id; assert.deepEqual(r.json.cals.map(c => c.id), [cid]);
  r = await call('/api/op', { op: 'cal.edit', args: { id: cid, name: 'Home', color: 'pink' } }); assert.deepEqual([r.json.state.cals[0].name, r.json.state.cals[0].color], ['Home', 'pink']);
  assert.equal((await call('/api/op', { op: 'cal.del', args: { id: cid } })).json.state.cals.length, 0);

  // the night check with nothing connected: an honest short list, and a sentence to say
  const n = (await call('/api/nightcheck')).json;
  assert.ok(Array.isArray(n.rows) && n.rows.some(x => x.k === 'alarm')); assert.equal(typeof n.say, 'string'); assert.ok(n.rows.every(x => x.t && [true, false, null].includes(x.ok)));
  const g = (await call('/api/goodnight', {})).json; assert.ok(g.msg); assert.ok(g.check && Array.isArray(g.check.rows));
});

// ---------- the connector: the old handshake still works, and the 2026-07-28 revision works beside it ----------
const NEW = '2026-07-28', META = 'io.modelcontextprotocol/';
const mcp = async (method, params = {}, o = {}) => {
  const body = { jsonrpc: '2.0', method, params: o.old ? params : { ...params, _meta: { [META + 'protocolVersion']: o.version || NEW, ...(o.caps ? { [META + 'clientCapabilities']: o.caps } : {}) } } };
  if (!o.notify) body.id = 1;
  const named = method === 'tools/call' || method === 'prompts/get' ? params.name : null;
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (o.key || key), ...(o.old ? {} : { 'MCP-Protocol-Version': o.version || NEW, 'Mcp-Method': method, ...(named != null ? { 'Mcp-Name': named } : {}) }), ...(o.headers || {}) };
  for (const k of Object.keys(headers)) if (headers[k] === null) delete headers[k];
  const r = await fetch(BASE + '/mcp' + (o.query || ''), { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};

test('the connector speaks the 2026-07-28 revision next to the old one', async () => {
  // the old way: a handshake, then calls
  const init = await mcp('initialize', { protocolVersion: '2025-06-18' }, { old: true });
  assert.equal(init.status, 200); assert.equal(init.json.result.protocolVersion, '2025-06-18'); assert.ok(init.json.result.capabilities.prompts);
  const oldNames = (await mcp('tools/list', {}, { old: true })).json.result.tools.map(t => t.name);
  assert.ok(oldNames.includes('who_is_home') && oldNames.includes('check_home_pin') && oldNames.includes('night_check') && oldNames.includes('run_scene'));
  assert.deepEqual((await mcp('prompts/list', {}, { old: true })).json.result.prompts.map(p => p.name), ['morning_brief', 'schedule_photo', 'sunday_money_checkin']);
  const got = (await mcp('prompts/get', { name: 'morning_brief' }, { old: true })).json.result;
  assert.equal(got.messages[0].role, 'user'); assert.match(got.messages[0].content.text, /morning brief/i);

  // the new way: no handshake; every request says its version, in the body and in the headers
  const disc = await mcp('server/discover');
  assert.equal(disc.status, 200); assert.equal(disc.json.result.resultType, 'complete'); assert.ok(disc.json.result.supportedVersions.includes(NEW));
  assert.ok(disc.json.result._meta[META + 'serverInfo'].name); assert.ok(disc.json.result.ttlMs > 0);
  const list = (await mcp('tools/list')).json.result;
  assert.equal(list.resultType, 'complete'); assert.deepEqual(list.tools.map(t => t.name), oldNames); assert.equal(list.cacheScope, 'private'); assert.ok(list.ttlMs > 0);
  const pl = (await mcp('prompts/list')).json.result; assert.equal(pl.prompts.length, 3); assert.equal(pl.cacheScope, 'public');
  assert.match((await mcp('prompts/get', { name: 'schedule_photo' })).json.result.messages[0].content.text, /schedule/);
  const today = (await mcp('tools/call', { name: 'get_today', arguments: {} })).json.result;
  assert.equal(today.resultType, 'complete'); assert.ok(today.content[0].text.length > 10);

  // what it refuses, and how
  const ver = await mcp('tools/list', {}, { version: '2025-06-18' });
  assert.equal(ver.status, 400); assert.equal(ver.json.error.code, -32022); assert.deepEqual(ver.json.error.data, { supported: [NEW], requested: '2025-06-18' });
  for (const headers of [{ 'MCP-Protocol-Version': null }, { 'Mcp-Method': 'tools/call' }, { 'Mcp-Method': null }]) {
    const r = await mcp('tools/list', {}, { headers }); assert.equal(r.status, 400, JSON.stringify(headers)); assert.equal(r.json.error.code, -32020);
  }
  const name = await mcp('tools/call', { name: 'get_today', arguments: {} }, { headers: { 'Mcp-Name': 'remove_todo' } });
  assert.equal(name.status, 400); assert.equal(name.json.error.code, -32020);
  for (const gone of ['initialize', 'ping', 'no/such']) { const r = await mcp(gone); assert.equal(r.status, 404, gone); assert.equal(r.json.error.code, -32601); }
  assert.equal((await mcp('notifications/initialized', {}, { notify: true })).status, 202);
  assert.equal((await mcp('tools/list', {}, { key: 'hik_wrong' })).status, 401);
  const inLink = await mcp('tools/list', {}, { query: '?key=' + key, headers: { Authorization: null } });
  assert.equal(inLink.status, 401, 'the newer way takes the key in the Authorization header only'); assert.match(inLink.headers.get('www-authenticate'), /resource_metadata=/);
  assert.equal((await mcp('tools/call', { name: 'no_such_tool', arguments: {} })).json.error.code, -32602);
});

test('a tool that can’t be undone asks first when the assistant can show a question', async () => {
  await call('/api/op', { op: 'todo.add', args: { t: 'Keep me' } });
  const args = { text: 'Keep me' }, caps = { elicitation: {} };
  const tools = (await mcp('tools/list')).json.result.tools, rm = tools.find(t => t.name === 'remove_todo');
  assert.equal(rm.annotations.destructiveHint, true);
  const names = Object.keys(rm.inputSchema.properties); for (const k of Object.keys(args)) assert.ok(names.includes(k), 'remove_todo takes ' + k + ' (it takes ' + names + ')');
  const has = async () => (await call('/api/state')).json.state.lists.today.some(x => x.t === 'Keep me');

  // asked: nothing happens yet, and the answer has to come back with the same call
  const ask = (await mcp('tools/call', { name: 'remove_todo', arguments: args }, { caps })).json.result;
  assert.equal(ask.resultType, 'input_required'); assert.equal(ask.inputRequests.confirm.method, 'elicitation/create');
  assert.match(ask.inputRequests.confirm.params.message, /can’t be undone/); assert.equal(typeof ask.requestState, 'string'); assert.equal(await has(), true);
  // "no" changes nothing
  const no = (await mcp('tools/call', { name: 'remove_todo', arguments: args, requestState: ask.requestState, inputResponses: { confirm: { action: 'decline' } } }, { caps })).json.result;
  assert.match(no.content[0].text, /nothing was changed/); assert.equal(await has(), true);
  // a yes for one call can't be spent on another, or with a made-up state
  const other = await mcp('tools/call', { name: 'remove_todo', arguments: { text: 'Something else' }, requestState: ask.requestState, inputResponses: { confirm: { action: 'accept', content: { confirm: true } } } }, { caps });
  assert.equal(other.json.error.code, -32602); assert.match(other.json.error.message, /expired or doesn’t match/);
  const fake2 = await mcp('tools/call', { name: 'remove_todo', arguments: args, requestState: 'made-up', inputResponses: { confirm: { action: 'accept', content: { confirm: true } } } }, { caps });
  assert.equal(fake2.json.error.code, -32602); assert.equal(await has(), true);
  // yes, with the state that was handed out: done
  const yes = (await mcp('tools/call', { name: 'remove_todo', arguments: args, requestState: ask.requestState, inputResponses: { confirm: { action: 'accept', content: { confirm: true } } } }, { caps })).json.result;
  assert.equal(yes.resultType, 'complete'); assert.equal(await has(), false);
  // an assistant that can't show a question is not blocked (it has its own "are you sure")
  await call('/api/op', { op: 'todo.add', args: { t: 'Keep me' } });
  assert.equal((await mcp('tools/call', { name: 'remove_todo', arguments: args })).json.result.resultType, 'complete'); assert.equal(await has(), false);
});

test('the PIN check is for a key made on the laptop, not for an assistant that signed in', async () => {
  // sign in the way Muse or Claude does (OAuth with PKCE), and look at what that token may call
  const crypto = require('crypto'), verifier = crypto.randomBytes(32).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const reg = await (await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Test assistant', redirect_uris: ['https://assistant.example/cb'] }) })).json();
  const q = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: 'https://assistant.example/cb', code_challenge: challenge, code_challenge_method: 'S256', state: 's1' });
  const form = (p, o) => fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
  const ok = await form('/oauth/authorize', { ...Object.fromEntries(q), name: 'Sherry', password: 'correct horse' });
  assert.equal(ok.status, 302);
  const back = new URL(ok.headers.get('location'));
  assert.equal(back.searchParams.get('state'), 's1'); assert.ok(back.searchParams.get('iss'), 'the way back names who issued the code');
  const tok = await (await fetch(BASE + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: 'https://assistant.example/cb', client_id: reg.client_id, code_verifier: verifier }) })).json();
  assert.ok(tok.access_token);
  const names = (await mcp('tools/list', {}, { key: tok.access_token })).json.result.tools.map(t => t.name);
  assert.ok(names.includes('who_is_home')); assert.ok(!names.includes('check_home_pin'), 'not listed for a signed-in assistant');
  assert.equal((await mcp('tools/call', { name: 'check_home_pin', arguments: { pin: '2580' } }, { key: tok.access_token })).json.error.code, -32602, 'and not callable either');
  assert.equal((await mcp('tools/call', { name: 'check_home_pin', arguments: { pin: '2580' } }, { key: tok.access_token, old: true })).json.error.code, -32602);
  // the key from the laptop may ask; with no PIN chosen the answer is simply no
  const none = (await mcp('tools/call', { name: 'check_home_pin', arguments: { pin: '2580' } })).json.result;
  assert.deepEqual(none.structuredContent, { summary: none.content[0].text, ok: false, wait_minutes: 0 });
});

test('weather warnings reach the Weather page and the Inbox once', async () => {
  const w = (await call('/api/weather')).json;
  assert.ok(Array.isArray(w.alerts)); const warn = w.alerts.find(a => a.kind === 'warning');
  assert.ok(warn, 'the stand-in service has one warning for this place'); assert.equal(warn.name, 'Snowfall warning'); assert.ok(warn.until > Date.now());
  assert.ok(!w.alerts.some(a => /ended/i.test(a.name)), 'one that has ended is left out');
  await wait(900);   // the minute tick (every 200 ms in this test) copies it to the Inbox
  const inbox = (await call('/api/state')).json.state.inbox.filter(x => x.from === 'Weather');
  assert.equal(inbox.length, 1, 'once, however many ticks pass'); assert.match(inbox[0].t, /Snowfall warning/); assert.equal(inbox[0].p, 'high');
  // switched off: the page shows none
  await call('/api/op', { op: 'settings.set', args: { key: 'alerts', value: 'off' } });
  assert.deepEqual((await call('/api/weather')).json.alerts, []);
  await call('/api/op', { op: 'settings.set', args: { key: 'alerts', value: 'on' } });
  assert.equal((await call('/api/weather')).json.alerts.length, 1);
});
