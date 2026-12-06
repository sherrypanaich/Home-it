// The car: weather rules, and the whole start flow against a stand-in for Hyundai's Bluelink (Canada). Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const P = require('../carplan');
const BL = require('../bluelink');

test('the weather picks run time and heat, always 2 to 8 minutes', () => {
  const at = (feels, code = 3, temp = feels + 2) => P.plan({ ok: true, temp, feels, code });
  assert.deepEqual([at(-25), at(-5), at(3), at(10), at(20), at(28), at(35)].map(r => r.minutes), [8, 6, 5, 2, 2, 4, 6]);
  const cold = at(-15);
  assert.equal(cold.temp, 26); assert.ok(cold.defrost && cold.wheel && cold.rear); assert.equal(cold.seats, 'high');
  assert.equal(at(2, 3, 2).defrost, false, 'Dec 6: no defrost just above freezing');
  assert.equal(at(-4, 3, -3).defrost, true, 'below -3°: defrost');
  assert.equal(at(4, 3, 6).defrost, false);
  assert.equal(at(-8, 73).minutes, 8, 'snow adds 2 minutes');
  assert.equal(at(-15, 73).minutes, 8, 'never more than 8');
  assert.equal(at(12, 61).defrost, false, 'rain at 14° needs no defrost');
  assert.equal(P.plan({ ok: true, temp: 8, feels: 6, code: 45 }).defrost, false, 'fog alone needs no defrost');
  assert.equal(P.plan({ ok: true, temp: 1, feels: -2, code: 48 }).defrost, false, 'fog just above freezing: no defrost');
  assert.equal(P.plan({ ok: true, temp: 2, feels: -1, code: 61 }).defrost, false, 'rain just above freezing: no defrost');
  assert.equal(P.plan({ ok: true, temp: 1, feels: -1, code: 66 }).defrost, true, 'freezing rain is ice: defrost');
  assert.equal(at(28).seats, 'off', 'no cooled seats unless the car has them');
  assert.equal(P.plan({ ok: true, temp: 30, feels: 28, code: 0 }, { vented: true }).seats, 'medium cool');
  assert.equal(P.plan(null).minutes, 5, 'no weather: a normal start');
  assert.equal(P.plan({ ok: true, temp: -20, feels: -20, code: 0 }, { seats: false, wheel: false }).seats, 'off');
  assert.equal(P.plan({ ok: true, temp: -20, feels: -20, code: 0 }, { extra: 2 }).minutes, 8);
  assert.equal(P.plan({ ok: true, temp: 10, feels: 10, code: 0 }, { extra: -2 }).minutes, 2);
  assert.equal(P.plan({ ok: true, temp: -20, feels: -20, code: 0 }, { warmer: 2 }).temp, 28);
});

test('Dec 6: a morning just below freezing gets heat but no defrost; below -3° gets both defrosters', () => {
  // 9:16 AM in Belleville: 0.7° air, feels -3.4° in the wind, after a clear night at -0.4°. It got both defrosters.
  const r = P.plan({ ok: true, temp: 0.7, feels: -3.4, code: 3, nightLo: -0.4, nightLoAgo: 3 });
  assert.equal(r.defrost, false); assert.equal(r.rear, false);
  assert.equal(r.temp, 24); assert.equal(r.minutes, 6); assert.equal(r.wheel, true); assert.equal(r.seats, 'medium');
  assert.doesNotMatch(r.why, /defrost/);
  // colder than -3°: both defrosters
  const c = P.plan({ ok: true, temp: -4, feels: -4, code: 0 });
  assert.ok(c.defrost && c.rear);
  // snow still gets defrost at any temperature under the cooling bands
  const s = P.plan({ ok: true, temp: 1, feels: 1, code: 73 });
  assert.ok(s.defrost && s.rear);
  // a night below -3° still means frost in the morning
  assert.ok(P.plan({ ok: true, temp: 2, feels: 2, code: 0, nightLo: -6, nightLoAgo: 2 }).defrost);
});

