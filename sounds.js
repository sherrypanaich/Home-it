// Sleep sounds: rain, a fan or soft noise through the laptop's speakers, with a timer that fades out.
//
// The sound is made here, a second at a time, and sent to `aplay` (alsa-utils, the same player the voice uses), so
// it plays with the screen dark or the page closed and needs no sound files. Nothing is recorded or downloaded.
//
//   start(kind, minutes)   kind: 'rain' | 'fan' | 'noise'; minutes 1 to 480 (it fades out over the last minute)
//   stop()                 a quick fade, then quiet
//   view()                 { playing: { kind, name, until } | null, kinds }
//
// Under tests nothing is played (the same switch that keeps the voice quiet); SOUND_PLAYER names another player.
'use strict';
const { spawn } = require('child_process');

const RATE = 22050, KINDS = { rain: 'Rain', fan: 'Fan', noise: 'Soft noise' };

// One sound's generator: returns a function that fills n samples (floats, about -1 to 1).
function maker(kind, rand = Math.random) {
  let b0 = 0, b1 = 0, b2 = 0, low = 0, low2 = 0, drop = 0, ph = 0, wob = 0;
  if (kind === 'fan') return n => {   // a low rumble with a slow wobble and a faint hum
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = rand() * 2 - 1;
      low += 0.02 * (w - low); low2 += 0.2 * (w - low2);
      ph += 2 * Math.PI * 110 / RATE; wob += 2 * Math.PI * 0.35 / RATE;
      out[i] = (low * 3.6 + low2 * 0.23 + Math.sin(ph) * 0.02) * (0.85 + 0.15 * Math.sin(wob));
    }
    return out;
  };
  if (kind === 'rain') return n => {   // bright hiss with small drops on top
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = rand() * 2 - 1;
      low += 0.5 * (w - low);
      if (rand() < 0.0015) drop = 0.5 + rand() * 0.5;
      drop *= 0.985;
      out[i] = (w - low) * 0.7 + (rand() * 2 - 1) * drop * 0.4;
    }
    return out;
  };
  return n => {   // soft (pink) noise: even and gentle
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = rand() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
      out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
    }
    return out;
  };
}
// n samples as 16-bit sound, with the loudness going from `from` to `to` (0 to 1) across them
function chunk(make, n, from, to, vol = 0.5) {
  const f = make(n), buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const g = (from + (to - from) * (i / n)) * vol;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(f[i] * g * 32767))), i * 2);
  }
  return buf;
}

module.exports = function sounds({ changed = () => {}, quiet = process.env.HOME_IT_QUIET === '1' || !!process.env.NODE_TEST_CONTEXT, player = process.env.SOUND_PLAYER || 'aplay', now = () => Date.now() } = {}) {
  let cur = null;   // { kind, until, proc, timer, make, fadeFrom, stopAt }
  const FADE = 60e3, STEP = 500;
  function end() {
    if (!cur) return;
    clearInterval(cur.timer);
    try { cur.proc && cur.proc.stdin.end(); } catch {}
    const p = cur.proc; if (p) { const k = setTimeout(() => { try { p.kill(); } catch {} }, 1500); k.unref && k.unref(); }
    cur = null; changed();
  }
  // How loud right now (0 to 1): a soft start, full, then down over the last minute (or the quick fade after Stop)
  function level(t) {
    if (!cur) return 0;
    const up = Math.min(1, (t - cur.from) / 3000);
    const down = cur.stopAt ? Math.max(0, (cur.stopAt - t) / 2000) : Math.max(0, Math.min(1, (cur.until - t) / Math.min(FADE, cur.until - cur.from)));
    return Math.min(up, down);
  }
  function feed() {
    if (!cur) return;
    const t = now();
    if (t >= (cur.stopAt || cur.until)) return end();
    if (cur.proc && cur.proc.stdin.writableLength > RATE * 2 * 2) return;   // the player has two seconds waiting: let it catch up
    const n = Math.round(RATE * STEP / 1000), buf = chunk(cur.make, n, level(t), level(t + STEP), cur.vol);
    if (cur.proc) { try { cur.proc.stdin.write(buf); } catch { end(); } }
  }
  function start(kind, minutes = 30, vol = 0.5) {
    if (!KINDS[kind]) throw Object.assign(new Error('Pick rain, fan or soft noise.'), { status: 400 });
    minutes = Math.max(1, Math.min(480, Math.round(+minutes) || 30));
    end();
    let proc = null;
    if (!quiet) {
      try {
        proc = spawn(player, player === 'aplay' ? ['-q', '-t', 'raw', '-f', 'S16_LE', '-r', String(RATE), '-c', '1'] : [], { stdio: ['pipe', 'ignore', 'ignore'] });
        proc.on('error', () => { if (cur && cur.proc === proc) { cur.proc = null; cur.failed = true; end(); } });
        proc.on('exit', () => { if (cur && cur.proc === proc) end(); });
        proc.stdin.on('error', () => {});
      } catch { proc = null; }
    }
    cur = { kind, from: now(), until: now() + minutes * 60e3, proc, make: maker(kind), vol: Math.max(0.05, Math.min(1, +vol || 0.5)) };
    cur.timer = setInterval(feed, STEP / 2); cur.timer.unref && cur.timer.unref();
    feed(); changed();
    return KINDS[kind] + ' for ' + (minutes >= 60 && minutes % 60 === 0 ? minutes / 60 + ' hour' + (minutes > 60 ? 's' : '') : minutes + ' minute' + (minutes > 1 ? 's' : ''));
  }
  function stop() {
    if (!cur) return 'No sound is playing';
    const name = KINDS[cur.kind];
    if (!cur.proc) end(); else if (!cur.stopAt) cur.stopAt = now() + 2000;
    return name + ' off';
  }
  const view = () => ({ playing: cur && !cur.stopAt ? { kind: cur.kind, name: KINDS[cur.kind], until: cur.until } : null, kinds: Object.entries(KINDS).map(([id, name]) => ({ id, name })) });
  return { start, stop, view, level: () => level(now()), KINDS };
};
module.exports.KINDS = KINDS;
module.exports.maker = maker;
module.exports.chunk = chunk;
module.exports.RATE = RATE;
