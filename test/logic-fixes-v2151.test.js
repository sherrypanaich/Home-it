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
  // a year that can't be meant (2062 or 0206 for 2026) is refused as well; a few years ahead is fine
  assert.throws(() => H.apply(s, 'event.add', { t: 'Dentist', date: '2062-12-06' }, c), /The year 2062 doesn’t look right/);
  assert.throws(() => H.apply(s, 'event.add', { t: 'Dentist', date: '0206-12-06' }, c), /The year 0206 doesn’t look right/);
  assert.throws(() => H.apply(s, 'shift.add', { date: '2062-12-06', start: '09:00', end: '17:00' }, c), /doesn’t look right/);
  H.apply(s, 'event.add', { t: 'Passport runs out', date: '2030-05-01' }, c); assert.equal(s.events.length, 2); s.events.pop();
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

test('"twenty past seven" and "ten to eight" are the times they sound like', () => {
  const at = said => { const c = C.parse(said, vctx); return c.at ? `${c.at.h}:${String(c.at.m).padStart(2, '0')}${c.at.ampm ? ' ' + c.at.ampm : ''}` : c.kind; };
  // minutes after or before the hour: these used to be 20:00, 5:00, 10:00, 10:00 and 20:00
  assert.equal(at('set an alarm for twenty past seven'), '7:20');
  assert.equal(at('set an alarm for five to nine'), '8:55');
  assert.equal(at('set an alarm for 10 to 8'), '7:50');
  assert.equal(at('wake me up at ten past six'), '6:10');
  assert.equal(at('wake me at twenty to seven'), '6:40');
  assert.equal(at('alarm at ten to eight pm'), '7:50 pm');
  assert.equal(at('alarm at five minutes to nine'), '8:55');
  assert.equal(at('alarm at quarter to one'), '12:45', 'not a quarter to midnight');
  assert.equal(at('set an alarm for seven oh five'), '7:05', 'it used to be 7:00');
  // the ones that already worked still do
  assert.equal(at('alarm at quarter to eight'), '7:45'); assert.equal(at('set an alarm for half past six'), '6:30');
  assert.equal(at('set an alarm for 7 30'), '7:30'); assert.equal(at('set an alarm for 7 pm'), '7:00 pm'); assert.equal(at('alarm for 7'), '7:00');
  assert.equal(at('set an alarm for noon'), '12:00 pm'); assert.equal(at('set an alarm for midnight'), '0:00 am');
  assert.equal(at('remind me at twenty to nine to leave'), '8:40');
  assert.equal(at('remind me at 5 to call mom'), '5:00', '"5 to call" is not minutes before an hour');
});

test('a reminder keeps its own numbers and loses only its time', () => {
  const t = said => C.parse(said, vctx).t;
  // "take 2 pills at 8" used to be saved as "take pills", and "check gate 7 at noon" as "check gate at"
  assert.equal(t('remind me to take 2 pills at 8 pm'), 'take 2 pills');
  assert.equal(t('remind me to buy 2 tickets at 5'), 'buy 2 tickets');
  assert.equal(t('remind me at 5 to buy 2 tickets'), 'buy 2 tickets');
  assert.equal(t('remind me at 6 30 to pick up 12 eggs'), 'pick up 12 eggs');
  assert.equal(t('remind me to watch channel 4 at 9'), 'watch channel 4');
  assert.equal(t('remind me to check gate 7 at noon'), 'check gate 7');
  assert.equal(t('remind me in 10 minutes to flip the 2 steaks'), 'flip the 2 steaks');
  // a time said in words leaves no "at" behind ("at to call mom", "call mom at")
  assert.equal(t('remind me at half past four to call mom'), 'call mom');
  assert.equal(t('remind me to call mom at quarter past 5'), 'call mom');
  assert.equal(t('remind me at noon to eat'), 'eat');
  // as before
  assert.equal(t('remind me to call the dentist at 3'), 'call the dentist');
  assert.equal(t('remind me to call mom tomorrow at 9 am'), 'call mom');
  assert.equal(t('set a reminder for 5 pm to call mom'), 'call mom');
  assert.equal(t('remind me to take out the trash every thursday at 7 pm'), 'take out the trash');
});

test('a timer: a quarter of an hour is 15 minutes, and adding time or pausing says it can’t', () => {
  const p = said => C.parse(said, vctx);
  assert.equal(p('timer for a quarter of an hour').min, 15, 'it used to be 60');
  assert.equal(p('set a timer for three quarters of an hour').min, 45);
  assert.equal(p('set a timer for half an hour').min, 30); assert.equal(p('set a timer for an hour and a half').min, 90);
  // "add 5 minutes to the timer" used to throw the running timer away for a new 5-minute one
  for (const s of ['add 5 minutes to the timer', 'put 2 more minutes on the timer', 'extend the timer by 10 minutes']) assert.deepEqual([p(s).kind, p(s).cant, p(s).min], ['timer', 'add', undefined], s);
  // "pause the timer" used to ask "For how long?"
  assert.deepEqual([p('pause the timer').kind, p('pause the timer').cant], ['timer', 'pause']);
  // setting and cancelling are as before
  assert.equal(p('set a timer for 10 minutes').min, 10); assert.equal(p('add a timer for 5 minutes').min, 5); assert.equal(p('cancel the timer').min, 0);
});

