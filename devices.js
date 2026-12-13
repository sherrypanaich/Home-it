// The TV, the PS5 and Away mode. Kept in data/devices.json (the TV's "Allow" token is in there too).
//
// Away mode: Home it watches for your phone on the home Wi-Fi. When it hasn't been seen for a while
// (15 minutes unless you change it), Home it turns off the lights and the TV (the PS5 goes to rest with the TV).
// When the phone comes back after dark, the lights come back on, warm and soft. You can also press
// "I'm leaving" on the phone, or say "Oye, I'm leaving", or ask your assistant.
//
// How the phone is spotted: every minute Home it sends one tiny packet to each address on the home network,
// which makes every device there answer the network's "who is at this address?" question, then reads the
// laptop's own list of neighbours (`ip neigh`). Your phone is known by its Wi-Fi address (MAC). Phones that
// change their Wi-Fi address per network keep the same one for your home network, so that's fine.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const dgram = require('dgram');
const { execFile } = require('child_process');

module.exports = function devices({ DATA_DIR, readBody, send, changed, lights, isDark = () => false, tv: TV = require('./samsung'), ps5: PS = require('./ps5'), neighbours: NB,
  passengerOf = () => null, onAway = () => {}, onWho = () => {} }) {
  const FILE = path.join(DATA_DIR, 'devices.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); try { fs.chmodSync(FILE, 0o600); } catch {} };
  const mine = uid => {
    const me = all[uid] = all[uid] || {};
    const a = me.away = me.away || {}, d = { auto: false, after: 15, mac: '', phone: '', welcome: true, state: 'home', since: Date.now(), seen: 0, log: [] };
    for (const k of Object.keys(d)) if (a[k] === undefined) a[k] = d[k];   // filled in place: the same object every time it's asked for
    return me;
  };
  const bad = msg => { throw Object.assign(new Error(msg), { status: 400 }); };
  const keep = (uid, tok) => { const me = mine(uid); if (me.tv && tok && tok !== me.tv.token) { me.tv.token = tok; save(); } };

  // ---------- TV ----------
  // The router may hand the TV a new address. When it stops answering at the saved one, look for its Wi-Fi
  // address (MAC) among the neighbours and check that a Samsung TV answers there. true = found at a new address.
  let lastLook = 0;
  async function refindTv(uid) {
    const me = mine(uid), tv = me.tv;
    if (!tv || !tv.mac || Date.now() - lastLook < (+process.env.TV_REFIND_GAP_MS || 60000)) return false;
    lastLook = Date.now();
    await knock(); if (!NB) await new Promise(r => setTimeout(r, 1500));
    const at = (await readNeigh()).find(x => x.mac === tv.mac && x.ip !== tv.ip && !/FAILED|INCOMPLETE/.test(x.state));
    if (!at) return false;
    try { await TV.info(at.ip); } catch { return false; }
    tv.ip = at.ip; save();
    return true;
  }

  async function tvDo(uid, act, arg, again) {
    const me = mine(uid), tv = me.tv; if (!tv) bad('No TV yet. Open Devices and tap Find my TV.');
    if (!again && tv.mac && await TV.power(tv.ip) === 'off' && await refindTv(uid)) return tvDo(uid, act, arg, true);
    let tok, msg;
    try {
      if (act === 'on') { tok = await TV.turnOn(tv); msg = 'TV on'; }
      else if (act === 'off') { tok = await TV.turnOff(tv); msg = 'TV off'; }
      else if (act === 'volup' || act === 'voldown') { const n = Math.max(1, Math.min(10, +arg || 3)); tok = await TV.keys(tv, Array(n).fill(act === 'volup' ? 'KEY_VOLUP' : 'KEY_VOLDOWN'), 180); msg = act === 'volup' ? 'Louder' : 'Quieter'; }
      else if (act === 'mute') { tok = await TV.keys(tv, ['KEY_MUTE']); msg = 'Mute pressed'; }
      else if (act === 'input') { const k = /^KEY_HDMI[1-4]?$/.test(arg) ? arg : bad('Pick HDMI 1 to 4.'); if (await TV.power(tv.ip) !== 'on') tok = await TV.turnOn(tv); tok = await TV.keys({ ...tv, token: tok || tv.token }, [k]); msg = 'TV on ' + k.replace('KEY_', '').replace('HDMI', 'HDMI '); }
      else if (act === 'app') { const a = TV.APPS[arg] || bad('Pick an app.'); if (await TV.power(tv.ip) !== 'on') tok = await TV.turnOn(tv); tok = await TV.openApp({ ...tv, token: tok || tv.token }, a[1]); msg = 'Opening ' + a[0]; }
      else if (act === 'key') { const k = /^KEY_[A-Z0-9_]{2,20}$/.test(arg) ? arg : bad('Unknown key.'); tok = await TV.keys(tv, [k]); msg = ''; }
      else bad('Unknown TV command.');
    } catch (e) { if (e.status) throw e; throw Object.assign(new Error(e.message || 'The TV didn’t answer.'), { status: 502 }); }
    keep(uid, tok); changed(uid);
    return msg;
  }

  // ---------- PS5 (through the TV's HDMI link) ----------
  async function psDo(uid, act) {
    const me = mine(uid);
    if (!me.tv) bad('The PS5 is switched on and off through the TV. Find the TV first.');
    if (act === 'on') { await tvDo(uid, 'input', me.tv.ps5Input || 'KEY_HDMI1'); return 'PS5 waking up through the TV'; }
    if (act === 'off') { await tvDo(uid, 'off'); return 'TV off. The PS5 rests with it'; }
    bad('Say on or off.');
  }

  const seenAt = new Map();
  async function view(uid) {
    const me = mine(uid), a = me.away;
    const [tvPower, ps] = await Promise.all([me.tv ? TV.power(me.tv.ip) : null, me.ps5 ? PS.status(me.ps5.ip) : null]);
    // when each last answered, for Device health (kept in memory: it starts again when Home it restarts)
    if (me.tv && tvPower && tvPower !== 'off') seenAt.set(uid + ':tv', Date.now());
    if (me.ps5 && ps && ps.state && ps.state !== 'off') seenAt.set(uid + ':ps5', Date.now());
    return { tv: me.tv ? { name: me.tv.name, model: me.tv.model, power: tvPower, allowed: !!me.tv.token, ps5Input: me.tv.ps5Input || 'KEY_HDMI1', ip: me.tv.ip, seen: seenAt.get(uid + ':tv') || 0 } : null,
      ps5: me.ps5 ? { name: me.ps5.name, state: ps.state, ip: me.ps5.ip, seen: seenAt.get(uid + ':ps5') || 0 } : null,
      away: { auto: a.auto, after: a.after, phone: a.phone, hasPhone: !!a.mac, welcome: a.welcome, state: a.state, since: a.since, seen: a.seen, log: a.log.slice(0, 8) },
      partner: (p => p ? { name: p.name, mac: p.mac, fromCar: !me.partner, seen: p.seen || 0 } : null)(partnerOf(uid)), who: who(uid),
      apps: Object.entries(TV.APPS).map(([k, v]) => ({ id: k, name: v[0] })) };
  }

  async function findAll(uid) {
    const me = mine(uid);
    const [tvs, pss] = await Promise.all([TV.find(), PS.find()]);
    let n = 0;
    if (tvs[0]) { const t = tvs[0]; me.tv = { ...(me.tv || {}), ip: t.ip, mac: t.mac || me.tv?.mac || '', name: t.name, model: t.model }; n++; }
    if (pss[0]) { me.ps5 = { ip: pss[0].ip, name: pss[0].name }; n++; }
    save();
    return (tvs[0] ? 'Found ' + me.tv.name : 'No Samsung TV found') + ' · ' + (pss[0] ? 'found ' + me.ps5.name : 'no PS5 found (it shows up when it’s on or resting)');
  }

  // ---------- Away mode ----------
  const note = (a, t) => { a.log.unshift({ at: Date.now(), t }); a.log.length = Math.min(a.log.length, 20); };
  async function goAway(uid, why) {
    const me = mine(uid), a = me.away, did = [];
    a.state = 'away'; a.since = Date.now(); a.why = why;
    // Said or pressed while the phone is still here: stay away until the phone has left, instead of "coming home" a minute later
    a.hold = why !== 'phone';
    if (lights && lights.has(uid)) { try { await lights.apply(uid, 'all', { on: false }); did.push('lights off'); a.lightsWereOff = true; } catch {} }
    if (me.tv) { try { if (await TV.power(me.tv.ip) === 'on') { keep(uid, await TV.turnOff(me.tv)); did.push('TV off'); } } catch {} }
    note(a, (why === 'phone' ? 'You left. ' : 'Away. ') + (did.length ? did.join(', ') : 'Nothing was on')); save(); changed(uid);
    try { onAway(uid, 'leave', why); } catch {}
    return did.length ? 'Away: ' + did.join(', ') : 'Away. Everything was already off';
  }
  async function comeHome(uid, why) {
    const me = mine(uid), a = me.away; if (a.state === 'home') return 'You’re home';
    a.state = 'home'; a.since = Date.now(); a.hold = false; let lit = false;
    if (why === 'phone' && a.welcome && a.lightsWereOff && await isDark(uid) && lights && lights.has(uid)) { try { await lights.apply(uid, 'all', { on: true, dimming: 60, temp: 2700 }); lit = true; } catch {} }
    a.lightsWereOff = false;
    note(a, 'Home' + (lit ? '. Lights on' : '')); save(); changed(uid);
    try { onAway(uid, 'home', why); } catch {}
    return 'Welcome home' + (lit ? '. Lights on' : '');
  }

  // Who is on the home network right now: [{ ip, mac, state }]
  const readNeigh = NB || (() => new Promise(resolve => execFile('ip', ['-j', 'neigh', 'show'], { timeout: 4000 }, (e, out) => {
    if (e) return resolve(fs.existsSync('/proc/net/arp') ? fs.readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1).map(l => l.trim().split(/\s+/)).filter(x => x.length >= 4)
      .map(x => ({ ip: x[0], mac: x[3].toLowerCase(), state: x[2] === '0x2' ? 'REACHABLE' : 'FAILED' })) : []);
    try { resolve(JSON.parse(out).filter(x => x.lladdr).map(x => ({ ip: x.dst, mac: String(x.lladdr).toLowerCase(), state: (x.state || [])[0] || '' }))); } catch { resolve([]); }
  })));
  // one tiny packet to every address on each home network (/22 or smaller), so the neighbour list is fresh
  function knock() {
    if (NB) return Promise.resolve();
    return new Promise(resolve => {
      const s = dgram.createSocket('udp4'); s.on('error', () => {});
      s.bind(0, () => {
        const one = Buffer.from([0]);
        for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) {
          if (!(n.family === 'IPv4' || n.family === 4) || n.internal || !n.cidr) continue;
          const bits = +n.cidr.split('/')[1]; if (bits < 22) continue;
          const ip = n.address.split('.').reduce((a, b) => a * 256 + +b, 0), size = 2 ** (32 - bits), base = ip - ip % size;
          for (let i = 1; i < size - 1; i++) { const x = base + i; if (x !== ip) s.send(one, 9, [x >>> 24, (x >> 16) & 255, (x >> 8) & 255, x & 255].join('.'), () => {}); }
        }
        setTimeout(() => { try { s.close(); } catch {} resolve(); }, 300);
      });
    });
  }
  // Is this Wi-Fi address answering on the home Wi-Fi right now? A fresh look that waits for a real answer.
  // After the knock, the laptop asks each address "are you there?". An address it remembers from earlier shows as
  // DELAY, then PROBE, while it is still asking, and only turns REACHABLE when the device answers (FAILED when it
  // doesn't, about 8 seconds later). DELAY and PROBE used to count as "here", so a phone that had left an hour ago
  // still passed. Now only an answer counts: this waits until the laptop has one, yes or no.
  const SURE = new Set(['REACHABLE', 'PERMANENT']), ASKING = new Set(['DELAY', 'PROBE', 'INCOMPLETE']);
  const NEAR_MAX = +process.env.NEAR_MAX_MS || (NB ? 400 : 9000), NEAR_QUIET = process.env.NEAR_QUIET_MS != null ? +process.env.NEAR_QUIET_MS : (NB ? 0 : 3500), NEAR_STEP = +process.env.NEAR_STEP_MS || (NB ? 20 : 500);
  async function answering(mac) {
    await knock();
    for (const t0 = Date.now();;) {
      const mine = (await readNeigh()).filter(x => x.mac === mac);
      if (mine.some(x => SURE.has(x.state))) return true;
      const waited = Date.now() - t0;
      // nothing still being asked (and a new address has had time to answer): it isn't here
      if (waited >= NEAR_MAX || (waited >= NEAR_QUIET && !mine.some(x => ASKING.has(x.state)))) return false;
      await new Promise(r => setTimeout(r, NEAR_STEP));
    }
  }
  // Any phone, not only the owner's. The car asks, to warm the passenger seat only when that person is home.
  async function macNear(mac) {
    mac = String(mac || '').toLowerCase(); if (!mac) return false;
    try { return await answering(mac); } catch { return false; }
  }

  // Away mode's own minute-by-minute look is gentler: a phone that is asleep can be slow to answer, and one slow answer
  // shouldn't count as leaving. So "still being asked" counts as here for Away mode, but never for the car or the money apps.
  const HERE = new Set(['REACHABLE', 'DELAY', 'PROBE', 'PERMANENT']);
  const GONE_MS = process.env.AWAY_GONE_MS != null ? +process.env.AWAY_GONE_MS : 3 * 60e3;   // not seen this long = out of the house
  let watching = false;
  async function watch() {
    if (watching) return; watching = true;
    try {
      // Everyone with a phone saved is looked for (who is home decides what the bedroom screen opens without a PIN);
      // only people with Away mode on have things switched off and on for them.
      const want = Object.entries(all).filter(([uid, me]) => (me.away && me.away.mac) || partnerOf(uid));
      if (!want.length) return;
      await knock(); if (!NB) await new Promise(r => setTimeout(r, +process.env.AWAY_SETTLE_MS || 6000));
      const nb = await readNeigh();
      for (const [uid, me] of want) {
        const a = mine(uid).away, was = whoKey(uid), p = partnerOf(uid);
        if (p && nb.some(x => x.mac === p.mac && HERE.has(x.state))) seenPartner.set(uid, Date.now());
        if (a.mac) {
          const here = nb.some(x => x.mac === a.mac && HERE.has(x.state));
          if (nb.some(x => x.mac === a.mac && SURE.has(x.state))) a.sure = Date.now();   // it really answered: what the car check goes by
          if (here) { a.seen = Date.now(); if (a.auto && a.state === 'away' && !a.hold) await comeHome(uid, 'phone'); }
          else if (a.hold && Date.now() - a.seen > GONE_MS) a.hold = false;   // the phone has left; when it's back, so are you
          else if (a.auto && a.state === 'home' && a.seen && Date.now() - a.seen > a.after * 60e3 && Date.now() - a.since > a.after * 60e3) await goAway(uid, 'phone');
        }
        if (whoKey(uid) !== was) { try { onWho(uid); } catch {} }
      }
      save();
    } catch (e) { if (process.env.DEBUG_AWAY) console.error(e); } finally { watching = false; }
  }
  const timer = setInterval(watch, +process.env.AWAY_EVERY_MS || 60e3); timer.unref && timer.unref();

  // ---------- who is home ----------
  // Your partner's phone: saved here, or else the passenger phone the car already knows. Never switched on or off for;
  // it only tells Home it that someone you trust is in the house.
  const seenPartner = new Map();   // uid -> when their phone last answered (kept in memory)
  function partnerOf(uid) {
    const me = mine(uid), own = me.partner && me.partner.mac ? me.partner : null, car = own ? null : passengerOf(uid);
    const p = own || (car && car.mac ? car : null);
    return p ? { name: p.name || 'Partner', mac: String(p.mac).toLowerCase(), seen: seenPartner.get(uid) || 0 } : null;
  }
  // -> { me, partner: true | false | null (no phone saved, so nobody can tell), partnerName, at }
  // "Home" is the phone having answered the minute-by-minute look in the last few minutes (a sleeping phone is slow, so
  // one missed minute doesn't count as gone). Pressing "I'm leaving" counts as away at once.
  const WHO_MS = process.env.WHO_HOME_MS != null ? +process.env.WHO_HOME_MS : 5 * 60e3;
  function who(uid) {
    const a = mine(uid).away, p = partnerOf(uid), now = Date.now();
    return { me: !a.mac ? null : a.state === 'away' ? false : now - (a.seen || 0) < WHO_MS, partner: !p ? null : now - (p.seen || 0) < WHO_MS, partnerName: p ? p.name : '', at: now };
  }

  const whoKey = uid => { const w = who(uid); return w.me + '|' + w.partner; };

  // Is the person's phone on the home Wi-Fi right now? The bedroom screen asks before it unlocks or starts the car,
  // or opens a money app signed in, so a screen left on can't be used while you're out.
  // The phone really answering the Away mode watcher in the last 3 minutes counts; otherwise one fresh look
  // (a second or two when the phone answers at once, up to about 9 when the laptop has to ask around).
  // No phone saved yet counts as not nearby: set it once in Away mode ("This is my phone").
  async function phoneNear(uid) {
    const a = mine(uid).away;
    if (!a.mac) return { near: false, why: 'Save your phone in Away mode first (open Home it on your phone and tap This is my phone).' };
    if (a.auto && a.sure && Date.now() - a.sure < 3 * 60e3) return { near: true };
    let here = false; try { here = await answering(a.mac); } catch {}
    if (here) { a.seen = a.sure = Date.now(); save(); return { near: true }; }
    return { near: false, why: `Your phone (${a.phone || 'phone'}) isn’t on the home Wi-Fi right now. Wake it up and try again.` };
  }

  async function handle(req, res, uid, p, m) {
    if (!/^\/api\/(devices|tv|ps5|away)(\/|$)/.test(p)) return false;
    const reply = async msg => send(res, 200, { ok: true, msg, ...(await view(uid)) });
    try {
      if (p === '/api/devices' && m === 'GET') return send(res, 200, await view(uid)), true;
      if (m !== 'POST') return false;
      const b = await readBody(req), me = mine(uid);
      if (p === '/api/devices/find') return reply(await findAll(uid)), true;
      if (p === '/api/devices/tv-set') {
        if (!me.tv) bad('Find the TV first.');
        if (b.ps5Input != null) me.tv.ps5Input = /^KEY_HDMI[1-4]$/.test(b.ps5Input) ? b.ps5Input : bad('Pick HDMI 1 to 4.');
        if (b.forget) { delete me.tv; }
        save(); return reply('Saved'), true;
      }
      if (p === '/api/tv') return reply(await tvDo(uid, String(b.act || ''), b.arg)), true;
      if (p === '/api/ps5') return reply(await psDo(uid, String(b.act || ''))), true;
      if (p === '/api/away') return reply(b.on ? await goAway(uid, 'button') : await comeHome(uid, 'button')), true;
      if (p === '/api/away/settings') {
        const a = me.away;
        if (b.auto != null) a.auto = !!b.auto;
        if (b.after != null) { const n = Math.round(+b.after); if (!(n >= 5 && n <= 120)) bad('Pick 5 to 120 minutes.'); a.after = n; }
        if (b.welcome != null) a.welcome = !!b.welcome;
        if (b.mac != null) {
          const mac = String(b.mac).trim().toLowerCase().replace(/-/g, ':');
          if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) bad('A Wi-Fi address looks like 3a:1f:9c:22:7b:e0.');
          a.mac = mac; a.phone = mac ? String(b.phone || 'your phone').slice(0, 30) : ''; a.seen = mac ? Date.now() : 0; a.sure = 0;
          if (mac && b.auto == null) a.auto = true;
        }
        save(); return reply(a.auto && a.mac ? 'Away mode on: watching for ' + a.phone : 'Saved'), true;
      }
      // Your partner's phone (a name and its Wi-Fi address). Empty address: forget it.
      if (p === '/api/away/partner') {
        const mac = String(b.mac || '').trim().toLowerCase().replace(/-/g, ':');
        if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) bad('A Wi-Fi address looks like 3a:1f:9c:22:7b:e0.');
        if (mac && mac === me.away.mac) bad('That is your own phone.');
        const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 30) || 'Partner';
        if (mac) me.partner = { name, mac }; else delete me.partner;
        seenPartner.delete(uid); save(); try { onWho(uid); } catch {}
        return reply(mac ? 'Saved. Home it looks for ' + name + '’s phone too.' : 'Removed'), true;
      }
      // Opened from the phone on the home Wi-Fi: learn this phone's Wi-Fi address from the neighbour list.
      if (p === '/api/away/this-phone') {
        const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
        if (req.headers['x-forwarded-for'] || /^127\./.test(ip) || ip === '::1') bad('Open Home it on your phone while it’s on the home Wi-Fi, then tap this again. Or type the phone’s Wi-Fi address.');
        const hit = (await readNeigh()).find(x => x.ip === ip);
        if (!hit) bad('Couldn’t see this phone on the network. Type its Wi-Fi address instead.');
        const a = me.away; a.mac = hit.mac; a.phone = String(b.phone || 'your phone').slice(0, 30); a.seen = a.sure = Date.now(); a.auto = true;
        save(); return reply('Away mode on: watching for ' + a.phone), true;
      }
    } catch (e) { return send(res, e.status || 502, { error: e.message }), true; }
    return false;
  }

  const tvPower = async uid => { const tv = mine(uid).tv; return tv ? TV.power(tv.ip).catch(() => null) : null; };   // 'on' | 'off' | null
  return { handle, view, tvDo, tvPower, psDo, goAway, comeHome, watch, findAll, phoneNear, macNear, who, partnerOf, awayState: uid => mine(uid).away.state, awaySince: uid => mine(uid).away.since, has: uid => !!mine(uid).tv, APPS: TV.APPS, stop: () => clearInterval(timer) };
};