test('Dec 4: rain on a mild, windy evening is no reason for defrost or a long run', () => {
  // 9 PM in Belleville: drizzle, 7° but feeling like 4.5° in the wind. It got the "Cold" plan and both defrosters.
  for (const code of [51, 61, 63, 80, 81]) {
    const r = P.plan({ ok: true, temp: 7, feels: 4.5, code });
    assert.equal(r.defrost, false, 'no front defrost for rain at 5°');
    assert.equal(r.rear, false, 'no rear defrost either');
    assert.equal(r.minutes, 3, 'a short run: wind doesn’t make a parked car colder than the air');
    assert.equal(r.temp, 22, 'still warm inside'); assert.equal(r.seats, 'low');
    assert.doesNotMatch(r.why, /defrost/);
  }
  // around 4° with no wind it is still the cold band, with the heated wheel, but no rear defrost unless frost is likely
  const cold = P.plan({ ok: true, temp: 4, feels: 4, code: 61 });
  assert.equal(cold.minutes, 5); assert.equal(cold.rear, false); assert.equal(cold.defrost, false); assert.equal(cold.wheel, true);
  // Dec 6: rain just above freezing still gets no defrost; it waits for below -3° or snow and ice
  const icy = P.plan({ ok: true, temp: 2, feels: -2, code: 61 });
  assert.ok(!icy.defrost && !icy.rear);
  // real cold still counts the wind, half of it
  assert.equal(P.plan({ ok: true, temp: -6, feels: -12, code: 0 }).temp, 25);
  assert.equal(P.plan({ ok: true, temp: -10, feels: -18, code: 0 }).temp, 26);
});

test('what the screen sends is kept in range', () => {
  const base = P.plan({ ok: true, temp: -5, feels: -5, code: 0 });
  assert.equal(P.tidy({ minutes: 30 }, base).minutes, 8);
  assert.equal(P.tidy({ minutes: 'lots' }, base).minutes, base.minutes);
  assert.equal(P.tidy({ minutes: 1 }, base).minutes, 2);
  assert.equal(P.tidy({ temp: 99 }, base).temp, 28);
  assert.equal(P.tidy({ temp: 21.3 }, base).temp, 21.5);
  assert.equal(P.tidy({ seats: 'lava' }, base).seats, base.seats);
  assert.equal(P.tidy({ defrost: false }, base).defrost, false);
  assert.match(P.words(base), /^6 min · 24° · defrost · heated wheel · your seat medium$/);
});

test('temperatures go to Bluelink as its hex steps', () => {
  assert.equal(BL.hexTemp(14, 2022), '00H');
  assert.equal(BL.hexTemp(22, 2022), '10H');
  assert.equal(BL.hexTemp(22, 2018), '0CH');
  assert.equal(BL.hexTemp(28, 2022), '1CH');
});

// ---------- the server, end to end ----------
const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-car-'));
const PORT = 8921, WX = 8922, BLP = 8923, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`,
  BLUELINK_URL: `http://127.0.0.1:${BLP}/tods/api/`, CAR_POLL_MS: '150', CAR_GAP_MS: '0' };
let proc, fakeWx, fakeBl, cookie = '';
const seen = [];   // what Hyundai was asked
const hy = { otpFirst: true, trusted: new Set(), pinOk: '1234', started: 0, locked: false, statusAsked: 0 };