test('lists by voice: taking something off ticks it, and what can’t be done says so', () => {
  const lctx = { ...vctx, lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }, { key: 'lg', name: 'Groceries' }] };
  const p = said => { const { heard, score, ...c } = C.parse(said, lctx); return c; };
  // these used to read the whole list out, because any sentence that ended in "list" was a question about it
  assert.deepEqual(p('remove milk from the shopping list'), { kind: 'chore', t: 'milk', list: 'shop', listName: 'Shopping' });
  assert.deepEqual(p('take eggs off the shopping list'), { kind: 'chore', t: 'eggs', list: 'shop', listName: 'Shopping' });
  assert.deepEqual(p('delete milk from groceries'), { kind: 'chore', t: 'milk', list: 'lg', listName: 'Groceries' });
  for (const s of ['cross off milk', 'cross milk off', 'check off milk', 'i bought milk']) assert.deepEqual(p(s), { kind: 'chore', t: 'milk', lists: true }, s);
  for (const s of ['clear the shopping list', 'empty the shopping list', 'delete the camping list', 'move milk to the groceries list']) assert.equal(p(s).kind, 'cant', s);
  // a list that isn't there (it used to add "tent to the camping list" to Today)
  assert.deepEqual(p('add tent to the camping list'), { kind: 'todo', t: 'tent', nolist: 'camping' });
  // out of something: onto the shopping list
  for (const [s, t] of [['we are out of toilet paper', 'toilet paper'], ['we’re out of milk', 'milk'], ['we need more coffee', 'coffee'], ['running low on dish soap', 'dish soap']]) assert.deepEqual(p(s), { kind: 'todo', t, list: 'shop', listName: 'Shopping' }, s);
  assert.equal(p('we need to talk').kind, 'unknown');
  // "don't forget to ..." with nothing to switch is a to-do; with a device it still does it
  assert.deepEqual(p('don’t forget to call mom'), { kind: 'todo', t: 'call mom', list: 'today', listName: 'Today' });
  assert.equal(p('don’t forget to lock the car').kind, 'car'); assert.equal(p('don’t forget to turn off the lights').kind, 'lights');
  // questions and adding are as before
  for (const s of ['what is on my shopping list', 'read my shopping list', 'shopping list', 'check my shopping list']) assert.deepEqual(p(s), { kind: 'ask', what: 'list', list: 'shop', listName: 'Shopping' }, s);
  assert.deepEqual(p('add milk to the shopping list'), { kind: 'todo', t: 'milk', list: 'shop', listName: 'Shopping' });
  assert.equal(p('remove the alarm').kind, 'alarm'); assert.equal(p('i did the laundry').kind, 'chore'); assert.equal(p('i did the laundry').lists, undefined);
});

test('"all the lights except the bedroom" leaves the bedroom alone', async () => {
  const lc = { rooms: ['Bedroom', 'Kitchen'], lights: [{ mac: 'a8bb50000003', name: 'Desk lamp' }], lists: [] };
  const p = said => { const { heard, score, ...c } = C.parse(said, lc); return c; };
  // it used to do the opposite: the one room named went off and the rest stayed on
  assert.deepEqual(p('turn off all the lights except the bedroom'), { kind: 'lights', target: 'all-but:room:Bedroom', want: { on: false } });
  assert.deepEqual(p('lights off but leave the kitchen on'), { kind: 'lights', target: 'all-but:room:Kitchen', want: { on: false } });
  assert.deepEqual(p('turn off the lights except the desk lamp'), { kind: 'lights', target: 'all-but:mac:a8bb50000003', want: { on: false } });
  assert.equal(p('lights off at 11 except the bedroom').kind, 'later'); assert.equal(p('don’t turn off the lights except the bedroom').kind, 'no');
  assert.deepEqual(p('turn everything off except the bedroom lights'), { kind: 'cant', what: 'except' }); assert.equal(p('turn everything off').kind, 'alloff');
  // two rooms, each its own way (it used to switch the bedroom off)
  assert.deepEqual(p('turn the lights off in the kitchen and on in the bedroom').parts, [{ kind: 'lights', target: 'room:Kitchen', want: { on: false } }, { kind: 'lights', target: 'room:Bedroom', want: { on: true } }]);
  // "less light" dims (it used to switch them on), and 0 percent is off (it used to be 10%)
  assert.deepEqual(p('less light').want, { step: -25 }); assert.deepEqual(p('lights 0 percent').want, { on: false }); assert.deepEqual(p('lights 5 percent').want, { dimming: 10 });
  assert.deepEqual(p('turn off the bedroom lights'), { kind: 'lights', target: 'room:Bedroom', want: { on: false } });
  // and the lights themselves: every bulb but the bedroom's gets the command
  const fs = require('fs'), os = require('os'), path = require('path'), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-lt-')), sent = [];
  const wiz = { set: async (b, w) => { sent.push(b.name + (w.on === false ? ' off' : ' on')); }, find: async () => [], get: async () => ({ state: true, dimming: 50 }) };
  fs.writeFileSync(path.join(DIR, 'lights.json'), JSON.stringify({ u: { bulbs: [{ mac: 'a8bb50000001', ip: '10.0.0.5', name: 'Bed lamp', room: 'Bedroom' }, { mac: 'a8bb50000002', ip: '10.0.0.6', name: 'Counter', room: 'Kitchen' }, { mac: 'a8bb50000003', ip: '10.0.0.7', name: 'Desk lamp', room: '' }], schedules: [], sleep: null } }));
  const L = require('../lights')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, wiz });
  try {
    const said = await L.apply('u', 'all-but:room:Bedroom', L.want({ on: false }));
    assert.deepEqual(sent.sort(), ['Counter off', 'Desk lamp off']); assert.match(String(said), /except Bedroom/);
    sent.length = 0; await L.apply('u', 'all-but:mac:a8bb50000003', L.want({ on: false })); assert.deepEqual(sent.sort(), ['Bed lamp off', 'Counter off']);
  } finally { L.stop && L.stop(); fs.rmSync(DIR, { recursive: true, force: true }); }
});

