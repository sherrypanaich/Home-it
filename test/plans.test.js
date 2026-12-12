// The evening sets up the morning: the work alarm, the "wake earlier?" question, the night check, the spoken
// heads-ups and weather warnings. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('../home');
const ALERTS = require('../alerts');

// A small home with everything plans.js talks to, and a clock the test moves.
function home(o = {}) {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-plans-'));
  let t = new Date(2026, 11, 7, 20, 0, 0).getTime();   // Monday Dec 7 2026, 8 PM
  const s = H.blank(), said = [], log = [];
  const ctx = () => ({ today: H.ymd(new Date(t)), rid: p => p + Math.random().toString(36).slice(2, 8), now: t });
  const applyOp = (uid, op, args) => { const m = H.apply(s, op, args, ctx()); if (/^(shift|settings|plan)\./.test(op)) P.planWake('u'); return m; };
  const alarms = require('../alarms')({ DATA_DIR: DIR, changed: () => {}, now: () => t, tickMs: 0, ring: (uid, d) => log.push(d), stopped: (uid, a) => P.stopped(uid, a), removed: (uid, a) => P.removed(uid, a) });
  const wx = { ok: true, nightLo: 2, hours: Array.from({ length: 24 }, (x, i) => ({ t: H.hhmm((20 + i) * 60), temp: 1, code: 3, rain: 10 })) };
  const fake = { car: { locked: true, doorsOpen: 0, trunkOpen: false, range: 310, lowFuel: false }, bulbs: [{ name: 'Lamp', gone: false, now: { on: false } }], tv: 'off', away: 'home', dark: true, fades: [], alerts: [] };
  const P = require('../plans')({ H, stateOf: () => s, applyOp, alarms, changed: () => {}, now: () => t,
    lights: { has: () => true, view: async () => ({ bulbs: fake.bulbs }), words: () => ({ rooms: o.rooms || ['Bedroom', 'Living room'] }), fade: (uid, target, min) => fake.fades.push({ target, min }) },
    devices: { has: () => true, tvPower: async () => fake.tv, awayState: () => fake.away },
    car: { linked: () => !o.noCar, report: async () => fake.car },
    weatherFor: async () => wx, alertsFor: async () => ({ ok: true, list: fake.alerts }), isDark: async () => fake.dark,
    announce: (uid, text) => said.push(text), morning: async () => 'Good morning. No work today.' });
  return { s, P, alarms, wx, fake, said, log, applyOp, at: ms => { t = ms; }, now: () => t, plus: min => { t += min * 60e3; }, done: () => fs.rmSync(DIR, { recursive: true, force: true }) };
}
const at = (d, h, m) => new Date(2026, 11, d, h, m, 0).getTime();
const clock = ms => { const d = new Date(ms); return H.hhmm(d.getHours() * 60 + d.getMinutes()); };

test('wake me for work: one alarm for the next shift, start minus travel minus getting ready', () => {
  const h = home();
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  assert.equal(h.alarms.list('u').length, 0, 'off until it is switched on');
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  let a = h.alarms.list('u');
  assert.equal(a.length, 1); assert.equal(a[0].auto, 'work'); assert.equal(a[0].for, '2026-12-08');
  assert.equal(clock(a[0].at), '05:50', '7:00 minus 25 travel minus 45 to get ready');
  assert.match(a[0].t, /Work at 7:00 AM/);
  // it follows the settings and the shift
  h.applyOp('u', 'settings.set', { key: 'ready', value: 30 });
  assert.equal(clock(h.alarms.list('u')[0].at), '06:05');
  const id = h.s.shifts[0].id;
  h.applyOp('u', 'shift.edit', { id, date: '2026-12-08', start: '08:00', end: '16:00' });
  a = h.alarms.list('u'); assert.equal(a.length, 1, 'still one'); assert.equal(clock(a[0].at), '07:05');
  // asking again changes nothing
  const same = a[0].id; h.P.planWake('u'); h.P.planWake('u');
  assert.equal(h.alarms.list('u')[0].id, same);
  // no shift, no alarm
  h.applyOp('u', 'shift.del', { id });
  assert.equal(h.alarms.list('u').length, 0, 'a day off has no alarm');
  h.done();
});

