// v2.20.0: pay that matches the pay stub, your week, points and streaks, sleep, and the new server routes. Run with: node --test
'use strict';
process.env.TZ = process.env.TZ || 'America/Toronto';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const H = require('../home');

const ctx = (today = '2026-12-14') => { let n = 0; return { today, rid: p => p + (++n) }; };
const set = (s, key, value) => H.apply(s, 'settings.set', { key, value }, ctx());
// Monday to Saturday, 9:00 to 17:30 (8.5 h a day, 51 h a week), starting Monday 30 November 2026
const workWeek = () => { const s = H.blank(); H.apply(s, 'shift.add', { date: '2026-11-30', start: '09:00', end: '17:30', repeat: true }, ctx('2026-11-30'));
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) H.apply(s, 'shift.add', { date: d, start: '09:00', end: '17:30', repeat: true }, ctx('2026-11-30'));
  return s; };

// ---------- H3: pay that matches the pay stub ----------
test('overtime past 44 hours a week is paid at time and a half', () => {
  const s = workWeek(); set(s, 'rate', '20');
  const p = H.payOf(s, '2026-11-30', '2026-12-07');
  assert.equal(p.mins, 51 * 60); assert.equal(p.ot, 7 * 60);
  assert.equal(p.gross, 44 * 20 + 7 * 30);
});
test('an unpaid break comes off each long shift', () => {
  const s = workWeek(); set(s, 'rate', '20'); set(s, 'brk', '30');
  const p = H.payOf(s, '2026-11-30', '2026-12-07');
  assert.equal(p.mins, 48 * 60); assert.equal(p.breaks, 180); assert.equal(p.gross, 44 * 20 + 4 * 30);
  set(s, 'brkAfter', '9');   // shifts no longer than 9 hours keep their break paid
  assert.equal(H.payOf(s, '2026-11-30', '2026-12-07').breaks, 0);
});
test('a public holiday worked is paid at time and a half, plus holiday pay, and is left out of overtime', () => {
  const s = workWeek(); set(s, 'rate', '20');
  const p = H.payOf(s, '2026-12-21', '2026-12-28');   // Christmas and Boxing Day are Friday and Saturday
  assert.equal(p.hol, 2 * 8.5 * 60);
  assert.equal(p.ot, 0, '34 regular hours, no overtime');
  // the four weeks before (shifts began 30 November, so three of them worked): 3 x 44 regular hours at $20 = 2640 / 20 = 132 a holiday
  assert.equal(p.holPay, 264);
  set(s, 'holPay', 'off');
  assert.equal(H.payOf(s, '2026-12-21', '2026-12-28').hol, 0);
});
test('without a pay rate the hours still count and the pay stays empty', () => {
  const p = H.payOf(workWeek(), '2026-11-30', '2026-12-07');
  assert.equal(p.mins, 51 * 60); assert.equal(p.gross, 0);
});
test('pay periods from a payday you typed', () => {
  const s = H.blank();
  assert.equal(H.payDates(s, '2026-12-14'), null, 'no payday, no period');
  set(s, 'payDay', '2026-12-04');
  assert.deepEqual(H.payDates(s, '2026-12-14'), { last: '2026-12-04', next: '2026-12-18' });
  set(s, 'payEvery', 'week'); assert.deepEqual(H.payDates(s, '2026-12-14'), { last: '2026-12-11', next: '2026-12-18' });
  set(s, 'payEvery', 'semi'); assert.deepEqual(H.payDates(s, '2026-12-14'), { last: '2026-11-30', next: '2026-12-15' });
  set(s, 'payEvery', 'month'); assert.deepEqual(H.payDates(s, '2027-02-10'), { last: '2027-02-04', next: '2027-03-04' });
});
test('hours by day for Budget it cover the past 70 days and the shifts ahead', () => {
  const s = workWeek(), days = H.hoursByDay(s, '2026-12-14');
  assert.ok(days.every(d => d.hours === 8.5));
  assert.equal(days[0].date, '2026-11-30');
  assert.ok(days.some(d => d.date > '2026-12-14'), 'shifts ahead are in');
});

// ---------- H5: your week ----------
test('the week card on Sunday is about next week', () => {
  const s = workWeek(); set(s, 'rate', '20');
  const w = H.weekAhead(s, '2026-12-13', [], [{ date: '2026-12-15', code: 73, hi: -2, lo: -8 }]);
  assert.equal(w.from, '2026-12-14'); assert.equal(w.to, '2026-12-20');
  assert.equal(w.shifts.length, 6); assert.equal(w.pay, 1090);
  assert.match(w.lines[0], /^6 shifts, .*before tax\.$/);
  assert.ok(w.lines.some(l => /^Snow or ice on Tuesday/.test(l)), w.lines.join(' | '));
  assert.equal(H.weekAhead(workWeek(), '2026-12-13', [], []).pay, null, 'no rate, no pay');
});

