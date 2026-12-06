// Jar learning your words and your voice: the word list, asking about a word it didn't know, and voice training.
// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const C = require('../commands');
const MW = require('../mywords');
const H = require('../home');

const ctx = { rooms: ['Bedroom', 'Kitchen'], lights: [{ mac: 'x1', name: 'Desk lamp' }], lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }], scenes: require('../wiz').SCENES };

test('your words are swapped in, and a worse reading never wins', () => {
  const mine = [{ heard: 'lite', means: 'lights', role: 'where' }, { heard: 'lights of', means: 'lights off', role: 'action' }, { heard: 'bad room', means: 'bedroom', role: 'where' }];
  const P = t => C.parse(t, Object.assign({}, ctx, { mine }));
  assert.deepEqual(P('turn lite off').want, { on: false });
  assert.deepEqual(P('lights of').want, { on: false });
  assert.equal(P('turn on the bad room lights').target, 'room:Bedroom');
  assert.deepEqual(P('turn off all of the lights').want, { on: false });   // "of" alone is left alone
  assert.equal(P('what time is it').what, 'time');
  assert.equal(C.parse('turn lite off', ctx).kind, 'unknown');             // without the word, it didn't understand
  assert.equal(MW.apply('lite lite', [{ heard: 'lite', means: 'light', role: 'where' }, { heard: 'light', means: 'lamp', role: 'where' }]), 'light light');   // no chains
});

test('a learned way of saying the wake word wakes Jar', () => {
  assert.equal(C.wake('jaw lights off', 'jar').woke, false);
  assert.deepEqual(C.wake('jaw lights off', 'jar', ['jaw']), { woke: true, rest: 'lights off' });
  assert.ok(C.vocab({ mine: [{ heard: 'jaw', means: '', role: 'call' }] }).includes('jaw'));
});

test('teaching by voice, and voice training, are understood', () => {
  const P = t => { const c = C.parse(t, ctx); return [c.kind, c.act, c.w, c.means].filter(x => x != null).join(' '); };
  assert.equal(P('lite means lights'), 'teach add lite lights');
  assert.equal(P('when i say lite i mean lights'), 'teach add lite lights');
  assert.equal(P('the word bedrum means bedroom'), 'teach add bedrum bedroom');
  assert.equal(P('forget the word lite'), 'teach forget lite');
  for (const t of ['learn my voice', 'learn my accent', 'learn how i talk', 'train my voice', 'voice training', 'can you learn the way i speak']) assert.equal(P(t), 'train start', t);
  assert.equal(P('stop training'), 'train stop');
  assert.notEqual(C.parse('what does that mean', ctx).kind, 'teach');
  assert.equal(C.parse('only listen to me', ctx).kind, 'voiceprint');
});

test('words Home it does not know, and what they sound like', () => {
  const k = C.known(ctx), cand = C.candidates(ctx);
  assert.deepEqual(MW.unknownIn('turn the lite off in the badroom', k), ['lite', 'badroom']);
  assert.deepEqual(MW.unknownIn('turn off the bedroom lights please', k), []);
  assert.deepEqual(MW.unknownIn('turn lite off', C.known(Object.assign({}, ctx, { skip: ['lite'] }))), []);
  const like = { lite: 'light', nite: 'night', vite: 'white', badroom: 'bedroom', tivi: 'tv', muzik: 'music', alram: 'alarm', wether: 'weather', kichen: 'kitchen' };
  for (const [w, want] of Object.entries(like)) assert.equal(MW.soundsLike(w, cand), want, w);
  assert.equal(MW.soundsLike('xylophone', cand), '');
});

test('training learns from the difference between what was read and what was heard', () => {
  const k = C.known(ctx), known = w => k.has(w);
  assert.deepEqual(MW.align('jar turn the lights off', 'jaw turn the lights of', 'jar', known),
    [{ heard: 'jaw', means: '', call: true }, { heard: 'lights of', means: 'lights off', call: false }]);
  assert.deepEqual(MW.align('jar what is the weather tomorrow', 'jar what is the vether tomorrow', 'jar', known), [{ heard: 'vether', means: 'weather', call: false }]);
  assert.deepEqual(MW.align('jar turn on the lights', 'jar turn on the light', 'jar', known), []);           // plurals are fine as they are
  assert.deepEqual(MW.align('jar what is the weather tomorrow', 'yeah what is the weather tomorrow', 'jar', known), []);   // never "yeah" for Jar: the TV says it all day
  assert.deepEqual(MW.align('jar play some music', 'jar play', 'jar', known), []);                          // words missed: nothing to learn
  assert.equal(MW.roleOf('lights', ctx), 'where'); assert.equal(MW.roleOf('bedroom', ctx), 'where'); assert.equal(MW.roleOf('off', ctx), 'action'); assert.equal(MW.roleOf('lights off', ctx), 'action');
  assert.equal(MW.roleOf('weather', ctx), 'other'); assert.equal(MW.roleOf('', ctx), 'call');
});