test('wake me for work: only within 20 hours, your own alarms are left alone, and switching it off removes it', () => {
  const h = home();
  h.alarms.add('u', 'alarm', { at: { h: 9, m: 0, ampm: 'am' } });
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  h.applyOp('u', 'shift.add', { date: '2026-12-09', start: '07:00', end: '15:00' });   // Wednesday: 35 hours away
  assert.equal(h.alarms.list('u').filter(a => a.auto).length, 0, 'too far off: set the evening before');
  h.at(at(8, 19, 0)); h.P.planWake('u');
  assert.equal(h.alarms.list('u').filter(a => a.auto).length, 1);
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'off' });
  const left = h.alarms.list('u');
  assert.equal(left.length, 1); assert.ok(!left[0].auto, 'the alarm you set yourself stays');
  h.done();
});

test('removing the work alarm by hand means not that morning; the next shift gets its own again', () => {
  const h = home();
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  h.applyOp('u', 'shift.add', { date: '2026-12-09', start: '07:00', end: '15:00' });
  h.alarms.remove('u', a => a.auto === 'work');
  assert.equal(h.s.plan.skip, '2026-12-08');
  h.P.planWake('u');
  assert.equal(h.alarms.list('u').length, 0, 'it does not come back for that morning');
  h.at(at(8, 19, 0)); h.P.planWake('u');
  const a = h.alarms.list('u');
  assert.equal(a.length, 1); assert.equal(a[0].for, '2026-12-09');
  // and "bring it back" for a skipped morning
  h.alarms.remove('u', x => x.auto === 'work'); assert.equal(h.alarms.list('u').length, 0);
  h.applyOp('u', 'plan.skip', { on: false });
  assert.equal(h.alarms.list('u').length, 1);
  h.done();
});

test('the work alarm rings once: after it has rung it is not set again for the same shift', () => {
  const h = home();
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  h.at(at(8, 5, 50) + 1000); h.alarms.tick();
  assert.equal(h.log.filter(d => d.first).length, 1); assert.equal(h.log[0].auto, 'work');
  h.alarms.stop('u'); h.plus(1); h.P.planWake('u');
  assert.equal(h.alarms.list('u').length, 0);
  h.done();
});

test('the wake-up light starts 15 minutes before the work alarm, in the bedroom, only when it is dark and you are home', async () => {
  const h = home();
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  h.at(at(8, 5, 30)); await h.P.tick('u');
  assert.equal(h.fake.fades.length, 0, '20 minutes before: not yet');
  h.at(at(8, 5, 36)); await h.P.tick('u'); await h.P.tick('u');
  assert.deepEqual(h.fake.fades, [{ target: 'room:Bedroom', min: 14 }], 'once, over the minutes that are left');
  h.done();
  for (const [why, set] of [['away', f => { f.away = 'away'; }], ['daylight', f => { f.dark = false; }]]) {
    const g = home();
    g.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
    g.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
    set(g.fake); g.at(at(8, 5, 40)); await g.P.tick('u');
    assert.equal(g.fake.fades.length, 0, why);
    assert.equal(g.alarms.list('u').length, 1, 'the alarm itself is never skipped (' + why + ')');
    g.done();
  }
});