function bluelink(req, res) {
  let body = ''; req.on('data', d => body += d);
  req.on('end', () => {
    const p = req.url.replace('/tods/api/', ''), b = body ? JSON.parse(body) : {}, dev = req.headers.deviceid;
    seen.push({ p, b, h: req.headers });
    const ok = (result, headers = {}) => { res.writeHead(200, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify({ responseHeader: { responseCode: 0 }, result })); };
    const no = code => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ responseHeader: { responseCode: 1 }, error: { errorCode: code, errorDesc: 'no ' + code } })); };
    const token = { accessToken: 'acc-1', refreshToken: 'ref-1', expireIn: 3600 };
    if (p === 'v2/login') {
      if (b.loginId !== 'sherry@example.com' || b.password !== 'car pw') return no('7404');
      if (hy.otpFirst && !hy.trusted.has(dev)) return no('7110');
      return ok({ token });
    }
    if (p === 'mfa/selverifmeth') return ok({ userInfoUuid: 'u-1', emailList: ['sherry@example.com'], userPhone: '6135550123' });
    if (p === 'mfa/sendotp') return ok({ otpKey: 'k-' + b.otpMethod });
    if (p === 'mfa/validateotp') return ok(b.otpNo === '654321' ? { verifiedOtp: true, otpValidationKey: 'v-1' } : { verifiedOtp: false });
    if (p === 'mfa/genmfatkn') { hy.trusted.add(dev); return ok({ token }); }
    if (req.headers.accesstoken !== 'acc-1') return no('7403');
    if (p === 'vhcllst') return ok({ vehicles: [{ vehicleId: 'veh-1', nickName: 'My Kona', modelName: 'KONA', modelYear: '2022', fuelKindCode: 'G', vin: 'X', dtcCount: 0 }] });
    if (p === 'vrfypin') return b.pin === hy.pinOk ? ok({ pAuth: 'pa-1' }) : no('7312');
    if (p === 'rmtstrt' || p === 'rmtstp') { if (req.headers.pauth !== 'pa-1') return no('7313'); if (p === 'rmtstrt') hy.started++; return ok({}, { transactionId: 'tx-' + hy.started }); }
    if (p === 'rmtsts') return ok({ transaction: { apiResult: 'C' } });
    if (p === 'lstvhclsts') { hy.statusAsked++; return ok({ status: { doorLock: hy.locked, doorOpen: { frontLeft: 0, frontRight: 1, backLeft: 0, backRight: 0 }, trunkOpen: false, hoodOpen: false, engine: false,
      fuelLevel: 22, dte: { value: 61.4, unit: 1 }, lowFuelLight: true, tirePressureLamp: { tirePressureLampAll: 0 }, washerFluidStatus: false, lastStatusDate: '20261111203000' } }); }
    if (p === 'sltvhcl') { if (req.headers.pauth !== 'pa-1') return no('7313'); hy.odoAsked = (hy.odoAsked || 0) + 1; return hy.noOdo ? ok({ vehicle: {} }) : ok({ vehicle: { odometer: hy.odo || 41235.4, odometerUnit: hy.odoUnit || 1 } }); }
    if (p === 'drlck' || p === 'drulck') { if (req.headers.pauth !== 'pa-1') return no('7313'); hy.locked = p === 'drlck'; return ok({}, { transactionId: 'tx-lock' }); }
    no('9999');
  });
}

const call = async (p, body) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
};
const until = async (fn, ms = 4000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 100)); } };

