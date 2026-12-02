// PlayStation 5: is it on, in rest mode, or off? Asked over the home Wi-Fi the way the PS app finds it
// (a small UDP question on port 9302; no PlayStation account needed for this part).
//
// Waking it and putting it to rest go through the TV's HDMI link (HDMI-CEC): switching the TV to the PS5's
// HDMI input wakes it, and turning the TV off puts it to rest. On the PS5 that needs Settings > System >
// HDMI > "Enable HDMI Device Link", "Power off link" and "Power on link" (the TV calls it Anynet+).
'use strict';
const dgram = require('dgram');

const PORT = +process.env.PS5_PORT || 9302;
const SRCH = Buffer.from('SRCH * HTTP/1.1\ndevice-discovery-protocol-version:00030010\n');

function read(text) {
  const lines = String(text).split(/\r?\n/), first = lines[0] || '', kv = {};
  for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) kv[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const code = +(/HTTP\/1\.1 (\d+)/.exec(first) || [])[1];
  return { state: code === 200 ? 'on' : code === 620 ? 'rest' : 'unknown', name: kv['host-name'] || 'PS5', id: kv['host-id'] || '', type: kv['host-type'] || '' };
}

// one console: 'on' | 'rest' | 'off' (not answering)
function status(ip, wait = 1500) {
  return new Promise(resolve => {
    const s = dgram.createSocket('udp4'); let done = false;
    const end = v => { if (done) return; done = true; try { s.close(); } catch {} resolve(v); };
    s.on('error', () => end({ state: 'off' }));
    s.on('message', buf => end(read(buf)));
    s.bind(0, () => { s.send(SRCH, PORT, ip, () => {}); setTimeout(() => !done && s.send(SRCH, PORT, ip, () => {}), 500); });
    setTimeout(() => end({ state: 'off' }), wait);
  });
}

// every PlayStation on the network
function find(wait = +process.env.PS5_FIND_MS || 2000) {
  return new Promise(resolve => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), seen = new Map();
    s.on('error', () => {});
    s.on('message', (buf, from) => { const r = read(buf); if (r.state !== 'unknown') seen.set(from.address, { ip: from.address, ...r }); });
    let closed = false;
    s.bind(0, () => { try { s.setBroadcast(true); } catch {}
      const go = () => !closed && s.send(SRCH, PORT, process.env.PS5_BROADCAST || '255.255.255.255', () => {}); go(); setTimeout(go, Math.min(600, wait / 2)); });
    setTimeout(() => { closed = true; try { s.close(); } catch {} resolve([...seen.values()]); }, wait);
  });
}

module.exports = { status, find, read };