test('"is the TV on" is a question, and "when this episode ends" is not now', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  // it used to switch the TV on
  for (const s of ['is the tv on', 'is the TV off', 'did I leave the TV on', 'is the tv still on']) assert.deepEqual(p(s), { kind: 'ask', what: 'tv' }, s);
  assert.deepEqual(p('is the ps5 on'), { kind: 'ask', what: 'ps5' });
  assert.deepEqual(p('turn on the tv'), { kind: 'tv', act: 'on' }); assert.deepEqual(p('tv off'), { kind: 'tv', act: 'off' });
  // these used to be done right away
  for (const s of ['turn the tv off when this episode ends', 'turn off the tv after this', 'turn off the lights when I leave', 'start the car when I’m ready', 'play music in 10 minutes']) assert.equal(p(s).kind, 'later', s);
  assert.equal(p('play some jazz').kind, 'music'); assert.equal(p('turn off the lights').kind, 'lights');
});

test('shifts by voice say they can’t, and the week’s hours are a question of their own', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  // these used to add a to-do called "a shift tomorrow 9 to 5", or read the day out
  for (const s of ['add a shift tomorrow 9 to 5', 'I work Friday from 2 to 10', 'cancel my shift tomorrow', 'move my shift to friday']) assert.deepEqual(p(s), { kind: 'cant', what: 'shift' }, s);
  assert.deepEqual(p('how many hours do I work this week'), { kind: 'ask', what: 'hours', week: 'this' });
  assert.deepEqual(p('how many hours next week'), { kind: 'ask', what: 'hours', week: 'next' });
  // "what's on today" is the day, not the To-do list read out; the list is still asked for by name
  assert.deepEqual(p('what’s on today'), { kind: 'ask', what: 'today' });
  assert.deepEqual(p('what’s on my to do list'), { kind: 'ask', what: 'list', list: 'today', listName: 'To-do' });
  assert.equal(p('when is my next shift').what, 'nextshift'); assert.equal(p('what should I wear').what, 'weather');
});

test('numbers over 99 said in words are read whole', () => {
  // "a hundred and twenty" used to come out as "100 and 20": $100.20 spent, or a 20-minute timer
  for (const [said, want] of [['two hundred', '200'], ['a hundred and twenty', '120'], ['one hundred fifty', '150'], ['twelve hundred', '1200'], ['two thousand', '2000'],
    ['two thousand five hundred and ten', '2510'], ['nine hundred ninety nine', '999'], ['one hundred', '100'], ['a hundred', '100'], ['one hundred and one', '101']]) assert.equal(C.norm(said), want, said);
  // what is left alone: a time, dollars and cents, and an "and" that starts something else
  assert.equal(C.norm('seven thirty'), '7 30'); assert.equal(C.norm('twelve fifty'), '12 50'); assert.equal(C.norm('twenty five'), '25');
  assert.equal(C.norm('lights to one hundred and turn on the tv'), 'lights to 100 and turn on the tv');
  const p = said => C.parse(said, vctx);
  assert.equal(p('I spent a hundred and twenty on shoes').amount, 120); assert.equal(p('I spent two hundred on shoes').amount, 200);
  assert.equal(p('I spent one hundred fifty on groceries').amount, 150); assert.equal(p('I spent twelve fifty on lunch').amount, 12.5);
  assert.equal(p('set a timer for a hundred and twenty minutes').min, 120);
  assert.deepEqual(p('set the lights to one hundred').want, { dimming: 100 });
});

test('yes, no and never mind are heard in the ways people say them', () => {
  const k = said => C.parse(said, vctx).kind;
  // these all used to be "I didn't get that", which also dropped a question that was waiting for an answer
  for (const s of ['yeah do it', 'yes go ahead', 'ok do it', 'sure go ahead', 'please do', 'go for it']) assert.equal(k(s), 'yes', s);
  for (const s of ['nah', 'wait no', 'no wait', 'no stop', 'no no', 'don’t do that']) assert.equal(k(s), 'no', s);
  for (const s of ['cancel that', 'cancel it', 'stop it', 'stop that', 'scratch that', 'forget that', 'not now', 'maybe later', 'no thank you']) assert.equal(k(s), 'cancel', s);
  // "stop turning off the lights" used to turn them off
  for (const s of ['stop turning off the lights', 'stop dimming the lights', 'quit turning on the tv']) assert.equal(k(s), 'no', s);
  assert.equal(k('stop the music'), 'music'); assert.equal(k('stop playing'), 'music'); assert.equal(k('stop the car'), 'car'); assert.equal(k('stop the timer'), 'timer');
  // "dimming" and "dimmed" used to switch the lights on at full
  for (const s of ['would you mind dimming the lights', 'start dimming the lights', 'lights dimmed']) assert.deepEqual(C.parse(s, vctx).want, { step: -25 }, s);
});

test('the car: what Home it can’t reach says so, and gas is asked without the word car', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  // "flash the lights on the car" used to ask "Start the car?", because of the "on"
  for (const s of ['flash the lights on the car', 'honk the horn on the car', 'open the trunk of the car', 'roll down the car windows']) assert.deepEqual(p(s), { kind: 'cant', what: 'car' }, s);
  for (const s of ['preheat the car', 'defrost the car', 'warm up the car', 'turn on the car']) assert.deepEqual(p(s), { kind: 'car', act: 'start' }, s);
  for (const s of ['how much gas do I have', 'what’s my range', 'how far can I drive', 'what’s the odometer', 'is the car trunk open']) assert.deepEqual(p(s), { kind: 'page', page: 'car' }, s);
  assert.equal(p('how much did I spend on gas').what, 'budget');   // a money question (now Budget it's spending on gas), not the Car page assert.equal(p('don’t flash the car lights').kind, 'no');
  assert.deepEqual(p('lock the car'), { kind: 'car', act: 'lock' });
});

