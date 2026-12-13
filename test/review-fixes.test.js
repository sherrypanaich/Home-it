// The fixes from the 5 December review (HI-1 to HI-18): each part on its own, then the server end to end.
// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const tmp = name => fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-review-' + name + '-'));

// ---------- HI-2: calendar feeds ----------
test('an old repeating event costs no more than a new one, and still shows years later', () => {
  const ICS = require('../ics');
  const ev = (i, start) => `BEGIN:VEVENT\nUID:e${i}\nSUMMARY:Daily ${i}\nDTSTART;VALUE=DATE:${start}\nRRULE:FREQ=DAILY\nEND:VEVENT`;
  const feed = 'BEGIN:VCALENDAR\n' + Array.from({ length: 2000 }, (_, i) => ev(i, '20140301')).join('\n') + '\nEND:VCALENDAR';
  const t0 = Date.now(), rows = ICS.read(feed, '2026-12-01', '2026-12-02');
  assert.ok(Date.now() - t0 < 1500, 'read quickly: ' + (Date.now() - t0) + ' ms');
  assert.ok(rows.some(r => r.t === 'Daily 0' && r.date === '2026-12-01'), 'a daily event from 2014 still shows');
  // the other repeats land on the right days too
  const weekly = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:w\nSUMMARY:Gym\nDTSTART:20150105T180000\nRRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH\nEND:VEVENT\nBEGIN:VEVENT\nUID:m\nSUMMARY:Rent\nDTSTART;VALUE=DATE:20100131\nRRULE:FREQ=MONTHLY\nEND:VEVENT\nBEGIN:VEVENT\nUID:y\nSUMMARY:Birthday\nDTSTART;VALUE=DATE:19900215\nRRULE:FREQ=YEARLY\nEND:VEVENT\nEND:VCALENDAR';
  const got = ICS.read(weekly, '2027-01-01', '2027-03-31');
  assert.deepEqual(got.filter(r => r.t === 'Rent').map(r => r.date), ['2027-01-31', '2027-03-31'], 'no 31st in February');
  assert.deepEqual(got.filter(r => r.t === 'Birthday').map(r => r.date), ['2027-02-15']);
  const gym = got.filter(r => r.t === 'Gym').map(r => r.date);
  assert.ok(gym.length >= 12 && gym.every(d => [1, 4].includes(new Date(d + 'T12:00:00').getDay())), gym.join(' '));
  // a COUNT is still counted from the start
  const counted = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:c\nSUMMARY:Course\nDTSTART;VALUE=DATE:20261101\nRRULE:FREQ=DAILY;COUNT=10\nEND:VEVENT\nEND:VCALENDAR';
  assert.deepEqual(ICS.read(counted, '2026-11-09', '2026-11-30').map(r => r.date), ['2026-11-09', '2026-11-10']);
  // a feed with more events than anyone has is read up to 5,000
  const many = 'BEGIN:VCALENDAR\n' + Array.from({ length: 6000 }, (_, i) => `BEGIN:VEVENT\nUID:x${i}\nSUMMARY:x\nDTSTART;VALUE=DATE:20261201\nEND:VEVENT`).join('\n') + '\nEND:VCALENDAR';
  assert.equal(ICS.parse(many).length, 5000);
});

// ---------- HI-5: the smaller files ----------
test('a damaged side file is kept aside and put back from its copy, not quietly emptied', () => {
  const DIR = tmp('side'), LOCK = require('../lock');
  let L = LOCK({ DATA_DIR: DIR, who: () => ({ me: true, partner: null }) });
  L.setPin('u', '2580');
  require('../sidefile').refreshBak(path.join(DIR, 'lock.json'));
  fs.writeFileSync(path.join(DIR, 'lock.json'), '{"u": {"on": tr');   // cut off half way
  L = LOCK({ DATA_DIR: DIR, who: () => ({ me: true, partner: null }) });
  assert.equal(L.hasPin('u'), true, 'the PIN came back from lock.json.bak');
  assert.ok(fs.readdirSync(DIR).some(f => f.startsWith('lock.json.damaged-')), 'the damaged one is kept');
  fs.rmSync(DIR, { recursive: true, force: true });
});

// ---------- HI-7: odd replies on the home network ----------
test('a reply that isn’t an object never crashes the voice parts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'wyoming.js'), 'utf8');
  const reader = new Function('require', 'module', src + '\nreturn typeof reader === "function" ? reader : null;')(require, { exports: {} });
  const got = [];
  const feed = reader(ev => got.push(ev.type));
  assert.doesNotThrow(() => feed(Buffer.from('null\n"text"\n[1,2]\n{not json\n{"type":"audio-stop"}\n')));
  assert.deepEqual(got, ['audio-stop']);
  assert.match(fs.readFileSync(path.join(ROOT, 'wiz.js'), 'utf8'), /isObj\(j\)/, 'WiZ replies are checked too');
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /process\.on\('uncaughtException'/, 'and a last-resort handler saves and stops');
});

