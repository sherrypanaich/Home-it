// The laptop screen's own brightness (its backlight), so the idle clock and the night clock really are dim, and a
// tap brings it back. No root needed: it tries, in order,
//   1. writing /sys/class/backlight/<panel>/brightness (when a udev rule lets this user write it)
//   2. asking logind, which lets the person signed in at the laptop set their own screen's brightness
//      (busctl ... Session SetBrightness, the same way GNOME's brightness keys work)
//   3. brightnessctl, if it's installed
// Under node --test (NODE_TEST_CONTEXT) it never looks at the real screen, so running the tests on the laptop can't dim it.
// Your usual brightness is remembered (data/backlight.json) and put back exactly, not jumped to 100%.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

module.exports = function backlight({ DATA_DIR, SYS = process.env.BACKLIGHT_DIR || (process.env.NODE_TEST_CONTEXT ? '/nonexistent-backlight' : '/sys/class/backlight'), exec = execFileP } = {}) {
  const FILE = path.join(DATA_DIR, 'backlight.json');
  let saved = {}; try { saved = require('./sidefile').readJson(FILE, () => ({})); } catch {}
  const keep = () => { try { fs.writeFileSync(FILE, JSON.stringify(saved)); } catch {} };
  let now = saved.dim ? 'dim' : 'full', busy = Promise.resolve();   // dimmed when the app stopped: the usual is already saved

  // The panel: intel_backlight / amdgpu_bl0 style (the real panel) over acpi_video0 style (often a stand-in)
  function panel() {
    let names = []; try { names = fs.readdirSync(SYS); } catch { return null; }
    names.sort((a, b) => (/^acpi_video/.test(a) ? 1 : 0) - (/^acpi_video/.test(b) ? 1 : 0));
    for (const n of names) {
      try {
        const dir = path.join(SYS, n), max = +fs.readFileSync(path.join(dir, 'max_brightness'), 'utf8');
        if (max > 0) return { name: n, dir, max, cur: () => +fs.readFileSync(path.join(dir, 'brightness'), 'utf8') };
      } catch {}
    }
    return null;
  }

  async function write(p, value) {
    value = Math.max(1, Math.min(p.max, Math.round(value)));   // never 0: some panels switch off completely at 0
    try { fs.writeFileSync(path.join(p.dir, 'brightness'), String(value)); return 'sysfs'; } catch {}
    const ses = await session();
    if (ses && await exec('busctl', ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/' + ses, 'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', p.name, String(value)])) return 'logind';
    if (await exec('brightnessctl', ['-q', '-d', p.name, 'set', String(value)])) return 'brightnessctl';
    return null;
  }
  // This user's graphical session at the laptop (logind only lets a session's own user change its screen)
  async function session() {
    const out = await exec('loginctl', ['list-sessions', '--no-legend'], true);
    if (!out) return null;
    const uid = String(process.getuid ? process.getuid() : '');
    const rows = String(out).trim().split('\n').map(l => l.trim().split(/\s+/)).filter(r => r[1] === uid);
    for (const r of rows) {   // prefer the session on a seat (the screen), not an ssh one
      const t = await exec('loginctl', ['show-session', r[0], '-p', 'Seat', '--value'], true);
      if (t && String(t).trim()) return r[0].replace(/[^\w.-]/g, '');
    }
    return rows[0] ? rows[0][0].replace(/[^\w.-]/g, '') : null;
  }

  // level: 'full' (your usual), 'idle' (pct of usual), 'sleep' (pct of usual, a glow for the night clock)
  // or 'dark' (bedtime with the lights off: lower still, just enough to read the time)
  function set(level, { idle = 40, sleep = 8, dark = 3 } = {}) {
    busy = busy.then(async () => {
      const p = panel(); if (!p) return { ok: false, why: 'This computer has no screen brightness Home it can set.' };
      if (level === now) return { ok: true, level, same: true };
      if (now === 'full') { const c = p.cur(); if (c > 0) { saved.usual = c; saved.max = p.max; keep(); } }
      const usual = saved.usual && saved.max === p.max ? saved.usual : p.max;
      const value = level === 'full' ? usual : usual * (level === 'dark' ? dark : level === 'sleep' ? sleep : idle) / 100;
      const how = await write(p, value);
      if (!how) return { ok: false, why: 'The screen brightness can’t be changed from here.' };
      now = level; saved.dim = level !== 'full'; keep(); return { ok: true, level, how, value: Math.max(1, Math.round(value)) };
    }).catch(e => ({ ok: false, why: e.message }));
    return busy;
  }
  return { set, panel, level: () => now };
};

function execFileP(cmd, args, wantOut) {
  return new Promise(r => {
    try { execFile(cmd, args, { timeout: 5000 }, (err, out) => r(err ? null : wantOut ? out : true)); } catch { r(null); }
  });
}