test('alarms: two in one sentence, the alarm you have moved, and a reminder with a day but no time', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  const al = (h, m, ampm = '', more = {}) => ({ kind: 'alarm', act: 'set', at: { h, m, ampm }, inMin: null, music: false, tomorrow: false, ...more });
  // only the second one used to be set
  assert.deepEqual(p('set an alarm for 7 and 7 30'), { kind: 'multi', parts: [al(7, 0), al(7, 30)] });
  assert.deepEqual(p('set two alarms 6 and 6 30 am'), { kind: 'multi', parts: [al(6, 0, 'am'), al(6, 30, 'am')] });
  assert.deepEqual(p('wake me up at 6 45 and another one at 7'), { kind: 'multi', parts: [al(6, 45), al(7, 0)] });
  assert.equal(p('set alarms for 5 and 5 15 and 5 30').parts.length, 3);
  assert.equal(p('wake me at 9 and 10 tomorrow').parts[1].tomorrow, true);
  // "set an alarm for 12 and 1" used to set the alarm and put the lights at 10 percent
  assert.deepEqual(p('set an alarm for 12 and 1').parts.map(x => x.kind), ['alarm', 'alarm']);
  assert.deepEqual(p('set an alarm for 7 and 7'), al(7, 0));
  assert.equal(p('wake me up in 2 hours and 30 minutes').inMin, 150);
  assert.deepEqual(p('set an alarm for 7 and turn on the lights').parts.map(x => x.kind), ['alarm', 'lights']);
  assert.equal(p('change my alarm to 8').change, true); assert.equal(p('move my alarm to 7 30').change, true); assert.equal(p('set an alarm for 8').change, undefined);
  // a day with no time: asks for the time, keeps the day, and the day stays out of the words
  assert.deepEqual(p('remind me tomorrow morning to take out the trash'), { kind: 'remind', need: 'time', t: 'take out the trash', day: 'tomorrow morning' });
  assert.deepEqual(p('remind me tonight to lock the door'), { kind: 'remind', need: 'time', t: 'lock the door', day: 'tonight' });
  assert.deepEqual(p('remind me to call mom tomorrow'), { kind: 'remind', need: 'time', t: 'call mom', day: 'tomorrow' });   // was a to-do for today called "call mom tomorrow"
  assert.deepEqual(p('remind me to call mom'), { kind: 'todo', t: 'call mom', list: 'today', listName: 'Today' });
  assert.deepEqual(p('remind me about the dentist'), { kind: 'remind', need: 'time', t: 'the dentist' });
});

test('events, the sun, the volume and music for later', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  // events are added on the screen: these used to become a to-do with the whole sentence as its name, or read today out
  for (const s of ['add a meeting tomorrow at 10', 'schedule a dentist appointment for Friday at 3', 'I have a dentist appointment tomorrow at 3', 'add dentist to my calendar',
    'create an event', 'cancel my dentist appointment', 'move my appointment to Friday']) assert.deepEqual(p(s), { kind: 'cant', what: 'event' }, s);
  // a to-do that only mentions one stays a to-do
  assert.equal(p('add buy event tickets to my list').t, 'buy event tickets'); assert.equal(p('add call about the meeting').t, 'call about the meeting');
  assert.equal(p('add finish meeting notes').kind, 'todo'); assert.equal(p('do I have a meeting tomorrow').what, 'tomorrow');
  assert.equal(p('remind me about my appointment at 3').kind, 'remind');
  // "what time does the sun rise" used to say the time now
  assert.deepEqual(p('what time does the sun rise'), { kind: 'ask', what: 'sun', which: 'rise' });
  for (const s of ['when is sunset', 'when does the sun set', 'when does it get dark']) assert.deepEqual(p(s), { kind: 'ask', what: 'sun', which: 'set' }, s);
  assert.deepEqual(p('what time is it'), { kind: 'ask', what: 'time' });
  assert.equal(p('is it windy outside').what, 'weather'); assert.equal(p('what’s the humidity').what, 'weather');
  // "lights on at sunset" used to set the Sunset scene right away; the scene itself is still asked for by name
  for (const s of ['turn on the lights at sunset', 'lights off at sunrise', 'turn off the tv after dark']) assert.equal(p(s).kind, 'later', s);
  assert.deepEqual(p('set the lights to sunset').want, { scene: 3 });
  // "volume 20" used to open the Devices page and say nothing
  assert.deepEqual(p('volume 20'), { kind: 'tv', act: 'volset', arg: 20 }); assert.deepEqual(p('set the volume to 50'), { kind: 'tv', act: 'volset', arg: 50 });
  assert.deepEqual(p('set the music volume to 50'), { kind: 'music', act: 'volume', to: 50 }); assert.equal(p('volume up').act, 'volup');
  // music and sleep sounds for later were "I didn't get that", or a question about the weather
  for (const s of ['stop the music in 30 minutes', 'pause the music in 30 minutes', 'turn off the music in an hour', 'stop the rain sounds in 20 minutes']) assert.equal(p(s).kind, 'later', s);
  assert.equal(p('stop the music').kind, 'music'); assert.deepEqual(p('stop the rain'), { kind: 'sound', act: 'stop' }); assert.equal(p('play rain sounds for 30 minutes').minutes, 30);
  assert.equal(p('call mom in 30 minutes').kind, 'unknown');
});