// ---------- X9: points and streaks ----------
test('points for ticked to-dos and finished Inbox items, once each', () => {
  const s = H.blank(), c = ctx();
  H.apply(s, 'todo.add', { list: 'today', t: 'Laundry' }, c);
  const id = s.lists.today[0].id;
  H.apply(s, 'todo.toggle', { list: 'today', id }, c);
  H.apply(s, 'todo.toggle', { list: 'today', id }, c);   // untick
  H.apply(s, 'todo.toggle', { list: 'today', id }, c);   // tick again: still one
  H.apply(s, 'inbox.add', { t: 'Reply to the landlord', from: 'Muse' }, c);
  H.apply(s, 'inbox.done', { id: s.inbox[0].id }, c);
  H.apply(s, 'points.alarm', {}, c);
  const v = H.pointsView(s, '2026-12-14');
  assert.equal(v.week.points, 5 + 5 + 10); assert.equal(v.app, 'Home it'); assert.equal(v.week.start, '2026-12-14');
  assert.equal(v.hidden, false); set(s, 'points', 'off'); assert.equal(H.pointsView(s, '2026-12-14').hidden, true);
});
test('a cleared to-do list makes a streak, and an empty day doesn’t break it', () => {
  const s = H.blank();
  s.pts = { '2026-12-10': { c: true }, '2026-12-11': { c: true }, '2026-12-12': {}, '2026-12-13': { c: true } };
  const st = H.pointsView(s, '2026-12-14').streaks.find(x => x.key === 'todo_cleared');
  assert.equal(st.count, 3); assert.equal(st.unit, 'day');
  s.pts['2026-12-12'].c = false;
  assert.equal(H.pointsView(s, '2026-12-14').streaks.find(x => x.key === 'todo_cleared').count, 1);
  assert.match(H.pointsSummary(H.pointsView({ ...s, pts: { '2026-12-14': { t: ['a', 'b'] } } }, '2026-12-14')), /^Home it: 10 points this week/);
});
test('the day that ends with the list cleared is counted at midnight', () => {
  const s = H.blank(), c = ctx('2026-12-13');
  H.normalize(s, '2026-12-13');
  H.apply(s, 'todo.add', { list: 'today', t: 'Dishes' }, c);
  H.apply(s, 'todo.toggle', { list: 'today', id: s.lists.today[0].id }, c);
  H.normalize(s, '2026-12-14');
  assert.equal(s.pts['2026-12-13'].c, true);
});

// ---------- H7: sleep ----------
test('in bed and up make a night, and lights out comes from the alarm', () => {
  const s = H.blank(), c = ctx(), bed = new Date('2026-12-13T22:30:00').getTime(), up = new Date('2026-12-14T06:15:00').getTime();
  assert.equal(H.apply(s, 'sleep.bed', { ms: new Date('2026-12-13T14:00:00').getTime() }, c), 'Not bedtime');
  H.apply(s, 'sleep.bed', { ms: bed, goal: '22:45' }, c);
  H.apply(s, 'sleep.up', { ms: up }, c);
  const n = H.sleepNights(s, 7)[0];
  assert.equal(n.d, '2026-12-13'); assert.equal(n.mins, 465); assert.equal(n.onTime, true);
  assert.equal(s.pts['2026-12-13'].b, true);
  assert.equal(H.lightsOut(s, new Date('2026-12-15T06:10:00').getTime()), '22:40');
  set(s, 'sleepGoal', '480'); assert.equal(H.lightsOut(s, new Date('2026-12-15T06:10:00').getTime()), '22:10');
});

