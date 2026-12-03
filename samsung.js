// Samsung smart TVs (2016 and newer), over the home Wi-Fi: no SmartThings account, no cloud.
// The TV answers plain questions on http://TV:8001/api/v2/ and takes remote-control keys on a secure
// websocket (wss://TV:8002). The first time, the TV shows "Allow Home it?" once; press Allow with the TV remote.
// The token it hands back is kept so it never asks again.
//
// Turning on: a TV in standby takes the power key over Wi-Fi (2018 and newer); otherwise Home it sends a
// Wake-on-LAN packet ("Power on with mobile" in the TV's settings, under General > Network > Expert settings).
'use strict';
const tls = require('tls');
const net = require('net');
const dgram = require('dgram');
const crypto = require('crypto');

const HTTP_PORT = +process.env.TV_HTTP_PORT || 8001, WS_PORT = +process.env.TV_WS_PORT || 8002;
const SECURE = process.env.TV_WS_PLAIN ? false : true;   // tests talk to a plain fake TV
const NAME = Buffer.from('Home it').toString('base64');

// Apps Home it can open, by their Samsung app ids
const APPS = { netflix: ['Netflix', '3201907018807'], youtube: ['YouTube', '111299001912'], prime: ['Prime Video', '3201910019365'],
  disney: ['Disney+', '3201901017640'], spotify: ['Spotify', '3201606009684'], appletv: ['Apple TV', '3201807016597'],
  crave: ['Crave', '3201703012065'], plex: ['Plex', '3201512006963'], twitch: ['Twitch', '3202203026841'] };

async function info(ip) {
  const r = await fetch(`http://${ip}:${HTTP_PORT}/api/v2/`, { signal: AbortSignal.timeout(2500) });
  const j = await r.json(), d = j.device || {};
  return { name: d.name || j.name || 'Samsung TV', model: d.modelName || '', mac: String(d.wifiMac || '').toLowerCase(),
    power: d.PowerState ? (d.PowerState === 'on' ? 'on' : 'standby') : 'on', token: d.TokenAuthSupport === 'true' };
}

// What's the TV doing? 'on', 'standby' (asleep but listening) or 'off' (not answering at all).
async function power(ip) { try { return (await info(ip)).power; } catch { return 'off'; } }

// Find Samsung TVs on the network (SSDP, the way phones find them).
function find(wait = +process.env.TV_FIND_MS || 2500) {
  return new Promise(resolve => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), seen = new Set();
    s.on('error', () => {});
    s.on('message', (buf, from) => { if (/samsung/i.test(buf.toString())) seen.add(from.address); });
    const q = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:samsung.com:device:RemoteControlReceiver:1\r\n\r\n');
    let closed = false;
    s.bind(0, () => { const go = () => !closed && s.send(q, +process.env.TV_SSDP_PORT || 1900, process.env.TV_SSDP_HOST || '239.255.255.250', () => {}); go(); setTimeout(go, Math.min(600, wait / 2)); });
    setTimeout(async () => {
      closed = true; try { s.close(); } catch {}
      const out = [];
      for (const ip of seen) { try { out.push({ ip, ...(await info(ip)) }); } catch {} }
      resolve(out);
    }, wait);
  });
}