test('two or three things in one sentence are each done', () => {
  const p = said => { const { heard, score, ...c } = C.parse(said, vctx); return c; };
  const kinds = said => (p(said).parts || [p(said)]).map(x => x.kind + (x.act ? ':' + x.act : '')).join(' + ');
  // only the car used to be locked; the second one cancelled an alarm and did nothing else
  assert.deepEqual(p('turn off the lights and lock the car'), { kind: 'multi', parts: [{ kind: 'lights', target: 'all', want: { on: false } }, { kind: 'car', act: 'lock' }] });
  assert.equal(kinds('turn off the lights and lock the car and set an alarm for 7'), 'lights + car:lock + alarm:set');
  assert.equal(kinds('lock the car and turn off the tv'), 'car:lock + tv:off');
  assert.equal(kinds('turn on the lights and start the car'), 'lights + car:start');
  assert.equal(kinds('dim the lights and play jazz'), 'lights + music:play'); assert.equal(kinds('pause the music and lock the car'), 'music:pause + car:lock');
  assert.equal(kinds('goodnight and set an alarm for 7'), 'goodnight + alarm:set');
  // a part with no doing word takes the first part's
  assert.deepEqual(p('turn off the alarm and the lights').parts[1], { kind: 'lights', target: 'all', want: { on: false } });
  assert.equal(kinds('cancel the timer and the alarm'), 'timer + alarm:off');
  // free text stays whole
  for (const s of ['play rock and roll', 'play Florence and the Machine', 'play Tom Petty and the Heartbreakers', 'play Earth Wind and Fire']) assert.equal(kinds(s), 'music:play', s);
  assert.equal(p('play Florence and the Machine').q, 'florence and the machine');
  assert.equal(p('remind me at 5 to call mom and dad').t, 'call mom and dad'); assert.equal(p('add salt and pepper to the shopping list').t, 'salt and pepper');
  assert.equal(p('wake me up in 2 hours and 30 minutes').inMin, 150);
  // a "don't" anywhere, or a part for later, still stops all of it
  assert.equal(p('turn off the lights and don’t lock the car').kind, 'no'); assert.equal(p('turn off the lights and start the car at 7').kind, 'later');
});

test('a timer keeps its seconds, and car things said without the word car get an honest no', () => {
  const C = require('../commands.js'), p = t => C.parse(t, {});
  assert.deepEqual([p('set a timer for 90 seconds').sec, p('set a timer for 30 seconds').sec, p('timer 1 minute 30 seconds').sec, p('set a 45 second timer').sec], [90, 30, 90, 45]);
  assert.equal(p('set a timer for 2 and a half minutes').sec, 150); assert.equal(p('set a timer for 10 minutes and 30 seconds').sec, 630);
  for (const s of ['set a timer for 2 minutes', 'set a timer for 120 seconds', 'timer 10', 'set a timer for an hour and a half']) assert.equal(p(s).sec, undefined, s);
  assert.equal(p('set a timer for 90 seconds').min, 2);   // the whole minutes stay as they were
  // a long timer keeps its length ("4 hours" used to become 3 hours without a word); past a day it says it can't
  assert.deepEqual([p('set a timer for 4 hours').min, p('set a timer for 200 minutes').min, p('timer 10 hours').min], [240, 200, 600]);
  assert.equal(p('set a timer for 30 hours').cant, 'long');
  for (const s of ['honk the horn', 'open the trunk', 'pop the trunk', 'roll down the windows', 'open the sunroof']) assert.deepEqual([p(s).kind, p(s).what], ['cant', 'car'], s);
  for (const s of ['open the windows', 'close the blinds']) assert.equal(p(s).kind, 'unknown', s);
});

test('"go home" opens the home screen, and pages the screen has can be opened by name', () => {
  const C = require('../commands.js'), p = t => C.parse(t, {});
  // "show home" used to ask for a page called home, which no screen has: nothing happened
  for (const s of ['go home', 'show home', 'home screen', 'go to the home screen', 'go back home']) assert.deepEqual([p(s).kind, p(s).page], ['page', 'today'], s);
  assert.equal(p('open settings').page, 'settings'); assert.equal(p('show my pay').page, 'pay'); assert.equal(p('show the calendar').page, 'week');
  assert.equal(p('im home').kind, 'away'); assert.equal(p('how many hours do i work this week').kind, 'ask');
  // "what day is tomorrow" is a question about the date (it read out tomorrow's shifts)
  for (const q of ['what day is tomorrow', 'whats the date tomorrow', 'what is tomorrows date']) assert.equal(p(q).what, 'date', q);
  assert.equal(p('whats tomorrow').what, 'tomorrow'); assert.equal(p('do i work tomorrow').what, 'tomorrow');
  // "show the timer" asks how long is left (it asked "For how long?")
  assert.deepEqual([p('show the timer').kind, p('show the timer').what], ['ask', 'timer']);
});

test('questions about the shift: when it ends, how long it is, the weekend, the next day off, holidays', () => {
  const C = require('../commands.js'), p = t => { const { heard, score, ...c } = C.parse(t, {}); return c; };
  for (const s of ['what time do I finish', 'when do I get off work', 'when does my shift end', 'what time am I done']) assert.deepEqual(p(s), { kind: 'ask', what: 'finish', day: 'today' }, s);
  assert.equal(p('when do I finish tomorrow').day, 'tomorrow');
  for (const s of ['when do I finish the laundry', 'when do I get off the bus']) assert.notEqual(p(s).what, 'finish', s);
  assert.deepEqual(p('how long is my shift'), { kind: 'ask', what: 'hours', day: 'today' }); assert.deepEqual(p('how many hours am I working tomorrow'), { kind: 'ask', what: 'hours', day: 'tomorrow' });
  assert.deepEqual(p('how many hours do I work this week'), { kind: 'ask', what: 'hours', week: 'this' });
  for (const s of ['do I work this weekend', 'am I off this weekend', 'am I working on the weekend']) assert.equal(p(s).what, 'weekend', s);   // it answered about today
  assert.equal(p('when is my next day off').what, 'dayoff');
  assert.deepEqual(p('is tomorrow a holiday'), { kind: 'ask', what: 'holiday', day: 'tomorrow' }); assert.deepEqual(p('when is the next holiday'), { kind: 'ask', what: 'holiday' });
  assert.deepEqual(p('what do I have this week'), { kind: 'page', page: 'week' }); assert.equal(p('whats on today').what, 'today');
});