test('the word list keeps itself in shape', () => {
  const s = H.fix(H.blank()), c = { today: '2026-12-04', now: 1, rid: p => p + Math.random().toString(36).slice(2, 8) };
  s.inbox.push({ id: 'i1', t: 'What does “lite” mean?', key: 'jar-word:lite', kind: 'todo', at: 1 });
  assert.equal(H.apply(s, 'words.heard', { w: 'lite', said: 'turn lite off' }, c), 'new');
  assert.equal(H.apply(s, 'words.heard', { w: 'lite', said: 'lite on' }, c), 'seen');
  assert.equal(s.voice.unknown[0].n, 2);
  assert.equal(H.apply(s, 'words.teach', { heard: 'Lite', means: 'lights', role: 'where' }, c), '“lite” means lights now');
  assert.equal(s.voice.unknown.length, 0); assert.ok(s.inbox[0].done, 'the Inbox question is done');
  assert.equal(H.apply(s, 'words.teach', { heard: 'lite', means: 'lamp', role: 'where', from: 'training' }, c), 'Kept your own meaning for “lite”');
  assert.equal(H.apply(s, 'words.teach', { heard: 'jaw', role: 'call' }, c), '“jaw” wakes Jar now');
  assert.throws(() => H.apply(s, 'words.teach', { heard: 'a b c d', means: 'x', role: 'other' }, c));
  assert.throws(() => H.apply(s, 'words.teach', { heard: 'x', means: '', role: 'where' }, c));
  H.apply(s, 'words.skip', { w: 'mumble' }, c);
  assert.equal(H.apply(s, 'words.heard', { w: 'mumble' }, c), '');
  H.apply(s, 'words.forget', { heard: 'jaw' }, c);
  assert.deepEqual(s.voice.words.map(x => x.heard), ['lite']);
  const bad = H.fix({ ...H.blank(), voice: { words: [{ id: 'w1', heard: 'x', means: 'y', role: 'nope' }, null], unknown: 'x', skip: [3, 'ok'] } });
  assert.deepEqual(bad.voice, { words: [], unknown: [], skip: ['ok'], trained: null });
});

// ---------- the whole server ----------
const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-words-'));
const PORT = 8951, WX = 8952, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', CAL_PRIVATE: 'yes', BACKLIGHT_DIR: path.join(DATA, 'no-backlight') };
let proc, fake, cookie = '';
const call = async (p, body) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};
const heard = body => { const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  return fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()); };
const voice = async () => (await call('/api/state')).json.state.voice;

