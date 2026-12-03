// Security checks, end to end against a real server: what is kept on disk, what the bedroom screen may do,
// where typed links may point, and what the internet gets to see. Run with: node --test test/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-sec-'));
const USERS = path.join(DATA, 'users.json');
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const freePort = () => new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
let PORT, BASE, env, proc, fake, cookie = '', uid;
const seen = [];

const cli = (args, extra = {}) => execFileSync('node', [SERVER, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
const call = async (p, body, opts = {}) => {
  const r = await fetch(BASE + p, { method: opts.method || (body ? 'POST' : 'GET'), redirect: 'manual',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(opts.anon ? {} : { Cookie: opts.cookie || cookie }), ...(opts.headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const cookieOf = r => (r.headers.get('set-cookie') || '').split(';')[0];
// A request that says it came to another address (as it does through the tunnel), which fetch can't do
const viaHost = (host, p, body, ck) => new Promise((res, rej) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path: p, method: 'POST', headers: { Host: host, 'Content-Type': 'application/json', Cookie: ck } }, r => {
    let t = ''; r.on('data', d => t += d); r.on('end', () => { try { res({ status: r.statusCode, json: JSON.parse(t) }); } catch { res({ status: r.statusCode, json: null }); } }); });
  req.on('error', rej); req.end(JSON.stringify(body));
});

test.before(async () => {
  PORT = await freePort(); BASE = `http://127.0.0.1:${PORT}`;
  // a stand-in for Split it: its assistant address (the money card) and its one-time sign-in address
  fake = http.createServer((req, res) => {
    seen.push(req.method + ' ' + req.url + ' ' + (req.headers.authorization || ''));
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer hsk_link-key-for-the-other-app') { res.statusCode = 401; return res.end('{}'); }
    if (req.url === '/api/handoff') return res.end(JSON.stringify({ path: '/handoff?t=abcdefghijklmnopqrstuvwxyz' }));
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'Balances for Sherry:\n- Maya owes you $12.00' }] } }));
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', HOME_IT_QUIET: '1', PUBLIC_URL: '', RESEND_API_KEY: '', GOOGLE_CLIENT_ID: '', CAL_PRIVATE: '', HOME_IT_KEY: '',
    WEATHER_URL: `http://127.0.0.1:${fake.address().port}/wx`, GEOCODE_URL: `http://127.0.0.1:${fake.address().port}/geo`, SPLIT_IT_URL: 'https://split.example', BUDGET_IT_URL: '', HOME_IT_URL: '' };
  assert.match(cli(['add-user', 'Sherry'], { NEW_PASSWORD: 'correct horse' }), /Added Sherry/);
  // files as an older version left them: a sign-in kept as the cookie itself, and a linked app's key in plain text
  const u = JSON.parse(fs.readFileSync(USERS, 'utf8')); uid = Object.keys(u.users)[0];
  u.sessions = { 'old-plain-cookie-token': { uid, exp: Date.now() + 864e5 } }; delete u.sessionsHashed;
  u.users[uid].apps = { split: { url: 'http://127.0.0.1:' + fake.address().port, key: 'hsk_link-key-for-the-other-app' } };
  fs.writeFileSync(USERS, JSON.stringify(u));
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  const r = await call('/api/login', { name: 'Sherry', password: 'correct horse' }, { anon: true });
  assert.equal(r.status, 200); cookie = cookieOf(r);
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('users.json keeps only a fingerprint of each sign-in, and an older file is changed over without signing anyone out', async () => {
  const file = fs.readFileSync(USERS, 'utf8'), token = cookie.split('=')[1];
  assert.ok(token.length >= 32);
  assert.ok(!file.includes(token), 'the cookie itself is not in the file');
  assert.ok(file.includes(sha(token)), 'its sha256 is');
  assert.ok(!file.includes('old-plain-cookie-token'), 'the old plain one was changed over');
  assert.equal((await call('/api/state', null, { cookie: 'hi=old-plain-cookie-token' })).status, 200, 'and still works');
  assert.equal((await call('/api/state', null, { cookie: 'hi=' + sha(token) })).status, 401, 'the fingerprint from the file is not a way in');
  // signing out drops it
  const other = cookieOf(await call('/api/login', { name: 'Sherry', password: 'correct horse' }, { anon: true }));
  await call('/api/logout', null, { cookie: other });
  assert.equal((await call('/api/state', null, { cookie: other })).status, 401);
});

