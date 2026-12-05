// WiZ bulbs, straight over your home Wi-Fi: no WiZ account, no cloud, no internet needed.
// Each bulb listens on UDP port 38899 for small JSON messages (the same ones the WiZ app sends on the
// local network). Home it finds bulbs by asking the whole network once, then talks to each by address.
//
//   find()                         -> [{ mac, ip, port, module }]   bulbs that answered within ~2 s
//   get(bulb)                      -> { on, dimming, temp, r, g, b, scene }   what the bulb is doing now
//   set(bulb, { on, dimming, temp, r, g, b, scene, speed })   change it (only the fields you give)
//
// Tests point WIZ_BROADCAST at fake bulbs ("127.0.0.1:40001,127.0.0.1:40002").
'use strict';
const dgram = require('dgram');
const os = require('os');

const PORT = 38899;
const TIMEOUT = +process.env.WIZ_TIMEOUT_MS || 900;

// WiZ's own scene numbers, as named in the WiZ app.
const SCENES = { 1: 'Ocean', 2: 'Romance', 3: 'Sunset', 4: 'Party', 5: 'Fireplace', 6: 'Cozy', 7: 'Forest', 8: 'Pastel colors',
  9: 'Wake up', 10: 'Bedtime', 11: 'Warm white', 12: 'Daylight', 13: 'Cool white', 14: 'Night light', 15: 'Focus', 16: 'Relax',
  17: 'True colors', 18: 'TV time', 19: 'Plant growth', 20: 'Spring', 21: 'Summer', 22: 'Fall', 23: 'Deep dive', 24: 'Jungle',
  25: 'Mojito', 26: 'Club', 27: 'Christmas', 28: 'Halloween', 29: 'Candlelight', 30: 'Golden white', 31: 'Pulse', 32: 'Steampunk' };

// Where "find my lights" asks: every local network's broadcast address, plus the general one.
function targets() {
  if (process.env.WIZ_BROADCAST) return process.env.WIZ_BROADCAST.split(',').map(s => { const [h, p] = s.trim().split(':'); return { host: h, port: +p || PORT }; });
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) {
    if (n.family !== 'IPv4' && n.family !== 4 || n.internal) continue;
    const ip = n.address.split('.').map(Number), mask = n.netmask.split('.').map(Number);
    out.add(ip.map((b, i) => (b & mask[i]) | (~mask[i] & 255)).join('.'));
  }
  return [...out].map(host => ({ host, port: PORT }));
}

// Every address on each home network (/22 or smaller). Some routers don't pass "ask everyone" messages between
// devices, so find() also asks each address by itself: a bulb that got a new address is still found.
function hosts(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const list of Object.values(ifaces)) for (const n of list || []) {
    if (n.family !== 'IPv4' && n.family !== 4 || n.internal) continue;
    const ip = n.address.split('.').reduce((a, b) => a * 256 + +b, 0), mask = n.netmask.split('.').reduce((a, b) => a * 256 + +b, 0);
    const size = 2 ** 32 - mask; if (size > 1024 || size < 4) continue;
    const base = ip - ip % size;
    for (let i = 1; i < size - 1; i++) { const x = base + i; if (x !== ip) out.push([Math.floor(x / 2 ** 24), (x >> 16) & 255, (x >> 8) & 255, x & 255].join('.')); }
  }
  return out;
}

function socket() {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  s.on('error', () => {});
  return s;
}