test.before(async () => {
  execFileSync('node', [SERVER, 'add-user', 'Sherry'], { env: { ...env, NEW_PASSWORD: 'correct horse' }, encoding: 'utf8' });
  await new Promise(res => { fakeWx = require('./fake-weather')(WX, res); });
  await new Promise(res => { fakeBl = http.createServer(bluelink).listen(BLP, '127.0.0.1', res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sherry', password: 'correct horse' }) });
  cookie = (r.headers.get('set-cookie') || '').split(';')[0];
});
test.after(() => { proc.kill(); fakeWx.close(); fakeBl.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('the car pages need signing in', async () => {
  const anon = await fetch(BASE + '/api/car'); assert.equal(anon.status, 401);
});

test('adding the car: email, password, PIN, then the code Hyundai sends', async () => {
  let r = await call('/api/car');
  assert.equal(r.json.linked, false);
  assert.equal(r.json.plan.minutes, 5, '3.4° air that feels -0.6° in the wind: wind counts half, so about 1.4°, the 0-5° band');
  assert.equal((await call('/api/car/link', { email: 'sherry@example.com', password: 'car pw', pin: '12' })).status, 400);
  assert.equal((await call('/api/car/link', { email: 'sherry@example.com', password: 'wrong', pin: '1234' })).json.error, 'That email and password don’t match.');
  r = await call('/api/car/link', { email: 'sherry@example.com', password: 'car pw', pin: '1234' });
  assert.equal(r.status, 200); assert.equal(r.json.adding.step, 'how'); assert.equal(r.json.adding.phone, '•••123');
  r = await call('/api/car/code-send', { via: 'S' });
  assert.equal(r.json.adding.step, 'code');
  assert.equal(seen.filter(x => x.p === 'mfa/sendotp').pop().b.otpMethod, 'S');
  assert.equal((await call('/api/car/code', { code: '111111' })).json.error, 'That code didn’t work.');
  r = await call('/api/car/code', { code: '654321' });
  assert.equal(r.json.linked, true); assert.equal(r.json.car.name, 'My Kona'); assert.equal(r.json.adding, null);
  assert.doesNotMatch(JSON.stringify(r.json), /car pw|1234|acc-1|ref-1/, 'no password, PIN or token goes to the screen');
  const file = path.join(DATA, 'car.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'only this user can read the saved sign-in');
  // and what is in it is locked with this computer's key: the password, PIN and tokens can't be read off the disk
  const saved = fs.readFileSync(file, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(saved)), ['sealed']); assert.match(JSON.parse(saved).sealed, /^v1:/);
  assert.doesNotMatch(saved, /car pw|acc-1|ref-1|My Kona/);
  assert.equal(fs.statSync(path.join(DATA, 'secret.key')).mode & 0o777, 0o600);
});

test('starting the car sends the weather plan, then follows it until it runs', async () => {
  let r = await call('/api/car/start', { minutes: 7, temp: 23, defrost: true, rear: true, wheel: true, seats: 'high', from: 'phone' });
  assert.equal(r.status, 200, r.text);
  const sent = seen.filter(x => x.p === 'rmtstrt').pop();
  assert.equal(sent.b.pin, '1234'); assert.equal(sent.h.pauth, 'pa-1'); assert.equal(sent.h.vehicleid, 'veh-1');
  assert.deepEqual(sent.b.setting, { airCtrl: 1, defrost: true, heating1: 1, igniOnDuration: 7, ims: 0, airTemp: { value: '12H', unit: 0, hvacTempType: 0 },
    seatHeaterVentCMD: { drvSeatOptCmd: 8, astSeatOptCmd: 0, rlSeatOptCmd: 0, rrSeatOptCmd: 0 } });
  r = await until(async () => { const v = await call('/api/car'); return v.json.run.state === 'on' && v; });
  assert.ok(r.json.run.until > Date.now() + 6 * 60e3);
  assert.equal(r.json.log[0].from, 'phone'); assert.equal(r.json.log[0].minutes, 7);
  r = await call('/api/car/stop', {});
  assert.equal(r.json.run.state, 'stopped');
  assert.ok(seen.some(x => x.p === 'rmtstp'));
});

test('only the driver’s seat warms, and the passenger’s only when their phone is home', async () => {
  assert.equal((await call('/api/car/passenger', { name: 'Simran', mac: 'nope' })).status, 400);
  let r = await call('/api/car/passenger', { name: 'Simran', mac: '3A-1F-9C-22-7B-E0' });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.passenger, { name: 'Simran', mac: '3a:1f:9c:22:7b:e0' });
  // her phone is not on this network, so the next start (the PIN test below) still sends the driver's seat alone
  r = await call('/api/car/passenger', { mac: '' });
  assert.equal(r.json.passenger, null);
});

// car.js by itself, with stand-ins for Hyundai and for "is that phone home?"
async function seatsSent(home, body) {
  const BL = require('../bluelink'), keep = [BL.start, BL.status], sent = [];
  BL.start = async (acct, p) => { sent.push(p); return 'tx'; }; BL.status = async () => 'done';
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'car-seat-')), was = process.env.CAR_POLL_MS;
  fs.writeFileSync(path.join(dir, 'car.json'), JSON.stringify({ u1: { car: { id: 'v', name: 'Kona' }, pin: '1234', prefs: {}, passenger: { mac: 'aa:aa:aa:aa:aa:aa', name: 'Simran' } } }));
  process.env.CAR_POLL_MS = '5';
  try {
    const handle = require('../car')({ DATA_DIR: dir, readBody: async () => body, send: () => {}, changed: () => {},
      weatherFor: async () => ({ ok: true, temp: -12, feels: -15, code: 0 }), settingsOf: () => ({}), macNear: async m => home && m === 'aa:aa:aa:aa:aa:aa' });
    await handle({ method: 'POST' }, {}, 'u1', '/api/car/start', 'POST');
    await new Promise(r => setTimeout(r, 60));   // let it hear "the car is running"
  } finally { [BL.start, BL.status] = keep; if (was === undefined) delete process.env.CAR_POLL_MS; else process.env.CAR_POLL_MS = was; fs.rmSync(dir, { recursive: true, force: true }); }
  return sent[0];
}

test('the passenger seat follows the driver’s only when their phone is home; back seats never', async () => {
  let p = await seatsSent(false, { seats: 'high' });
  assert.deepEqual([p.seatCode, p.passengerCode], [8, 0], 'phone not home: driver only');
  p = await seatsSent(true, { seats: 'high' });
  assert.deepEqual([p.seatCode, p.passengerCode, p.passengerName], [8, 8, 'Simran']);
  p = await seatsSent(true, { seats: 'off' });
  assert.deepEqual([p.seatCode, p.passengerCode], [0, 0], 'seats off means both off');
  assert.match(P.words({ minutes: 6, temp: 22, seats: 'high', passenger: true }), /both front seats high/);
});

test('a wrong PIN stops before Bluelink locks it', async () => {
  hy.pinOk = '9999';
  let r = await call('/api/car/start', {});
  assert.equal(r.status, 502); assert.equal(r.json.error, 'That PIN is wrong.');
  r = await call('/api/car');
  assert.equal(r.json.linked, false); assert.equal(r.json.needPin, true);
  const tries = seen.filter(x => x.p === 'vrfypin').length;
  assert.equal((await call('/api/car/start', {})).status, 400, 'no second guess with the wrong PIN');
  assert.equal(seen.filter(x => x.p === 'vrfypin').length, tries);
  // add it again with the right PIN: this screen is trusted now, so no code this time
  r = await call('/api/car/link', { email: 'sherry@example.com', password: 'car pw', pin: '9999' });
  assert.equal(r.json.linked, true); assert.equal(r.json.adding, null);
});

test('no more than 3 starts an hour, and none while the car is already running', async () => {
  assert.equal((await call('/api/car/start', {})).status, 200);
  await until(async () => (await call('/api/car')).json.run.state === 'on');
  const asked = hy.started, again = await call('/api/car/start', {});
  assert.equal(again.status, 409); assert.match(again.json.error, /already running/);
  assert.equal(hy.started, asked, 'Hyundai isn’t asked to start a running car');
  assert.equal((await call('/api/car')).json.log.length, 2, 'and it doesn’t use up one of the hour’s starts');
  await call('/api/car/stop', {});
  assert.equal((await call('/api/car/start', {})).status, 200);
  await until(async () => (await call('/api/car')).json.run.state === 'on');
  await call('/api/car/stop', {});
  const r = await call('/api/car/start', {});
  assert.equal(r.status, 429); assert.match(r.json.error, /3 starts in the last hour/);
  assert.equal((await call('/api/car')).json.log.length, 3);
});

test('fuel, doors and locks: read without waking the car, and lock from the screen', async () => {
  let r = await call('/api/car/status');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual({ ...r.json.status, at: 0 }, { locked: false, doorsOpen: 1, trunkOpen: false, hoodOpen: false, engine: false, fuel: 22, range: 61, lowFuel: true, tires: false, washer: false, seen: '2026-11-11T20:30', at: 0 });
  const asked = hy.statusAsked;
  await call('/api/car/status');
  assert.equal(hy.statusAsked, asked, 'asked at most every 5 minutes');
  r = await call('/api/car/lock', { on: true });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.lock.state, 'sending');
  r = await until(async () => { const v = await call('/api/car'); return v.json.lock.state === 'done' && v; });
  assert.equal(r.json.status.locked, true); assert.equal(r.json.log[0].kind, 'lock');
  assert.ok(hy.locked);
  assert.equal((await call('/api/car/start', {})).status, 429, 'a lock is not a start, and the hour is still full of starts');
});

test('by voice: lock and turn off really reach the car, unlock and start never do, and an assistant can do none of it', async () => {
  const sent = p => seen.filter(x => x.p === p).length;
  hy.locked = false;
  let r = await call('/api/voice', { text: 'lock the car' });
  assert.equal(r.json.say, 'Locking the car');
  assert.ok(hy.locked, 'Hyundai was asked to lock (it used to be said and never done)');
  r = await until(async () => { const v = await call('/api/car'); return v.json.lock.state === 'done' && v; });
  assert.deepEqual([r.json.log[0].kind, r.json.log[0].from], ['lock', 'voice']);
  const stops = sent('rmtstp');
  r = await call('/api/voice', { text: 'turn the car off' });
  assert.equal(r.json.say, 'Turning the car off'); assert.equal(sent('rmtstp'), stops + 1);
  assert.equal((await call('/api/car')).json.run.state, 'stopped');
  // unlocking is never done by voice, and a start is only ever a question
  const starts = hy.started;
  r = await call('/api/voice', { text: 'unlock the car' });
  assert.match(r.json.say, /can’t unlock the car by voice/); assert.equal(sent('drulck'), 0); assert.ok(hy.locked);
  r = await call('/api/voice', { text: 'start the car' });
  assert.deepEqual(r.json.do, { car: 'confirm' }); assert.equal(hy.started, starts);
  r = await call('/api/voice', { text: 'dont start the car' });
  assert.ok(!r.json.do || !r.json.do.car, 'a "don’t" is never a start'); assert.equal(hy.started, starts);
  assert.equal(r.json.say, 'Okay, I won’t');
  r = await call('/api/voice', { text: 'no' });
  assert.equal(r.json.say, 'Nothing to answer right now');
  // an assistant's home_command goes through the same words, and is told no
  const key = execFileSync('node', [SERVER, 'mcp-key', 'Sherry'], { env, encoding: 'utf8' }).match(/[A-Za-z0-9_-]{30,}/)[0];
  const tool = async command => (await (await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'home_command', arguments: { command } } }) })).json()).result.content[0].text;
  const locks = sent('drlck');
  assert.match(await tool('lock the car'), /only be locked or turned off from the home screen or the phone/);
  assert.match(await tool('turn the car off'), /only be locked or turned off from the home screen or the phone/);
  assert.match(await tool('start the car'), /only be started from the home screen or the phone/);
  assert.deepEqual([sent('drlck'), sent('rmtstp'), hy.started], [locks, stops + 1, starts], 'nothing reached the car');
});

