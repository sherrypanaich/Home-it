// Alarms, reminders and timers (alarms.js) with a pretend clock. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('alarms ring at their time, keep ringing until stopped, and reminders say it twice', () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-alarms-'));
  let t = new Date(2026, 11, 3, 22, 0).getTime(); const rings = [];
  const A = require('../alarms')({ DATA_DIR: DATA, changed() {}, ring: (uid, d) => rings.push(d), now: () => t, tickMs: 0 });
  // "6 30" with no am or pm: the next 6:30, which is tomorrow morning
  const a = A.add('u', 'alarm', { at: { h: 6, m: 30, ampm: '' } });
  assert.equal(new Date(a.at).getDate(), 4); assert.equal(new Date(a.at).getHours(), 6);
  assert.equal(new Date(A.nextAt({ h: 11, m: 0, ampm: '' })).getHours(), 23);   // 11 at 10 PM means 11 tonight
  assert.equal(new Date(A.nextAt({ h: 7, m: 0, ampm: 'pm' })).getDate(), 4);
  A.add('u', 'remind', { inMin: 10, t: 'check the oven' });
  assert.deepEqual(A.list('u').map(x => x.kind), ['remind', 'alarm']);
  t += 10 * 60e3; A.tick();
  assert.deepEqual(rings.map(r => [r.kind, r.t, !!r.first]), [['remind', 'check the oven', true]]);
  t += 30e3; A.tick(); t += 30e3; A.tick();
  assert.equal(rings.length, 3); assert.equal(rings[2].stop, true);   // said twice, then done
  t = a.at; A.tick(); assert.equal(rings.at(-1).kind, 'alarm'); assert.ok(A.isRinging('u'));
  for (let i = 0; i < 4; i++) { t += 30e3; A.tick(); }
  assert.equal(rings.filter(r => r.kind === 'alarm').length, 5);   // still ringing
  const s = A.snooze('u'); assert.equal(s.at, t + 9 * 60e3); assert.equal(A.isRinging('u'), false);
  t = s.at; A.tick(); assert.ok(A.isRinging('u')); A.stop('u'); assert.equal(A.isRinging('u'), false);
  assert.throws(() => A.add('u', 'alarm', {}), /When should it go off/);
  // kept on disk
  A.add('u', 'alarm', { at: { h: 8, m: 0, ampm: 'am' } });
  const B = require('../alarms')({ DATA_DIR: DATA, changed() {}, now: () => t, tickMs: 0 });
  assert.equal(B.list('u').length, 1);
  assert.equal(B.remove('u', () => true), 1);
  fs.rmSync(DATA, { recursive: true, force: true });
});

test('an alarm that repeats keeps its clock time when the clocks change', () => {
  // America/Toronto: the clocks go forward on March 14, 2027 (2:00 becomes 3:00) and back on November 7
  const tz = process.env.TZ; process.env.TZ = 'America/Toronto';   // wherever the tests run, this one is in Toronto
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-alarms-dst-'));
  let t = new Date(2027, 2, 13, 23, 0).getTime(); const rings = [];
  const A = require('../alarms')({ DATA_DIR: DATA, changed() {}, ring: (uid, d) => rings.push(d), now: () => t, tickMs: 0 });
  const hm = ms => { const d = new Date(ms); return d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const a = A.add('u', 'alarm', { at: { h: 2, m: 30, ampm: 'am' }, days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(hm(a.at), '14 3:30');                       // there is no 2:30 that night: it rings at 3:30
  t = a.at; A.tick(); A.stop('u');
  assert.equal(hm(A.list('u')[0].at), '15 2:30');          // and at 2:30 again the next night (it stayed at 3:30 for good)
  // a 7:00 weekday alarm across the change is still 7:00
  const DATA2 = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-alarms-dst-'));
  t = new Date(2027, 2, 12, 8, 0).getTime();               // Friday morning
  const B = require('../alarms')({ DATA_DIR: DATA2, changed() {}, ring() {}, now: () => t, tickMs: 0 });
  const b = B.add('u', 'alarm', { at: { h: 7, m: 0, ampm: 'am' }, days: [1, 2, 3, 4, 5] });
  assert.equal(hm(b.at), '15 7:00'); assert.equal(b.at - t, (3 * 24 - 1 - 1) * 3600e3);   // Monday 7:00, one hour less of real time
  // the night the clocks go back: 1:30 comes twice, the alarm rings once
  t = new Date(2027, 10, 6, 23, 0).getTime();
  const c = B.add('u', 'alarm', { at: { h: 1, m: 30, ampm: 'am' }, days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(hm(c.at), '7 1:30'); t = c.at; B.tick(); B.stop('u');
  assert.equal(hm(B.list('u').find(x => x.days.length === 7).at), '8 1:30');
  fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(DATA2, { recursive: true, force: true });
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
});