// ---------- HI-8: routines ----------
test('a routine still runs when the minute tick comes late', async () => {
  const DIR = tmp('routines'), ran = [];
  let t = new Date(2026, 11, 7, 6, 58).getTime();   // a Monday
  const R = require('../routines')({ DATA_DIR: DIR, readBody: async () => ({}), send() {}, run: async (uid, a) => { ran.push(a.t); return ''; }, now: () => new Date(t) });
  R.list('u').push({ ...require('../routines').clean({ name: 'Morning', when: { k: 'time', at: '07:00' }, then: [{ k: 'say', t: 'morning' }] }, 'r1'), on: true });
  await R.tick('u', {});
  t += 3 * 60e3; await R.tick('u', {});   // 7:01: the 7:00 look never happened
  assert.deepEqual(ran, ['morning']);
  t += 60e3; await R.tick('u', {});
  assert.deepEqual(ran, ['morning'], 'once');
  fs.rmSync(DIR, { recursive: true, force: true });
});

// ---------- HI-10: the home PIN ----------
test('wrong PINs wait longer each time, leave a note each time, and a right PIN starts over', () => {
  const DIR = tmp('pin'), notes = []; let t = 1e12;
  const L = require('../lock')({ DATA_DIR: DIR, who: () => ({ me: true, partner: null }), lockedOut: (uid, m) => notes.push(m), now: () => t });
  L.setPin('u', '2580');
  const five = () => { let r; for (let i = 0; i < 5; i++) r = L.check('u', '0000'); return r; };
  assert.equal(five().wait_minutes, 15);
  t += 16 * 60e3; assert.equal(five().wait_minutes, 60);
  t += 61 * 60e3; assert.equal(five().wait_minutes, 360);
  t += 361 * 60e3; assert.equal(five().wait_minutes, 1440);
  assert.deepEqual(notes, [15, 60, 360, 1440]);
  assert.equal(L.check('u', '2580').ok, false, 'still waiting');
  t += 1441 * 60e3; assert.equal(L.check('u', '2580').ok, true);
  assert.equal(five().wait_minutes, 15, 'back to 15 after a right PIN');
  fs.rmSync(DIR, { recursive: true, force: true });
});

// ---------- HI-18: alarms ----------
test('two alarms in the same minute both ring, one after the other, and each can be stopped', () => {
  const DIR = tmp('alarms'), rings = [];
  let t = new Date(2026, 11, 3, 6, 0).getTime();
  const A = require('../alarms')({ DATA_DIR: DIR, changed() {}, ring: (uid, d) => rings.push(d), now: () => t, tickMs: 0 });
  const a = A.add('u', 'alarm', { inMin: 30, t: 'first' }), b = A.add('u', 'remind', { inMin: 30, t: 'second' });
  t = Math.max(a.at, b.at); A.tick();
  assert.equal(rings.filter(r => r.first).length, 1, 'one rings');
  const was = A.stop('u'); assert.ok(was);
  t += 61e3; A.tick();
  const firsts = rings.filter(r => r.first).map(r => r.t);
  assert.deepEqual(firsts.sort(), ['first', 'second']);
  assert.ok(A.stop('u'), 'the second can be stopped too');
  fs.rmSync(DIR, { recursive: true, force: true });
});

// ---------- improvements in home.js ----------
test('days and times are text, and an everyday word can’t become the wake word', () => {
  const H = require('../home'), s = H.blank(), ctx = { today: '2026-12-05', rid: p => p + Math.random().toString(36).slice(2, 8), now: Date.now() };
  assert.throws(() => H.apply(s, 'event.add', { t: 'Dinner', date: ['2026-12-05'] }, ctx), /text/);
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'Pay', due: { y: 2026 } }, ctx), /text/);
  assert.equal(H.apply(s, 'event.add', { t: 'Dinner', date: '2026-12-05' }, ctx), 'Added');
  assert.throws(() => H.apply(s, 'words.teach', { heard: 'okay', role: 'call' }, ctx), /said all the time/);
  assert.doesNotThrow(() => H.apply(s, 'words.teach', { heard: 'jaw', role: 'call' }, ctx));
});

test('tries.js is the same file Split it and Budget it use', { skip: !fs.existsSync(path.join(ROOT, '..', 'split-it', 'tries.js')) && 'no split-it folder next to this one' }, () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'tries.js'), 'utf8'), fs.readFileSync(path.join(ROOT, '..', 'split-it', 'tries.js'), 'utf8'));
});