test('money questions are read for what they ask', () => {
  const C = require('../commands.js'), p = t => { const { heard, score, ...c } = C.parse(t, {}); return c; };
  assert.deepEqual(p('who owes me money'), { kind: 'ask', what: 'owes', dir: 'me' }); assert.deepEqual(p('how much does Alex owe me'), { kind: 'ask', what: 'owes', dir: 'me', who: 'alex' });
  assert.deepEqual(p('how much do I owe'), { kind: 'ask', what: 'owes', dir: 'i' }); assert.deepEqual(p('do I owe Alex money'), { kind: 'ask', what: 'owes', dir: 'i', who: 'alex' });
  assert.deepEqual(p('am I over budget'), { kind: 'ask', what: 'budget' }); assert.deepEqual(p('how much is left in my grocery budget'), { kind: 'ask', what: 'budget', cat: 'grocery' });
  assert.deepEqual(p('how much did I spend on groceries'), { kind: 'ask', what: 'budget', spent: true, cat: 'groceries' }); assert.deepEqual(p('how much did I spend this month'), { kind: 'ask', what: 'budget', spent: true });
  for (const s of ['did I get paid', 'has my pay come in', 'did my paycheque come in']) assert.deepEqual(p(s), { kind: 'ask', what: 'pay', did: true }, s);
  // what stays as it was
  for (const s of ['how much money do I have', 'whats my balance', 'how much can I spend']) assert.deepEqual(p(s), { kind: 'ask', what: 'money' }, s);
  assert.equal(p('did the dishes').kind, 'chore'); assert.equal(p('how much is left on the timer').what, 'timer'); assert.equal(p('when do I get paid').what, 'pay'); assert.equal(p('when do I get paid').did, undefined);
});

test('things said about lists: we need milk, is it on the list, what do we need, a new list', () => {
  const cx = { lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }, { key: 'l1', name: 'Costco' }], rooms: ['Kitchen'], lights: [] };
  const p = t => { const { heard, score, ...c } = C.parse(t, cx); return c; }, k = t => { const c = p(t); return c.kind + (c.what ? ' ' + c.what : '') + (c.list ? ' ' + c.list : ''); };
  // a thing you need goes on the shopping list; something to do, or nothing you can buy, does not
  for (const t of ['we need milk', 'i need eggs', 'we need toilet paper']) assert.equal(k(t), 'todo shop', t);
  assert.equal(p('we need toilet paper').t, 'toilet paper');
  for (const t of ['we need to talk', 'i need a break', 'i need help', 'i need you', 'i need 5 minutes']) assert.equal(k(t), 'unknown', t);
  assert.equal(k('i need to call mom'), 'todo today');
  // the shopping list, asked for the way people ask
  for (const t of ['what do i need to buy', 'what do we need from the store', 'what do we need', 'whats on the shopping list']) assert.equal(k(t), 'ask list shop', t);
  // yes or no
  assert.deepEqual(p('is milk on the list'), { kind: 'ask', what: 'onlist', t: 'milk' });
  assert.equal(k('do we have milk on the shopping list'), 'ask onlist shop');
  assert.equal(k('is rent on my to do list'), 'ask onlist today');
  assert.equal(k('did i put towels on the costco list'), 'ask onlist l1');
  assert.equal(k('is there anything on my list'), 'ask list today');
  assert.equal(k('is the tv on'), 'ask tv');                       // still about the TV
  assert.equal(k('is anyone on the list'), 'unknown');
  // a new list (it used to add "a list called costco" to the to-do list)
  assert.deepEqual(p('add a list called camping'), { kind: 'newlist', name: 'camping' });
  assert.deepEqual(p('make a new list called road trip'), { kind: 'newlist', name: 'road trip' });
  assert.deepEqual(p('create a camping list'), { kind: 'newlist', name: 'camping' });
  assert.notEqual(k('make a shopping list'), 'newlist');
  // "remember to" is a to-do, like "don't forget to"
  assert.deepEqual(p('remember to call the dentist'), { kind: 'todo', t: 'call the dentist', list: 'today', listName: 'Today' });
});

test('a question is answered, never acted on', () => {
  const cx = { rooms: ['Bedroom', 'Kitchen'], lights: [{ mac: 'x1', name: 'Desk lamp' }], lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }] };
  const p = t => { const { heard, score, ...c } = C.parse(t, cx); return c; };
  // the lights: these used to switch them ("is the kitchen light off" turned it off, "why are the lights on" turned them all on)
  assert.deepEqual(p('is the kitchen light off'), { kind: 'ask', what: 'lights', target: 'room:Kitchen' });
  assert.deepEqual(p('are the lights off in the bedroom'), { kind: 'ask', what: 'lights', target: 'room:Bedroom' });
  for (const t of ['did i turn off the lights', 'why are the lights on', 'who turned on the lights', 'did someone turn the lights off', 'were the lights on all night']) assert.deepEqual(p(t), { kind: 'ask', what: 'lights', target: 'all' }, t);
  assert.deepEqual(p('is the desk lamp on'), { kind: 'ask', what: 'lights', target: 'mac:x1' });
  // saying it still does it
  assert.deepEqual(p('turn off the kitchen light'), { kind: 'lights', target: 'room:Kitchen', want: { on: false } });
  assert.deepEqual(p('can you turn on the lights'), { kind: 'lights', target: 'all', want: { on: true } });
  // the TV, the timer, the music
  for (const t of ['is spotify on the tv', 'why is the tv on', 'did you turn off the tv', 'who turned the tv off']) assert.deepEqual(p(t), { kind: 'ask', what: 'tv' }, t);
  assert.equal(p('turn on the tv').kind, 'tv');
  for (const t of ['is the timer on', 'is there a timer', 'do i have a timer set']) assert.deepEqual(p(t), { kind: 'ask', what: 'timer' }, t);
  assert.deepEqual(p('set a timer for 5 minutes'), { kind: 'timer', min: 5 });
  for (const t of ['is the music playing', 'is anything playing']) assert.deepEqual(p(t), { kind: 'music', act: 'what' }, t);
  // asking what goodnight does is not saying goodnight (it ran the whole goodnight)
  for (const t of ['what happens if i say goodnight', 'what does goodnight do']) assert.notEqual(p(t).kind, 'goodnight', t);
  for (const t of ['goodnight', 'good night', 'im going to bed']) assert.equal(p(t).kind, 'goodnight', t);
  // alarms: "when does my alarm go off" turned the alarm off
  for (const t of ['when does my alarm go off', 'why did my alarm go off', 'did the alarm go off', 'who set the alarm', 'should i set an alarm']) assert.deepEqual(p(t), { kind: 'ask', what: 'alarms' }, t);
  assert.equal(p('turn off my alarm').kind, 'alarm'); assert.equal(p('wake me up at 7').kind, 'alarm');
  // away mode and company mode: asking about one switched it on
  for (const t of ['is away mode on', 'did i turn on away mode', 'what is away mode']) assert.deepEqual(p(t), { kind: 'ask', what: 'away' }, t);
  for (const t of ['is company mode on', 'what is company mode']) assert.deepEqual(p(t), { kind: 'ask', what: 'company' }, t);
  assert.deepEqual(p('away mode'), { kind: 'away', on: true }); assert.deepEqual(p('company mode'), { kind: 'company', on: true });
  // a scene, everything off, the volume
  for (const t of ['what does movie mode do', 'is movie mode on']) assert.deepEqual(p(t), { kind: 'ask', what: 'lights', target: 'all' }, t);
  assert.equal(p('movie mode').kind, 'lights');
  assert.deepEqual(p('did i turn everything off'), { kind: 'nightcheck' }); assert.equal(p('turn everything off').kind, 'alloff');
  assert.deepEqual(p('is the volume up'), { kind: 'ask', what: 'tv' });
  // a polite ask is still a request
  for (const t of ['why dont you turn on the lights', 'why not turn on the lights', 'what about the lights']) assert.equal(p(t).kind, 'lights', t);
});

