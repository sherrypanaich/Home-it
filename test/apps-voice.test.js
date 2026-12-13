// v2.12.0: money and chores by voice in Split it and Budget it, the next pay, and a heads-up when one of the other
// apps stops answering or stops taking Home it's key. Against a small stand-in for both apps. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const C = require('../commands');
const H = require('../home');

// ---------- what Jar hears ----------
test('money, chores and pay sentences', () => {
  const p = t => { const { score, ...c } = C.parse(t, {}); return c; };   // score only matters for choosing between hearings
  assert.deepEqual(p('split 40 dollars for groceries'), { heard: 'split 40 dollars for groceries', kind: 'spend', amount: 40, what: 'groceries', app: 'split', group: null });
  assert.equal(p('split $40.50 for pizza with the house').amount, 40.5);
  assert.equal(p('split 60 for hydro with Trip').group, 'trip');
  assert.equal(p('add 40 for groceries to Split it').app, 'split');
  assert.equal(p('I paid 45 for groceries for the house').app, 'split');
  assert.deepEqual([p('I spent 12 dollars cash on lunch').app, p('I spent 12 dollars cash on lunch').what], ['budget', 'lunch']);
  assert.equal(p('I paid $12.50 in cash for lunch').amount, 12.5);
  assert.equal(p('add a cash purchase of 8 for coffee').app, 'budget');
  assert.equal(p('add 20 for gas to Budget it').app, 'budget');
  assert.equal(p('I spent forty five dollars on groceries').app, null);   // Jar asks which
  assert.deepEqual(p('I did the dishes'), { heard: 'i did the dishes', kind: 'chore', t: 'dishes' });
  assert.equal(p('mark the recycling done').t, 'recycling');
  assert.equal(p('the dishes are done').t, 'dishes');
  for (const t of ['when do I get paid', 'when is payday', 'how much is my next paycheque', 'when’s my next paycheck']) assert.deepEqual([p(t).kind, p(t).what], ['ask', 'pay'], t);
  // what these never take over
  assert.equal(p('I did it').kind, 'unknown');
  assert.equal(p('add milk to shopping').kind, 'todo');
  assert.equal(p('remind me to pay rent').kind, 'todo');
  assert.equal(p('how much can I spend').what, 'money');
  assert.equal(p('what bills are due').what, 'bills');
  assert.notEqual(p('the lights are done').kind, 'chore');
});

test('the shifts toward the next pay', () => {
  const s = H.blank(); s.settings.rate = 20;
  s.shifts.push({ id: 'a', date: '2026-11-27', start: '09:00', end: '17:00' }, { id: 'b', date: '2026-11-30', start: '09:00', end: '17:00' },
    { id: 'c', date: '2026-12-05', start: '09:00', end: '13:00' }, { id: 'd', date: '2026-12-08', start: '09:00', end: '15:00' }, { id: 'e', date: '2026-12-11', start: '09:00', end: '17:00' });
  // paid Nov 27, next Dec 11: Nov 30 worked, Dec 5 still to come at 10 AM, Dec 8 scheduled, the 27th and the 11th not in it
  const ph = H.payHours(s, { last: '2026-11-27', next: '2026-12-11' }, '2026-12-05', 10 * 60);
  assert.deepEqual({ from: ph.from, until: ph.until, worked: ph.worked, planned: ph.planned, rate: ph.rate, gross: ph.gross }, { from: '2026-11-28', until: '2026-12-11', worked: 480, planned: 600, rate: 20, gross: 360 });
  assert.equal(H.payHours(s, { last: '2026-11-27', next: '2026-12-11' }, '2026-12-05', 14 * 60).worked, 720);
  s.settings.rate = 0; assert.equal(H.payHours(s, null, '2026-12-05', 600).gross, null);
});

// ---------- the whole thing, with Split it and Budget it stand-ins ----------
const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-apps-'));
const PORT = 8961, WX = 8962, APPS = 8963, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'),
  HOME_IT_QUIET: '1', CAL_PRIVATE: 'yes', BACKLIGHT_DIR: path.join(DATA, 'no-backlight'), APP_WATCH_MS: '250', APP_DOWN_MS: '600' };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = n => ymd(new Date(Date.now() + n * 864e5));