test('update.sh tests a new version beside the running one, tries twice, and leaves a note when it skips one', () => {
  const sh = fs.readFileSync(path.join(ROOT, 'update.sh'), 'utf8');
  assert.match(sh, /git worktree add/);
  assert.match(sh, /selfcheck && ! selfcheck/);
  assert.match(sh, /update-note/);
  assert.ok(sh.indexOf('git worktree add') < sh.indexOf('git checkout --quiet --detach "$NEW"'), 'the live folder moves only after the tests');
  const apps = fs.readFileSync(path.join(ROOT, 'all-apps', 'apps'), 'utf8');
  assert.doesNotMatch(apps, /APP_KEY=\$k[sbh]/, 'keys never go on a command line');
  // Drive it is linked to Home it (the odometer) and to Budget it (pay and car costs), with its keys on standard input,
  // and it is part of start, stop, status and update when it is on this computer
  assert.match(apps, /printf '%s\\n' "\$kh" \| RUN_ENV="APP_URL=\$hl" run drive-it link-home/);
  assert.match(apps, /printf '%s\\n' "\$kb" \| RUN_ENV="APP_URL=\$bl" run drive-it link-budget/);
  assert.match(apps, /\[ "\$\(where drive-it\)" != none \] && ALL="\$ALL drive-it"/);
  assert.match(apps, /update\.sh/);
  const voice = fs.readFileSync(path.join(ROOT, 'voice-setup.sh'), 'utf8');
  assert.match(voice, /onnxruntime==\d/); assert.match(voice, /FINGERPRINTS/);
});

