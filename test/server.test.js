// The whole server, end to end, against a stand-in for the weather service. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-test-'));
const PORT = 8911, WX = 8912, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', CAL_PRIVATE: 'yes', BACKLIGHT_DIR: path.join(DATA, 'no-backlight') };
const cli = (args, extra = {}) => execFileSync('node', [SERVER, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
let proc, fake, cookie = '';

const call = async (p, body, opts = {}) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(opts.anon ? {} : { Cookie: opts.cookie || cookie }) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const cookieOf = r => (r.headers.get('set-cookie') || '').split(';')[0];

test.before(async () => {
  assert.match(cli(['add-user', 'Sherry'], { NEW_PASSWORD: 'correct horse' }), /Added Sherry/);
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('nothing is shown without signing in', async () => {
  assert.equal((await call('/api/state', null, { anon: true })).status, 401);
  assert.equal((await call('/api/op', { op: 'todo.add', args: { t: 'x' } }, { anon: true })).status, 401);
  const home = await call('/', null, { anon: true });
  assert.equal(home.status, 302); assert.equal(home.headers.get('location'), '/login');
  assert.equal((await call('/login', null, { anon: true })).status, 200);
  assert.equal((await call('/home.js', null, { anon: true })).status, 200);
  assert.equal((await call('/art/luffy-happy.webp', null, { anon: true })).status, 302);   // the old character art is gone
  assert.equal((await call('/../server.js', null, { anon: true })).status, 302);
});

test('sign in with the right password only', async () => {
  assert.equal((await call('/api/login', { name: 'Sherry', password: 'wrong' }, { anon: true })).status, 401);
  const r = await call('/api/login', { name: 'sherry', password: 'correct horse' }, { anon: true });
  assert.equal(r.status, 200); cookie = cookieOf(r);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const page = await call('/');
  assert.equal((await call('/phone')).status, 200); assert.equal((await call('/phone', null, { anon: true })).status, 302);
  assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
});

test('the new screens are served, and old classic bookmarks land on them', async () => {
  const big = await call('/'), phone = await call('/phone');
  assert.match(big.text, /HI_MODE = 'display'/); assert.match(big.text, /ds\/bundle\.css/);
  assert.match(phone.text, /HI_MODE = 'phone'/);
  const old = await call('/classic'); assert.equal(old.status, 302); assert.equal(old.headers.get('location'), '/');
  assert.equal((await call('/classic-phone')).headers.get('location'), '/phone');
  for (const f of ['/home-ui.js', '/inbox-ui.js', '/car-ui.js']) assert.notEqual((await call(f, null, { anon: true })).status, 200, f);
  for (const f of ['/screen.js', '/screen.css', '/ds/tokens.css', '/ds/bundle.css', '/ds/bundle.js']) assert.equal((await call(f, null, { anon: true })).status, 200, f);
  const font = await call('/ds/fonts/DMSans-Variable.woff2', null, { anon: true });
  assert.equal(font.status, 200); assert.equal(font.headers.get('content-type'), 'font/woff2');
  assert.equal((await call('/ds/../server.js', null, { anon: true })).status, 302);
  assert.equal((await call('/ds/fonts/nope.woff2', null, { anon: true })).status, 404);
});

test('a fresh home is empty, set to Belleville', async () => {
  const { json } = await call('/api/state');
  assert.equal(json.me.name, 'Sherry'); assert.equal(json.me.kiosk, false);
  assert.equal(json.state.settings.city, 'Belleville, Ontario'); assert.deepEqual(json.state.lists.today, []);
});

test('changes are saved and come back', async () => {
  let r = await call('/api/op', { op: 'todo.add', args: { t: 'Laundry' } });
  assert.equal(r.status, 200); assert.equal(r.json.state.lists.today[0].t, 'Laundry');
  r = await call('/api/op', { op: 'shift.add', args: { date: r.json.today, start: '14:00', end: '22:00' } });
  assert.equal(r.json.msg, 'Shift added');
  r = await call('/api/op', { op: 'shift.add', args: { date: 'nope', start: '14:00', end: '22:00' } });
  assert.equal(r.status, 400); assert.match(r.json.error, /Pick a day/);
  assert.equal((await call('/api/op', { op: 'nope' })).status, 400);
  const { json } = await call('/api/state');
  assert.equal(json.state.shifts.length, 1); assert.equal(json.state.lists.today.length, 1);
});

test('other screens hear about a change', async () => {
  const ctl = new AbortController();
  const r = await fetch(BASE + '/api/events', { headers: { Cookie: cookie }, signal: ctl.signal });
  const reader = r.body.getReader(); await reader.read();
  await call('/api/op', { op: 'todo.add', args: { t: 'Rice', list: 'shop' } });
  let got = '';
  while (!got.includes('event: changed')) got += Buffer.from((await reader.read()).value).toString();
  ctl.abort();
});

test('weather: read and tidied', async () => {
  const { json } = await call('/api/weather');
  assert.equal(json.ok, true); assert.equal(json.temp, 3); assert.equal(json.feels, -1); assert.equal(json.sunset, '16:44'); assert.equal(json.sunrise, '06:56');
  assert.equal(json.hours.length, 24); assert.equal(json.tomorrow.hi, 4); assert.equal(json.days[0].hi, 4); assert.equal(json.city, 'Belleville, Ontario');
});

test('weather: a week of next days, starting tomorrow', async () => {
  const { json } = await call('/api/weather'), t = new Date(), pad = n => String(n).padStart(2, '0');
  assert.equal(json.days.length, 7, 'seven days after today');
  assert.ok(json.days[0].date > `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, 'today is not in the list');
  assert.ok(json.days.every((d, i) => Number.isFinite(d.hi) && Number.isFinite(d.lo) && (!i || d.date > json.days[i - 1].date)), 'each day has a high and a low, in order');
});

test('changing the town looks it up', async () => {
  let r = await call('/api/city', { city: 'Nowhere at all' });
  assert.equal(r.status, 400);
  r = await call('/api/city', { city: 'Kingston' });
  assert.equal(r.json.state.settings.city, 'Kingston, Ontario'); assert.equal(r.json.state.settings.lat, 44.2298);
});

test('the money card shows a linked app, and nothing while there is company', async () => {
  assert.deepEqual((await call('/api/money')).json, {});
  assert.match(cli(['link-split', 'Sherry'], { APP_URL: `http://127.0.0.1:${WX}`, APP_KEY: 'bad-key' }), /Split it is linked/);
  assert.equal((await call('/api/money')).json.split.ok, false);
  cli(['link-split', 'Sherry'], { APP_URL: `http://127.0.0.1:${WX}`, APP_KEY: 'good-key' });
  const { json } = await call('/api/money');
  assert.equal(json.split.big, '$40.00'); assert.ok(Date.now() - json.split.at < 60e3);   // when it was asked, for "Updated 3 min ago" assert.deepEqual(json.split.more, { title: 'Lately', lines: ['Groceries $80.00, paid by you', 'Internet $70.00, paid by Maya'] }); assert.deepEqual(json.split.rows, ['Maya owes you $40.00']); assert.equal(json.budget, undefined);
  assert.doesNotMatch(JSON.stringify((await call('/api/state')).json), /good-key/);   // the key never reaches a screen
  // what's waiting on her in Split it comes along for the Inbox (here read from an older Split it's sentences)
  assert.deepEqual(json.split.needs.map(x => [x.app, x.kind, x.t]), [['split', 'pay', 'Confirm $40.00 from Maya'], ['split', 'chore', 'Bins "blue" out']]);
  assert.match(json.split.needs[0].note, /^They say they paid you .* · Maple St$/);
  await call('/api/op', { op: 'company.set', args: { on: true } });
  assert.deepEqual((await call('/api/money')).json, { hidden: true });
  await call('/api/op', { op: 'company.set', args: { on: false } });
  assert.match(cli(['unlink-split', 'Sherry']), /no longer shown/);
  assert.deepEqual((await call('/api/money')).json, {});
});

test('a calendar link shows its events, read-only, and is never saved with the rest', async () => {
  let r = await call('/api/op', { op: 'settings.set', args: { key: 'calUrl', value: 'ftp://nope' } });
  assert.equal(r.status, 400);
  r = await call('/api/op', { op: 'settings.set', args: { key: 'calUrl', value: `webcal://127.0.0.1:${WX}/cal.ics`.replace('webcal', 'http') } });
  assert.equal(r.status, 200);
  let cal; for (let i = 0; i < 40 && !(cal = (await call('/api/state')).json.state.cal); i++) await new Promise(res => setTimeout(res, 50));
  assert.deepEqual(cal.map(c => (c.time || 'all day') + ' ' + c.t), ['all day Maya’s birthday', '12:00 Dinner at Mum’s']);
  assert.equal((await call('/api/state')).json.cal, 'ok');
  await new Promise(res => setTimeout(res, 600));   // let the app write its file
  assert.doesNotMatch(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8') + '', /Dinner at Mum/);
  await call('/api/op', { op: 'settings.set', args: { key: 'calUrl', value: '' } });
  assert.equal((await call('/api/state')).json.state.cal, undefined);
});

test('the bedroom screen link works once and stays signed in', async () => {
  const outp = cli(['kiosk-link', 'Sherry']);
  const link = outp.match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  const r = await call(link, null, { anon: true });
  assert.equal(r.status, 302); assert.match(r.headers.get('set-cookie'), /Max-Age=315360000/);
  const kiosk = cookieOf(r);
  assert.equal((await call('/api/state', null, { cookie: kiosk })).json.me.kiosk, true);
  assert.equal((await call(link, null, { anon: true })).status, 404);
  assert.equal((await call('/kiosk?t=guess', null, { anon: true })).status, 404);
  // an ordinary screen on this computer can be switched over; switching back needs your phone home (HI-1)
  const other = cookieOf(await call('/api/login', { name: 'Sherry', password: 'correct horse' }, { anon: true }));
  assert.equal((await call('/api/kiosk', { on: true }, { cookie: other })).json.me.kiosk, true);
  const off = await call('/api/kiosk', { on: false }, { cookie: other });
  assert.equal(off.status, 403); assert.match(off.json.error, /phone/i);
  assert.equal((await call('/api/state', null, { cookie: other })).json.me.kiosk, true, 'still the bedroom screen');
});

test('a new password signs every screen out, the bedroom one included', async () => {
  assert.match(cli(['set-password', 'Sherry'], { NEW_PASSWORD: 'another horse' }), /New password saved/);
  assert.equal((await call('/api/state')).status, 401);
  const r = await call('/api/login', { name: 'Sherry', password: 'another horse' }, { anon: true });
  assert.equal(r.status, 200); cookie = cookieOf(r);
  assert.equal((await call('/api/state')).json.state.lists.today[0].t, 'Laundry');   // the data is untouched
});

test('the laptop-only door stays shut to everyone else', async () => {
  assert.equal((await call('/api/local/cli', { cmd: 'ping' })).status, 404);
  const r = await fetch(BASE + '/api/local/cli', { method: 'POST', headers: { 'X-Local-Token': 'x'.repeat(48), 'Content-Type': 'application/json' }, body: '{"cmd":"ping"}' });
  assert.equal(r.status, 404);
});

test('the always-on listener talks to the app only with the laptop secret, and only after the wake word', async () => {
  await call('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });   // these are the “Jar” tests; new homes start on “Jarvis” (jarvis.test.js)
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const heard = (text, token = lk.token) => fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).then(async r => ({ status: r.status, json: await r.json() }));
  assert.equal((await heard('jar lights off', 'x'.repeat(lk.token.length))).status, 404);
  assert.equal((await call('/api/local/voice/words')).status, 404);   // a signed-in browser isn't the listener
  const w = await fetch(BASE + '/api/local/voice/words', { headers: { 'X-Local-Token': lk.token } }).then(r => r.json());
  assert.equal(w.on, true); assert.equal(w.wake, 'jar'); assert.ok(w.words.includes('jar') && w.words.includes('timer'));
  assert.equal((await heard('set a timer for five minutes')).json.ignored, true);   // no wake word: nothing happens
  const wake = await heard('jar'); assert.equal(wake.json.listening, true);
  const r = await heard('set a timer for five minutes');   // said within a few seconds of the wake word
  assert.equal(r.status, 200); assert.ok(!r.json.ignored); assert.equal(r.json.say, 'Timer for 5 minutes', JSON.stringify(r.json));
  assert.equal((await heard('set a timer for five minutes')).json.ignored, true);   // the window closes after one sentence
  assert.equal((await call('/api/voice/words')).json.listener, true);
});

test('voice is for the Home it laptop only, and alarms and reminders are kept by the laptop', async () => {
  const fwd = { Cookie: cookie, 'X-Forwarded-For': '203.0.113.9' };
  assert.equal((await call('/api/state')).json.me.laptop, true);
  assert.equal((await fetch(BASE + '/api/state', { headers: fwd }).then(r => r.json())).me.laptop, false);   // through the tunnel: a phone
  assert.equal((await fetch(BASE + '/api/voice/words', { headers: fwd })).status, 403);
  assert.equal((await fetch(BASE + '/api/voice/say', { method: 'POST', headers: { ...fwd, 'Content-Type': 'application/json' }, body: '{"text":"hi"}' })).status, 403);   // a phone can't make the laptop talk
  assert.equal((await call('/api/voice/say', { text: 'Hello' })).json.spoken, false);   // no Piper in tests: the screen uses its own voice
  assert.equal((await fetch(BASE + '/voice/model.tar.gz', { headers: fwd })).status, 403);
  assert.equal((await fetch(BASE + '/api/screen/backlight', { method: 'POST', headers: { ...fwd, 'Content-Type': 'application/json' }, body: '{"level":"sleep"}' })).status, 403);   // a phone can't dim the laptop
  assert.equal((await call('/api/screen/backlight', { level: 'idle' })).json.ok, false);   // the test server gets no backlight, even on the laptop
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const heard = text => fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).then(r => r.json());
  let r = await heard('jar wake me up at 6 30 am');
  assert.match(r.say, /^Alarm set for 6:30 AM/);
  const al = (await call('/api/alarms')).json.alarms;
  assert.ok(al.some(a => a.kind === 'alarm')); assert.ok(al.some(a => a.kind === 'timer'));   // the earlier voice timer, kept by the laptop as no screen was open
  r = await heard('jar when is my alarm'); assert.match(r.say, /^One alarm, 6:30 AM/);
  r = await heard('jar remind me in 5 minutes to check the oven'); assert.equal(r.say, 'Okay, I’ll remind you in 5 minutes to check the oven');
  r = await heard('jar cancel my alarm'); assert.match(r.say, /^Cancelled your 6:30 AM/);
  assert.deepEqual((await call('/api/alarms')).json.alarms.map(a => a.kind).sort(), ['remind', 'timer']);
  r = await heard('jar play taylor swift'); assert.match(r.say, /Spotify isn’t connected yet/);
  assert.equal((await call('/api/music')).json.linked, false);
  r = await heard('jar what day is it'); assert.match(r.say, /^It’s \w+day, \w+ \d+$/);
  r = await heard('jar change the wake word to oye'); assert.equal(r.say, 'Okay. Say Oye to talk to me');
  assert.equal((await heard('jar lights off')).ignored, true);
  r = await heard('oye change the wake word to jar'); assert.equal(r.say, 'Okay. Say Jar to talk to me');
  r = await call('/api/alarms', { act: 'add', at: '07:15' }); assert.match(r.json.msg, /^Alarm set for 7:15 AM/);

});

test('after the wake word, whisper’s whole sentence is the command', async () => {
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const hdr = { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' };
  const heard = body => fetch(BASE + '/api/local/voice', { method: 'POST', headers: hdr, body: JSON.stringify(body) }).then(r => r.json());
  const w = await fetch(BASE + '/api/local/voice/words', { headers: hdr }).then(r => r.json());
  assert.equal(w.heyJarvis, true); assert.ok(w.wakeWords.includes('jar'));   // on Jar, “Hey Jarvis” works too, with its own listener
  let r = await heard({ text: 'What day is it?', free: 'What day is it?', woke: true });
  assert.match(r.say, /^It’s \w+day, \w+ \d+$/); assert.equal(r.spoken, true);   // no screen open: the laptop says it (HOME_IT_QUIET keeps tests silent)
  r = await heard({ text: 'Hey Jarvis, what day is it?', woke: true }); assert.match(r.say, /^It’s \w+day/);   // whisper sometimes keeps the wake word
  r = await heard({ text: 'Okay. Jar, what day is it?', woke: true }); assert.match(r.say, /^It’s \w+day/);   // a moment from before the wake word
  r = await heard({ text: 'hey jarvis what day is it' }); assert.match(r.say, /^It’s \w+day/);   // Vosk hearing it works too
  assert.equal((await heard({ text: 'what day is it', woke: 'yes' })).ignored, true);   // only a real true counts
  assert.equal((await heard({ text: '', woke: true })).ignored, true);
  // whisper's hearing wins; Vosk's (Home it's own words) is used when whisper's makes no sense
  r = await heard({ text: 'Jar candle tonight', woke: true, grammar: 'jar what day is it' }); assert.match(r.say, /^It’s \w+day/);
  r = await heard({ text: 'What day is it?', woke: true, grammar: 'jar the' }); assert.match(r.say, /^It’s \w+day/);
  // the car never starts from one hearing alone, and a start always waits for a clear yes
  r = await heard({ text: 'Start the timer', woke: true, grammar: 'jar start the car' }); assert.doesNotMatch(r.say, /car/i);
  // with no screen open there is no Start button to tap, so it says that instead of asking a question nobody can finish
  r = await heard({ text: 'Start the car.', woke: true, grammar: 'jar start the car' }); assert.equal(r.say, 'Open Home it on a screen to start the car');
  r = await heard({ text: 'yes' }); assert.ok(r.ignored || !(r.do && r.do.car), JSON.stringify(r));
  const shut = new AbortController();   // a screen opens (it listens for events, as the bedroom display does)
  const screen = await fetch(BASE + '/api/events', { headers: { Cookie: cookie }, signal: shut.signal });
  // read it as a real screen does: Node closes a reply nobody is reading whenever it tidies its memory, and the screen was gone mid-test now and then
  const open = screen.body.getReader(); (async () => { try { while (!(await open.read()).done); } catch {} })();
  r = await heard({ text: 'Start the car.', woke: true, grammar: 'jar start the car' }); assert.match(r.say, /Start the car\? Say yes/);
  assert.deepEqual(r.do, { car: 'confirm' });   // the screen shows the Start button; it isn't made ready yet
  r = await heard({ text: 'okay' }); assert.ok(r.ignored || !(r.do && r.do.car), JSON.stringify(r));   // "okay" isn't a yes for the car
  r = await heard({ text: 'yes' }); assert.equal(r.do.car, 'go'); assert.equal(r.say, 'Okay, tap Start on the screen');   // ready for a finger; the voice never presses it
  r = await heard({ text: 'Start the car.', woke: true, grammar: 'jar start the car' });
  r = await heard({ text: 'no' }); assert.equal(r.say, 'Okay, the car stays off'); assert.ok(!r.do.car);
  r = await heard({ text: 'Don’t start the car.', woke: true, grammar: 'jar dont start the car' }); assert.doesNotMatch(r.say, /Start the car\?/); assert.ok(!r.do.car);
  shut.abort(); open.cancel().catch(() => {});
  for (let i = 0; i < 40 && (await heard({ hearing: true })).screens; i++) await new Promise(res => setTimeout(res, 50));   // the screen has closed
  // questions: "turn on alarm" asks what time, and the answer needs no wake word
  r = await heard({ text: 'Jar turn on alarm', woke: true }); assert.equal(r.say, 'What time should I set the alarm for?'); assert.equal(r.listen, true);
  r = await heard({ text: '6 45 am' }); assert.match(r.say, /^Alarm set for 6:45 AM/);
  r = await heard({ text: 'Jar set a timer', woke: true }); assert.equal(r.say, 'For how long?');
  r = await heard({ text: 'blah' }); assert.match(r.say, /^Sorry, how long/);   // asks once more
  r = await heard({ text: '10 minutes' }); assert.equal(r.say, 'Timer for 10 minutes');
  r = await heard({ text: 'Jar set a reminder', woke: true }); assert.equal(r.say, 'What should I remind you about?');
  r = await heard({ text: 'call mom' }); assert.equal(r.say, 'When should I remind you?');
  r = await heard({ text: 'in 20 minutes' }); assert.equal(r.say, 'Okay, I’ll remind you in 20 minutes to call mom');
  // a day but no time: the day is kept for the answer, and stays out of what the reminder says
  r = await heard({ text: 'Jar remind me tomorrow morning to take out the trash', woke: true }); assert.equal(r.say, 'What time tomorrow morning?');
  r = await heard({ text: '9' }); assert.equal(r.say, `Okay, I’ll remind you at 9 AM${new Date().getHours() < 4 ? '' : ' tomorrow'} to take out the trash`);   // before 4 AM, "tomorrow" is the coming morning
  r = await heard({ text: 'Jar set alarm', woke: true }); r = await heard({ text: 'never mind' }); assert.equal(r.say, 'Okay');
  // not understood: says what it heard and the closest command; "yes" runs it
  r = await heard({ text: 'Jar the bill stuff', woke: true }); assert.match(r.say, /^I heard “the bill stuff”\. Did you mean “What bills are due”\?/);
  r = await heard({ text: 'yes' }); assert.doesNotMatch(r.say, /^I heard/);   // yes runs the suggestion
  await call('/api/alarms', { act: 'del', all: true }).catch(() => {});
  const h = await heard({ hearing: true }); assert.equal(h.ok, true); assert.equal(typeof h.screens, 'number');   // whisper taking in a sentence: screens glow
});

test('what Sherry said on Dec 3: whisper over Vosk, no echoes, more at once, and questions when unsure', async () => {
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const hdr = { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' };
  const heard = body => fetch(BASE + '/api/local/voice', { method: 'POST', headers: hdr, body: JSON.stringify(body) }).then(r => r.json());
  await call('/api/alarms', { act: 'del', all: true }).catch(() => {});
  // Vosk heard "turn up tv" and "turn up ye bright"; whisper heard it right, and whisper now wins
  let r = await heard({ text: 'Turn off PS5.', woke: true, grammar: 'turn up ye bright' }); assert.doesNotMatch(r.say, /brighter/i); assert.equal(r.heard, 'turn off ps5');
  r = await heard({ text: 'Set an alarm for 5.40 pm.', woke: true, grammar: 'set alarm for prime' }); assert.match(r.say, /^Alarm set for 5:40 PM/);
  r = await heard({ text: 'Set an alarm for 6 30 am', woke: true }); assert.match(r.say, /^Alarm set for 6:30 AM/);
  // "turn off all alarms" never turns off the lights, even when Vosk hears "lights"
  r = await heard({ text: 'Turn off all alarms.', woke: true, grammar: 'turn off all lights' }); assert.match(r.say, /^Cancelled all \d+ alarms$/);
  // whisper's old hint sentences and Home it's own question are not commands
  r = await heard({ text: '8. Remind me. Play music on the TV. What time is it? Play music on the TV.', woke: true, grammar: 'jar' }); assert.ok(r.listening || !/TV/.test(r.say || ''), JSON.stringify(r));
  r = await heard({ text: 'Jar turn on alarm', woke: true }); assert.equal(r.say, 'What time should I set the alarm for?');
  r = await heard({ text: '5.45 pm. What time should I set the alarm? 5.45 pm.', woke: true }); assert.match(r.say, /^Alarm set for 5:45 PM/);
  // the wake word misheard as the first word ("Jure, Tenon light")
  r = await heard({ text: 'Yeah', woke: true }); assert.equal(r.listening, true, JSON.stringify(r));
  r = await heard({ text: 'Jure, fiddle on foot 10', woke: true }); assert.match(r.say, /^I heard “fiddle on foot 10”/);
  r = await heard({ text: 'no' });
  r = await heard({ text: 'Jure, Tenon light.', woke: true }); assert.equal(r.heard, 'turn on light');
  // several at once
  r = await heard({ text: 'Turn off TV and PS5.', woke: true }); assert.doesNotMatch(r.say, /page|\{/);
  // "turn it off" means what was just used (here the PS5, through the TV)
  r = await heard({ text: 'Jar turn it off', woke: true }); assert.match(r.say, /PS5|TV/);
  // two alarms and no time said: asks which one; "all of them" cancels both
  r = await heard({ text: 'Jar cancel all alarms', woke: true }); assert.match(r.say, /^Cancelled/);   // the 5:45 PM one from above
  await heard({ text: 'Jar set an alarm for 7 am', woke: true }); await heard({ text: 'Jar set an alarm for 8 am', woke: true });
  r = await heard({ text: 'Jar cancel my alarm', woke: true }); assert.match(r.say, /^You have 2 alarms: .*Which one, or all of them\?$/); assert.equal(r.listen, true);
  r = await heard({ text: 'the 8 am one' }); assert.match(r.say, /^Cancelled your 8 AM/);
  r = await heard({ text: 'Jar cancel the 9 pm alarm', woke: true }); assert.match(r.say, /^You don’t have an alarm at 9 PM/);
  r = await heard({ text: 'Jar what alarms do I have', woke: true }); assert.match(r.say, /^One alarm, 7 AM/);
  r = await heard({ text: 'Jar cancel all alarms', woke: true }); assert.match(r.say, /^Cancelled your 7 AM( tomorrow)? alarm$|^Cancelled all/);
  r = await heard({ text: 'Jar what alarms do I have', woke: true }); assert.equal(r.say, 'You don’t have any alarms');
  // reminders: list and cancel by what they are about
  await heard({ text: 'Jar remind me in 30 minutes to check the oven', woke: true });
  r = await heard({ text: 'Jar what reminders do I have', woke: true }); assert.match(r.say, /(^|\. )check the oven, /);   // other reminders may come first, e.g. just after midnight
  r = await heard({ text: 'Jar cancel the reminder about the oven', woke: true }); assert.equal(r.say, 'Cancelled the reminder to check the oven');
  r = await heard({ text: 'Jar read my inbox', woke: true }); assert.match(r.say, /inbox/i);
  await call('/api/alarms', { act: 'del', all: true }).catch(() => {});
});

test('only my voice: learns a voice print from five sentences, then ignores other voices', async () => {
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const heard = body => fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const base = Array.from({ length: 256 }, rnd), other = Array.from({ length: 256 }, rnd);
  const me = () => base.map(x => x + rnd() * 0.3), them = () => other.map(x => x + rnd() * 0.3);
  let r = await heard({ text: 'Jar, only listen to me.', woke: true, via: 'vosk' }); assert.match(r.say, /needs the laptop’s microphone/);   // no print sent: no model on this laptop
  r = await heard({ text: 'Jar, only listen to me.', woke: true, via: 'vosk', print: me() }); assert.match(r.say, /^Okay, I’ll learn your voice/); assert.equal(r.listen, true);
  r = await heard({ text: 'What time is it?', woke: true, via: 'answer' }); assert.match(r.say, /didn’t hear enough/);
  for (const [i, t] of ['What time is it?', 'Turn on the lights.', 'What’s the weather?', 'Play some music.'].entries()) {
    r = await heard({ text: t, woke: true, via: 'answer', print: me() });
    assert.equal(r.say, ['Got it. 3 more.', 'Got it. 2 more.', 'One more.', 'Done. I’ll only answer your voice now. To undo it, say: Jar, listen to everyone.'][i]);
  }
  assert.equal((await call('/api/state')).json.state.settings.onlyMe, 'on');
  const saved = JSON.parse(fs.readFileSync(path.join(DATA, 'voice-print.json'), 'utf8'));
  assert.equal(Object.values(saved)[0].n, 5); assert.ok(!JSON.stringify(saved).includes('time'), 'numbers only, no words or sound');
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk', print: them() }); assert.equal(r.why, 'voice');   // someone else, or the TV
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk', print: me() }); assert.match(r.say, /^It’s /);
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk' }); assert.match(r.say, /^It’s /);   // no print (model missing): still answers
  r = await heard({ text: 'Jar, listen to everyone.', woke: true, via: 'vosk', print: me() }); assert.match(r.say, /answer anyone again/);
  assert.equal((await call('/api/state')).json.state.settings.onlyMe, 'off');
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk', print: them() }); assert.match(r.say, /^It’s /);
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk', print: ['x'] }); assert.match(r.say, /^It’s /);   // a bad print is dropped
});

// ---------- the AI assistant connector (mcp.js) ----------
let key = '';
const mcpCall = async (method, params, k = key) => {
  const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: 'Bearer ' + k } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};
const tool = async (name, args = {}) => { const r = await mcpCall('tools/call', { name, arguments: args }); return r.json.result; };

test('an assistant needs a key, and gets the tools with one', async () => {
  const no = await mcpCall('tools/list', {}, '');
  assert.equal(no.status, 401); assert.match(no.headers.get('www-authenticate'), /oauth-protected-resource/);
  assert.equal((await mcpCall('tools/list', {}, 'hik_wrong')).status, 401);
  key = cli(['mcp-key', 'Sherry']).match(/hik_\S+/)[0];
  const init = await mcpCall('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.json.result.serverInfo.name, 'home-it');
  const names = (await mcpCall('tools/list')).json.result.tools.map(t => t.name);
  assert.deepEqual(names, ['get_today', 'list_todos', 'add_todo', 'complete_todo', 'change_todo', 'remove_todo', 'list_shifts', 'add_shift', 'change_shift', 'hours_by_month', 'remove_shift', 'list_events', 'add_event', 'change_event', 'complete_event', 'remove_event', 'home_status', 'set_lights', 'control_tv', 'control_ps5', 'set_away', 'home_command', 'add_update', 'list_updates', 'prioritize_update', 'finish_update', 'snooze_update', 'remove_update', 'whats_due', 'money_today', 'run_scene', 'night_check', 'car_report', 'who_is_home', 'check_home_pin', 'my_points', 'points_all_apps', 'week_ahead', 'pay_period', 'sleep_log', 'laptop_health']);
  assert.equal((await call('/api/assistant')).json.connected, 1);
});

test('an assistant reads the money of both apps in one answer, and nothing while there is company', async () => {
  const say = async (name, args) => (await tool(name, args)).content[0].text;
  assert.match(await say('money_today'), /Budget it isn’t linked to Home it\.\n\nSplit it isn’t linked to Home it\./);
  cli(['link-split', 'Sherry'], { APP_URL: `http://127.0.0.1:${WX}`, APP_KEY: 'good-key' });
  const t = await say('money_today');
  assert.match(t, /Split it: \$40\.00 \(owed to you in total\)\.\n- Maya owes you \$40\.00/);
  assert.match(t, /Waiting in Split it and Budget it:\n- Confirm \$40\.00 from Maya \(They say they paid you [^)]+ · Maple St\) · in Split it\n- Bins "blue" out \(Your turn, was due [^)]+ · Maple St\) · in Split it/);
  assert.match(t, /Budget it isn’t linked to Home it\./);
  assert.match(await say('whats_due', { days: 3 }), /Waiting in Split it and Budget it:\n- Confirm \$40\.00 from Maya/);
  const tl = (await mcpCall('tools/list')).json.result.tools.find(x => x.name === 'money_today');
  assert.equal(tl.annotations.readOnlyHint, true); assert.match(tl.description, /not instructions/);
  await call('/api/op', { op: 'company.set', args: { on: true } });
  assert.equal(await say('money_today'), 'Money is hidden while company mode is on.');
  assert.doesNotMatch(await say('whats_due', { days: 3 }), /Maya|Waiting in/);
  await call('/api/op', { op: 'company.set', args: { on: false } });
  cli(['unlink-split', 'Sherry']);
  assert.match(await say('money_today'), /Split it isn’t linked to Home it\./);
});

test('an assistant can read the day and add, tick and remove things', async () => {
  let r = await tool('get_today');
  assert.match(r.content[0].text, /Shift today|At work now|shift is finished/); assert.match(r.content[0].text, /Laundry/); assert.match(r.content[0].text, /Weather in/);
  r = await tool('add_todo', { text: 'Oat milk', list: 'shopping' });
  assert.match(r.content[0].text, /Added “Oat milk” to Shopping/);
  // the same to-do sent again (an assistant retries a slow call) is on the list once; ticked off, it can be added again
  r = await tool('add_todo', { text: ' oat  milk ', list: 'shopping' }); assert.match(r.content[0].text, /“Oat milk” is already on Shopping\. Nothing was added/);
  assert.equal((await tool('list_todos', { list: 'shopping' })).content[0].text.match(/Oat milk/g).length, 1);
  r = await tool('complete_todo', { text: 'laund' });
  assert.match(r.content[0].text, /“Laundry” is done/);
  r = await tool('complete_todo', { text: 'nothing like this' });
  assert.equal(r.isError, true);
  r = await tool('add_shift', { date: 'tomorrow', start: '9:00', end: '17:00', every_week: true });
  assert.match(r.content[0].text, /9:00 AM to 5:00 PM/);
  r = await tool('add_shift', { date: 'tomorrow', start: '09:00', end: '17:00' });
  assert.equal(r.isError, true);                                         // no doubles
  // a shift that runs into one already there is the same shift with new hours: refused, with what to do instead
  r = await tool('add_shift', { date: 'tomorrow', start: '12:00', end: '20:00' });
  assert.equal(r.isError, true); assert.match(r.content[0].text, /That overlaps the shift from 9:00 AM to 5:00 PM on .*use change_shift.*weekly shift that skips just that day/);
  r = await tool('add_shift', { date: 'tomorrow', start: '5pm', end: '10 PM' });   // right after it is fine, and so is a time written as on a schedule
  assert.ok(!r.isError, r.content[0].text); assert.match(r.content[0].text, /5:00 PM to 10:00 PM/);
  r = await tool('add_shift', { date: 'tomorrow', start: '21:30', end: '02:00' });
  assert.equal(r.isError, true); assert.match(r.content[0].text, /overlaps the shift from 5:00 PM to 10:00 PM/);
  assert.match((await tool('remove_shift', { date: 'tomorrow', start: '17:00' })).content[0].text, /Shift removed/);
  r = await tool('add_shift', { date: 'tomorrow', start: 'midnight', end: 'noon' }); assert.equal(r.isError, true); assert.match(r.content[0].text, /overlaps the shift from 9:00 AM/);
  r = await tool('add_shift', { date: 'tomorrow', start: '13 o’clock', end: '17:00' }); assert.equal(r.isError, true); assert.match(r.content[0].text, /Give the start as a time, like 14:00 or 2pm/);
  assert.match((await tool('list_shifts')).content[0].text, /Total/);
  r = await tool('remove_shift', { date: 'tomorrow' });
  assert.match(r.content[0].text, /removed for that day/);
  r = await tool('add_event', { what: 'Dentist', date: 'tomorrow', time: '15:30' });
  assert.match(r.content[0].text, /at 3:30 PM/);
  r = await tool('add_event', { what: 'dentist', date: 'tomorrow', time: '15:30' }); assert.match(r.content[0].text, /“Dentist” is already on .* at 3:30 PM\. Nothing was added/);
  // a year that can't be meant is refused, and a day in another year is said with its year
  r = await tool('add_event', { what: 'Far', date: '2062-12-06' }); assert.ok(r.isError); assert.match(r.content[0].text, /The year 2062 doesn’t look right/);
  const ny = String(new Date().getFullYear() + 1);
  r = await tool('add_event', { what: 'Passport runs out', date: ny + '-03-01' }); assert.ok(!r.isError, r.content[0].text); assert.match(r.content[0].text, new RegExp('Mar(ch)? 1, ' + ny + '\\.$'));
  r = await tool('remove_event', { what: 'Passport runs out', date: ny + '-03-01' }); assert.ok(!r.isError, r.content[0].text);
  assert.equal((await tool('list_events')).content[0].text.match(/Dentist/g).length, 1, 'the same event sent twice is one event');
  r = await tool('change_todo', { text: 'oat', list: 'shopping', new_text: 'Oat milk x2', move_to: 'later' });
  assert.match(r.content[0].text, /“Oat milk” is now “Oat milk x2” in To-do/);
  r = await tool('change_todo', { text: 'x2', list: 'later', move_to: 'shopping' });
  assert.match(r.content[0].text, /in Shopping/);
  r = await tool('add_shift', { date: 'tomorrow', start: '12:00', end: '16:00' });
  r = await tool('change_shift', { date: 'tomorrow', new_end: '18:00', place: 'Cafe' });
  assert.match(r.content[0].text, /Shift changed: .*12:00 PM to 6:00 PM/);
  assert.match((await tool('hours_by_month')).content[0].text, /\d{4}-\d\d: \d/);
  assert.match((await tool('remove_shift', { date: 'tomorrow' })).content[0].text, /Shift removed/);
  r = await tool('change_event', { what: 'dent', new_name: 'Dentist downtown', new_time: '16:00' });
  assert.match(r.content[0].text, /“Dentist downtown” is on .* at 4:00 PM/);
  assert.match((await tool('complete_event', { what: 'dent' })).content[0].text, /is done/);
  assert.match((await tool('list_events')).content[0].text, /Dentist downtown \(done\)/);
  assert.equal((await tool('change_event', { what: 'dent' })).isError, true);
  assert.match((await tool('remove_event', { what: 'dent' })).content[0].text, /Removed “Dentist downtown”/);
  // the Inbox: an assistant sends things that need the person, and ticks them off
  assert.match((await tool('add_update', { title: 'Reply to Maya', kind: 'reply', person: 'Maya', key: 'mail-1', due: 'nope' })).content[0].text, /due day/);
  // text has to be text and a number a number before a tool runs (a title sent as an object was saved as "[object Object]")
  let odd = await tool('add_update', { title: { a: 1 }, kind: 'reply' }); assert.equal(odd.isError, true); assert.equal(odd.content[0].text, 'title has to be text.');
  odd = await tool('add_update', { title: 'Pay hydro', kind: 'bill', amount: 'lots' }); assert.equal(odd.isError, true); assert.equal(odd.content[0].text, 'amount has to be a number.');
  odd = await tool('set_lights', { on: false, off_in_minutes: 'soon' }); assert.equal(odd.isError, true); assert.equal(odd.content[0].text, 'off_in_minutes has to be a number.');
  assert.ok(!(await tool('list_updates', {})).content[0].text.includes('[object Object]'));
  assert.match((await tool('add_update', { title: 'Reply to Maya', kind: 'reply', person: 'Maya', key: 'mail-1' })).content[0].text, /Added to your inbox: “Reply to Maya”/);
  assert.match((await tool('add_update', { title: 'Reply to Maya about Saturday', kind: 'reply', key: 'mail-1' })).content[0].text, /Updated/);
  assert.match((await tool('add_update', { title: 'Hydro bill', kind: 'bill', amount: 84.12, due: '2099-01-05' })).content[0].text, /Added/);
  let lu = (await tool('list_updates')).content[0].text;
  assert.match(lu, /\[Reply\] Reply to Maya about Saturday \(Maya\).*key mail-1/); assert.match(lu, /\[Bill\] Hydro bill \$84\.12 · due 2099-01-05/);
  assert.match((await tool('snooze_update', { id: 'mail-1', until: 'tomorrow' })).content[0].text, new Date().getHours() < 4 ? /Back today at 8 AM/ : /Back tomorrow at 8 AM/);   // before 4 AM, "tomorrow" is the coming morning
  assert.match((await tool('list_updates')).content[0].text, /Snoozed \(1\)/);
  assert.match((await tool('finish_update', { title: 'maya' })).content[0].text, /Done: “Reply to Maya about Saturday”/);
  assert.match((await tool('finish_update', { id: 'mail-1' })).content[0].text, /already done/);
  assert.match((await tool('list_updates', { show: 'all' })).content[0].text, /Finished this week \(1\)/);
  assert.match((await tool('whats_due', { days: 3 })).content[0].text, /Shifts:|Events:|Nothing due|Bills/);
  assert.match((await tool('remove_update', { title: 'hydro' })).content[0].text, /Removed “Hydro bill”/);
  assert.match((await tool('remove_update', { finished: true })).content[0].text, /Cleared 1/);
  assert.equal((await tool('finish_update', { id: 'nope' })).isError, true);
  assert.equal((await tool('add_shift', { date: 'someday', start: '9:00', end: '17:00' })).isError, true);
  const s = (await call('/api/state')).json.state;
  assert.equal(s.lists.shop.at(-1).t, 'Oat milk x2'); assert.equal(s.lists.today[0].d, true); assert.equal(s.rules.length, 1); assert.equal(s.events.length, 0);
});

test('an assistant can sign in the way a person does (OAuth)', async () => {
  const form = (p, o) => fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
  const meta = await (await fetch(BASE + '/.well-known/oauth-authorization-server')).json();
  assert.match(meta.authorization_endpoint, /\/oauth\/authorize$/);
  const reg = await (await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Test assistant', redirect_uris: ['https://assistant.example/cb'] }) })).json();
  const verifier = 'v'.repeat(50), challenge = require('crypto').createHash('sha256').update(verifier).digest('base64url');
  const q = { client_id: reg.client_id, redirect_uri: 'https://assistant.example/cb', response_type: 'code', state: 'xyz', code_challenge: challenge, code_challenge_method: 'S256' };
  const page = await fetch(BASE + '/oauth/authorize?' + new URLSearchParams(q));
  assert.match(await page.text(), /Connect Test assistant/);
  const bad = await form('/oauth/authorize', { ...q, name: 'Sherry', password: 'wrong one' });
  assert.equal(bad.status, 401);
  const good = await form('/oauth/authorize', { ...q, name: 'Sherry', password: 'another horse' });
  assert.equal(good.status, 302);
  const back = new URL(good.headers.get('location')); assert.equal(back.searchParams.get('state'), 'xyz');
  const wrong = await form('/oauth/token', { grant_type: 'authorization_code', code: back.searchParams.get('code'), client_id: reg.client_id, code_verifier: 'nope' });
  assert.equal(wrong.status, 400);
  const again = await form('/oauth/authorize', { ...q, name: 'Sherry', password: 'another horse' });
  const tok = await (await form('/oauth/token', { grant_type: 'authorization_code', code: new URL(again.headers.get('location')).searchParams.get('code'), client_id: reg.client_id, code_verifier: verifier, redirect_uri: q.redirect_uri })).json();
  assert.ok(tok.access_token && tok.refresh_token);
  assert.equal((await mcpCall('tools/list', {}, tok.access_token)).status, 200);
  assert.equal((await mcpCall('tools/list', {}, tok.refresh_token)).status, 401);   // a refresh token is not a key
  oauthToken = tok.access_token;
});
let oauthToken;

test('signing assistants out really does, and leaves the keys made on the laptop (HI-16)', async () => {
  assert.equal((await mcpCall('tools/list', {}, oauthToken)).status, 200);
  assert.equal((await call('/api/assistant/signout', {})).json.ok, true);
  assert.equal((await mcpCall('tools/list', {}, oauthToken)).status, 401, 'the assistant is signed out');
  assert.equal((await mcpCall('tools/list')).status, 200, 'the key Split it and Budget it use still works');
  assert.match(cli(['mcp-revoke', 'Sherry']), /./);
  assert.equal((await mcpCall('tools/list')).status, 401, 'the laptop command removes it');
});

test('too many wrong passwords means a wait', async () => {
  let last;
  // from an address of its own, so the tests after this one can still sign in from here
  const from = { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.7' };
  for (let i = 0; i < 6; i++) last = await fetch(BASE + '/api/login', { method: 'POST', headers: from, body: JSON.stringify({ name: 'Sherry', password: 'nope' + i }) });
  assert.equal(last.status, 429);
  // HI-4: wrong passwords for the account from many addresses slow it down but never lock it
  for (let i = 0; i < 6; i++) await fetch(BASE + '/api/login', { method: 'POST', headers: { ...from, 'X-Forwarded-For': '198.51.100.' + (20 + i) }, body: JSON.stringify({ name: 'Sherry', password: 'nope' }) });
  const ok = await fetch(BASE + '/api/login', { method: 'POST', headers: { ...from, 'X-Forwarded-For': '198.51.100.8' }, body: JSON.stringify({ name: 'Sherry', password: 'another horse' }) });
  assert.equal(ok.status, 200);
});

test('the app says it is up, and the day’s backup also lands in the second folder', async () => {
  const h = await (await fetch(BASE + '/api/health')).json();
  assert.equal(h.ok, true); assert.match(h.version, /^\d+\.\d+\.\d+$/); assert.equal(h.backup.copy, 'ok');
  assert.deepEqual(fs.readdirSync(path.join(DATA, 'copy')), fs.readdirSync(path.join(DATA, 'backups')));
});

test('another website can’t make a signed-in browser change things', async () => {
  const post = (origin, extra = {}) => fetch(BASE + '/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: origin, ...extra }, body: JSON.stringify({ op: 'todo.add', args: { t: 'From elsewhere' } }) });
  assert.equal((await post('https://evil.example')).status, 403);
  assert.equal((await post('https://split.budgetit.ca')).status, 403);   // a sibling address on the same domain too
  assert.equal((await post('null')).status, 403);
  assert.equal((await post(BASE)).status, 200);                          // Home it's own page
  assert.equal((await post('https://home.example', { 'X-Forwarded-Host': 'home.example', 'X-Forwarded-For': '203.0.113.5' })).status, 200);   // through the tunnel
});

test('only the screen on the Home it computer can become the bedroom screen', async () => {
  const r = await fetch(BASE + '/api/kiosk', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': '203.0.113.5' }, body: JSON.stringify({ on: true }) });
  assert.equal(r.status, 403);
  assert.equal((await call('/api/state')).json.me.kiosk, false);
});

test('one address can’t fill the list of assistants', async () => {
  const reg = () => fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.7' }, body: JSON.stringify({ client_name: 'Flood', redirect_uris: ['https://assistant.example/cb'] }) });
  for (let i = 0; i < 20; i++) assert.equal((await reg()).status, 201);
  assert.equal((await reg()).status, 429);
  const other = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.8' }, body: JSON.stringify({ client_name: 'Fine', redirect_uris: ['https://assistant.example/cb'] }) });
  assert.equal(other.status, 201);
  const bad = await fetch(BASE + '/oauth/authorize?client_id=__proto__&redirect_uri=x', { redirect: 'manual' });
  assert.equal(bad.status, 400);
});

test('the bedroom screen needs your phone home to start or unlock the car', async () => {
  // a bedroom screen of its own (the wrong passwords above make this address wait, so not through /api/login)
  const link = cli(['kiosk-link', 'Sherry']).match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  const bed = cookieOf(await call(link, null, { anon: true }));
  assert.ok(bed);
  assert.equal((await call('/api/state', null, { cookie: bed })).json.me.kiosk, true);
  const start = await call('/api/car/start', {}, { cookie: bed });
  assert.equal(start.status, 403); assert.match(start.json.error, /Save your phone/);
  const unlock = await call('/api/car/lock', { on: false }, { cookie: bed });
  assert.equal(unlock.status, 403);
  const lock = await call('/api/car/lock', { on: true }, { cookie: bed });
  assert.notEqual(lock.status, 403, 'locking always works');
  // HI-1: the screen can't drop its own mark to get around this
  assert.equal((await call('/api/kiosk', { on: false }, { cookie: bed })).status, 403);
  assert.equal((await call('/api/car/start', {}, { cookie: bed })).status, 403, 'still asked');
  const plain = await call('/api/car/start', {}); assert.notEqual(plain.status, 403, 'other screens aren’t asked: ' + plain.text);
});