test('car_report gives the odometer, fuel and range for Drive it, without touching the car', async () => {
  const key = execFileSync('node', [SERVER, 'mcp-key', 'Sherry'], { env, encoding: 'utf8' }).match(/[A-Za-z0-9_-]{30,}/)[0];
  const ask = async args => (await (await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'car_report', arguments: args } }) })).json()).result;
  const sent = p => seen.filter(x => x.p === p).length;
  const starts = hy.started, locks = sent('drlck') + sent('drulck'), stops = sent('rmtstp');
  const r = await ask({ fresh: true });
  assert.ok(!r.isError, r.content[0].text);
  assert.match(r.content[0].text, /Odometer 41,235 km/); assert.match(r.content[0].text, /Fuel 22%/); assert.match(r.content[0].text, /low fuel/);
  assert.equal(r.structuredContent.odometer, 41235); assert.equal(r.structuredContent.fuel, 22); assert.equal(r.structuredContent.range, 61); assert.equal(r.structuredContent.lowFuel, true);
  assert.ok(r.structuredContent.at > Date.now() - 60e3);
  // asked again right away: answered from memory, Hyundai is not asked twice
  const asked = hy.odoAsked; await ask({ fresh: true }); await ask({});
  assert.equal(hy.odoAsked, asked);
  assert.deepEqual([hy.started, sent('drlck') + sent('drulck'), sent('rmtstp')], [starts, locks, stops], 'nothing was started, locked or stopped');
  assert.ok(!JSON.stringify(r).includes('car pw') && !JSON.stringify(r).includes('acc-1'), 'no sign-in leaves Home it');
});

