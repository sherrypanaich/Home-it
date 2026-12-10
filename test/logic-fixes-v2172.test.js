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

test('rent paid this month is due again on the 1st: it shows in what’s due and on Home before then', () => {
  process.env.TZ = 'America/Toronto';
  // Budget it on Dec 29: "Rent": $1,650.00 a month, paid this month, next 2027-01-01
  const bills = H.parseBills('', { bills: [{ name: 'Rent', amount: 1650, due: '2027-01-01', paid: true }, { name: 'Gym', amount: 50, due: '2027-03-01', paid: true, every: 'year' }] });
  const rows = H.billList(H.blank(), bills, '2026-12-29', 7).filter(b => !b.paid);
  assert.deepEqual(rows.map(b => [b.n, b.due, b.days]), [['Rent', '2027-01-01', 3]]);
  assert.equal(H.billNext(rows).line, 'Rent $1,650 due Friday');
  // the same from Budget it's older sentence answer
  assert.equal(H.billList(H.blank(), H.parseBills('"Rent": $1,650.00 a month, paid this month, next 2027-01-01'), '2026-12-29', 7).filter(b => !b.paid).length, 1);
});

// Home it with its clock just before midnight, reading a stand-in for Split it that the test can stop
test('what is waiting in Split it is worded for today, also from a card kept while Split it is down', async () => {
  const { spawn, spawnSync } = require('child_process'), http = require('http'), net = require('net');
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-v2172-money-')), SERVER = path.join(__dirname, '..', 'server.js');
  const freePort = () => new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const clock = path.join(DIR, 'clock.js'), offFile = path.join(DIR, 'clock-offset');
  const setClock = at => fs.writeFileSync(offFile, String(Date.parse(at) - Date.now()));
  fs.writeFileSync(clock, `const fs = require('fs'), R = Date; let off = 0; const read = () => { off = +fs.readFileSync(${JSON.stringify(offFile)}, 'utf8') || 0; };
read(); process.on('SIGUSR2', read);
globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } };`);
  setClock('2026-12-10T23:50:00-05:00');
  let up = true, needsUp = true;
  const answers = {
    get_balances: { text: 'Balances for Sherry:\n- Mo owes you $15.68\nOverall: you’re owed $15.68.', data: { currency: 'CAD', net: 15.68, people: [{ name: 'Mo', amount: 15.68 }] } },
    recent_expenses: { text: '- Pizza $47.03', data: { entries: [] } },
    // Budget it before it has seen two paydays: a sentence, no numbers
    safe_to_spend: { text: 'Budget it hasn’t spotted a paycheque yet (it needs two pay deposits from the same place in the last 100 days).' },
    list_bills: { text: 'No bills found yet.' }, budget_status: { text: 'No budgets set.' },
    what_needs_me: { text: 'Chore: "Recycling" is your turn, due 2026-12-10 ["House"].', data: { payments: [], bills: [], chores: [{ title: 'Recycling', due: '2026-12-10', group: 'House' }] } } };
  const fake = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    const name = JSON.parse(b).params.name;
    if (!up || (name === 'what_needs_me' && !needsUp)) { res.statusCode = 503; return res.end('{}'); }
    const a = answers[name]; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: a.text }], structuredContent: a.data } })); }); });
  const fp = await freePort(); await new Promise(r => fake.listen(fp, '127.0.0.1', r));
  const PORT = await freePort();
  const env = { ...process.env, TZ: 'America/Toronto', DATA_DIR: path.join(DIR, 'data'), PORT: String(PORT), HOST: '127.0.0.1', UPDATE_CHECK: 'off', RESEND_API_KEY: '', GOOGLE_CLIENT_ID: '', PUBLIC_URL: '', NODE_OPTIONS: `--require ${clock}` };
  const cli = (args, input = '', more = {}) => { const r = spawnSync(process.execPath, [SERVER, ...args], { env: { ...env, ...more }, input, encoding: 'utf8' }); return (r.stdout || '') + (r.stderr || ''); };
  cli(['add-user', 'Sherry'], 'pw-12345678\npw-12345678\n');
  const proc = spawn(process.execPath, [SERVER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((res, rej) => { let out = ''; const t = setTimeout(() => rej(new Error('did not start: ' + out)), 15000);
      const on = d => { out += d; if (/running at/i.test(out)) { clearTimeout(t); res(); } }; proc.stdout.on('data', on); proc.stderr.on('data', on); });
    cli(['link-split', 'Sherry'], 'split-key-for-home-it-1234567890\n', { APP_URL: `http://127.0.0.1:${fp}` });
    cli(['link-budget', 'Sherry'], 'budget-key-for-home-it-123456789\n', { APP_URL: `http://127.0.0.1:${fp}` });
    const key = (/[A-Za-z0-9_-]{30,}/.exec(cli(['mcp-key', 'Sherry'])) || [])[0];
    const tool = async (name, args = {}) => { const j = await (await fetch(`http://127.0.0.1:${PORT}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); return j.result.content[0].text; };
    assert.match(await tool('whats_due', { days: 2 }), /- Recycling \(Your turn, due today · House\) · in Split it/);
    // a card without a headline is its sentence (it read "Budget it:  (budget it hasn’t spotted a paycheque yet (...).).")
    assert.match(await tool('money_today'), /^Budget it: Budget it hasn’t spotted a paycheque yet \(it needs two pay deposits from the same place in the last 100 days\)\.$/m);
    // 20 past midnight, Split it is down: the card kept from before says the chore was due yesterday, not today
    up = false; setClock('2026-12-11T00:20:00-05:00'); proc.kill('SIGUSR2'); await new Promise(r => setTimeout(r, 200));
    let said = await tool('whats_due', { days: 2 });
    assert.match(said, /- Recycling \(Your turn, was due Thu Dec 10 · House\)/); assert.doesNotMatch(said, /due today/);
    assert.match(await tool('money_today'), /Split it: \$15\.68 \(owed to you in total\), from the last time it answered\./);
    // back up, but its "what needs me" answer fails: what it said last time stays, it isn't "nothing is waiting"
    up = true; needsUp = false; setClock('2026-12-11T00:30:00-05:00'); proc.kill('SIGUSR2'); await new Promise(r => setTimeout(r, 200));
    said = await tool('money_today');
    assert.match(said, /Recycling \(Your turn, was due Thu Dec 10 · House\)/); assert.doesNotMatch(said, /Nothing is waiting/);
  } finally {
    const gone = new Promise(r => proc.on('exit', r)); proc.kill(); await gone; fake.close();
    fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});


test('next month’s bill under the same key comes back after this month’s was paid', () => {
  const s = H.blank(), ctx = { today: '2026-12-10', now: new Date(2026, 11, 10, 10, 0).getTime(), rid: p => p + Math.random().toString(36).slice(2, 8) };
  H.apply(s, 'inbox.add', { t: 'Pay the Rogers bill', kind: 'bill', due: '2026-12-15', amt: 95.5, key: 'rogers' }, ctx);
  H.apply(s, 'inbox.done', { id: s.inbox[0].id }, ctx);
  // the same bill sent again (Muse's morning brief) stays paid
  assert.equal(H.apply(s, 'inbox.add', { t: 'Pay the Rogers bill', kind: 'bill', due: '2026-12-15', amt: 95.5, key: 'rogers' }, ctx), 'Updated in your inbox');
  assert.ok(s.inbox[0].done);
  // January's bill is open again, on the bill list, and still one item
  assert.equal(H.apply(s, 'inbox.add', { t: 'Pay the Rogers bill', kind: 'bill', due: '2027-01-15', amt: 99, key: 'rogers' }, ctx), 'Back in your inbox, due Fri Jan 15');
  assert.equal(s.inbox.length, 1); assert.equal(s.inbox[0].done, undefined);
  assert.deepEqual(H.billList(s, [], '2026-12-10', 40).map(b => b.due + ' ' + b.a), ['2027-01-15 99']);
});

test('hours worked so far this month count a shift that ended earlier today', () => {
  const s = H.blank();
  s.shifts.push({ id: 'a', date: '2026-12-10', start: '22:00', end: '06:00' }, { id: 'b', date: '2026-12-11', start: '07:00', end: '15:00' });
  assert.equal(H.months(s, '2026-12-11', 1, 20 * 60)[0].doneMins, 16 * 60, 'at 8 PM the 7 to 3 shift is worked');
  assert.equal(H.months(s, '2026-12-11', 1, 12 * 60)[0].doneMins, 8 * 60, 'at noon it is not done yet');
  assert.equal(H.months(s, '2026-12-11', 1)[0].doneMins, 8 * 60, 'without a time, as before');
});

// The assistant's answers about the day, against a real server with a linked calendar and a clock just after midnight
test('get_today and list_events show the linked calendar and every shift, and an Inbox item sent twice is one', async () => {
  const { spawn, spawnSync } = require('child_process'), http = require('http'), net = require('net');
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-v2172-day-')), SERVER = path.join(__dirname, '..', 'server.js');
  const freePort = () => new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const clock = path.join(DIR, 'clock.js');
  fs.writeFileSync(clock, `const R = Date, off = ${Date.parse('2026-12-11T00:30:00-05:00')} - R.now();
globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } };`);
  const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a1\r\nDTSTART:20261211T120000\r\nSUMMARY:Lunch with Maya\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:a2\r\nDTSTART:20261212T190000\r\nSUMMARY:Dinner with Hamza\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const fake = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/calendar'); res.end(ics); });
  const fp = await freePort(); await new Promise(r => fake.listen(fp, '127.0.0.1', r));
  const PORT = await freePort(), BASE = `http://127.0.0.1:${PORT}`;
  const env = { ...process.env, TZ: 'America/Toronto', DATA_DIR: path.join(DIR, 'data'), PORT: String(PORT), HOST: '127.0.0.1', UPDATE_CHECK: 'off', CAL_PRIVATE: 'yes', HOME_IT_QUIET: '1',
    WEATHER_URL: 'http://127.0.0.1:1/wx', GEOCODE_URL: 'http://127.0.0.1:1/geo', RESEND_API_KEY: '', GOOGLE_CLIENT_ID: '', PUBLIC_URL: '', NODE_OPTIONS: `--require ${clock}` };
  const cli = (args, input = '') => { const r = spawnSync(process.execPath, [SERVER, ...args], { env, input, encoding: 'utf8' }); return (r.stdout || '') + (r.stderr || ''); };
  cli(['add-user', 'Sherry'], 'pw-12345678\npw-12345678\n');
  const proc = spawn(process.execPath, [SERVER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((res, rej) => { let out = ''; const t = setTimeout(() => rej(new Error('did not start: ' + out)), 15000);
      const on = d => { out += d; if (/running at/i.test(out)) { clearTimeout(t); res(); } }; proc.stdout.on('data', on); proc.stderr.on('data', on); });
    const key = (/hik_[A-Za-z0-9_-]+/.exec(cli(['mcp-key', 'Sherry'])) || [])[0];
    const tool = async (name, args = {}) => { const j = await (await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); return j.result.content[0].text; };
    const login = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sherry', password: 'pw-12345678' }) });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    await fetch(BASE + '/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ op: 'settings.set', args: { key: 'calUrl', value: `http://127.0.0.1:${fp}/cal.ics` } }) });
    for (let i = 0; i < 40 && !(await (await fetch(BASE + '/api/state', { headers: { Cookie: cookie } })).json()).state.cal; i++) await new Promise(r => setTimeout(r, 100));
    // Thursday's night shift runs to 6 AM; Friday has two more, Saturday two
    await tool('add_shift', { date: '2026-12-10', start: '22:00', end: '06:00' });
    for (const [date, start, end] of [['2026-12-11', '14:00', '18:00'], ['2026-12-11', '19:00', '21:00'], ['2026-12-12', '08:00', '12:00'], ['2026-12-12', '13:00', '16:00']]) await tool('add_shift', { date, start, end });
    const day = await tool('get_today');
    assert.match(day, /At work now until 6:00 AM/);
    assert.match(day, /Later today: 2:00 PM to 6:00 PM at Work \(4 h\); 7:00 PM to 9:00 PM at Work \(2 h\)\./);
    assert.match(day, /Events today: Lunch with Maya at 12:00 PM\./);
    assert.match(day, /Tomorrow: shift 8:00 AM to 12:00 PM at Work \(4 h\) and shift 1:00 PM to 4:00 PM at Work \(3 h\); Dinner with Hamza at 7:00 PM\./);
    assert.match(await tool('list_events', { days: 3 }), /Friday, Dec 11 \(2026-12-11\) at 12:00 PM: Lunch with Maya\nSaturday, Dec 12 \(2026-12-12\) at 7:00 PM: Dinner with Hamza/);
    // the same item sent twice without a key is one item
    assert.match(await tool('add_update', { title: 'Reply to Maya', kind: 'reply' }), /^Added/);
    assert.match(await tool('add_update', { title: 'reply to  Maya', kind: 'reply' }), /already on the Inbox.*Nothing was added/);
    assert.equal((await tool('list_updates')).match(/Reply to Maya/g).length, 1);
    assert.match(await tool('snooze_update', { title: 'Maya', until: 'evening' }), /Back today at 6 PM/);
  } finally {
    const gone = new Promise(r => proc.on('exit', r)); proc.kill(); await gone; fake.close();
    fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a calendar that says "first Thursday" Outlook’s way (BYSETPOS) shows once a month, not every Thursday', () => {
  const cal = (rule, start) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:x', 'DTSTART;TZID=America/Toronto:' + start, 'RRULE:' + rule, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const days = (rule, start, to = '2027-02-28') => ICS.read(cal(rule, start), '2026-12-01', to).map(r => r.date);
  assert.deepEqual(days('FREQ=MONTHLY;BYDAY=TH;BYSETPOS=1', '20261203T190000'), ['2026-12-03', '2027-01-07', '2027-02-04']);
  assert.deepEqual(days('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '20261231T090000'), ['2026-12-31', '2027-01-29', '2027-02-26'], 'the last weekday');
  // every Thursday, with no position, is still every Thursday
  assert.equal(days('FREQ=MONTHLY;BYDAY=TH', '20261203T190000').length, 13);
});
