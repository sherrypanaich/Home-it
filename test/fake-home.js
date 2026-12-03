// Stand-ins for the things in the house: WiZ bulbs, a Samsung TV and a PS5, all on 127.0.0.1.
'use strict';
const dgram = require('dgram');
const http = require('http');
const crypto = require('crypto');

// A WiZ bulb: answers getPilot and setPilot on its own UDP port.
function bulb(port, mac) {
  const st = { state: false, dimming: 100, temp: 2700, sceneId: 0 }, got = [];
  const s = dgram.createSocket('udp4');
  s.on('message', (buf, from) => {
    const j = JSON.parse(buf.toString()); got.push(j);
    let result;
    if (j.method === 'getPilot') result = { mac, rssi: -50, ...st };
    else if (j.method === 'setPilot') {
      const p = j.params;
      if (p.state === false) st.state = false;
      else { st.state = true; if (p.dimming) st.dimming = p.dimming; if (p.temp) { st.temp = p.temp; delete st.r; st.sceneId = 0; } if (p.sceneId) st.sceneId = p.sceneId; if (p.r != null) { Object.assign(st, { r: p.r, g: p.g, b: p.b }); st.sceneId = 0; } }
      result = { success: true };
    }
    if (result && !bulb.mute.has(mac)) s.send(JSON.stringify({ method: j.method, env: 'pro', result }), from.port, from.address);
  });
  return new Promise(res => s.bind(port, '127.0.0.1', () => res({ st, got, close: () => s.close() })));
}
bulb.mute = new Set();

// A Samsung TV: the http info page and a plain websocket for keys.
function tv(httpPort, wsPort) {
  const t = { power: 'standby', keys: [], apps: [], token: 'tok123', asked: 0, rest: 0, noRest: false };
  const info = http.createServer((req, res) => { res.setHeader('Content-Type', 'application/json');
    const app = /^\/api\/v2\/applications\/([^/]+)$/.exec(req.url);
    if (app) { if (req.method !== 'POST' || t.noRest) { res.statusCode = 404; return res.end('{"code":404}'); } t.apps.push(app[1]); t.rest = (t.rest || 0) + 1; return res.end('{"data":true}'); }
    res.end(JSON.stringify({ device: { name: 'Samsung Q60', modelName: 'QN55Q60', wifiMac: 'aa:bb:cc:dd:ee:ff', PowerState: t.power, TokenAuthSupport: 'true' } })); });
  const ws = http.createServer();
  ws.on('upgrade', (req, sock) => {
    t.asked++; t.lastUrl = req.url;
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const out = o => { const b = Buffer.from(JSON.stringify(o)); sock.write(Buffer.concat([Buffer.from([0x81, b.length < 126 ? b.length : 126, ...(b.length < 126 ? [] : [b.length >> 8, b.length & 255])]), b])); };
    out({ event: 'ms.channel.connect', data: { token: t.token, clients: [] } });
    let buf = Buffer.alloc(0);
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        let len = buf[1] & 127, off = 2; if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
        if (buf.length < off + 4 + len) return;
        const mask = buf.slice(off, off + 4), body = Buffer.from(buf.slice(off + 4, off + 4 + len).map((b, i) => b ^ mask[i % 4])); buf = buf.slice(off + 4 + len);
        const m = JSON.parse(body.toString());
        if (m.method === 'ms.remote.control') { const k = m.params.DataOfCmd; t.keys.push(k); if (k === 'KEY_POWER') t.power = t.power === 'on' ? 'standby' : 'on'; }
        if (m.params && m.params.event === 'ed.apps.launch') t.apps.push(m.params.data.appId);
      }
    });
    sock.on('error', () => {});
  });
  // answers "any Samsung TVs here?" (SSDP) on its own port
  const ssdp = dgram.createSocket('udp4');
  ssdp.on('message', (buf, from) => { if (/M-SEARCH/.test(buf.toString())) ssdp.send('HTTP/1.1 200 OK\r\nST: urn:samsung.com:device:RemoteControlReceiver:1\r\nSERVER: Samsung\r\nLOCATION: http://127.0.0.1:' + httpPort + '/\r\n\r\n', from.port, from.address); });
  return new Promise(res => ssdp.bind(+process.env.TV_SSDP_PORT, '127.0.0.1', () => info.listen(httpPort, '127.0.0.1', () => ws.listen(wsPort, '127.0.0.1', () => res({ t, close: () => { info.close(); ws.close(); ssdp.close(); } })))));
}

// A PS5 answering the "are you there" question.
function ps5(port) {
  const p = { state: 'rest' };
  const s = dgram.createSocket('udp4');
  s.on('message', (buf, from) => { if (/^SRCH/.test(buf.toString())) s.send(`HTTP/1.1 ${p.state === 'on' ? '200 Ok' : '620 Server Standby'}\nhost-id:AABBCCDDEEFF\nhost-type:PS5\nhost-name:PS5-Sherry\n`, from.port, from.address); });
  return new Promise(res => s.bind(port, '127.0.0.1', () => res({ p, close: () => s.close() })));
}

module.exports = { bulb, tv, ps5 };
