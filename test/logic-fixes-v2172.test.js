// The December 10 logic pass: wrong answers in everyday use (pay on payday, the clocks changing, "tomorrow" after a
// late shift, the night check, and monthly repeats from a shared calendar). The clocks test sets TZ=America/Toronto itself.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('../home');
const ICS = require('../ics');

test('on payday, "since your last payday" starts after it, not two weeks back', () => {
  const s = H.blank(); s.settings.rate = 20;
  for (let i = 0; i < 28; i++) { const d = H.addDays('2026-11-27', i); if (H.dow(d) < 5) s.shifts.push({ id: 's' + i, date: d, start: '09:00', end: '17:00' }); }
  // the pay came in today (Thursday Dec 10): the shifts just paid are not counted again
  const h = H.payHours(s, { last: '2026-12-10', next: '2026-12-24' }, '2026-12-10', 18 * 60);
  assert.equal(h.from, '2026-12-11'); assert.equal(h.worked, 0); assert.equal(h.planned, 9 * 480); assert.equal(h.gross, 1440);
  // the day after payday it was already right
  assert.equal(H.payHours(s, { last: '2026-12-10', next: '2026-12-24' }, '2026-12-11', 18 * 60).from, '2026-12-11');
});

test('hours and pay count the hour the clocks give or take on a night shift', () => {
  const tz = process.env.TZ; process.env.TZ = 'America/Toronto';   // wherever the tests run (CI has no TZ), the clocks change as in Toronto
  try {
  const s = H.blank(); s.settings.rate = 20;
  s.shifts.push({ id: 'a', date: '2026-10-31', start: '22:00', end: '06:00' });   // clocks go back at 2 AM Nov 1
  s.shifts.push({ id: 'b', date: '2027-03-13', start: '22:00', end: '06:00' });   // clocks go forward at 2 AM Mar 14
  s.rules.push({ id: 'r', dow: H.dow('2026-12-05'), start: '22:00', end: '06:00', from: '2026-12-05', skip: [] });
  const fall = H.shiftsOn(s, '2026-10-31')[0], spring = H.shiftsOn(s, '2027-03-13')[0];
  assert.equal(fall.real, 9 * 60); assert.equal(fall.mins, 8 * 60, 'the clock length stays, for the end time');
  assert.equal(spring.real, 7 * 60);
  assert.equal(H.shiftsOn(s, '2026-12-05')[0].real, 8 * 60, 'an ordinary night is 8 hours');
  assert.equal(H.months(s, '2026-11-15', 2).find(m => m.ym === '2026-10').mins, 9 * 60);
  assert.equal(H.week(s, '2026-10-31').mins, 9 * 60); assert.equal(H.week(s, '2026-10-31').pay, 180);
  assert.equal(H.week(s, '2027-03-13').mins, 2 * 7 * 60, 'the weekly one is 7 hours that night too');
  // the screen still shows it ending at 6 AM
  const v = H.dayView(s, new Date(2026, 10, 1, 3, 0));
  assert.equal(v.phase, 'working'); assert.equal(H.hhmm(v.endM), '06:00');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('"tomorrow" said in the small hours is the morning ahead, for an alarm and for Later on the Inbox', () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-v2172-'));
  let t = new Date(2026, 11, 11, 0, 30).getTime();   // Friday 12:30 AM, home from a late shift
  const A = require('../alarms')({ DATA_DIR: DATA, changed() {}, now: () => t, tickMs: 0 });
  const a = A.add('u', 'alarm', { at: { h: 9, m: 0, ampm: 'am' }, tomorrow: true });
  assert.equal(new Date(a.at).getDate(), 11, 'Friday 9 AM, not Saturday'); assert.equal(new Date(a.at).getHours(), 9);
  A.remove('u', () => true);
  // in the evening it is still the next day
  t = new Date(2026, 11, 10, 22, 0).getTime();
  assert.equal(new Date(A.add('u', 'alarm', { at: { h: 9, m: 0, ampm: 'am' }, tomorrow: true }).at).getDate(), 11);
  fs.rmSync(DATA, { recursive: true, force: true });
  // Inbox: "Later" (tomorrow) at 12:30 AM comes back at 8 this morning
  const at = (d, h) => new Date(2026, 11, d, h, 0).getTime();
  assert.equal(H.snoozeUntil('tomorrow', new Date(2026, 11, 11, 0, 30)), at(11, 8));
  assert.equal(H.snoozeUntil('tomorrow', new Date(2026, 11, 11, 3, 59)), at(11, 8));
  assert.equal(H.snoozeUntil('tomorrow', new Date(2026, 11, 11, 4, 0)), at(12, 8));
  assert.equal(H.snoozeUntil('tomorrow', new Date(2026, 11, 10, 23, 0)), at(11, 8));
  const s = H.blank(), now = new Date(2026, 11, 11, 0, 30).getTime();
  H.apply(s, 'inbox.add', { t: 'Reply to Maya' }, { today: '2026-12-11', now, rid: p => p + '1' });
  assert.equal(H.apply(s, 'inbox.snooze', { id: s.inbox[0].id, until: 'tomorrow' }, { today: '2026-12-11', now, rid: p => p }), 'Back today at 8 AM');
});

test('the night check does not count an evening alarm as the one for tomorrow’s shift', async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-v2172-'));
  let t = new Date(2026, 11, 7, 22, 30).getTime();
  const s = H.blank(), ctx = () => ({ today: H.ymd(new Date(t)), rid: p => p + Math.random().toString(36).slice(2, 8), now: t });
  const alarms = require('../alarms')({ DATA_DIR: DIR, changed: () => {}, now: () => t, tickMs: 0 });
  const wx = { ok: true, nightLo: 2, hours: Array.from({ length: 24 }, (x, i) => ({ t: H.hhmm((22 + i) * 60), temp: 1, code: 3 })) };
  const P = require('../plans')({ H, stateOf: () => s, applyOp: (uid, op, a) => H.apply(s, op, a, ctx()), alarms, changed: () => {}, now: () => t,
    lights: { has: () => false }, devices: { has: () => false, awayState: () => 'home' }, car: { linked: () => false },
    weatherFor: async () => wx, alertsFor: async () => ({ ok: true, list: [] }), isDark: async () => true, announce: () => {}, morning: async () => '' });
  H.apply(s, 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' }, ctx());
  alarms.add('u', 'alarm', { at: { h: 23, m: 30, ampm: 'pm' }, t: 'Bedtime' });
  let row = (await P.nightCheck('u')).rows.find(r => r.k === 'alarm');
  assert.equal(row.ok, false); assert.equal(row.t, 'No alarm for work at 7:00 AM');
  // her own 5 AM alarm counts
  alarms.add('u', 'alarm', { at: { h: 5, m: 0, ampm: 'am' } });
  row = (await P.nightCheck('u')).rows.find(r => r.k === 'alarm');
  assert.equal(row.ok, true); assert.equal(row.t, 'Alarm at 5:00 AM');
  fs.rmSync(DIR, { recursive: true, force: true });
});

test('a shared calendar’s "first Thursday", "last Friday" and "last day" of the month land on those days', () => {
  const cal = (rule, start) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:x', 'DTSTART;TZID=America/Toronto:' + start, 'RRULE:' + rule, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const days = (rule, start, to = '2027-03-31') => ICS.read(cal(rule, start), '2026-10-01', to).map(r => r.date);
  assert.deepEqual(days('FREQ=MONTHLY;BYDAY=1TH', '20261001T190000'), ['2026-10-01', '2026-11-05', '2026-12-03', '2027-01-07', '2027-02-04', '2027-03-04']);
  assert.deepEqual(days('FREQ=MONTHLY;BYDAY=-1FR', '20261030T190000'), ['2026-10-30', '2026-11-27', '2026-12-25', '2027-01-29', '2027-02-26', '2027-03-26']);
  assert.deepEqual(days('FREQ=MONTHLY;BYMONTHDAY=-1', '20261031T090000'), ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(days('FREQ=MONTHLY;INTERVAL=2;BYDAY=2TU,4TU', '20261013T190000', '2027-01-31'), ['2026-10-13', '2026-10-27', '2026-12-08', '2026-12-22']);
  assert.deepEqual(days('FREQ=MONTHLY;BYDAY=1TH;COUNT=3', '20261001T190000'), ['2026-10-01', '2026-11-05', '2026-12-03']);
  assert.deepEqual(days('FREQ=YEARLY;BYMONTH=5;BYDAY=2SU', '20260510T100000', '2028-12-31'), ['2027-05-09', '2028-05-14'], 'Mother’s Day');
  // a plain monthly one still skips a month without its day
  assert.deepEqual(days('FREQ=MONTHLY', '20261031T090000'), ['2026-10-31', '2026-12-31', '2027-01-31', '2027-03-31']);
});