const calls = [], mode = { split: 'ok', budget: 'ok' };
const ANSWERS = {
  split: {
    get_balances: () => ({ text: 'Overall: you’re owed $40.00.', data: { net: 40, people: [{ name: 'Mo', amount: 40 }] } }),
    list_groups: () => ({ text: '"House": you, Mo\n"Trip": you, Jo', data: { groups: [{ name: 'House' }, { name: 'Trip' }] } }),
    list_chores: () => ({ text: 'chores', data: { chores: [{ title: 'Dishes', group: 'House', yourTurn: false, who: 'Mo' }, { title: 'Take out the recycling', group: 'House', yourTurn: true, who: 'you' }] } }),
    add_expense: a => ({ text: `Added "${a.title}" $${a.amount.toFixed(2)} in ${a.group}, paid by you.` }),
    chore_done: a => ({ text: `Done: "${a.chore}". Mo’s turn next, due ${day(7)}.` })
  },
  budget: {
    safe_to_spend: () => ({ text: 'Safe to spend', data: { safe: 500, perDay: 50, until: day(6), currency: 'CAD', bills: [], payday: { next: day(6), days: 6, last: day(-8), amount: 1412.5, every: 'every 2 weeks' } } }),
    add_cash_purchase: a => ({ text: `Added "${a.what}": $${a.amount.toFixed(2)} CAD on ${day(0)}, in Dining.` }),
    budget_status: () => ({ text: '2026-12: $1,107.83 left of $3,030.00. About $31.20 a day for everyday spending.\n\nDining out: $291.10 of $250.00, $41.10 OVER\nGroceries: $144.27 of $300.00, $155.73 left ($6.23/day)\nHome & bills: $1,650.00 of $1,900.00, $250.00 left - nearly used up' }),
    spending_summary: () => ({ text: '2026-12 so far\nMoney in: $2,850.00\nMoney out: $2,301.07 (transfers left out)\n\nHome & bills: $1,650.00 (2026-11: $1,867.10)\nDining out: $291.10 (2026-11: $180.15)\n  - Coffee: $63.85 (2026-11: $0.00)\nGroceries: $144.27 (2026-11: $449.46)' }),
    can_i_afford: a => ({ text: 'afford', data: a.amount <= 100 ? { ok: true, comfy: true, low: { date: day(0), bal: 400 } } : a.amount <= 450 ? { ok: true, comfy: false, low: { date: day(3), bal: 50 } } : { ok: false, comfy: false, low: { date: day(20), bal: -2500.4 } } })
  }
};
const apps = http.createServer((req, res) => {
  const kind = req.url.split('/')[1];
  if (mode[kind] === 'down') { res.statusCode = 503; return res.end('down'); }
  if (mode[kind] === 'key' || req.headers.authorization !== 'Bearer key-' + kind) { res.statusCode = 401; return res.end('{}'); }
  let body = ''; req.on('data', d => body += d);
  req.on('end', () => {
    const p = JSON.parse(body).params, f = ANSWERS[kind] && ANSWERS[kind][p.name];
    if (['add_expense', 'chore_done', 'add_cash_purchase'].includes(p.name)) calls.push([kind, p.name, p.arguments]);
    const r = f ? f(p.arguments || {}) : { text: 'Nothing waiting.' };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: r.text }], ...(r.data ? { structuredContent: r.data } : {}) } }));
  });
});
let proc, fake, cookie = '';
const call = async (p, body) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};
const heard = (text, via = 'vosk') => { const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  return fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ text, woke: true, via }) }).then(r => r.json()); };
const answer = text => heard(text, 'answer');
const state = async () => (await call('/api/state')).json.state;
const until = async (f, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 100)); } };
const cli = (args, extra = {}) => execFileSync('node', [SERVER, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });

test.before(async () => {
  cli(['add-user', 'Sherry'], { NEW_PASSWORD: 'correct horse' });
  await new Promise(res => apps.listen(APPS, '127.0.0.1', res));
  cli(['link-split', 'Sherry'], { APP_URL: `http://127.0.0.1:${APPS}/split`, APP_KEY: 'key-split' });
  cli(['link-budget', 'Sherry'], { APP_URL: `http://127.0.0.1:${APPS}/budget`, APP_KEY: 'key-budget' });
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  const r = await call('/api/login', { name: 'Sherry', password: 'correct horse' }); cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  await call('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });   // these are the “Jar” tests; new homes start on “Jarvis” (jarvis.test.js)
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); apps.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('an expense by voice is read back, and only a yes adds it to Split it', async () => {
  let r = await heard('Jar, split 40 dollars for groceries with the house.');
  assert.match(r.say, /^Which group: House, or Trip\?/);   // "the house" is how people talk, not a group name
  r = await answer('House');
  assert.equal(r.say, 'Add 40 dollars for groceries to Split it, shared in House? Say yes or no.');
  assert.equal(calls.length, 0, 'nothing is sent before the yes');
  r = await answer('Yes.');
  assert.equal(r.say, 'Added 40 dollars for groceries to House in Split it');
  assert.deepEqual(calls.pop(), ['split', 'add_expense', { title: 'Groceries', amount: 40, group: 'House' }]);
  // a no leaves it
  r = await heard('Jar, split 12 50 for pizza with trip.');
  assert.equal(r.say, 'Add 12 dollars 50 for pizza to Split it, shared in Trip? Say yes or no.');
  r = await answer('No.'); assert.equal(r.say, 'Okay, I left it'); assert.equal(calls.length, 0);
});

test('cash goes to Budget it, and “I spent” asks which app', async () => {
  let r = await heard('Jar, I spent 12 dollars cash on lunch.');
  assert.equal(r.say, 'Add 12 dollars cash for lunch to Budget it? Say yes or no.');
  r = await answer('Yes'); assert.equal(r.say, 'Added 12 dollars for lunch to Budget it');
  assert.deepEqual(calls.pop(), ['budget', 'add_cash_purchase', { amount: 12, what: 'Lunch' }]);
  r = await heard('Jar, I spent 30 on takeout.');
  assert.equal(r.say, '30 dollars for takeout: shared in Split it, or cash in Budget it? Say split or cash.');
  r = await answer('cash');
  assert.equal(r.say, 'Add 30 dollars cash for takeout to Budget it? Say yes or no.');
  r = await answer('yes'); assert.equal(calls.pop()[1], 'add_cash_purchase');
});

test('a chore by voice: asks first, then Split it passes the turn on; a to-do with that name is ticked off', async () => {
  let r = await heard('Jar, I did the dishes.');
  assert.equal(r.say, 'Mark Dishes done in Split it? It’s Mo’s turn. Say yes or no.');
  r = await answer('yes');
  assert.equal(r.say, 'Marked Dishes done. Mo’s turn next');
  assert.deepEqual(calls.pop(), ['split', 'chore_done', { chore: 'Dishes', group: 'House' }]);
  r = await heard('Jar, mark the recycling done.');
  assert.equal(r.say, 'Mark Take out the recycling done in Split it? Say yes or no.');
  await answer('no');
  // not a chore: a to-do of yours
  await call('/api/op', { op: 'todo.add', args: { t: 'Water the plants', list: 'today' } });
  r = await heard('Jar, I watered the plants.');   // not how the sentence goes: nothing happens
  r = await heard('Jar, I finished water the plants.');
  assert.equal(r.say, 'Ticked off Water the plants');
  assert.ok((await state()).lists.today.find(x => x.t === 'Water the plants').d);
  r = await heard('Jar, I did the gardening.');
  assert.match(r.say, /couldn’t find a chore called gardening/);
  // questions about chores are answered from Split it (they used to be "I didn't get that")
  r = await heard('Jar, what are my chores?'); assert.equal(r.say, 'One chore is yours: Take out the recycling');
  r = await heard('Jar, whose turn is it for the dishes?'); assert.equal(r.say, 'It’s Mo’s turn for Dishes');
  r = await heard('Jar, is it my turn to take out the recycling?'); assert.equal(r.say, 'It’s your turn for Take out the recycling');
  r = await heard('Jar, whose turn is it to mow the lawn?'); assert.equal(r.say, 'I couldn’t find a chore called mow the lawn in Split it');
  // money between people is not recorded by voice, and "did Alex pay me" is a question, not a chore called "alex pay me"
  r = await heard('Jar, Alex paid me 50'); assert.match(r.say, /can’t record a payment between people by voice/);
  assert.deepEqual(C.parse('did Alex pay me', {}).what, 'money'); assert.equal(C.parse('did the dishes', {}).kind, 'chore'); assert.equal(C.parse('did you hear me', {}).kind, 'unknown');
  assert.deepEqual((({ heard, score, ...c }) => c)(C.parse('add 15 dollars for coffee', {})), { kind: 'spend', amount: 15, what: 'coffee', app: null, group: null });
  for (const s of ['is rent paid', 'when’s rent due', 'did I pay rent']) assert.equal(C.parse(s, {}).what, 'bills', s);
  assert.equal(C.parse('I paid 60 for gas', {}).kind, 'spend');
});

test('when do I get paid: the payday from Budget it and the shifts since the last one', async () => {
  await call('/api/op', { op: 'settings.set', args: { key: 'rate', value: 20 } });
  await call('/api/op', { op: 'shift.add', args: { date: day(-3), start: '09:00', end: '17:00' } });
  await call('/api/op', { op: 'shift.add', args: { date: day(2), start: '09:00', end: '13:00' } });
  const r = await heard('Jar, when do I get paid?');
  assert.match(r.say, /^Payday is \w+day the \d+(st|nd|rd|th), in 6 days\. Last time it was about 1,413 dollars\. Since your last payday you’ve worked 8 hours, with 4 more hours on your schedule before then\. At 20 dollars an hour that’s about 240 dollars before tax\.$/);
});

test('can I afford it: Budget it’s answer, said in a sentence', async () => {
  const p = t => { const { score, heard, ...c } = C.parse(t, {}); return c; };
  assert.deepEqual(p('can I afford 300'), { kind: 'ask', what: 'afford', amount: 300 });
  assert.deepEqual(p('can I afford a 200 dollar jacket'), { kind: 'ask', what: 'afford', amount: 200 }, 'the jacket used to get the weather');
  assert.deepEqual(p('can I afford to spend three hundred and fifty'), { kind: 'ask', what: 'afford', amount: 350 });
  assert.deepEqual(p('can I afford it'), { kind: 'ask', what: 'money' });
  let r = await heard('Jar, can I afford 80?');
  assert.equal(r.say, 'Yes, comfortably. After it, the lowest your chequing gets is 400 dollars, today');
  r = await heard('Jar, can I afford 300?');
  assert.match(r.say, /^Yes, but it gets tight\. Your chequing would dip to 50 dollars on \w+day$/);
  r = await heard('Jar, can I afford two thousand?');
  assert.match(r.say, /^Not without going below zero\. Your chequing would be at minus 2,500 dollars on \w+ \d+(st|nd|rd|th)$/);
  // the sun, from the same weather the screen shows ("what time does the sun rise" used to say the time now)
  r = await heard('Jar, when is sunset?'); assert.equal(r.say, 'Sunset is at 4:44 PM today');
  r = await heard('Jar, what time does the sun rise?'); assert.equal(r.say, 'Sunrise is at 6:56 AM today');
});

test('an app that stops taking the key, or stops answering, gets a heads-up in the Inbox that goes away when it’s back', async () => {
  mode.budget = 'key';
  let x = await until(async () => (await state()).inbox.find(i => i.key === 'app:budget'));
  assert.ok(x, 'a heads-up for the key'); assert.equal(x.t, 'Budget it stopped accepting Home it’s key'); assert.match(x.note, /\.\/apps link YOURNAME/); assert.equal(x.from, 'Home it');
  mode.budget = 'ok';
  assert.ok(await until(async () => !(await state()).inbox.some(i => i.key === 'app:budget')), 'gone once it answers');
  mode.split = 'down';
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!(await state()).inbox.some(i => i.key === 'app:split'), 'not straight away: it may be restarting');
  x = await until(async () => (await state()).inbox.find(i => i.key === 'app:split'));
  assert.ok(x); assert.equal(x.t, 'Split it isn’t answering'); assert.equal(x.kind, 'info');
  assert.equal((await state()).inbox.filter(i => i.key === 'app:split').length, 1, 'once');
  mode.split = 'ok';
  assert.ok(await until(async () => !(await state()).inbox.some(i => i.key === 'app:split')));
});

test('"am I working now" is about now, "do I work today" about today, and tomorrow’s date is tomorrow’s', async () => {
  // (shifts from the payday test above: three days ago and in two days; none today)
  let r = await heard('Jar, am I working now?'); assert.match(r.say, /^Not right now\. Next work is \w+ at 9 AM$/);
  r = await heard('Jar, do I work today?'); assert.match(r.say, /^No work today\. Next work is \w+ at 9 AM$/);
  // a shift that is on now: it started an hour ago, on whatever day that was, and runs two hours
  const st = new Date(Date.now() - 3600e3), hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const add = await call('/api/op', { op: 'shift.add', args: { date: ymd(st), start: hm(st), end: hm(new Date(st.getTime() + 2 * 3600e3)) } }); assert.equal(add.status, 200, JSON.stringify(add.json));
  // it used to say the shift after this one ("You work Thursday, 9 AM to 5 PM")
  r = await heard('Jar, am I working now?'); assert.match(r.say, /^You’re at work until \d/);
  r = await heard('Jar, am I working today?'); assert.match(r.say, /^You’re at work until \d/);
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  r = await heard('Jar, what’s the date tomorrow?'); assert.equal(r.say, 'Tomorrow is ' + tm.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }));   // it said today's
  r = await heard('Jar, what day is tomorrow?'); assert.match(r.say, /^Tomorrow is \w+day, \w+ \d+$/);
  const wd = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][(new Date().getDay() + 3) % 7], d3 = new Date(); d3.setDate(d3.getDate() + 3);
  // more about the shift: when it ends, how long it is, the weekend, the next day off, holidays
  r = await heard('Jar, what time do I finish?'); assert.match(r.say, /^You finish at \d/);   // it used to say the time now
  r = await heard('Jar, when do I finish tomorrow?'); assert.equal(r.say, 'No work tomorrow');
  r = await heard('Jar, how long is my shift?'); assert.match(r.say, /^(2 hours today, \d|No work today$)/);   // (no work today: the shift on now began before midnight)
  r = await heard('Jar, when is my next day off?'); assert.match(r.say, /^(Your next day off is tomorrow|You’re off today)$/);
  r = await heard('Jar, do I work this weekend?'); assert.match(r.say, /^(You work (today|tomorrow|Saturday|Sunday) \d|No work (this weekend|today)$)/);
  r = await heard('Jar, when is the next holiday?'); assert.match(r.say, /^The next holiday is [A-Z].+, (today|tomorrow|\w+day, \w+ \d+)$/);
  r = await heard('Jar, is today a holiday?'); assert.match(r.say, /^(Yes, today is |No\. The next holiday is )/);
  r = await heard('Jar, what is the date on ' + wd + '?'); assert.equal(r.say, wd[0].toUpperCase() + wd.slice(1) + ' is ' + d3.toLocaleDateString('en-CA', { month: 'long', day: 'numeric' }));
});

