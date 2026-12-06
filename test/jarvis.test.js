// v2.13.0: the wake word is "Jarvis" (one word), "Hey Jarvis" is trusted from its own listener, Home it never
// listens to itself, and silence or a string of numbers never becomes an alarm. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const C = require('../commands');

const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-jarvis-'));
const PORT = 8971, WX = 8972, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', CAL_PRIVATE: 'yes', BACKLIGHT_DIR: path.join(DATA, 'no-backlight') };
let proc, fake, cookie = '';
const call = async (p, body) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};
const local = (p, body) => { const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  return fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json()); };
const heard = body => local('/api/local/voice', body);
const start = async () => { proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res())); };
const stop = async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); };

test.before(async () => {
  execFileSync('node', [SERVER, 'add-user', 'Sherry'], { env: { ...env, NEW_PASSWORD: 'correct horse' }, encoding: 'utf8' });
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  await start();
  const r = await call('/api/login', { name: 'Sherry', password: 'correct horse' }); cookie = (r.headers.get('set-cookie') || '').split(';')[0];
});
test.after(async () => { await stop(); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('one word wakes it: “Jarvis, …”, and “Hey Jarvis, …” too', () => {
  for (const t of ['Jarvis, lights off', 'jarvis lights off', 'Hey Jarvis, lights off', 'Okay Jarvis lights off', 'Jervis lights off', 'Javis, lights off'])
    assert.deepEqual(C.wake(t, 'jarvis'), { woke: true, rest: 'lights off' }, t);
  for (const t of ['jar lights off', 'Jeff, lights off', 'lights off', 'the service is off'])
    assert.equal(C.wake(t, 'jarvis').woke, false, t);
  assert.equal(C.WAKE_NAMES.jarvis, 'Jarvis');
  // spellings the speech model doesn't know stay out of its word list (it complained about each one every five minutes)
  const v = C.vocab({});
  assert.ok(v.includes('jarvis'));
  for (const w of ['jarvas', 'javis', 'jarvus', 'paycheque', 'oclock']) assert.ok(!v.includes(w), w);
});

test('a new home listens for Jarvis, and the listener is told so', async () => {
  assert.equal((await call('/api/state')).json.state.settings.wake, 'jarvis');
  const w = await local('/api/local/voice/words');
  assert.equal(w.wake, 'jarvis'); assert.equal(w.name, 'Jarvis'); assert.equal(w.heyJarvis, true);
  assert.ok(w.wakeWords.includes('jarvis') && w.wakeWords.includes('hey jarvis'));
  assert.ok(!w.wakeWords.includes('jar'), 'Jar alone no longer wakes it: the TV saying “far” did too');
});

test('whisper must hear Jarvis first when Vosk woke it; near misses of Jarvis count, other names don’t', async () => {
  for (const text of ['Jarvis, what time is it?', 'Jervis, what time is it?', 'Hey Jarvis what time is it', 'Travis, what time is it?', 'Garvis what time is it'])
    assert.match((await heard({ text, woke: true, via: 'vosk' })).say || '', /^It’s /, text);
  for (const text of ['Jeff, what time is it?', 'And Jenna, what time is it?', 'Jar, what time is it?', 'What time is it on the service?']) {
    const r = await heard({ text, woke: true, via: 'vosk' });
    assert.equal(r.ignored, true, text); assert.equal(r.why, 'wake');
  }
});

test('“Hey Jarvis” from its own listener is trusted: what whisper hears after it is the whole command', async () => {
  // before v2.13.0 these were thrown away as "no wake word": the wake word is never in what whisper gets
  let r = await heard({ text: 'What time is it?', woke: true, via: 'oww' });
  assert.match(r.say, /^It’s /);
  r = await heard({ text: 'Set a timer for five minutes.', woke: true, via: 'oww' });
  assert.equal(r.say, 'Timer for 5 minutes', JSON.stringify(r));
});

test('silence and strings of numbers never become an alarm', async () => {
  let r = await heard({ text: 'Jarvis, set an alarm.', woke: true, via: 'vosk' });
  assert.equal(r.say, 'What time should I set the alarm for?'); assert.equal(r.listen, true);
  r = await heard({ text: '5.48.8.5.45.N', woke: true, via: 'answer' });
  assert.doesNotMatch(r.say || '', /^Alarm set/, JSON.stringify(r));
  r = await heard({ text: '6.30 pm', woke: true, via: 'answer' });
  assert.match(r.say, /^Alarm set for 6:30 PM/);
  // the listener sends nothing when nobody spoke after the wake word; the app just stops waiting
  r = await heard({ text: '', woke: true, via: 'quiet' });
  assert.equal(r.ignored, true);
});

test('voice training no longer saves new wake words', async () => {
  let r = await heard({ text: 'Jarvis, learn my voice.', woke: true, via: 'vosk' });
  assert.equal(r.do.train.i, 0);
  const want = r.do.train.say;
  r = await heard({ text: want.replace(/^Jarvis/i, 'Jarl'), woke: true, via: 'vosk' });
  r = await heard({ text: 'Jarvis, stop.', woke: true, via: 'vosk' });
  assert.match(r.say, /^Okay, training stopped/);
  const words = (await call('/api/state')).json.state.voice.words;
  assert.ok(!words.some(x => x.role === 'call'), JSON.stringify(words));
});

test('the one-time move: a home on Jar goes to Jarvis, and the wake words training saved are forgotten', async () => {
  await call('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });
  for (const heardAs of ['jum', 'jarl']) await call('/api/op', { op: 'words.teach', args: { heard: heardAs, role: 'call', from: 'training' } });
  await call('/api/op', { op: 'words.teach', args: { heard: 'lite', means: 'lights', role: 'where' } });
  await stop();
  assert.ok(fs.existsSync(path.join(DATA, '.wake-jarvis')));
  fs.rmSync(path.join(DATA, '.wake-jarvis'));   // as if this home came from v2.12
  await start();
  const s = (await call('/api/state')).json.state;
  assert.equal(s.settings.wake, 'jarvis');
  assert.deepEqual(s.voice.words.map(x => x.heard), ['lite'], 'your own words stay');
  // and it never runs twice: Jar picked again in Settings stays
  await call('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });
  await stop(); await start();
  assert.equal((await call('/api/state')).json.state.settings.wake, 'jar');
});