test('snow before you leave: Home it asks, and only a yes moves the alarm', async () => {
  const h = home();
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  assert.equal(await h.P.earlierAsk('u'), null, 'a clear night: nothing to ask');
  for (const i of [9, 10, 11]) h.wx.hours[i].code = 73;   // snow from 5 to 7 AM
  const ask = await h.P.earlierAsk('u');
  assert.equal(ask.date, '2026-12-08'); assert.equal(ask.min, 10); assert.equal(ask.why, 'Snow');
  assert.equal(clock(h.alarms.list('u')[0].at), '05:50', 'asking moves nothing');
  h.applyOp('u', 'plan.earlier', { date: ask.date, min: ask.min, yes: true });
  assert.equal(clock(h.alarms.list('u')[0].at), '05:40');
  assert.equal(await h.P.earlierAsk('u'), null, 'answered: not asked again');
  // a no is remembered too
  const g = home();
  g.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  g.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  g.wx.hours[10].code = 66;
  assert.equal((await g.P.earlierAsk('u')).why, 'Freezing rain');
  g.applyOp('u', 'plan.earlier', { date: '2026-12-08', min: 10, yes: false });
  assert.equal(clock(g.alarms.list('u')[0].at), '05:50');
  assert.equal(await g.P.earlierAsk('u'), null);
  h.done(); g.done();
});

test('leave time knows the weather: extra minutes on snowy mornings and a scrape line after frost', () => {
  const s = H.blank(); s.shifts.push({ id: 's1', date: '2026-12-08', start: '07:00', end: '15:00', place: 'Work', mins: 480 });
  const now = new Date(2026, 11, 8, 5, 30), hours = code => Array.from({ length: 24 }, (x, i) => ({ t: H.hhmm((5 + i) * 60), temp: -3, code }));
  const clear = H.dayView(s, now, { wx: { ok: true, nightLo: 2, hours: hours(3).map(h => ({ ...h, temp: 3 })) } });
  assert.equal(clear.leaveM, 6 * 60 + 35); assert.equal(clear.extra, 0); assert.equal(clear.scrape, false);
  const snow = H.dayView(s, now, { wx: { ok: true, nightLo: -3, hours: hours(73) } });
  assert.equal(snow.extra, 10); assert.equal(snow.leaveM, 6 * 60 + 25); assert.equal(snow.risk.why, 'Snow');
  const frost = H.dayView(s, now, { wx: { ok: true, nightLo: -4, hours: hours(0) } });
  assert.equal(frost.extra, 0); assert.equal(frost.scrape, true, 'a freezing night with nothing falling');
  assert.equal(H.dayView(s, now).leaveM, 6 * 60 + 35, 'without the weather it is the plain time');
  s.settings.snowExtra = 0;
  assert.equal(H.dayView(s, now, { wx: { ok: true, hours: hours(73) } }).leaveM, 6 * 60 + 35, 'zero extra minutes switches it off');
});

test('night check: car, lights, TV, alarm, fuel and the weather on one card', async () => {
  const h = home();
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  let c = await h.P.nightCheck('u');
  const row = k => c.rows.find(r => r.k === k);
  assert.equal(row('car').ok, true); assert.equal(row('lights').ok, true); assert.equal(row('tv').ok, true); assert.equal(row('fuel').ok, true);
  assert.equal(row('alarm').ok, false, 'a shift tomorrow and no alarm');
  assert.equal(row('alarm').fix, 'alarm'); assert.match(row('alarm').sub, /5:50 AM/);
  assert.match(c.say, /No alarm for work at 7:00 AM/);
  h.applyOp('u', 'settings.set', { key: 'wakeWork', value: 'on' });
  c = await h.P.nightCheck('u');
  assert.equal(row('alarm').ok, true); assert.match(row('alarm').t, /5:50 AM/);
  assert.equal(c.say, 'All set. Alarm at 5:50 AM.');
  // things left as they shouldn't be
  Object.assign(h.fake.car, { locked: false, range: 35 }); h.fake.bulbs[0].now.on = true; h.fake.tv = 'on';
  h.fake.alerts = [{ id: 'a1', name: 'Snowfall warning', kind: 'warning' }, { id: 'a2', name: 'Special weather statement', kind: 'statement' }];
  for (const i of [9, 10]) h.wx.hours[i].code = 75;
  c = await h.P.nightCheck('u');
  assert.deepEqual(c.rows.filter(r => r.ok === false).map(r => r.k), ['car', 'lights', 'tv', 'fuel', 'alert', 'earlier']);
  assert.equal(row('car').fix, 'lock'); assert.match(row('fuel').t, /35 km/); assert.match(row('earlier').t, /Wake 10 minutes earlier\?/);
  assert.ok(!c.rows.some(r => /statement/.test(r.t)), 'a statement is not a warning');
  // a door open matters more than the lock, and no car means no car rows
  h.fake.car.doorsOpen = 1; c = await h.P.nightCheck('u'); assert.equal(row('car').t, 'A car door is open');
  const g = home({ noCar: true }); c = await g.P.nightCheck('u');
  assert.ok(!row('car') && !row('fuel')); assert.equal(row('alarm').t, 'No work tomorrow, no alarm');
  h.done(); g.done();
});