// one message to one bulb, one answer back (or a timeout); tries twice because Wi-Fi drops the odd packet
function ask(bulb, method, params = {}, tries = 2) {
  return new Promise((resolve, reject) => {
    const s = socket(), msg = Buffer.from(JSON.stringify({ id: 1, method, params }));
    let done = false, n = 0, t;
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(t); try { s.close(); } catch {} err ? reject(err) : resolve(val); };
    s.on('message', buf => {
      let j; try { j = JSON.parse(buf.toString()); } catch { return; }
      if (!isObj(j)) return;
      if (j.method && j.method !== method) return;
      if (j.error) return finish(new Error(j.error.message || 'The light said no.'));
      finish(null, j.result || {});
    });
    const send = () => {
      if (done) return;
      if (n++ >= tries) return finish(Object.assign(new Error('That light isn’t answering. Is it switched on at the wall?'), { code: 'NOANSWER' }));
      s.send(msg, bulb.port || PORT, bulb.ip, () => {});
      t = setTimeout(send, TIMEOUT);
    };
    s.bind(0, send);
  });
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);   // a reply that isn't an object (the text null, say) is ignored
// Ask the whole network who is a WiZ bulb. Bulbs answer "getPilot" sent to the broadcast address.
function find(wait = +process.env.WIZ_FIND_MS || 2000) {
  return new Promise(resolve => {
    const s = socket(), seen = new Map();
    s.on('message', (buf, from) => {
      let j; try { j = JSON.parse(buf.toString()); } catch { return; }
      if (!isObj(j) || !isObj(j.result)) return;
      const mac = j.result.mac;
      if (!mac || seen.has(mac)) return;
      seen.set(mac, { mac: String(mac).toLowerCase(), ip: from.address, port: from.port === PORT ? undefined : from.port, now: pilot(j.result) });
    });
    let closed = false;
    s.bind(0, () => {
      try { s.setBroadcast(true); } catch {}
      const msg = Buffer.from(JSON.stringify({ id: 1, method: 'getPilot', params: {} }));
      const shout = () => { if (!closed) for (const t of targets()) s.send(msg, t.port, t.host, () => {}); };
      // then each address by itself, a few at a time so the Wi-Fi isn't flooded (skipped when tests name their own bulbs)
      const each = process.env.WIZ_BROADCAST ? [] : hosts();
      const sweep = (i = 0) => { if (closed) return; for (const h of each.slice(i, i + 64)) s.send(msg, PORT, h, () => {}); if (i + 64 < each.length) setTimeout(sweep, 40, i + 64); };
      shout(); setTimeout(sweep, Math.min(150, wait / 6)); setTimeout(shout, Math.min(400, wait / 3)); setTimeout(shout, Math.min(1000, wait * 2 / 3));
    });
    setTimeout(() => { closed = true; try { s.close(); } catch {} resolve([...seen.values()]); }, wait);
  });
}

// what a bulb reports, in plain names
function pilot(r = {}) {
  const out = { on: !!r.state, dimming: r.dimming != null ? r.dimming : null };
  if (r.sceneId) out.scene = r.sceneId;
  if (r.temp) out.temp = r.temp;
  if (r.r != null || r.g != null || r.b != null) { out.r = r.r || 0; out.g = r.g || 0; out.b = r.b || 0; }
  return out;
}

async function get(bulb) { return pilot(await ask(bulb, 'getPilot')); }

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v)));
// Turn a request into what the bulb understands. Colour, white and scene are each a "mode": the last one given wins.
function params(w) {
  const p = {};
  if (w.on === false) return { state: false };
  p.state = true;
  if (w.dimming != null) p.dimming = clamp(w.dimming, 10, 100);   // WiZ's lowest level is 10%
  if (w.scene) { p.sceneId = clamp(w.scene, 1, 32); if (w.speed) p.speed = clamp(w.speed, 10, 200); }
  else if (w.r != null || w.g != null || w.b != null) { p.r = clamp(w.r || 0, 0, 255); p.g = clamp(w.g || 0, 0, 255); p.b = clamp(w.b || 0, 0, 255); }
  else if (w.temp) p.temp = clamp(w.temp, 2200, 6500);
  return p;
}
async function set(bulb, w) { await ask(bulb, 'setPilot', params(w)); return true; }

// A quick double flash so you can tell which bulb is which while naming them.
async function blink(bulb) {
  let was = null; try { was = await get(bulb); } catch {}
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 2; i++) { await set(bulb, { on: true, dimming: 100, temp: 6500 }); await wait(350); await set(bulb, { on: true, dimming: 10, temp: 2700 }); await wait(350); }
  if (was) await set(bulb, was.on ? was : { on: false }).catch(() => {});
}

module.exports = { find, get, set, blink, params, hosts, SCENES, PORT };
