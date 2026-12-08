// Alexa through the real server: settings, and nothing unsigned gets through /alexa. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');

const SERVER = path.join(__dirname, '..', 'server.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-alexa-srv-'));
const PORT = 8941, WX = 8942, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: `http://127.0.0.1:${WX}/wx`, GEOCODE_URL: `http://127.0.0.1:${WX}/geo`, BACKUP_COPY_DIR: path.join(DATA, 'copy'), HOME_IT_QUIET: '1', BACKLIGHT_DIR: path.join(DATA, 'no-backlight'), ALEXA_SKILL_ID: '' };
let proc, fake, cookie = '';
const call = async (p, body, anon) => {
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(anon ? {} : { Cookie: cookie }) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json };
};
const SKILL = 'amzn1.ask.skill.12345678-1234-1234-1234-123456789abc';
const launch = () => ({ version: '1.0', session: { user: { userId: 'amzn1.ask.account.X' }, application: { applicationId: SKILL } }, context: { System: { application: { applicationId: SKILL }, user: { userId: 'amzn1.ask.account.X' } } }, request: { type: 'LaunchRequest', timestamp: new Date().toISOString() } });

test.before(async () => {
  execFileSync('node', [SERVER, 'add-user', 'Sherry'], { env: { ...env, NEW_PASSWORD: 'correct horse' } });
  await new Promise(res => { fake = require('./fake-weather')(WX, res); });
  proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sherry', password: 'correct horse' }) });
  cookie = (r.headers.get('set-cookie') || '').split(';')[0];
});
test.after(async () => { proc.kill(); await new Promise(r => proc.exitCode != null ? r() : proc.on('exit', r)); fake.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('Alexa settings need sign-in, and /alexa turns down anything Amazon didn’t sign', async () => {
  assert.equal((await call('/api/alexa', null, true)).status, 401);
  assert.equal((await call('/alexa', launch(), true)).status, 400, 'not set up yet');
  const v = await call('/api/alexa');
  assert.equal(v.status, 200); assert.equal(v.json.skillSet, false); assert.match(v.json.endpoint, /\/alexa$/);
  assert.equal((await call('/api/alexa/skill', { id: 'nope' })).status, 400);
  const s = await call('/api/alexa/skill', { id: SKILL });
  assert.equal(s.status, 200); assert.equal(s.json.skillSet, true);
  const c = await call('/api/alexa/code', { code: '4821' });
  assert.equal(c.json.hasCode, true);
  assert.equal((await call('/api/alexa/money', { open: true })).json.money, 'open');
  assert.equal((await call('/api/alexa/link', { code: '123456' })).status, 400);
  // set up now, but still unsigned: turned down, and nothing about Sherry comes back
  const r = await fetch(BASE + '/alexa', { method: 'POST', headers: { 'Content-Type': 'application/json', SignatureCertChainUrl: 'https://s3.amazonaws.com/echo.api/x.pem', 'Signature-256': 'AAAA' }, body: JSON.stringify(launch()) });
  assert.equal(r.status, 400); assert.doesNotMatch(await r.text(), /link code|Sherry/);
  assert.equal((await fetch(BASE + '/alexa')).status, 405);
});

test('Alexa devices: Alexa signs in once with your Home it password, and the Lambda passes requests through', async () => {
  const d = await call('/api/alexa/devices', {});
  assert.equal(d.status, 200); const D = d.json.details;
  assert.match(D.clientId, /^c_alexa_/); assert.ok(D.clientSecret && D.lambdaKey);
  assert.equal(d.json.devicesReady, true);
  assert.equal((await call('/api/alexa')).json.details, undefined, 'shown once');
  const back = 'https://pitangui.amazon.com/api/skill/link/M2ABCDEFGHIJ';
  const verifier = crypto.randomBytes(32).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const form = (o) => new URLSearchParams(o).toString();
  const auth = async (redirect, pw = 'correct horse') => fetch(BASE + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: BASE },
    body: form({ client_id: D.clientId, redirect_uri: redirect, response_type: 'code', state: 'st', code_challenge: challenge, code_challenge_method: 'S256', scope: 'home-it', name: 'Sherry', password: pw }) });
  assert.equal((await auth('https://evil.example/api/skill/link/M2ABCDEFGHIJ')).status, 400, 'only Amazon’s own return addresses');
  assert.equal((await auth('https://pitangui.amazon.com/api/skill/link/M2ABC/../../x')).status, 400);
  const a = await auth(back);
  assert.equal(a.status, 302); const loc = new URL(a.headers.get('location'));
  assert.equal(loc.origin + loc.pathname, back); const code = loc.searchParams.get('code'); assert.ok(code);
  const tok = await fetch(BASE + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ grant_type: 'authorization_code', code, redirect_uri: back, client_id: D.clientId, client_secret: D.clientSecret, code_verifier: verifier }) });
  assert.equal(tok.status, 200); const { access_token } = await tok.json();
  // the Alexa token can't use the assistant tools
  assert.equal((await fetch(BASE + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })).status, 401);
  // through the Lambda file itself
  process.env.HOME_IT_URL = BASE; process.env.HOME_IT_KEY = D.lambdaKey;
  const { handler } = await import(path.join(__dirname, '..', 'alexa', 'lambda', 'index.mjs'));
  const discover = { directive: { header: { namespace: 'Alexa.Discovery', name: 'Discover', messageId: '1', payloadVersion: '3' }, payload: { scope: { type: 'BearerToken', token: access_token } } } };
  const r = await handler(discover);
  assert.equal(r.event.header.name, 'Discover.Response'); assert.ok(Array.isArray(r.event.payload.endpoints));
  process.env.HOME_IT_KEY = 'wrong';
  assert.equal((await handler(discover)).event.payload.type, 'INVALID_AUTHORIZATION_CREDENTIAL');
  process.env.HOME_IT_KEY = D.lambdaKey;
  discover.directive.payload.scope.token = 'not-a-token';
  assert.equal((await handler(discover)).event.payload.type, 'INVALID_AUTHORIZATION_CREDENTIAL');
  // the car setting
  assert.equal((await call('/api/alexa/car', { mode: 'code' })).json.car, 'code');
});

test('Drive it can be linked to Home it, so Alexa can ask about driving', () => {
  const out = execFileSync('node', [SERVER, 'link-drive', 'Sherry'], { env: { ...env, APP_URL: 'http://127.0.0.1:1', APP_KEY: 'hik_test_key_1234567890' }, encoding: 'utf8' });
  assert.match(out, /Drive it is linked/);
  assert.match(execFileSync('node', [SERVER, 'unlink-drive', 'Sherry'], { env, encoding: 'utf8' }), /Drive it is unlinked/);
});