test('night check: a shift more than 20 hours away is still tomorrow\'s work, not "No work tomorrow"', async () => {
  const h = home();
  h.at(at(10, 15, 45));   // Thursday 3:45 PM, work Friday at noon: 20 h 15 min away
  h.applyOp('u', 'shift.add', { date: '2026-12-11', start: '12:00', end: '21:00' });
  let c = await h.P.nightCheck('u');
  const row = k => c.rows.find(r => r.k === k);
  assert.equal(row('alarm').ok, false, 'no alarm for it yet');
  assert.equal(row('alarm').t, 'No alarm for work tomorrow at 12:00 PM');
  assert.equal(row('alarm').fix, 'alarm'); assert.match(row('alarm').sub, /10:50 AM/, 'noon minus 25 travel minus 45 to get ready');
  // Wake me for work sets it when the shift is 20 hours away: the night check says so instead of asking
  h.s.settings.wakeWork = 'on';
  c = await h.P.nightCheck('u');
  assert.equal(row('alarm').ok, true); assert.equal(row('alarm').t, 'Work tomorrow at 12:00 PM');
  assert.match(row('alarm').sub, /sets the alarm for 10:50 AM/);
  assert.equal(c.say, 'All set.');
  // an alarm she set herself for that morning counts
  h.s.settings.wakeWork = 'off';
  h.alarms.add('u', 'alarm', { when: at(11, 10, 30), t: 'Up' });
  c = await h.P.nightCheck('u');
  assert.equal(row('alarm').ok, true); assert.equal(row('alarm').t, 'Alarm at 10:30 AM'); assert.equal(row('alarm').sub, 'Work tomorrow at 12:00 PM');
  // at 1 AM Saturday's shift is not "tomorrow" yet: the person hasn't slept
  const g = home();
  g.at(at(11, 1, 0));
  g.applyOp('u', 'shift.add', { date: '2026-12-12', start: '12:30', end: '21:00' });
  c = await g.P.nightCheck('u');
  assert.equal(row('alarm').t, 'No alarm for work Saturday at 12:30 PM');
  // more than a day and a half away: no work tomorrow
  g.at(at(10, 20, 0)); c = await g.P.nightCheck('u');
  assert.equal(row('alarm').t, 'No work tomorrow, no alarm');
  // within 20 hours nothing changed
  g.at(at(11, 22, 0)); c = await g.P.nightCheck('u');
  assert.equal(row('alarm').t, 'No alarm for work at 12:30 PM');
  h.done(); g.done();
});