// ---------- the server ----------
const SERVER = path.join(ROOT, 'server.js');
const DATA = tmp('server');
const PORT = 8971, WX = 8972, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: '', HOME_IT_QUIET: '1', BACKLIGHT_DIR: path.join(DATA, 'no-backlight'), VOICE_DEBUG: '' };
const cli = (args, extra = {}) => execFileSync('node', [SERVER, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
let proc, fake, logs = '';
const call = async (p, body, cookie, headers = {}) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const cookieOf = r => (r.headers.get('set-cookie') || '').split(';')[0];
async function bedroom() {
  const link = cli(['kiosk-link', 'Sherry']).match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  return cookieOf(await call(link));
}

test.before(async () => {
  assert.match(cli(['add-user', 'Sherry'], { NEW_PASSWORD: 'correct horse' }), /Added Sherry/);
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', d => { logs += d; });
  await new Promise(res => proc.stdout.on('data', d => { logs += d; if (String(d).includes('running at')) res(); }));
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

// HI-1: every route the bedroom screen must not use without your phone, and a list of all the others
const NEEDS_PHONE = [
  ['/api/kiosk', { on: false }], ['/api/assistant/signout', {}], ['/api/invite', {}], ['/api/lock/set', { on: false }], ['/api/away/partner', {}],
  ['/api/away/settings', { mac: 'aa:bb:cc:dd:ee:ff' }], ['/api/car/lock', { on: false }],
  ...['skill', 'link', 'code', 'money', 'car', 'forget', 'devices'].map(x => ['/api/alexa/' + x, {}]),
  ...['start', 'link', 'code-send', 'code', 'pick', 'forget', 'passenger'].map(x => ['/api/car/' + x, {}]),
  ...['password', 'email', 'code/start', 'code/confirm', 'code/off', 'code/backup', 'signout-all'].map(x => ['/api/account/' + x, {}]),
  ['/api/apps/link', {}], ['/api/keys', { kind: 'glance' }], ['/api/partner', { with: '' }], ['/api/push/subscribe', {}],
];
// Everything else the bedroom screen may do (the at-home PIN may still hold some back). A new route has to be put
// on one list or the other before this test passes.
const ALLOWED = new Set(['/api/account', '/api/alexa', '/api/account/google', '/api/alarms', '/api/apps', '/api/apps/open', '/api/assistant', '/api/auth-options', '/api/away', '/api/away/this-phone',
  '/api/battery', '/api/car', '/api/car/cancel', '/api/car/prefs', '/api/car/status', '/api/car/stop', '/api/city', '/api/devices', '/api/devices/find', '/api/devices/tv-set',
  '/api/email-link', '/api/email-link/use', '/api/events', '/api/forgot', '/api/goodnight', '/api/health', '/api/join', '/api/lights', '/api/lights/blink', '/api/lights/edit',
  '/api/lights/find', '/api/lights/forget', '/api/lights/scene-also', '/api/lights/scene-del', '/api/lights/scene-run', '/api/lights/scene-save', '/api/lights/schedule',
  '/api/lights/schedule-del', '/api/lights/schedule-toggle', '/api/lights/set', '/api/lights/sleep', '/api/lights/sleep-cancel', '/api/lock', '/api/lock/now', '/api/lock/unlock',
  '/api/login', '/api/login/code', '/api/logout', '/api/money', '/api/music', '/api/music/do', '/api/music/setup', '/api/music/spotify/back', '/api/music/spotify/start',
  '/api/nightcheck', '/api/op', '/api/ps5', '/api/reset', '/api/routines', '/api/screen/backlight', '/api/sound', '/api/state', '/api/tv', '/api/voice', '/api/voice/say',
  '/api/voice/train', '/api/voice/wake', '/api/voice/words', '/api/weather', '/api/local/cli',
  // v2.20.0
  '/api/push', '/api/push/unsubscribe', '/api/push/kind', '/api/push/test', '/api/laptop', '/api/laptop/restore-test', '/api/points', '/api/chores', '/api/whatsnew',
  '/api/pay/budget', '/api/photos', '/api/photos/del', '/api/sleep', '/api/glance', '/api/quick']);

test('the bedroom screen, with no phone home, is refused everything on the phone list, and every route is on a list', async () => {
  const bed = await bedroom();
  assert.equal((await call('/api/state', null, bed)).json.me.kiosk, true);
  for (const [p, body] of NEEDS_PHONE) {
    const r = await call(p, body, bed);
    assert.equal(r.status, 403, `${p} is refused (${r.status} ${r.text.slice(0, 80)})`);
  }
  assert.equal((await call('/api/state', null, bed)).json.me.kiosk, true, 'still the bedroom screen');
  const src = fs.readdirSync(ROOT).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  const routes = [...new Set([...src.matchAll(/p === '(\/api\/[a-z0-9/_-]+)'/g)].map(m => m[1]))];
  const phone = new Set(NEEDS_PHONE.map(([p]) => p));
  const loose = routes.filter(p => !phone.has(p) && !ALLOWED.has(p));
  assert.deepEqual(loose, [], 'put each new route on NEEDS_PHONE or ALLOWED');
});

// HI-12, HI-13, HI-14
test('sign-out ends that sign-in’s live updates and clears the phone’s copy; voice words stay out of the log', async () => {
  const r = await call('/api/login', { name: 'Sherry', password: 'correct horse' });
  const me = cookieOf(r);
  const ctl = new AbortController(); let ended = false;
  const stream = await fetch(BASE + '/api/events', { headers: { Cookie: me }, signal: ctl.signal });
  assert.equal(stream.headers.get('x-content-type-options'), 'nosniff');
  const reading = (async () => { const rd = stream.body.getReader(); try { for (;;) { const { done } = await rd.read(); if (done) { ended = true; break; } } } catch {} })();
  const out = await call('/api/logout', null, me);
  assert.equal(out.status, 302); assert.match(out.headers.get('clear-site-data') || '', /cache/);
  await Promise.race([reading, new Promise(r => setTimeout(r, 2000))]); ctl.abort();
  assert.ok(ended, 'the stream closed with the sign-out');
  assert.match(fs.readFileSync(path.join(ROOT, 'public', 'login.html'), 'utf8'), /postMessage\('clear-data'\)/);
  // what the microphone heard isn't written to the log
  const { token } = JSON.parse(fs.readFileSync(path.join(DATA, 'server.lock'), 'utf8'));
  for (const text of ['my secret banana sentence', 'jarvis banana lights on']) {
    const v = await fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Local-Token': token }, body: JSON.stringify({ text }) });
    assert.equal(v.status, 200);
  }
  await new Promise(r => setTimeout(r, 200));
  assert.match(logs, /voice: /, 'the outcome is logged');
  assert.doesNotMatch(logs, /banana/, 'the words are not');
});

// HI-3: a skipped update leaves a note
test('update-note puts a note in the owner’s Inbox', async () => {
  assert.match(cli(['update-note', 'Home it v9.9.9 wasn’t installed.']), /^$|Noted/);
  const me = cookieOf(await call('/api/login', { name: 'Sherry', password: 'correct horse' }));
  const s = (await call('/api/state', null, me)).json.state;
  assert.ok(s.inbox.some(x => /v9\.9\.9/.test(x.t)), JSON.stringify(s.inbox));
});

// HI-5: the daily backup has the smaller files
test('the daily backup includes the smaller files', () => {
  const files = fs.readdirSync(path.join(DATA, 'backups'));
  assert.ok(files.some(f => /^side-\d{4}-\d\d-\d\d\.json$/.test(f)), files.join(' '));
});
