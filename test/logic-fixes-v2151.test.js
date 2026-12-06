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
    assert.equal(kind(t), 'later', t);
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

test('something said for another day, or just "later", is not done now', () => {
  for (const t of ['start the car tomorrow morning', 'start the car later', 'turn off the tv later', 'lights off tomorrow', 'put the lights on later', 'turn on the tv on friday',
    'lights on next monday', "i'm leaving tomorrow"]) assert.equal(kind(t), 'later', t);
  // goodbyes are not a day, and Goodnight is still Goodnight
  assert.equal(kind("i'm leaving see you later"), 'away'); assert.equal(kind("i'm leaving see you tomorrow"), 'away'); assert.equal(kind('goodnight see you tomorrow'), 'goodnight');
  assert.equal(kind('lock the car'), 'car'); assert.equal(kind('lights off'), 'lights');
});

test('a question about a weekday is about that day, not today', () => {
  assert.deepEqual(C.parse('do i work on monday', vctx), { heard: 'do i work on monday', kind: 'ask', what: 'day', on: 1, next: false });
  assert.equal(C.parse('am i working on saturday', vctx).on, 6); assert.equal(C.parse('whats on this friday', vctx).on, 5);
  assert.equal(C.parse('what do i have next sunday', vctx).next, true);
  assert.deepEqual(C.parse('whats the weather on friday', vctx), { heard: 'whats the weather on friday', kind: 'ask', what: 'weather', when: 'day', on: 5 });
  // the ones that were right stay as they were
  assert.equal(C.parse('do i work tomorrow', vctx).what, 'tomorrow'); assert.equal(C.parse('whats the weather tomorrow', vctx).when, 'tomorrow');
  assert.equal(C.parse('whats on my shopping list', vctx).what, 'list'); assert.equal(C.parse('add friday dinner to my list', vctx).kind, 'todo');
});

test('an alarm for other days is a morning one, and "on monday" is that Monday, once', () => {
  const A = require('../alarms'), fs = require('fs'), os = require('os'), path = require('path');
  const setAt = (nowIso, said) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-al-')), now = new Date(nowIso).getTime();
    const al = A({ DATA_DIR: dir, changed() {}, now: () => now, tickMs: 0 }), c = C.parse(said, vctx), a = al.add('u', c.kind === 'remind' ? 'remind' : 'alarm', c);
    fs.rmSync(dir, { recursive: true, force: true }); const d = new Date(a.at), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` + (a.days ? ' every ' + a.days.join(',') : ''); };
  const SUN_2PM = '2026-12-06T14:00:00';   // a Sunday afternoon
  // it used to be 6:30 PM on weekdays, because 6:30 PM was the next 6:30 after you spoke
  assert.equal(setAt(SUN_2PM, 'wake me up at 6 30 every weekday'), '2026-12-07 06:30 every 1,2,3,4,5');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 every monday'), '2026-12-07 07:00 every 1');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 on mondays'), '2026-12-07 07:00 every 1');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 pm every day'), '2026-12-06 19:00 every 0,1,2,3,4,5,6', 'pm said is pm');
  assert.equal(setAt(SUN_2PM, 'wake me at 12 every day'), '2026-12-07 12:00 every 0,1,2,3,4,5,6', '12 is noon');
  // one day, said once: that day and no other (it used to repeat every Monday, or drop "next monday" and ring tonight)
  assert.equal(setAt(SUN_2PM, 'set an alarm for 7 on monday'), '2026-12-07 07:00');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 next monday'), '2026-12-07 07:00');
  assert.equal(setAt(SUN_2PM, 'wake me at half past 6 this thursday'), '2026-12-10 06:30');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 on sunday'), '2026-12-13 07:00', 'today’s 7 AM has gone: next Sunday');
  assert.equal(setAt('2026-12-06T05:00:00', 'wake me at 7 on sunday'), '2026-12-06 07:00');
  assert.equal(setAt(SUN_2PM, 'wake me at 7 on saturday and sunday'), '2026-12-12 07:00 every 0,6', 'two days still repeat');
  // a reminder for another day is in the day: 7 to 11 in the morning, 12 to 6 in the afternoon
  assert.equal(setAt(SUN_2PM, 'remind me at 5 tomorrow to call'), '2026-12-07 17:00');
  assert.equal(setAt(SUN_2PM, 'remind me at 9 tomorrow to call'), '2026-12-07 09:00');
  assert.equal(setAt(SUN_2PM, 'remind me to call the bank at 3 on friday'), '2026-12-11 15:00');
  assert.equal(setAt(SUN_2PM, 'remind me every day at 9 pm to take my pills'), '2026-12-06 21:00 every 0,1,2,3,4,5,6');
  // for today nothing changed: whichever comes first
  assert.equal(setAt(SUN_2PM, 'wake me at 7'), '2026-12-06 19:00'); assert.equal(setAt(SUN_2PM, 'wake me at 7 tomorrow'), '2026-12-07 07:00');
  assert.equal(setAt(SUN_2PM, 'remind me to call mom at 5'), '2026-12-06 17:00');
});