test('spoken heads-ups: "Leave in ten minutes" once, and the morning summary when the alarm is stopped', async () => {
  const h = home();
  h.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  h.at(at(8, 6, 25)); await h.P.tick('u');
  assert.equal(h.said.length, 0, 'off until it is switched on');
  h.applyOp('u', 'settings.set', { key: 'sayLeave', value: 'on' });
  h.at(at(8, 6, 20)); await h.P.tick('u'); assert.equal(h.said.length, 0, '15 minutes: too early');
  h.at(at(8, 6, 25)); await h.P.tick('u'); h.plus(1); await h.P.tick('u');
  assert.deepEqual(h.said, ['Leave in ten minutes.'], 'said once');
  // away: nobody to tell
  const g = home(); g.applyOp('u', 'settings.set', { key: 'sayLeave', value: 'on' }); g.applyOp('u', 'shift.add', { date: '2026-12-08', start: '07:00', end: '15:00' });
  g.fake.away = 'away'; g.at(at(8, 6, 25)); await g.P.tick('u'); assert.equal(g.said.length, 0);
  // the morning summary
  process.env.MORNING_WAIT_MS = '5';
  const m = home(); m.at(at(8, 6, 0));
  m.P.stopped('u', { kind: 'alarm' }); await new Promise(r => setTimeout(r, 30));
  assert.equal(m.said.length, 0, 'off until it is switched on');
  m.applyOp('u', 'settings.set', { key: 'sayMorning', value: 'on' });
  m.P.stopped('u', { kind: 'remind' }); m.P.stopped('u', { kind: 'alarm' }); m.P.stopped('u', { kind: 'alarm' });
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(m.said, ['Good morning. No work today.'], 'once a morning, for alarms only');
  m.at(at(9, 14, 0)); m.P.stopped('u', { kind: 'alarm' }); await new Promise(r => setTimeout(r, 30));
  assert.equal(m.said.length, 1, 'an afternoon alarm gets no morning summary');
  h.done(); g.done(); m.done();
});

test('weather warnings go to the Inbox once and are finished there when they end', async () => {
  const h = home();
  h.fake.alerts = [{ id: 'w1', name: 'Snowfall warning', kind: 'warning', area: 'Belleville', text: '15 cm by morning.' }, { id: 's1', name: 'Special weather statement', kind: 'statement' }];
  await h.P.tick('u'); await h.P.tick('u');
  assert.equal(h.s.inbox.length, 1);
  assert.equal(h.s.inbox[0].t, 'Snowfall warning for Belleville'); assert.equal(h.s.inbox[0].from, 'Weather'); assert.equal(h.s.inbox[0].p, 'high');
  h.fake.alerts = []; await h.P.tick('u');
  assert.ok(h.s.inbox[0].done, 'ended: ticked off');
  // switched off: nothing is added
  const g = home(); g.applyOp('u', 'settings.set', { key: 'alerts', value: 'off' });
  g.fake.alerts = h.fake.alerts = [{ id: 'w2', name: 'Wind warning', kind: 'warning' }];
  await g.P.tick('u'); assert.equal(g.s.inbox.length, 0);
  h.done(); g.done();
});