// car.js by itself: Hyundai can't be reached for a moment while Home it waits to hear that the car started
test('a network blip while waiting isn’t taken as "the car didn’t start"', async () => {
  const BL = require('../bluelink'), keep = [BL.start, BL.status], was = process.env.CAR_POLL_MS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'car-blip-'));
  fs.writeFileSync(path.join(dir, 'car.json'), JSON.stringify({ u1: { car: { id: 'v', name: 'Kona' }, pin: '1234', prefs: {} } }));
  process.env.CAR_POLL_MS = '5';
  let asked = 0, last = null;
  BL.start = async () => 'tx';
  BL.status = async () => { asked++; if (asked <= 2) throw new BL.BluelinkError('Can’t reach Hyundai right now.', 'net'); return 'done'; };
  try {
    const handle = require('../car')({ DATA_DIR: dir, readBody: async () => ({}), send: (res, code, body) => { last = body; }, changed: () => {}, weatherFor: async () => null, settingsOf: () => ({}) });
    await handle({ method: 'POST' }, {}, 'u1', '/api/car/start', 'POST');
    await until(async () => { await handle({ method: 'GET', url: '/api/car' }, {}, 'u1', '/api/car', 'GET'); return last.run.state !== 'waiting'; });
    assert.equal(last.run.state, 'on', 'it kept asking, and heard that the car is running');
    assert.equal(asked, 3);
    // a real "no" from Hyundai still ends it
    BL.status = async () => 'failed';
    await handle({ method: 'POST' }, {}, 'u1', '/api/car/stop', 'POST');
  } finally { [BL.start, BL.status] = keep; if (was === undefined) delete process.env.CAR_POLL_MS; else process.env.CAR_POLL_MS = was; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('removing the car forgets the sign-in', async () => {
  const r = await call('/api/car/forget', {});
  assert.equal(r.json.linked, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(DATA, 'car.json'), 'utf8')), {});
});