test('a linked app’s key is locked on disk and still works', async () => {
  const file = fs.readFileSync(USERS, 'utf8');
  assert.ok(!file.includes('hsk_link-key-for-the-other-app'), 'the key is not readable in users.json');
  assert.match(JSON.parse(file).users[uid].apps.split.key, /^v1:/);
  assert.equal(fs.statSync(path.join(DATA, 'secret.key')).mode & 0o777, 0o600);
  const money = await call('/api/money');
  assert.equal(money.json.split.ok, true, 'the money card still gets its answer');
  // a key linked from now on is locked straight away
  assert.match(cli(['link-budget', 'Sherry'], { APP_URL: 'http://127.0.0.1:' + fake.address().port, APP_KEY: 'bik_another-plain-key-000000' }), /linked/);
  const after = fs.readFileSync(USERS, 'utf8');
  assert.ok(!after.includes('bik_another-plain-key-000000'));
  cli(['unlink-budget', 'Sherry']);
});

test('the one-time sign-in address only goes to the linked app, never to an address typed in Settings', async () => {
  const local = 'http://127.0.0.1:' + fake.address().port;
  // on this computer: the linked copy, signed in
  assert.equal((await call('/api/apps/open', { id: 'split' })).json.url, local + '/handoff?t=abcdefghijklmnopqrstuvwxyz');
  // from a phone (another address): the address in home-it.env, signed in
  assert.equal((await viaHost('home.example', '/api/apps/open', { id: 'split' }, cookie)).json.url, 'https://split.example/handoff?t=abcdefghijklmnopqrstuvwxyz');
  // an address typed in Settings that is neither: opened as it is, with no sign-in ticket for it to keep
  await call('/api/op', { op: 'settings.set', args: { key: 'splitUrl', value: 'https://somewhere-else.example' } });
  assert.equal((await viaHost('home.example', '/api/apps/open', { id: 'split' }, cookie)).json.url, 'https://somewhere-else.example');
  await call('/api/op', { op: 'settings.set', args: { key: 'splitUrl', value: '' } });
});

test('the bedroom screen link only works on the Home it computer itself', async () => {
  const link = cli(['kiosk-link', 'Sherry']).match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  const far = await call(link, null, { anon: true, headers: { 'X-Forwarded-For': '203.0.113.9' } });
  assert.equal(far.status, 403); assert.equal(far.headers.get('set-cookie'), null);
  const near = await call(link, null, { anon: true });
  assert.equal(near.status, 302, 'and it was not used up by the try from outside');
});

test('the bedroom screen can’t change how you sign in, or whose phone counts, while your phone is out', async () => {
  const link = cli(['kiosk-link', 'Sherry']).match(/http:\/\/localhost:\d+(\/kiosk\?t=\S+)/)[1];
  const kiosk = cookieOf(await call(link, null, { anon: true }));
  const k = (p, body, method) => call(p, body, { cookie: kiosk, method });
  assert.equal((await k('/api/state')).json.me.kiosk, true);
  for (const [p, body] of [['/api/account/code/start', {}], ['/api/account/password', { current: 'correct horse', next: 'another one 9' }], ['/api/account/email', { email: 'x@example.com' }],
    ['/api/account/signout-all', {}], ['/api/invite', {}], ['/api/away/settings', { mac: 'aa:bb:cc:dd:ee:ff', phone: 'not hers' }], ['/api/car/forget', {}], ['/api/car/link', { email: 'a@b.co', password: 'x', pin: '1111' }]]) {
    const r = await k(p, body);
    assert.equal(r.status, 403, p); assert.match(r.json.error, /Save your phone|isn’t on the home Wi-Fi/, p);
  }
  // everyday things still work there with no phone and no PIN
  assert.equal((await k('/api/op', { op: 'todo.add', args: { t: 'Milk', list: 'shop' } })).status, 200);
  assert.equal((await k('/api/away/settings', { after: 30 })).status, 200);
  assert.notEqual((await k('/api/car/lock', { on: true })).status, 403);
  assert.equal((await k('/api/account')).status, 200, 'looking is fine');
  // an ordinary signed-in screen (her phone) is not asked
  assert.equal((await call('/api/invite', {})).status, 200);
  assert.equal((await call('/api/login', { name: 'Sherry', password: 'correct horse' }, { anon: true })).status, 200, 'the password did not change');
});

test('changing the email needs the current password', async () => {
  const none = await call('/api/account/email', { email: 'new@example.com' });
  assert.equal(none.status, 403); assert.equal(none.json.need, 'password');
  assert.equal((await call('/api/account/email', { email: 'new@example.com', current: 'wrong' })).status, 401);
  const ok = await call('/api/account/email', { email: 'new@example.com', current: 'correct horse' });
  assert.equal(ok.status, 400); assert.match(ok.json.error, /Email isn’t set up/);   // past the check; this test server sends no email
});