test('Environment Canada alerts: only ones that cover the town, are still on, and have not expired', () => {
  const now = Date.parse('2026-12-07T20:00:00Z'), box = (x, y, d = 0.5) => ({ type: 'Polygon', coordinates: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] });
  const f = (p, geo) => ({ type: 'Feature', properties: p, geometry: geo });
  const list = ALERTS.parse({ features: [
    f({ alert_name_en: 'snowfall warning', alert_type: 'warning', risk_colour_en: 'Orange', feature_name_en: 'Belleville - Quinte West', publication_datetime: '2026-12-07T18:00:00Z', expiration_datetime: '2026-12-08T12:00:00Z', alert_text_en: 'Snowfall of 15 cm.' }, box(-77.38, 44.16)),
    f({ alert_name_en: 'snowfall warning', alert_type: 'warning', feature_name_en: 'Kingston', publication_datetime: '2026-12-07T17:00:00Z' }, box(-77.38, 44.16)),   // the same warning for a second zone
    f({ alert_name_en: 'wind warning', alert_type: 'warning' }, box(-79.4, 43.7)),                              // Toronto: not here
    f({ alert_name_en: 'fog advisory', alert_type: 'advisory', expiration_datetime: '2026-12-07T10:00:00Z' }, box(-77.38, 44.16)),   // ran out this morning
    f({ alert_name_en: 'rainfall warning', alert_type: 'warning', status_en: 'ended' }, box(-77.38, 44.16)),
    f({ alert_name_en: 'special weather statement', alert_type: 'statement' }, null),                           // no shape: kept
    f({ headline: 'Freezing rain watch', type: 'watch' }, { type: 'MultiPolygon', coordinates: [box(-77.38, 44.16).coordinates] })   // older field names
  ] }, -77.3832, 44.1628, now);
  assert.deepEqual(list.map(a => a.name), ['Snowfall warning', 'Freezing rain watch', 'Special weather statement']);
  assert.deepEqual(list.map(a => a.kind), ['warning', 'watch', 'statement']);
  assert.equal(list[0].colour, 'orange'); assert.equal(list[0].area, 'Belleville - Quinte West'); assert.equal(list[0].text, 'Snowfall of 15 cm.');
  assert.equal(list[1].colour, 'yellow', 'a watch with no colour given is yellow');
  assert.deepEqual(ALERTS.parse({}, 0, 0), []); assert.deepEqual(ALERTS.parse(null, 0, 0), []);
});

test('Ontario’s public holidays show as all-day rows, unless switched off', () => {
  assert.deepEqual(Object.entries(H.holidays(2026)).map(([d, n]) => d + ' ' + n), ['2026-01-01 New Year’s Day', '2026-02-16 Family Day', '2026-04-03 Good Friday', '2026-05-18 Victoria Day',
    '2026-07-01 Canada Day', '2026-09-07 Labour Day', '2026-10-12 Thanksgiving', '2026-12-25 Christmas Day', '2026-12-26 Boxing Day']);
  assert.equal(H.holiday('2027-05-24'), 'Victoria Day'); assert.equal(H.holiday('2027-03-26'), 'Good Friday'); assert.equal(H.holiday('2026-12-24'), '');
  const s = H.blank();
  assert.deepEqual(H.eventsOn(s, '2026-12-25').map(e => [e.t, e.hol, e.from]), [['Christmas Day', true, 'Public holiday']]);
  s.settings.holidays = 'off';
  assert.equal(H.eventsOn(s, '2026-12-25').length, 0);
});

test('repeating alarms and reminders come back on their days', () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-rep-'));
  let t = new Date(2026, 11, 7, 20, 0, 0).getTime();   // a Monday
  const rings = [], A = require('../alarms')({ DATA_DIR: DIR, changed: () => {}, now: () => t, tickMs: 0, ring: (uid, d) => rings.push(d) });
  const a = A.add('u', 'remind', { at: { h: 9, m: 0, ampm: 'pm' }, t: 'vitamins', days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(new Date(a.at).getDate(), 7, 'tonight at 9');
  t = at(7, 21, 0) + 1000; A.tick();
  assert.equal(rings[0].t, 'vitamins'); assert.equal(rings[0].repeats, true);
  const next = A.list('u');
  assert.equal(next.length, 1); assert.equal(new Date(next[0].at).getDate(), 8, 'back for tomorrow');
  // weekdays only: Friday's goes to Monday; a snooze rings once more and doesn't repeat
  A.remove('u', () => true);
  const w = A.add('u', 'alarm', { at: { h: 6, m: 30, ampm: 'am' }, days: [1, 2, 3, 4, 5] });
  assert.equal(new Date(w.at).getDate(), 8);
  t = at(11, 6, 30) + 1000; A.tick();   // Friday (the ones before were missed with the laptop off)
  assert.equal(new Date(A.list('u')[0].at).getDate(), 14, 'Friday’s comes back on Monday');
  A.snooze('u');
  assert.equal(A.list('u').filter(x => x.days).length, 1);
  fs.rmSync(DIR, { recursive: true, force: true });
});