test('the cabin temperature follows how cold it is now and how cold the car got overnight', () => {
  const at = (temp, feels, nightLo, nightLoAgo) => P.plan({ ok: true, temp, feels, code: 0, nightLo, nightLoAgo });
  // colder outside: a warmer cabin, never past what the car accepts
  const temps = [20, 12, 7, 3, -3, -8, -15, -25, -40].map(f => at(f, f).temp);
  assert.deepStrictEqual(temps, [21, 21, 22, 23, 24, 25, 26, 27, 27]);
  for (let i = 1; i < temps.length; i++) assert.ok(temps[i] >= temps[i - 1], 'never cooler when it is colder');
  // Dec 4: a cold morning used to get 22°. It now aims higher.
  assert.ok(at(-2, -6).temp >= 24);
  // same air now, colder night: the car is colder, so warmer and longer
  const plain = at(4, 3), cold = at(4, 3, -9, 1);
  assert.strictEqual(plain.temp, 23); assert.strictEqual(plain.minutes, 5); assert.strictEqual(plain.defrost, false);
  assert.ok(cold.temp > plain.temp && cold.minutes > plain.minutes, 'a -9° night means more heat and time');
  assert.ok(cold.defrost && cold.rear && cold.wheel, 'defrost and the wheel are on');
  assert.match(cold.why, /-9° overnight/);
  // the car warms back up with the day: a cold night that ended hours ago counts for less, then not at all
  assert.ok(at(10, 10, -5, 1).temp > at(10, 10, -5, 4).temp);
  assert.deepStrictEqual(at(10, 10, -5, 8), at(10, 10));
  // a mild morning after a night below -3° still gets defrost; a night at -2° doesn't (Dec 6)
  assert.strictEqual(at(8, 7, -2, 1).defrost, false);
  const mild = at(8, 7, -5, 1);
  assert.strictEqual(mild.defrost, true); assert.ok(mild.temp >= 23);
  // no change when the night was no colder than now, and summer stays cooling
  assert.deepStrictEqual(at(14, 14, 15, 2), at(14, 14));
  const hot = at(28, 29, 2, 1); assert.strictEqual(hot.cool, true); assert.strictEqual(hot.temp, 21); assert.doesNotMatch(hot.why, /overnight/);
  assert.ok(at(4, 3, -30, 0).minutes <= P.MAX && at(-40, -45, -45, 0).temp <= P.HIGH, 'never past the longest run or the hottest setting');
  // you still have the last word: warmer/cooler in Your car, and any start can be changed before it goes
  assert.strictEqual(P.plan({ ok: true, temp: -4, feels: -8, code: 0 }, { warmer: -2 }).temp, 23);
  assert.strictEqual(P.tidy({ temp: 22 }, at(-2, -6, -8, 1)).temp, 22);
  // the plan is only a plan: car.js has no clock, schedule or timer that could start the car
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'car.js'), 'utf8');
  assert.ok(!/setInterval|schedule/i.test(src.replace(/\/\/.*$/gm, '')), 'car.js has nothing that runs on a schedule');
});

