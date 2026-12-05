// A small client for the Wyoming protocol, the way Home Assistant's Assist talks to its offline voice parts.
// Home it uses it for Piper (spoken replies, alarms and reminders in a natural voice) running on this laptop
// as the user service home-it-piper, at 127.0.0.1 only.
//
// Each message is one line of JSON { type, data_length, payload_length }, then that many bytes of JSON data,
// then that many bytes of payload (raw audio).
'use strict';
const net = require('net');

function encode(type, data, payload) {
  const d = data ? Buffer.from(JSON.stringify(data)) : null;
  const head = { type, version: '1.5.0' };
  if (d) head.data_length = d.length;
  if (payload && payload.length) head.payload_length = payload.length;
  return Buffer.concat([Buffer.from(JSON.stringify(head) + '\n'), d || Buffer.alloc(0), payload || Buffer.alloc(0)]);
}

// Reads messages from a stream of bytes, calling onEvent({ type, data, payload }) for each one.
function reader(onEvent) {
  let buf = Buffer.alloc(0), head = null;
  return chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (!head) {
        const nl = buf.indexOf(10); if (nl < 0) return;
        let h = null; try { h = JSON.parse(buf.subarray(0, nl).toString('utf8')); } catch {}
        buf = buf.subarray(nl + 1);
        if (!h || typeof h !== 'object' || Array.isArray(h)) continue;   // a line that isn't a message is skipped, never a crash
        head = h;
      }
      const dl = head.data_length || 0, pl = head.payload_length || 0;
      if (buf.length < dl + pl) return;
      let extra = {}; try { extra = dl ? JSON.parse(buf.subarray(0, dl).toString('utf8')) : {}; } catch {}
      const data = Object.assign({}, head.data && typeof head.data === 'object' ? head.data : {}, extra && typeof extra === 'object' ? extra : {});
      const payload = buf.subarray(dl, dl + pl);
      buf = buf.subarray(dl + pl);
      const ev = { type: head.type, data, payload }; head = null;
      onEvent(ev);
    }
  };
}

// Asks Piper to say `text`. Resolves { rate, width, channels, pcm } (16-bit audio), or rejects when Piper isn't running.
function synthesize(text, { host = '127.0.0.1', port = 10200, voice, timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    const parts = []; let fmt = null, done = false;
    const finish = (err, v) => { if (done) return; done = true; clearTimeout(t); sock.destroy(); err ? reject(err) : resolve(v); };
    const t = setTimeout(() => finish(new Error('Piper took too long')), timeoutMs);
    sock.on('error', finish);
    sock.on('close', () => finish(new Error('Piper hung up')));
    sock.on('connect', () => sock.write(encode('synthesize', voice ? { text, voice: { name: voice } } : { text })));
    sock.on('data', reader(ev => {
      if (ev.type === 'audio-start') fmt = { rate: ev.data.rate, width: ev.data.width, channels: ev.data.channels };
      else if (ev.type === 'audio-chunk') { fmt = fmt || { rate: ev.data.rate, width: ev.data.width, channels: ev.data.channels }; parts.push(ev.payload); }
      else if (ev.type === 'audio-stop') finish(null, Object.assign({ rate: 22050, width: 2, channels: 1 }, fmt, { pcm: Buffer.concat(parts) }));
      else if (ev.type === 'error') finish(new Error(ev.data.text || 'Piper error'));
    }));
  });
}

module.exports = { encode, reader, synthesize };