test('the weather and the calendar, asked the way people ask', () => {
  const cx = { rooms: ['Kitchen'], lights: [], lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }] };
  const p = t => { const { heard, score, ...c } = C.parse(t, cx); return c; };
  // the weather ("what's the high today" read out the whole day; the others were not understood)
  for (const t of ['whats the high today', 'whats the low tonight', 'is it nice out', 'how many degrees is it']) assert.deepEqual(p(t), { kind: 'ask', what: 'weather', when: '' }, t);
  assert.deepEqual(p('weekly forecast'), { kind: 'ask', what: 'weather', when: 'week' });
  assert.deepEqual(p('whats the forecast for tomorrow'), { kind: 'ask', what: 'weather', when: 'tomorrow' });
  // an event by its name ("what time is the dentist" used to say the time now)
  for (const t of ['when is my dentist appointment', 'what time is the dentist', 'when do i have the dentist']) assert.deepEqual(p(t), { kind: 'ask', what: 'event', q: 'dentist' }, t);
  assert.deepEqual(p('when is moms birthday'), { kind: 'ask', what: 'event', q: 'moms birthday' });
  // the next thing on the calendar
  for (const t of ['when is my next appointment', 'whats my next event', 'whats on my calendar']) assert.deepEqual(p(t), { kind: 'ask', what: 'event' }, t);
  assert.deepEqual(p('whats on my calendar today'), { kind: 'ask', what: 'today' });     // it read out the to-do list
  assert.deepEqual(p('whats on my calendar tomorrow'), { kind: 'ask', what: 'tomorrow' });
  assert.deepEqual(p('any events this week'), { kind: 'page', page: 'week' });
  // what these always were
  assert.deepEqual(p('what time is it'), { kind: 'ask', what: 'time' }); assert.deepEqual(p('what time is it now'), { kind: 'ask', what: 'time' });
  assert.equal(p('when is my alarm').what, 'alarms'); assert.equal(p('when is payday').what, 'pay'); assert.equal(p('when is sunset').what, 'sun');
  assert.equal(p('when is rent due').what, 'bills'); assert.equal(p('when is my next shift').what, 'nextshift'); assert.equal(p('what day is it').what, 'date');
  // "what needs me"
  for (const t of ['what needs me', 'anything urgent']) assert.deepEqual(p(t), { kind: 'ask', what: 'inbox' }, t);
});

test('music, said the way people say it', () => {
  const p = t => { const { heard, score, ...c } = C.parse(t, { rooms: ['Kitchen', 'Bedroom'], lights: [], lists: [{ key: 'today', name: 'To-do' }] }); return c; };
  // "play something else" used to search Spotify for a song called "something else"
  for (const t of ['play something else', 'play a different song', 'change the song']) assert.deepEqual(p(t), { kind: 'music', act: 'next' }, t);
  for (const t of ['play it again', 'play this song again']) assert.deepEqual(p(t), { kind: 'music', act: 'restart' }, t);
  assert.deepEqual(p('what album is this'), { kind: 'music', act: 'what' });
  // "add this to my playlist" became a to-do called "this to my playlist"
  for (const t of ['add this to my playlist', 'add this song to my liked songs', 'save this song']) assert.deepEqual(p(t), { kind: 'music', act: 'like' }, t);
  assert.equal(p('add milk to my list').kind, 'todo');
  // the room is not part of what to play, and Spotify on the laptop is music, not the TV's app
  assert.deepEqual(p('play music in the kitchen'), { kind: 'music', act: 'resume', where: '' });
  assert.deepEqual(p('play jazz in the bedroom'), { kind: 'music', act: 'play', where: '', type: '', q: 'jazz' });
  assert.deepEqual(p('play spotify on the laptop'), { kind: 'music', act: 'resume', where: 'computer' });
  assert.deepEqual(p('play in my room by the beach boys'), { kind: 'music', act: 'play', where: '', type: 'track', q: 'in my room', by: 'the beach boys' });
  assert.deepEqual(p('play a little bit of jazz'), { kind: 'music', act: 'play', where: '', type: '', q: 'jazz' });
  // "a bit" on the end was not understood
  for (const t of ['turn it down a bit', 'turn it down a little']) assert.deepEqual(p(t), { kind: 'tv', act: 'voldown', arg: 3 }, t);
  assert.deepEqual(p('turn it up a little'), { kind: 'tv', act: 'volup', arg: 3 });
  assert.deepEqual(p('turn the music down a bit'), { kind: 'music', act: 'volume', step: -10 });
});