test('a car sign-in saved by an older version is locked the first time it loads, and still reads', async () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'car-old-')), file = path.join(dir, 'car.json');
  fs.writeFileSync(file, JSON.stringify({ u1: { email: 'me@example.com', password: 'plain car pw', pin: '4321', car: { id: 'v', name: 'Kona' }, prefs: {} } }));
  const make = () => { let got; const handle = require('../car')({ DATA_DIR: dir, readBody: async () => ({}), send: (res, code, body) => { got = body; }, changed: () => {}, weatherFor: async () => ({ ok: false }), settingsOf: () => ({}) });
    return async () => { await handle({ method: 'GET' }, {}, 'u1', '/api/car', 'GET'); return got; }; };
  try {
    const first = await make()();
    assert.equal(first.linked, true); assert.equal(first.car.name, 'Kona');
    const saved = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(saved, /plain car pw|4321|me@example\.com|Kona/, 'nothing readable is left in the file');
    assert.match(JSON.parse(saved).sealed, /^v1:/);
    const again = await make()();   // a restart reads the locked file back
    assert.equal(again.linked, true); assert.equal(again.car.name, 'Kona');
    // with the key gone, the sign-in can't be opened: the car just has to be added again, nothing crashes
    fs.rmSync(path.join(dir, 'secret.key'));
    assert.equal((await make()()).linked, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('summer: a car in the sun gets hotter than the air, so it cools harder and longer', () => {
  const at = (temp, feels, code, day) => P.plan({ ok: true, temp, feels, code, day });
  // the hotter it is (or the car is), the colder the cabin aims and the longer it runs
  const shade = [26, 31, 36, 41, 46].map(f => at(f - 1, f, 3, true));
  assert.deepStrictEqual(shade.map(r => r.temp), [21, 20, 19, 18, 17]);
  assert.deepStrictEqual(shade.map(r => r.minutes), [4, 5, 6, 7, 8]);
  assert.ok(shade.every(r => r.cool && !r.defrost && !r.wheel));
  // full sun on a 22° afternoon: the car is about 37° inside, so it gets air conditioning, not fan only
  const sun = at(22, 22, 0, true);
  assert.ok(sun.cool); assert.strictEqual(sun.temp, 19); assert.match(sun.why, /37° in the sun/);
  // the same 22° at night, or under cloud, stays fan only; sun never turns on cooling when it is under 15°
  assert.strictEqual(at(22, 22, 0, false).cool, false);
  assert.strictEqual(at(22, 22, 3, true).cool, false);
  assert.strictEqual(at(12, 12, 0, true).cool, false);
  // some cloud counts for less than full sun
  assert.ok(at(28, 29, 2, true).temp > at(28, 29, 0, true).temp);
  // never below the coldest setting, and Cooler/Warmer still applies
  assert.strictEqual(P.plan({ ok: true, temp: 40, feels: 48, code: 0, day: true }, { warmer: -3 }).temp, P.LOW);
  assert.strictEqual(P.plan({ ok: true, temp: 28, feels: 29, code: 3, day: true }, { warmer: 2 }).temp, 23);
});
