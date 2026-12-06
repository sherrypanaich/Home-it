// The December 6 evening logic pass: days that are not on the calendar, and things said for later.
// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../home');
const C = require('../commands');

const ctx = (today = '2026-12-06') => { let n = 0; return { today, rid: p => p + (++n) }; };

test('a day that is not on the calendar is not a day', () => {
  for (const d of ['2027-02-30', '2027-02-29', '2027-04-31', '2027-06-31', '2027-11-31', '2027-00-10', '2027-01-00', '2027-13-01', '2027-01-32']) assert.equal(H.okDate(d), false, d);
  for (const d of ['2027-02-28', '2028-02-29', '2027-04-30', '2027-12-31', '2027-01-01']) assert.equal(H.okDate(d), true, d);
  // so nothing can be put on one: it used to be saved and listed as "Tuesday, Feb 30"
  const s = H.blank(), c = ctx();
  assert.throws(() => H.apply(s, 'event.add', { t: 'Dentist', date: '2027-02-30' }, c), /Pick a day/);
  assert.throws(() => H.apply(s, 'shift.add', { date: '2027-04-31', start: '09:00', end: '17:00' }, c), /Pick a day/);
  H.apply(s, 'event.add', { t: 'Dentist', date: '2027-02-28' }, c);
  assert.throws(() => H.apply(s, 'event.edit', { id: s.events[0].id, t: 'Dentist', date: '2027-11-31' }, c), /Pick a day/);
  assert.equal(s.events[0].date, '2027-02-28');
  assert.equal(s.shifts.length, 0);
  // a snooze until such a day is refused too, instead of quietly meaning two days later
  assert.throws(() => H.snoozeUntil('2027-02-30', new Date('2026-12-06T10:00:00')), /Snooze until when/);
  assert.ok(isFinite(H.snoozeUntil('2027-02-28', new Date('2026-12-06T10:00:00'))));
});

test('copying last week leaves a day alone when a repeating shift is already there', () => {
  const s = H.blank(), c = ctx('2026-12-07');
  H.apply(s, 'shift.add', { date: '2026-12-01', start: '09:00', end: '17:00' }, c);                    // a one-off last Tuesday
  H.apply(s, 'shift.add', { date: '2026-12-08', start: '09:00', end: '17:00', repeat: true }, c);      // and every Tuesday from this week
  H.apply(s, 'shift.add', { date: '2026-12-03', start: '12:00', end: '20:00' }, c);                    // a one-off last Thursday
  assert.equal(H.apply(s, 'shift.copyweek', { week: '2026-12-07' }, c), 'Copied 1 shift');
  assert.equal(H.shiftsOn(s, '2026-12-08').length, 1, 'Tuesday is not doubled');
  assert.equal(H.shiftsOn(s, '2026-12-10').length, 1);
});

const vctx = { rooms: ['Bedroom', 'Kitchen'], lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }] };
const kind = t => C.parse(t, vctx).kind;

test('switching something on "at 7" or "in ten minutes" is not done right away', () => {
  for (const t of ['start the car at 7', 'start the car in 10 minutes', 'lock the car at 9', 'turn the tv on at 8', 'turn on the ps5 in 5 minutes',
    'turn on the lights at 6 pm', 'lights on at 7', 'turn on the bedroom lights at 6 30', 'lights on in 10 minutes', 'turn on the lights in an hour', 'lights on at noon',
    'lights blue at 9 pm', 'lights to 40 at 6 pm', "i'm leaving in 10 minutes", "i'm leaving at 5", "i'm going to bed in an hour", 'goodnight in 10 minutes',
    'turn on the tv and the lights at 6 pm', 'lights off and start the car in 5 minutes'])
    assert.equal(kind(t), 'unknown', t);
  // what could be done later before still is, and the same things said for now are done now
  assert.deepEqual(C.parse('lights off in ten minutes', vctx), { heard: 'lights off in 10 minutes', kind: 'sleep', target: 'all', minutes: 10 });
  assert.equal(kind('start the car'), 'car'); assert.equal(kind("i'm leaving"), 'away'); assert.equal(kind('goodnight'), 'goodnight'); assert.equal(kind('turn the tv on'), 'tv');
  assert.equal(kind('wake me at 7'), 'alarm'); assert.equal(kind('remind me to call mom at 5'), 'remind'); assert.equal(kind('set a timer for 10 minutes'), 'timer');
  // a number after "lights at" is still a brightness, and a room is not a time
  assert.deepEqual(C.parse('lights at 50', vctx).want, { dimming: 50 });
  assert.deepEqual(C.parse('lights on at 50 percent', vctx).want, { dimming: 50 });
  assert.deepEqual(C.parse('turn the lights on at 100', vctx).want, { dimming: 100 });
  assert.deepEqual(C.parse('turn on the lights in the kitchen', vctx).want, { on: true });
  // two things in one sentence: the alarm's time does not stop the lights
  const both = C.parse('turn off the lights and wake me at 7', vctx);
  assert.equal(both.kind, 'multi'); assert.deepEqual(both.parts.map(p => p.kind), ['lights', 'alarm']);
});