test('money questions get their own answers, not the same two totals', async () => {
  const say = async t => (await heard('Jar, ' + t)).say;
  // Split it, person by person (the fake Split it says Mo owes $40)
  assert.equal(await say('who owes me money?'), 'Mo owes you $40.00');
  assert.equal(await say('how much does Mo owe me?'), 'Mo owes you $40.00');
  assert.equal(await say('does Jo owe me anything?'), 'Nothing is owed between you and Jo in Split it');
  assert.equal(await say('how much do I owe?'), 'You don’t owe anyone');
  // Budget it's budgets and the month so far
  assert.equal(await say('am I over budget?'), 'You’re over in Dining out. $1,107.83 left of $3,030.00 this month');
  assert.equal(await say('how much is left in my grocery budget?'), 'Groceries: $144.27 spent of $300.00, $155.73 left');
  assert.equal(await say('am I over my dining budget?'), 'Dining out: $291.10 spent of $250.00, $41.10 over');
  assert.equal(await say('how much is left in my pet budget?'), 'There’s no budget for pet. Your budgets are Dining out, Groceries, Home & bills');
  assert.equal(await say('how much did I spend this month?'), 'You’ve spent $2,301.07 this month');
  assert.equal(await say('how much did I spend on groceries?'), 'You’ve spent $144.27 on Groceries this month');
  assert.equal(await say('what did I spend on coffee this month?'), 'You’ve spent $63.85 on Coffee this month');
  // "did I get paid" is about pay (it was taken for a chore), and the last pay was 8 days ago
  assert.match(await say('did I get paid?'), /^Not lately\. Your last pay came in on \w+day the \d+(st|nd|rd|th)\. Payday is \w+day the \d+(st|nd|rd|th), in 6 days\. Last time it was about 1,413 dollars\.$/);
  // the plain questions still get the totals
  assert.match(await say('how much money do I have?'), /^Split it: \$40\.00 owed to you in total\. Budget it: \$500\.00 safe to spend$/);
  // an app that can't be reached says so
  mode.split = 'down'; assert.equal(await say('who owes me money?'), 'I can’t reach Split it right now'); mode.split = 'ok';
});
