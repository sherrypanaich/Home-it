// The car: start Sherry's Hyundai from the screen, with run time and heat picked from the weather (carplan.js).
// Bluelink sign-in, PIN and tokens live only in data/car.json on this computer, locked with this computer's key
// (vault.js) and readable by this user only.
'use strict';
const fs = require('fs');
const path = require('path');
const BL = require('./bluelink');
const CP = require('./carplan');

module.exports = function car({ DATA_DIR, readBody, send, changed, weatherFor, settingsOf, macNear = async () => false, vault = require('./vault')(DATA_DIR) }) {
  const FILE = path.join(DATA_DIR, 'car.json');
  // The file is locked with this computer's key (vault.js): { sealed: "v1:..." }. A file from before that
  // (plain) is read as it is and locked the first time it loads.
  let all = {}, plain = false;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && vault.isSealed(raw.sealed)) all = JSON.parse(vault.open(raw.sealed));
    else if (raw && typeof raw === 'object') { all = raw; plain = Object.keys(raw).length > 0; }
  } catch (e) { if (e.code !== 'ENOENT') console.error('The saved car sign-in couldn’t be opened (' + e.message + '). Add the car again on the Car page.'); }
  const save = () => { const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.keys(all).length ? { sealed: vault.seal(JSON.stringify(all)) } : {}), { mode: 0o600 });
    fs.renameSync(tmp, FILE); try { fs.chmodSync(FILE, 0o600); } catch {} };
  if (plain) { try { save(); } catch (e) { console.error('Couldn’t lock car.json:', e.message); } }
  const pending = new Map();   // uid -> { acct, otp, cars } while adding the car (never saved)
  const stats = new Map();     // uid -> { at, data, busy } what the car last told Hyundai
  const locks = new Map();     // uid -> { on, at, state: 'sending' | 'done' | 'failed', msg }
  const runs = new Map();      // uid -> { state: 'sending' | 'waiting' | 'on' | 'failed' | 'stopped', at, until, msg, plan }
  const tries = new Map();     // uid -> { n, at } failed sign-ins, to stay clear of Bluelink's lockout
  const POLL = +process.env.CAR_POLL_MS || 10000, GIVE_UP = 3 * 60e3;
  const GAP = process.env.CAR_GAP_MS != null ? +process.env.CAR_GAP_MS : 30e3, PER_HOUR = 3;   // Hyundai allows about 24 commands a day

  const clock = ms => { const d = new Date(ms); return (d.getHours() % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? ' AM' : ' PM'); };
  const mask = e => String(e || '').replace(/^(.).*?(@.*)$/, '$1•••$2');
  const maskPhone = p => p ? '•••' + String(p).slice(-3) : '';
  const blocked = uid => { const t = tries.get(uid); return t && Date.now() - t.at < 15 * 60e3 && t.n >= 4; };
  const missed = uid => { const t = tries.get(uid); tries.set(uid, { n: (t && Date.now() - t.at < 15 * 60e3 ? t.n : 0) + 1, at: Date.now() }); };

  async function view(uid) {
    const a = all[uid], prefs = CP.prefsOf(a?.prefs), wx = await weatherFor(settingsOf(uid));
    const run = runs.get(uid);
    if (run && run.state === 'on' && run.until < Date.now()) { run.state = 'off'; run.msg = 'The car has turned itself off.'; }
    return { linked: !!(a && a.car && a.pin), car: a?.car ? { name: a.car.name, model: a.car.model, year: a.car.year, fuel: a.car.fuel } : null,
      email: a ? mask(a.email) : '', passenger: a?.passenger?.mac ? { name: a.passenger.name, mac: a.passenger.mac } : null, log: (a?.log || []).slice(0, 10), needPin: !!(a && a.car && !a.pin), prefs, plan: CP.plan(wx, prefs),
      weather: wx && wx.ok ? { temp: wx.temp, feels: wx.feels, code: wx.code, stale: !!wx.stale } : null,
      run: run ? { state: run.state, at: run.at, until: run.until, msg: run.msg, plan: run.plan } : null,
      status: stats.get(uid)?.data ? { ...stats.get(uid).data, at: stats.get(uid).at } : null, lock: locks.get(uid) || null,
      adding: pending.has(uid) ? { step: pending.get(uid).otp?.key ? 'code' : pending.get(uid).otp ? 'how' : 'pick',
        email: mask(pending.get(uid).otp?.email), phone: maskPhone(pending.get(uid).otp?.phone),
        cars: (pending.get(uid).cars || []).map(c => ({ id: c.id, name: c.name, model: c.model, year: c.year })) } : null };
  }
  const reply = async (res, uid, msg, code = 200) => send(res, code, { ok: code < 400, msg, ...(await view(uid)) });
  const fail = (res, e, code = 400) => send(res, code, { error: e.message || String(e) });

  async function finishSignIn(uid, p, token) {
    p.acct.token = token;
    p.cars = await BL.vehicles(p.acct);
    if (!p.cars.length) { pending.delete(uid); throw new Error('That Bluelink account has no cars on it.'); }
    p.otp = null;
    if (p.cars.length === 1) return keep(uid, p, p.cars[0]);
    return null;   // more than one car: the screen asks which
  }
  function keep(uid, p, c) {
    all[uid] = { email: p.acct.email, password: p.acct.password, pin: p.acct.pin, deviceId: p.acct.deviceId, token: p.acct.token, car: c, prefs: all[uid]?.prefs || {}, log: all[uid]?.log || [] };
    save(); pending.delete(uid); tries.delete(uid);
    return c;
  }

  // after a start, ask Hyundai every 10 s whether the car really started (up to 3 minutes)
  function follow(uid, acct, tx, run) {
    const t0 = Date.now();
    const tick = async () => {
      if (runs.get(uid) !== run || run.state !== 'waiting') return;
      // Can't reach Hyundai for a moment (the Wi-Fi blinked): that says nothing about the car, so keep asking
      let s; try { s = await BL.status(acct, tx); run.why = ''; } catch (e) { s = e.code === 'net' || e.code === 'shape' ? 'waiting' : 'failed'; run.why = e.message; }
      save();
      if (s === 'done') { run.state = 'on'; run.until = Date.now() + run.plan.minutes * 60e3; run.msg = 'The car is running. It turns itself off after ' + run.plan.minutes + ' minutes.'; }
      else if (s === 'failed') { run.state = 'failed'; run.msg = run.why || 'The car didn’t start. Check it is locked, the doors and hood are shut, and it isn’t already running.'; }
      else if (Date.now() - t0 > GIVE_UP) { run.state = 'failed'; run.msg = run.why ? 'Home it lost touch with Hyundai, so it can’t tell whether the car started. Look outside or in the MyHyundai app.' : 'The car didn’t answer. Check it is locked, the doors and hood are shut, and it isn’t already running.'; }
      else return void setTimeout(tick, POLL);
      changed(uid);
    };
    setTimeout(tick, POLL);
  }

  // Locking, unlocking and turning the car off. The buttons on the screens come through here, and so does the
  // laptop's voice ("Jar, lock the car"), so a spoken command really reaches the car instead of only being announced.
  const oops = (msg, status) => Object.assign(new Error(msg), { status });
  const ready = uid => { const acct = all[uid]; if (!acct?.car) throw oops('Add the car first.', 400); if (!acct.pin) throw oops('Add the car again with the right PIN.', 400); return acct; };
  const whoFrom = from => from === 'phone' || from === 'voice' ? from : from === 'alexa' ? 'Alexa' : 'big screen';
  async function lock(uid, on, from) {
    const acct = ready(uid), l = locks.get(uid);
    if (l && l.state === 'sending' && Date.now() - l.at < GIVE_UP) throw oops('Already asking the car. Give it a minute.', 409);
    const hour = (acct.log || []).filter(x => Date.now() - x.at < 3600e3).length;
    if (hour >= PER_HOUR * 2) throw oops('That’s a lot of car commands this hour. Bluelink allows only a few a day.', 429);
    const job = { on, at: Date.now(), state: 'sending', msg: on ? 'Locking the car…' : 'Unlocking the car…' };
    locks.set(uid, job); changed(uid);
    let tx;
    try { tx = await BL.lock(acct, on); save(); }
    catch (e) { if (BL.BAD_PIN.includes(e.code)) { acct.pin = ''; save(); } job.state = 'failed'; job.msg = e.message; changed(uid); throw Object.assign(e, { status: 502 }); }
    acct.log = [{ at: Date.now(), kind: on ? 'lock' : 'unlock', from: whoFrom(from) }, ...(acct.log || [])].slice(0, 30); save();
    const t0 = Date.now(), tick = async () => {
      if (locks.get(uid) !== job) return;
      let r; try { r = await BL.status(acct, tx); } catch (e) { r = e.code === 'net' || e.code === 'shape' ? 'waiting' : 'failed'; }
      if (r === 'waiting' && Date.now() - t0 < GIVE_UP) return void setTimeout(tick, POLL);
      job.state = r === 'done' ? 'done' : 'failed';
      job.msg = r === 'done' ? (on ? 'The car is locked.' : 'The car is unlocked.') : 'The car didn’t answer. Check it in the MyHyundai app.';
      const hit = stats.get(uid); if (r === 'done' && hit?.data) hit.data.locked = on;
      changed(uid);
    };
    setTimeout(tick, POLL);
    return job.msg;
  }
  async function stop(uid) {
    const acct = ready(uid), run = runs.get(uid);
    try { await BL.stop(acct); save(); }
    catch (e) { if (BL.BAD_PIN.includes(e.code)) { acct.pin = ''; save(); } throw Object.assign(e, { status: 502 }); }
    runs.set(uid, { state: 'stopped', at: Date.now(), msg: 'Asked the car to turn off.', plan: run?.plan });
    changed(uid);
    return 'Turning the car off';
  }

  // What the car last told Hyundai (fuel, locks, doors): read from Hyundai's copy, which doesn't wake the car.
  // Asked again when the last answer is older than maxAge. -> { ...status, at } or null with no car (or no answer yet).
  async function report(uid, maxAge = 5 * 60e3, loud) {
    const a = all[uid]; if (!a?.car || !a.pin) return null;
    const hit = stats.get(uid);
    if (!hit || Date.now() - hit.at > maxAge) {
      try { stats.set(uid, { at: Date.now(), data: await BL.carStatus(a) }); save(); }
      catch (e) { if (loud) throw e; }
    }
    const now = stats.get(uid);
    return now?.data ? { ...now.data, at: now.at } : null;
  }

  // The odometer with the fuel and range, for Drive it's logbook (asked through the car_report tool).
  // Asked of Hyundai at most every 2 minutes; never wakes, starts or locks the car.
  const odos = new Map();   // uid -> { at, km }
  async function reading(uid, fresh) {
    const a = all[uid]; if (!a?.car || !a.pin) return null;
    const hit = odos.get(uid);
    let why = '';
    if (!hit || Date.now() - hit.at > (fresh ? 2 * 60e3 : 15 * 60e3)) {
      try { const km = await BL.odometer(a); if (km) odos.set(uid, { at: Date.now(), km }); else why = 'Hyundai gave no odometer for this car.'; }
      catch (e) { why = e.message || 'Hyundai didn’t answer.'; }
    }
    const st = await report(uid, fresh ? 2 * 60e3 : 15 * 60e3).catch(() => null), o = odos.get(uid);
    return { odometer: o ? o.km : null, at: o ? o.at : null, fuel: st ? st.fuel : null, range: st ? st.range : null, lowFuel: !!(st && st.lowFuel), seen: st ? st.seen : null, why: o ? '' : why };
  }

  // Start the car with the weather plan (b: the screen's changes, b.from: phone, alexa or the big screen).
  // Throws an error with .status when it can't; answers 'Starting the car: ...' once Hyundai has the request.
  async function start(uid, b = {}) {
    const run = runs.get(uid), acct = all[uid];
    if (!acct?.car) throw Object.assign(new Error('Add the car first.'), { status: 400 });
    if (!acct.pin) throw Object.assign(new Error('Add the car again with the right PIN.'), { status: 400 });
    if (run && (run.state === 'sending' || run.state === 'waiting') && Date.now() - run.at < GIVE_UP) throw Object.assign(new Error('Already starting the car. Give it a minute.'), { status: 409 });
    if (run && run.state === 'on' && run.until > Date.now()) throw Object.assign(new Error('The car is already running. It turns itself off at ' + clock(run.until) + '.'), { status: 409 });
    if (run && run.at && Date.now() - run.at < GAP) throw Object.assign(new Error('Wait a few seconds before trying again.'), { status: 429 });
    const hour = (acct.log || []).filter(x => !x.kind && Date.now() - x.at < 3600e3).length;
    if (hour >= PER_HOUR) throw Object.assign(new Error('That’s ' + PER_HOUR + ' starts in the last hour, the most Home it allows. Bluelink allows only a few a day.'), { status: 429 });
    const base = CP.plan(await weatherFor(settingsOf(uid)), acct.prefs);
    const plan = CP.tidy(b, base);
    const seatCode = CP.SEAT[plan.seats] || 0;
    plan.passenger = !!(seatCode && acct.passenger?.mac && await macNear(acct.passenger.mac));
    if (plan.passenger) plan.passengerName = acct.passenger.name;
    const next = { state: 'sending', at: Date.now(), plan, msg: 'Asking the car to start…' };
    runs.set(uid, next); changed(uid);
    try {
      const tx = await BL.start(acct, { ...plan, seatCode, passengerCode: plan.passenger ? seatCode : 0 });
      save();
      acct.log = [{ at: Date.now(), minutes: plan.minutes, temp: plan.temp, from: b.from === 'phone' ? 'phone' : b.from === 'alexa' ? 'Alexa' : 'big screen' }, ...(acct.log || [])].slice(0, 30);
      save();
      next.state = 'waiting'; next.msg = 'Hyundai has it. Waiting for the car to answer (up to a minute)…';
      follow(uid, acct, tx, next);
    } catch (e) {
      if (BL.BAD_PIN.includes(e.code)) { acct.pin = ''; save(); }   // stop before Bluelink locks the PIN
      next.state = 'failed'; next.msg = e.message; changed(uid);
      e.status = 502; throw e;
    }
    changed(uid);
    return 'Starting the car: ' + CP.words(plan);
  }
  async function handle(req, res, uid, p, m) {
    if (!p.startsWith('/api/car')) return false;
    try {
      if (p === '/api/car' && m === 'GET') return send(res, 200, await view(uid)), true;
      // fuel, locks, doors: asked when the car page opens, at most every 5 minutes unless someone taps Refresh
      if (p === '/api/car/status' && m === 'GET') {
        const a = all[uid]; if (!a?.car || !a.pin) return send(res, 200, await view(uid)), true;
        const hit = stats.get(uid), fresh = new URL(req.url, 'http://x').searchParams.get('fresh') === '1';
        try { await report(uid, fresh ? 30e3 : 5 * 60e3, true); } catch (e) { if (!hit) return fail(res, e, 502), true; }
        return send(res, 200, await view(uid)), true;
      }
      if (m !== 'POST') return send(res, 404, { error: 'not found' }), true;
      const b = await readBody(req, 4000);

      if (p === '/api/car/link') {   // email, password, PIN -> signed in, or Hyundai wants a code
        if (blocked(uid)) return fail(res, new Error('Too many tries. Wait 15 minutes so Bluelink doesn’t lock the account.'), 429), true;
        const email = String(b.email || '').trim().slice(0, 120), password = String(b.password || '').slice(0, 200), pin = String(b.pin || '').trim();
        if (!/^\S+@\S+\.\S+$/.test(email) || !password) return fail(res, new Error('Type your Bluelink email and password.')), true;
        if (!/^\d{4}$/.test(pin)) return fail(res, new Error('The Bluelink PIN is 4 numbers.')), true;
        const acct = { email, password, pin, deviceId: all[uid]?.email === email && all[uid]?.deviceId || BL.newDeviceId() };
        const pend = { acct };
        pending.set(uid, pend);
        let r; try { r = await BL.login(acct); } catch (e) { pending.delete(uid); missed(uid); throw e; }
        if (r.otp) { pend.otp = r.otp; return reply(res, uid, 'Hyundai wants to send you a code first.'), true; }
        const c = await finishSignIn(uid, pend, r.token);
        return reply(res, uid, c ? 'Added ' + c.name : 'Pick your car'), true;
      }
      if (p === '/api/car/code-send') {
        const pend = pending.get(uid); if (!pend?.otp) return fail(res, new Error('Start again: type your Bluelink email and password.')), true;
        const via = b.via === 'S' && pend.otp.phone ? 'S' : 'E';
        pend.otp = await BL.sendCode(pend.acct, pend.otp, via);
        return reply(res, uid, via === 'S' ? 'Code sent by text' : 'Code sent by email'), true;
      }
      if (p === '/api/car/code') {
        const pend = pending.get(uid); if (!pend?.otp?.key) return fail(res, new Error('Send the code first.')), true;
        const code = String(b.code || '').replace(/\D/g, '');
        if (code.length < 4) return fail(res, new Error('Type the code from the email or text.')), true;
        let r; try { r = await BL.checkCode(pend.acct, pend.otp, code); } catch (e) { missed(uid); throw e; }
        const c = await finishSignIn(uid, pend, r.token);
        return reply(res, uid, c ? 'Added ' + c.name : 'Pick your car'), true;
      }
      if (p === '/api/car/pick') {
        const pend = pending.get(uid), c = pend?.cars?.find(x => x.id === b.id);
        if (!c) return fail(res, new Error('Pick one of the cars.')), true;
        keep(uid, pend, c);
        return reply(res, uid, 'Added ' + c.name), true;
      }
      if (p === '/api/car/cancel') { pending.delete(uid); return reply(res, uid, ''), true; }
      if (p === '/api/car/forget') {
        delete all[uid]; save(); pending.delete(uid); runs.delete(uid); locks.delete(uid); stats.delete(uid); changed(uid);
        return reply(res, uid, 'Car removed from Home it'), true;
      }
      if (p === '/api/car/prefs') {
        if (!all[uid]) return fail(res, new Error('Add the car first.')), true;
        all[uid].prefs = CP.prefsOf({ ...all[uid].prefs, ...b }); save(); changed(uid);
        return reply(res, uid, 'Saved'), true;
      }

      // The passenger's phone: when it is on the home Wi-Fi at start time, their seat is warmed (or cooled) like the driver's.
      // Without one, or when it isn't home, only the driver's seat is. The back seats are never touched.
      if (p === '/api/car/passenger') {
        if (!all[uid]) return fail(res, new Error('Add the car first.')), true;
        const mac = String(b.mac || '').trim().toLowerCase().replace(/-/g, ':');
        if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) return fail(res, new Error('A Wi-Fi address looks like 3a:1f:9c:22:7b:e0.')), true;
        const name = String(b.name || '').trim().slice(0, 30) || 'Passenger';
        if (mac) all[uid].passenger = { mac, name }; else delete all[uid].passenger;
        save(); changed(uid);
        return reply(res, uid, mac ? 'Saved. ' + name + '’s seat warms when their phone is home.' : 'Passenger removed. Only your seat warms.'), true;
      }

      if (p === '/api/car/start') return reply(res, uid, await start(uid, b)), true;
      if (p === '/api/car/lock') return reply(res, uid, await lock(uid, b.on !== false, b.from)), true;
      if (p === '/api/car/stop') return reply(res, uid, await stop(uid)), true;
      return send(res, 404, { error: 'not found' }), true;
    } catch (e) {
      console.error('car:', p, 'failed:', e.code || '-', e.message);   // the step and Hyundai's answer, never the sign-in
      return fail(res, e, e.status || (e instanceof BL.BluelinkError ? 502 : 400)), true;
    }
  }
  return Object.assign(handle, { start, lock, stop, view, report, reading, passengerOf: uid => (all[uid] && all[uid].passenger) || null, linked: uid => !!(all[uid] && all[uid].car && all[uid].pin) });
};