test.before(async () => {
  execFileSync('node', [SERVER, 'add-user', 'Sherry'], { env: { ...env, NEW_PASSWORD: 'correct horse' }, encoding: 'utf8' });
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  const r = await call('/api/login', { name: 'Sherry', password: 'correct horse' }); cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  await call('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });   // these are the “Jar” tests; new homes start on “Jarvis” (jarvis.test.js)
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('Jar asks about a word it does not know, learns the answer and does what you asked', async () => {
  let r = await heard({ text: 'Jar, turn the lite off.', woke: true, via: 'vosk' }); 
  assert.equal(r.say, 'I don’t know the word “lite”. Did you mean “light”? Say yes, or say the word you meant.'); assert.equal(r.listen, true);
  let v = await voice(); assert.equal(v.unknown[0].w, 'lite');
  const st = (await call('/api/state')).json.state;
  assert.ok(st.inbox.some(x => x.key === 'jar-word:lite' && !x.done && /didn’t know “lite”/.test(x.note)), 'asked in the Inbox too');
  r = await heard({ text: 'Yes.', woke: true, via: 'answer' });
  assert.match(r.say, /^Got it\. /);   // and the lights command ran (no bulbs here, so it says so)
  v = await voice(); assert.deepEqual(v.words.map(x => [x.heard, x.means, x.role, x.from]), [['lite', 'light', 'where', 'jar']]); assert.equal(v.unknown.length, 0);
  assert.ok((await call('/api/state')).json.state.inbox.find(x => x.key === 'jar-word:lite').done);
  // next time it just works
  r = await heard({ text: 'Jar, lite on.', woke: true, via: 'vosk' }); assert.doesNotMatch(r.say, /don’t know/);
  // a word with no sound-alike: say the word
  r = await heard({ text: 'Jar, turn on the zorbo.', woke: true, via: 'vosk' }); assert.match(r.say, /^I don’t know the word “zorbo” yet/);
  r = await heard({ text: 'It means lamp.', woke: true, via: 'answer' }); assert.match(r.say, /^Got it/);
  assert.equal((await voice()).words.find(x => x.heard === 'zorbo').means, 'lamp');
  // skip: never asked again
  r = await heard({ text: 'Jar, turn on the blurgh.', woke: true, via: 'vosk' }); assert.match(r.say, /blurgh/);
  r = await heard({ text: 'Skip.', woke: true, via: 'answer' }); assert.equal(r.say, 'Okay, I’ll ignore “blurgh”.');
  r = await heard({ text: 'Jar, turn on the blurgh.', woke: true, via: 'vosk' }); assert.doesNotMatch(r.say || '', /blurgh”/);
});

test('teach and forget a word by voice, and a learned wake word', async () => {
  let r = await heard({ text: 'Jar, when I say tubelight I mean lights.', woke: true, via: 'vosk' }); assert.equal(r.say, '“tubelight” means lights now');
  r = await heard({ text: 'Jar, forget the word tubelight.', woke: true, via: 'vosk' }); assert.equal(r.say, 'Forgot “tubelight”');
  await call('/api/op', { op: 'words.teach', args: { heard: 'jaw', role: 'call' } });
  const lk = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  const w = await fetch(BASE + '/api/local/voice/words', { headers: { 'X-Local-Token': lk.token } }).then(x => x.json());
  assert.ok(w.wakeWords.includes('jaw') && w.words.includes('jaw'), 'the listener hears it as the wake word');
  r = await heard({ text: 'Jaw, what time is it?', woke: true, via: 'vosk' }); assert.match(r.say, /^It’s /);
});

test('voice training: twelve sentences, learns what was heard wrong, keeps no sound', async () => {
  let r = await heard({ text: 'Jar, learn my voice.', woke: true, via: 'vosk' });
  assert.match(r.say, /^Let’s learn how you talk/); assert.equal(r.do.train.i, 0); assert.equal(r.do.train.of, 12);
  const list = [];
  for (let i = 0; i < 12; i++) {
    const want = r.do.train.say; list.push(want);
    // she says it; whisper writes it a little wrong now and then
    const got = i === 0 ? want.replace('Jar', 'Jor') : i === 4 ? want.replace('weather', 'vether') : i === 8 ? want.replace('TV', 'TV') : want;
    r = await heard({ text: got, woke: true, via: 'vosk' });
    if (i < 11) { assert.equal(r.do.train.i, i + 1, 'moved on after: ' + want); assert.match(r.say, /Next one\./); }
  }
  assert.match(r.say, /^All done\. I learned 1 way you say things, like “vether” for weather/);
  assert.equal(r.do.train, null);
  const v = await voice();
  assert.equal(v.words.find(x => x.heard === 'jor'), undefined, 'training never saves another wake word'); assert.equal(v.words.find(x => x.heard === 'vether').means, 'weather');
  assert.equal(v.trained.said, 12); assert.equal(v.trained.learned, 1);
  assert.ok(!fs.readdirSync(DATA).some(f => /\.(wav|raw|pcm)$/.test(f)), 'no recordings');
  r = await heard({ text: 'Jor, what is the vether?', woke: true, via: 'vosk' }); assert.match(r.say, /degrees|weather/);
  // started from the screen, then stopped
  assert.equal((await call('/api/voice/train', { act: 'start' })).json.train.i, 0);
  r = await heard({ text: 'Jar, stop.', woke: true, via: 'vosk' }); assert.match(r.say, /^Okay, training stopped/);
  r = await heard({ text: 'Jar, what time is it?', woke: true, via: 'vosk' }); assert.match(r.say, /^It’s /);   // back to normal
});