// ---------- a tiny websocket client: just enough to send keys and read the TV's answers ----------
function connect(ip, token) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const pathQ = `/api/v2/channels/samsung.remote.control?name=${NAME}${token ? '&token=' + token : ''}`;
    const opts = { host: ip, port: WS_PORT };
    const sock = SECURE ? tls.connect({ ...opts, rejectUnauthorized: false, servername: '' }) : net.connect(opts);   // the TV's own certificate is self-made
    let buf = Buffer.alloc(0), open = false;
    const listeners = [];
    const timer = setTimeout(() => { sock.destroy(); reject(Object.assign(new Error('The TV didn’t answer. Is it on and on the same Wi-Fi?'), { code: 'NOANSWER' })); }, 30000);
    sock.setTimeout(30000, () => sock.destroy());
    sock.on('error', e => { clearTimeout(timer); if (!open) reject(Object.assign(new Error('Can’t reach the TV.'), { code: 'NOANSWER' })); });
    sock.on(SECURE ? 'secureConnect' : 'connect', () => {
      sock.write(`GET ${pathQ} HTTP/1.1\r\nHost: ${ip}:${WS_PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      if (!open) {
        const end = buf.indexOf('\r\n\r\n'); if (end < 0) return;
        const head = buf.slice(0, end).toString(); buf = buf.slice(end + 4);
        if (!/^HTTP\/1\.1 101/.test(head)) { clearTimeout(timer); sock.destroy(); return reject(new Error('The TV said no.')); }
        open = true;
      }
      for (;;) {   // read whole frames (the TV's frames are never masked)
        if (buf.length < 2) return;
        let len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const op = buf[0] & 15, body = buf.slice(off, off + len); buf = buf.slice(off + len);
        if (op === 8) { sock.end(); return; }
        if (op !== 1) continue;
        let msg; try { msg = JSON.parse(body.toString()); } catch { continue; }
        if (msg.event === 'ms.channel.connect') { clearTimeout(timer); resolve(api); }
        if (msg.event === 'ms.channel.unauthorized') { clearTimeout(timer); sock.destroy(); reject(Object.assign(new Error('The TV said no. Press Allow on the TV when it asks about Home it.'), { code: 'DENIED' })); }
        for (const f of listeners) f(msg);
      }
    });
    const sendText = obj => {
      const data = Buffer.from(JSON.stringify(obj)), mask = crypto.randomBytes(4);
      const head = data.length < 126 ? Buffer.from([0x81, 0x80 | data.length]) : Buffer.from([0x81, 0x80 | 126, data.length >> 8, data.length & 255]);
      const body = Buffer.from(data.map((b, i) => b ^ mask[i % 4]));
      sock.write(Buffer.concat([head, mask, body]));
    };
    let gotToken = null;
    listeners.push(m => { if (m.data && m.data.token) gotToken = String(m.data.token); });
    const api = {
      token: () => gotToken,
      key: k => sendText({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: k, Option: 'false', TypeOfRemote: 'SendRemoteKey' } }),
      app: id => sendText({ method: 'ms.channel.emit', params: { event: 'ed.apps.launch', to: 'host', data: { appId: id, action_type: 'DEEP_LINK' } } }),
      close: () => { try { sock.end(); } catch {} setTimeout(() => sock.destroy(), 300); }
    };
  });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

// Send keys one after another. tv: { ip, mac, token }. Returns the token (new or old) to keep.
async function keys(tv, list, gap = 250) {
  const c = await connect(tv.ip, tv.token);
  try { for (const k of list) { c.key(k); await wait(gap); } }
  finally { await wait(300); c.close(); }
  return c.token() || tv.token;
}
// Open an app. Asked the plain way first (a web request, which every Samsung TV since 2016 answers, and the only way
// some 2017 sets open anything); if the TV says no, asked again over the remote-control connection.
async function openApp(tv, id) {
  try {
    const r = await fetch(`http://${tv.ip}:${HTTP_PORT}/api/v2/applications/${encodeURIComponent(id)}`, { method: 'POST', signal: AbortSignal.timeout(4000) });
    if (r.ok) return tv.token;
  } catch {}
  const c = await connect(tv.ip, tv.token);
  try { c.app(id); await wait(400); } finally { c.close(); }
  return c.token() || tv.token;
}

function wol(mac) {
  const hex = String(mac || '').replace(/[^0-9a-f]/gi, '');
  if (hex.length !== 12) return Promise.resolve(false);
  const m = Buffer.from(hex, 'hex'), pkt = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m)]);
  return new Promise(resolve => {
    const s = dgram.createSocket('udp4'); s.on('error', () => resolve(false));
    s.bind(0, () => { try { s.setBroadcast(true); } catch {}
      let n = 0; const go = () => s.send(pkt, 9, process.env.WOL_HOST || '255.255.255.255', () => { if (++n >= 3) { s.close(); resolve(true); } else setTimeout(go, 100); }); go(); });
  });
}

// On: from standby the power key works; from fully off, Wake-on-LAN, then wait for it to answer.
async function turnOn(tv) {
  const now = await power(tv.ip);
  if (now === 'on') return tv.token;
  if (now === 'standby') { try { return await keys(tv, ['KEY_POWER']); } catch {} }
  await wol(tv.mac);
  for (let i = 0; i < 12; i++) { await wait(1000); if (await power(tv.ip) === 'on') return tv.token; }
  throw Object.assign(new Error('The TV didn’t wake up. Turn on "Power on with mobile" in the TV’s network settings.'), { code: 'NOWAKE' });
}
// Off: only if it's on (the power key toggles, so pressing it on a sleeping TV would turn it on).
async function turnOff(tv) {
  if (await power(tv.ip) !== 'on') return tv.token;
  return keys(tv, ['KEY_POWER']);
}

module.exports = { info, power, find, keys, openApp, turnOn, turnOff, wol, APPS };