test('a calendar link can’t point Home it at this computer or the home network', async () => {
  const SAFE = require('../safefetch');
  for (const a of ['127.0.0.1', '10.0.0.5', '192.168.0.1', '172.16.3.4', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:192.168.0.1', '::ffff:c0a8:1', 'not-an-address'])
    assert.equal(SAFE.internal(a), true, a);
  for (const a of ['8.8.8.8', '142.250.72.14', '2607:f8b0:4005:80a::200e']) assert.equal(SAFE.internal(a), false, a);
  const at = 'http://127.0.0.1:' + fake.address().port;
  for (const u of [at + '/cal.ics', at.replace('127.0.0.1', 'localhost') + '/cal.ics', 'http://[::1]:' + fake.address().port + '/', 'http://192.168.0.1/', 'ftp://example.com/x', 'http://user:pw@example.com/'])
    await assert.rejects(SAFE.getText(u), e => e.refused === true, u);
  // with CAL_PRIVATE=yes (allowPrivate) the same address is read, and redirects are followed a few times at most
  const loop = http.createServer((req, res) => { if (req.url === '/end') return res.end('BEGIN:VCALENDAR'); res.writeHead(302, { Location: req.url === '/a' ? '/end' : '/loop' }); res.end(); });
  await new Promise(r => loop.listen(0, '127.0.0.1', r));
  try {
    const l = 'http://127.0.0.1:' + loop.address().port;
    assert.equal((await SAFE.getText(l + '/a', { allowPrivate: true })).text, 'BEGIN:VCALENDAR');
    await assert.rejects(SAFE.getText(l + '/loop', { allowPrivate: true }), /too many redirects/);
    await assert.rejects(SAFE.getText(l + '/a'), e => e.refused === true);
  } finally { loop.close(); }
  // and through the app: the link is saved, but nothing on this computer is fetched for it
  const before = seen.length;
  await call('/api/op', { op: 'settings.set', args: { key: 'calUrl', value: at + '/cal.ics' } });
  await call('/api/state'); await new Promise(r => setTimeout(r, 300));
  assert.equal((await call('/api/state')).json.cal, 'fail');
  assert.ok(!seen.slice(before).some(x => x.includes('/cal.ics')), 'the local address was never asked');
  await call('/api/op', { op: 'settings.set', args: { key: 'calUrl', value: '' } });
});

test('the internet hears that Home it is up, and nothing else', async () => {
  const here = await call('/api/health', null, { anon: true });
  assert.equal(here.json.ok, true); assert.match(here.json.version, /^\d+\.\d+\.\d+$/);
  const far = await call('/api/health', null, { anon: true, headers: { 'X-Forwarded-For': '203.0.113.9' } });
  assert.deepEqual(far.json, { ok: true });
});

test('over https the browser is told to stay on https', async () => {
  assert.equal((await call('/login', null, { anon: true })).headers.get('strict-transport-security'), null);
  const tls = await call('/login', null, { anon: true, headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.9' } });
  assert.match(tls.headers.get('strict-transport-security'), /max-age=\d{7,}/);
});

test('connecting an assistant shows where the key goes, and a wrong request never passes people on', async () => {
  const reg = await (await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Friendly Helper', redirect_uris: ['https://assistant.example/cb'] }) })).json();
  assert.equal(fs.statSync(path.join(DATA, 'oauth.json')).mode & 0o777, 0o600, 'only this user can read the list of keys');
  const q = `client_id=${reg.client_id}&redirect_uri=${encodeURIComponent('https://assistant.example/cb')}&code_challenge=abc&code_challenge_method=S256&state=s1`;
  const page = await fetch(BASE + '/oauth/authorize?response_type=code&' + q, { redirect: 'manual' });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Your key will be sent to the website/); assert.match(html, /<strong>assistant\.example<\/strong>/);
  assert.match(html, /lights, TV, PS5/, 'it says what the assistant can really do');
  for (const bad of ['response_type=token&' + q, 'response_type=code&' + q.replace('code_challenge_method=S256', 'code_challenge_method=plain')]) {
    const r = await fetch(BASE + '/oauth/authorize?' + bad, { redirect: 'manual' });
    assert.equal(r.status, 400); assert.equal(r.headers.get('location'), null);
  }
});