// ---------- the server: keys, quick add, notifications, photos, laptop ----------
const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-ideas-'));
const PORT = 8961, WX = 8962, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', BACKLIGHT_DIR: path.join(DATA, 'no-backlight'), UPDATE_CHECK: 'off' };
let proc, fake, cookie = '';
const call = async (p, body, opts = {}) => {
  const raw = typeof body === 'string' || Buffer.isBuffer(body);
  const r = await fetch(BASE + p, { method: body != null ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body != null ? { 'Content-Type': opts.type || 'application/json' } : {}), ...(opts.anon ? {} : { Cookie: cookie }), ...(opts.headers || {}) }, body: body == null ? undefined : raw ? body : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
test.describe('server', () => {
  test.before(async () => {
    execFileSync('node', [SERVER, 'add-user', 'Jane'], { env: { ...env, NEW_PASSWORD: 'correct horse' } });
    await new Promise(res => { fake = require('./fake-weather')(WX, res); });
    proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
    const r = await call('/api/login', { name: 'Jane', password: 'correct horse' }, { anon: true });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  });
  test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

  test('a glance key reads, an add key adds, and neither does the other’s job', async () => {
    const g = (await call('/api/keys', { kind: 'glance' })).json.key, a = (await call('/api/keys', { kind: 'add' })).json.key;
    assert.match(g, /^hg_/); assert.match(a, /^ha_/);
    assert.equal((await call('/api/glance', null, { anon: true })).status, 401);
    assert.equal((await call('/api/glance', null, { anon: true, headers: { Authorization: 'Bearer ' + a } })).status, 401, 'the add key can’t read');
    const look = await call('/api/glance', null, { anon: true, headers: { Authorization: 'Bearer ' + g } });
    assert.equal(look.status, 200); assert.ok('nextShift' in look.json);
    assert.equal((await call('/api/quick', 'Milk', { anon: true, type: 'text/plain', headers: { Authorization: 'Bearer ' + g } })).status, 401, 'the glance key can’t add');
    const add = await call('/api/quick?k=' + a, { t: 'Milk', list: 'shop' }, { anon: true });
    assert.equal(add.status, 200); assert.equal(add.json.msg, 'Added to Shopping');
    assert.equal((await call('/api/quick?k=' + a, { t: 'milk', list: 'shop' }, { anon: true })).json.msg, 'Already added');
    assert.equal((await call('/api/quick', 'Call the dentist', { anon: true, type: 'text/plain', headers: { Authorization: 'Bearer ' + a } })).json.msg, 'Added to To-do');
    assert.equal((await call('/api/quick?k=' + a, { t: 'x', list: 'nowhere' }, { anon: true })).status, 400);
    const st = (await call('/api/state')).json.state;
    assert.equal(st.lists.shop.filter(x => /milk/i.test(x.t)).length, 1);
    await call('/api/keys', { kind: 'add', off: true });
    assert.equal((await call('/api/quick?k=' + a, { t: 'Eggs', list: 'shop' }, { anon: true })).status, 401, 'a removed key stops working');
  });

  test('a phone’s notification address must be a real push service', async () => {
    assert.equal((await call('/api/push/subscribe', { endpoint: 'http://127.0.0.1:9/x', keys: { p256dh: 'a', auth: 'b' } })).status, 400);
    assert.equal((await call('/api/push/subscribe', { endpoint: 'https://push.home.arpa/x', keys: { p256dh: 'a', auth: 'b' } })).status, 400);
    const ok = await call('/api/push/subscribe', { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BPk', auth: 'xyz' } });
    assert.equal(ok.status, 200);
    assert.equal((await call('/api/push/kind', { k: 'nope', on: false })).status, 400);
    assert.equal((await call('/api/push/kind', { k: 'week', on: false })).status, 200);
    const v = (await call('/api/push')).json;
    assert.ok(v.kinds.find(k => k.k === 'week' && k.on === false));
    assert.equal((await call('/api/push/test', {})).json.sent, 0, 'nothing leaves a quiet test server');
  });

  test('photos must be photos', async () => {
    assert.equal((await call('/api/photos', '<svg onload=alert(1)>', { type: 'application/octet-stream' })).status, 400);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    const r = await call('/api/photos', png, { type: 'application/octet-stream' });
    assert.equal(r.status, 200); assert.match(r.json.id, /^p[0-9a-f]{12}\.png$/);
    const img = await fetch(BASE + '/photo/' + r.json.id, { headers: { Cookie: cookie } });
    assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
    assert.equal((await call('/photo/' + r.json.id, null, { anon: true })).status === 200, false, 'not without signing in');
    assert.equal((await call('/api/photos/del', { id: r.json.id })).json.photos.length, 0);
  });

  test('the laptop page and the backup test', async () => {
    const l = (await call('/api/laptop')).json;
    assert.ok(l.disk && typeof l.disk.used === 'number'); assert.ok(Array.isArray(l.apps));
    const t = (await call('/api/laptop/restore-test', {})).json;
    assert.equal(typeof t.ok, 'boolean'); assert.ok(t.msg);
  });

  test('points, sleep and partner answer', async () => {
    const p = (await call('/api/points')).json;
    assert.ok(Array.isArray(p.apps)); assert.equal(p.apps[0].app, 'Home it');
    assert.ok((await call('/api/sleep')).json.nights);
    assert.equal((await call('/api/partner', { with: 'nobody' })).status, 400);
  });
});