test('reminders: a time with nothing to say, a when that can’t be kept, the list, and again', () => {
  const p = t => { const { heard, score, ...c } = C.parse(t, { rooms: [], lights: [], lists: [{ key: 'today', name: 'To-do' }] }); return c; };
  // a time and nothing to remind about asks what (these were not understood)
  for (const t of ['remind me in half an hour', 'remind me at 3', 'set a reminder for 3 pm', 'remind me at half past 6']) assert.deepEqual(p(t), { kind: 'remind', need: 'what' }, t);
  // a when that can't be kept says so (it asked "What time?" and called the reminder "in 2 days to water the plants")
  for (const t of ['remind me in 2 days to water the plants', 'remind me next week to renew my licence', 'remind me on the 15th to pay rent', 'remind me every hour to drink water',
    'remind me this weekend to clean', 'remind me before work to pack lunch', 'remind me when i get home to do laundry', 'remind me later']) assert.deepEqual(p(t), { kind: 'cant', what: 'remindwhen' }, t);
  // what still works
  assert.deepEqual(p('remind me tomorrow morning to take out the trash'), { kind: 'remind', need: 'time', t: 'take out the trash', day: 'tomorrow morning' });
  assert.deepEqual(p('remind me in 20 minutes to check the oven'), { kind: 'remind', t: 'check the oven', at: null, inMin: 20, tomorrow: false });
  assert.deepEqual(p('remind me to water the plants in 2 hours'), { kind: 'remind', t: 'water the plants', at: null, inMin: 120, tomorrow: false });
  assert.equal(p('remind me to call mom').kind, 'todo');
  // seconds stay seconds
  assert.equal(p('remind me in 90 seconds to flip the eggs').inMin, 1.5);
  // the list of reminders ("what time is my reminder" said the time now)
  for (const t of ['what are my reminders', 'when is my reminder', 'what time is my reminder']) assert.deepEqual(p(t), { kind: 'ask', what: 'reminders' }, t);
  // again, later: the one that just rang ("remind me again in 10 minutes" made a reminder called "again")
  for (const t of ['remind me again in 10 minutes', 'snooze the reminder', 'remind me again later']) assert.deepEqual(p(t), { kind: 'snooze' }, t);
});

test('two rooms named for one thing: each gets the same', () => {
  const cx = { rooms: ['Bedroom', 'Kitchen', 'Living room'], lights: [{ mac: 'x1', name: 'Desk lamp' }], lists: [] };
  const p = t => { const { heard, score, ...c } = C.parse(t, cx); return c; };
  const both = want => ({ kind: 'multi', parts: [{ kind: 'lights', target: 'room:Bedroom', want }, { kind: 'lights', target: 'room:Kitchen', want }] });
  // only the last room named used to be done
  for (const t of ['kitchen and bedroom lights off', 'kitchen and bedroom off', 'lights off in the kitchen and bedroom']) assert.deepEqual(p(t), both({ on: false }), t);
  assert.deepEqual(p('kitchen and bedroom lights to 30 percent'), both({ dimming: 30 }));
  assert.deepEqual(p('dim the kitchen and bedroom to 30'), both({ dimming: 30 }));          // it dimmed one a step and set the other to 30
  assert.deepEqual(p('make the kitchen and bedroom blue'), both({ color: 'blue' }));
  assert.equal(p('kitchen bedroom and living room lights off').parts.length, 3);
  // two things to do are still read one by one, and one room is one room
  assert.deepEqual(p('kitchen lights off and turn on the bedroom'), { kind: 'multi', parts: [{ kind: 'lights', target: 'room:Kitchen', want: { on: false } }, { kind: 'lights', target: 'room:Bedroom', want: { on: true } }] });
  assert.deepEqual(p('kitchen lights off'), { kind: 'lights', target: 'room:Kitchen', want: { on: false } });
  assert.deepEqual(p('all lights off except kitchen'), { kind: 'lights', target: 'all-but:room:Kitchen', want: { on: false } });
  // "to minimum" is the lowest brightness (it just switched them on)
  assert.deepEqual(p('lights to minimum'), { kind: 'lights', target: 'all', want: { dimming: 10 } });
});

test('alarms: before my shift, skip tomorrow, a nap', () => {
  const p = t => { const { heard, score, ...c } = C.parse(t, {}); return c; };
  // it used to set an alarm for an hour from now
  assert.deepEqual(p('wake me up an hour before my shift'), { kind: 'alarm', act: 'set', before: 60, music: false });
  assert.deepEqual(p('wake me up 90 minutes before work'), { kind: 'alarm', act: 'set', before: 90, music: false });
  // "skip tomorrow's alarm" read the alarms out, and "don't wake me tomorrow" was taken for a plain no
  for (const t of ['skip tomorrows alarm', 'dont wake me tomorrow']) assert.deepEqual(p(t), { kind: 'alarm', act: 'off', all: false, tomorrow: true }, t);
  for (const t of ['do not wake me up at 7', 'dont cancel my alarm']) assert.deepEqual(p(t), { kind: 'no' }, t);
  assert.deepEqual(p('nap for 20 minutes'), { kind: 'alarm', act: 'set', music: false, tomorrow: false, at: null, inMin: 20 });
  assert.equal(p('wake me in 8 hours').inMin, 480);
});
