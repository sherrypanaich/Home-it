// Alexa through the real server: settings, and nothing unsigned gets through /alexa. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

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
