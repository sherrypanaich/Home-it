'use strict';
// The laptop screen's brightness: dims on the idle and night clocks, back to your usual brightness on a tap.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../backlight');

function fakePanel(root, name, max, cur) {
  const d = path.join(root, name); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'max_brightness'), String(max)); fs.writeFileSync(path.join(d, 'brightness'), String(cur));
  return () => +fs.readFileSync(path.join(d, 'brightness'), 'utf8');
}

test('writes the panel directly, remembers your usual brightness and puts it back', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-')), data = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-data-'));
  fakePanel(root, 'acpi_video0', 100, 100);   // a stand-in panel some laptops also have: the real one comes first
  const level = fakePanel(root, 'intel_backlight', 19200, 12000);
  const b = B({ DATA_DIR: data, SYS: root, exec: async () => null });
  let r = await b.set('idle'); assert.equal(r.how, 'sysfs'); assert.equal(level(), 4800);   // 40% of her usual 12000, not of the maximum
  r = await b.set('sleep'); assert.equal(level(), 960);
  r = await b.set('full'); assert.equal(level(), 12000);
  r = await b.set('full'); assert.equal(r.same, true);
  // she turns it up herself; the next dim starts from the new usual
  fs.writeFileSync(path.join(root, 'intel_backlight', 'brightness'), '19200');
  await b.set('idle', { idle: 25 }); assert.equal(level(), 4800);
  // the app restarts while dimmed: the usual brightness is still known
  const b2 = B({ DATA_DIR: data, SYS: root, exec: async () => null });
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'backlight.json'), 'utf8')).usual, 19200);
  await b2.set('sleep'); await b2.set('full'); assert.equal(level(), 19200);
  fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(data, { recursive: true, force: true });
});

test('without write access it asks logind for the signed-in session, then brightnessctl; never 0', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-')), data = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-data-'));
  fakePanel(root, 'amdgpu_bl0', 255, 200);
  fs.chmodSync(path.join(root, 'amdgpu_bl0', 'brightness'), 0o444);
  const calls = [], uid = String(process.getuid());
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args].join(' '));
    if (cmd === 'loginctl' && args[0] === 'list-sessions') return ' 7 ' + uid + ' sherry pts/0\n 2 ' + uid + ' sherry seat0 tty2\n';
    if (cmd === 'loginctl' && args[0] === 'show-session') return args[1] === '2' ? 'seat0\n' : '\n';
    return cmd === 'busctl';
  };
  const writable = process.getuid() !== 0;   // root can write a read-only file, so the logind path is only checked as a normal user
  const b = B({ DATA_DIR: data, SYS: root, exec });
  const r = await b.set('sleep', { sleep: 0 });
  if (writable) {
    assert.equal(r.how, 'logind');
    assert.ok(calls.includes('busctl call org.freedesktop.login1 /org/freedesktop/login1/session/2 org.freedesktop.login1.Session SetBrightness ssu backlight amdgpu_bl0 1'), calls.join('\n'));
  } else assert.equal(r.value, 1);
  fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(data, { recursive: true, force: true });
});

test('a computer with no backlight just says so', async () => {
  const b = B({ DATA_DIR: os.tmpdir(), SYS: path.join(os.tmpdir(), 'no-such-backlight'), exec: async () => null });
  const r = await b.set('idle'); assert.equal(r.ok, false); assert.match(r.why, /no screen brightness/);
});
