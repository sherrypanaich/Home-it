// Alexa (alexa.js): Amazon's signature, linking an Alexa, the voice code for the car and money, and what is said back.
// The signature tests make a stand-in "Amazon" certificate with openssl. Run with: node --test test/alexa.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ALEXA = require('../alexa');
const CMD = require('../commands');

const SKILL = 'amzn1.ask.skill.12345678-1234-1234-1234-123456789abc';
const CERT_URL = 'https://s3.amazonaws.com/echo.api/echo-api-cert-12.pem';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-alexa-'));

function make(o = {}) {
  const calls = [], t = { now: o.now || Date.now() };
  const a = ALEXA({ DATA_DIR: o.dir || tmp(), now: () => t.now, skillEnv: () => '',
    run: async (uid, words) => { calls.push(['run', words]); return { say: 'Ran: ' + words }; },
    parse: w => CMD.parse(w, {}),
    balances: async () => { calls.push(['balances']); return '"Chequing" ("TD" ···1234, depository): $1,234.56\n"Visa" ("TD", credit): $320.00 owing\n\nNet worth: $914.56 CAD'; },
    carStart: async () => { calls.push(['car']); return 'Starting the car: 6 minutes at 24°'; },
    carLock: async () => { calls.push(['lock']); return 'Locking the car…'; },
    carStop: async () => { calls.push(['stop']); return 'Turning the car off'; },
    appAsk: async (uid, app, tool, args) => { calls.push(['app', app, tool, args]);
      if (tool === 'get_balances') return { text: 'Balances for Sherry:\n- Jaspreet owes you $40.00\n- You owe Ana $12.50\nOverall: you’re owed $27.50.' };
      if (tool === 'drive_status') return { text: 'Today: 2 batches, $31.00 (drives_to_sort).\nThis week ...', data: { week: { earned: 18450, hours: 9.5, km: 212, net: 15210, perHour: 1601, setAside: 2300 } } };
      if (tool === 'check_batch') return { text: '$14.00 in, about $3.10 of gas and wear, $10.90 left = $21.80 an hour, $1.36 a km. Worth it.' };
      return { text: 'ok' }; },
    followUp: async (uid, f, words) => { calls.push(['follow', f.k, words]); return f.k === 'spend-where' ? { say: 'Add 40 dollars for groceries to Split it, shared in House? Say yes or no.', follow: { k: 'app-do', act: { tool: 'add_expense' } } } : { say: 'Added 40 dollars for groceries to House in Split it' }; },
    ...o.with });
  return { a, calls, t };
}
const said = r => r.response.outputSpeech.text || r.response.outputSpeech.ssml;
const req = (intent, slots = {}, attrs = {}, user = 'amzn1.ask.account.SHERRY') => ({
  version: '1.0', session: { new: false, application: { applicationId: SKILL }, user: { userId: user }, attributes: attrs },
  context: { System: { application: { applicationId: SKILL }, user: { userId: user } } },
  request: intent === 'launch' ? { type: 'LaunchRequest', timestamp: new Date().toISOString() }
    : { type: 'IntentRequest', timestamp: new Date().toISOString(), intent: { name: intent, slots: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, { name: k, value: v }])) } } });
async function linked(m, user) {
  const r = await m.a.handle(req('launch', {}, {}, user));
  const code = /digits">(\d{6})</.exec(said(r))[1];
  assert.match(m.a.link('u1', code), /linked/);
  return code;
}

test('spoken codes and balances are read the way Alexa hears them', () => {
  assert.equal(ALEXA.spokenDigits('four eight two one'), '4821');
  assert.equal(ALEXA.spokenDigits('48 21'), '4821');
  assert.equal(ALEXA.spokenDigits('my code is 4821'), '4821');
  assert.equal(ALEXA.spokenDigits('turn off the lights'), '');
  const s = ALEXA.sayBalances('"Visa" ("TD", credit): $320.00 owing\n"Chequing" ("TD" ···1234, depository): $1,234.56\n"Savings" ("EQ", depository): 50.00 USD (about $68.00 CAD)');
  assert.equal(s, 'Chequing: $1,234.56. Savings: 50.00 USD. Visa: $320.00 owing.');
  assert.match(ALEXA.sayBalances('No accounts yet. Connect a bank'), /doesn’t have any accounts/);
});

test('a new Alexa gets nothing but a link code, and the code links it once', async () => {
  const m = make();
  const r = await m.a.handle(req('LightsIntent', { state: 'off' }));
  assert.match(said(r), /isn’t linked to Home it yet/); assert.equal(m.calls.length, 0);
  const code = /digits">(\d{6})</.exec(said(r))[1];
  assert.match(r.response.card.content, new RegExp(code));
  assert.equal(/digits">(\d{6})</.exec(said(await m.a.handle(req('launch'))))[1], code, 'asking again gives the same code');
  assert.throws(() => m.a.link('u1', '000000' === code ? '111111' : '000000'), /isn’t right/);
  m.a.link('u1', code);
  assert.throws(() => m.a.link('u1', code), /isn’t right/, 'a code works once');
  const on = await m.a.handle(req('LightsIntent', { state: 'off', room: 'bedroom' }));
  assert.equal(said(on), 'Ran: turn off the bedroom lights');
  assert.equal(m.a.view('u1', 'https://home.example').echos.length, 1);
  assert.equal(m.a.view('u1', 'https://home.example').endpoint, 'https://home.example/alexa');
  // someone else's Amazon account is still a stranger
  assert.match(said(await m.a.handle(req('BalanceIntent', {}, {}, 'amzn1.ask.account.GUEST'))), /isn’t linked/);
});

test('link codes run out after 10 minutes, and guessing stops after 5 misses', async () => {
  const m = make(), r = await m.a.handle(req('launch')), code = /digits">(\d{6})</.exec(said(r))[1];
  m.t.now += 11 * 60e3;
  assert.throws(() => m.a.link('u1', code), /older than 10 minutes/);
  for (let i = 0; i < 4; i++) assert.throws(() => m.a.link('u1', '99999' + i));
  assert.throws(() => m.a.link('u1', code), /Too many wrong link codes/);
});

test('the car always needs the voice code; money does until it is switched off', async () => {
  const m = make(); await linked(m);
  assert.match(said(await m.a.handle(req('CarStartIntent'))), /needs a voice code. Set one/);
  assert.throws(() => m.a.setCode('u1', '1111'), /harder to guess/);
  assert.throws(() => m.a.setCode('u1', '12'), /4 numbers/);
  m.a.setCode('u1', '4821');
  const ask = await m.a.handle(req('CarStartIntent'));
  assert.equal(said(ask), 'What’s your voice code?'); assert.equal(ask.response.shouldEndSession, false);
  assert.deepEqual(m.calls, [], 'nothing happens before the code');
  const wrong = await m.a.handle(req('CodeIntent', { code: '1357' }, ask.sessionAttributes));
  assert.match(said(wrong), /not it. Try once more/); assert.deepEqual(m.calls, []);
  const right = await m.a.handle(req('CodeIntent', { code: '4821' }, wrong.sessionAttributes));
  assert.equal(said(right), 'Starting the car: 6 minutes at 24°'); assert.deepEqual(m.calls, [['car']]);
  // money: the code first, said as words this time, landing on the catch-all
  const b = await m.a.handle(req('CommandIntent', { words: 'how much money do I have in my account' }));
  assert.equal(said(b), 'What’s your voice code?');
  const b2 = await m.a.handle(req('CommandIntent', { words: 'four eight two one' }, b.sessionAttributes));
  assert.equal(said(b2), 'Chequing: $1,234.56. Visa: $320.00 owing.');
  m.a.setMoney('u1', true);
  assert.equal(said(await m.a.handle(req('BalanceIntent'))), 'Chequing: $1,234.56. Visa: $320.00 owing.');
  assert.equal(said(await m.a.handle(req('CarStartIntent'))), 'What’s your voice code?', 'the car still asks');
  // locking and turning the car off are safe, like the night check's Lock button
  assert.match(said(await m.a.handle(req('CarLockIntent'))), /Locking the car/);
  assert.match(said(await m.a.handle(req('CommandIntent', { words: 'turn off the car' }))), /Turning the car off/);
  const n = m.calls.length;   // the car inside a longer sentence still waits for the code
  assert.match(said(await m.a.handle(req('CommandIntent', { words: 'start the car and turn on the lights' }))), /on its own|voice code/);
  assert.equal(m.calls.length, n);
  assert.equal(m.a.needOf({ kind: 'multi', parts: [{ kind: 'lights' }, { kind: 'car', act: 'start' }] }), 'car-multi');
  assert.equal(m.a.needOf({ kind: 'multi', parts: [{ kind: 'lights' }, { kind: 'ask', what: 'bills' }] }), 'money');
});

test('with your phone home, the car and money go ahead without the code', async () => {
  const st = { near: true }, m = make({ with: { phoneHome: async () => st } }); await linked(m); m.a.setCode('u1', '4821');
  assert.equal(said(await m.a.handle(req('CarStartIntent'))), 'Starting the car: 6 minutes at 24°');
  assert.equal(said(await m.a.handle(req('BalanceIntent'))), 'Chequing: $1,234.56. Visa: $320.00 owing.');
  st.near = false;
  assert.equal(said(await m.a.handle(req('BalanceIntent'))), 'What’s your voice code?');
  m.a.setCode('u1', '');
  assert.match(said(await m.a.handle(req('CarStartIntent'))), /needs a voice code/);
  st.near = true;
  assert.match(said(await m.a.handle(req('CarStartIntent'))), /Starting/, 'no code set, but the phone is home');
});

test('all four apps: Split it, Budget it and Drive it answer through Home it, with the same phone-or-code rule', async () => {
  const st = { near: true }, m = make({ with: { phoneHome: async () => st } }); await linked(m); m.a.setCode('u1', '4821');
  assert.equal(said(await m.a.handle(req('OwesIntent'))), 'Balances for Sherry. Jaspreet owes you $40.00. You owe Ana $12.50. Overall: you’re owed $27.50.');
  assert.match(said(await m.a.handle(req('CommandIntent', { words: 'how much can i spend until payday' }))), /ok/);
  assert.deepEqual(m.calls.at(-1), ['app', 'budget', 'safe_to_spend', {}]);
  assert.equal(said(await m.a.handle(req('DriveWeekIntent'))), 'Today: 2 batches, $31.00. This week: $184.50 earned in 9.5 hours and 212 kilometres. After gas and wear, $152.10, which is $16.01 an hour. Set aside $23.00 for taxes.');
  assert.match(said(await m.a.handle(req('OfferIntent', { pay: '14', km: '8', minutes: '30' }))), /Worth it/);
  assert.deepEqual(m.calls.at(-1), ['app', 'drive', 'check_batch', { pay: 14, km: 8, minutes: 30 }]);
  assert.match(said(await m.a.handle(req('OfferIntent', { pay: '14' }))), /Say the pay and the distance/);
  st.near = false;   // away: money waits for the code; checking an offer is just maths, no code
  assert.equal(said(await m.a.handle(req('OwesIntent'))), 'What’s your voice code?');
  assert.match(said(await m.a.handle(req('OfferIntent', { pay: '14', km: '8' }))), /Worth it/);
});

test('adding an expense asks back, and only a yes adds it', async () => {
  const runs = [], m = make({ with: { phoneHome: async () => ({ near: true }), run: async (uid, w) => { runs.push(w); return { say: 'Forty dollars for groceries: shared in Split it, or cash in Budget it? Say split or cash.', follow: { k: 'spend-where', c: { amount: 40 } } }; } } });
  await linked(m);
  const q = await m.a.handle(req('CommandIntent', { words: 'split 40 dollars for groceries' }));
  assert.match(said(q), /split or cash/); assert.equal(q.response.shouldEndSession, false);
  const q2 = await m.a.handle(req('CommandIntent', { words: 'split' }, q.sessionAttributes));
  assert.match(said(q2), /Say yes or no/); assert.equal(q2.sessionAttributes.follow.k, 'app-do');
  const no = await m.a.handle(req('AMAZON.NoIntent', {}, q2.sessionAttributes));
  assert.equal(said(no), 'Okay, I left it.');
  const yes = await m.a.handle(req('AMAZON.YesIntent', {}, q2.sessionAttributes));
  assert.match(said(yes), /^Added 40 dollars/);
  assert.deepEqual(m.calls.filter(c => c[0] === 'follow'), [['follow', 'spend-where', 'split'], ['follow', 'app-do', 'yes']]);
  // a follow-up that names some other tool is ignored
  const odd = await m.a.handle(req('AMAZON.YesIntent', {}, { follow: { k: 'app-do', act: { tool: 'remove_goal' } } }));
  assert.equal(said(odd), 'Okay.'); assert.equal(m.calls.filter(c => c[0] === 'follow').length, 2);
});

test('money said through Home it’s own words asks for the code too', async () => {
  const m = make(); await linked(m); m.a.setCode('u1', '4821');
  const r = await m.a.handle(req('CommandIntent', { words: 'what bills are due' }));
  assert.equal(said(r), 'What’s your voice code?'); assert.equal(m.calls.length, 0);
  const ok = await m.a.handle(req('CodeIntent', { code: '4821' }, r.sessionAttributes));
  assert.equal(said(ok), 'Ran: what bills are due');
  assert.equal(said(await m.a.handle(req('CommandIntent', { words: "what's the weather" }))), "Ran: what's the weather", 'no code for the weather');
});

test('five wrong voice codes make Alexa wait 15 minutes', async () => {
  const m = make(); await linked(m); m.a.setCode('u1', '4821');
  for (let i = 0; i < 3; i++) {
    const a = await m.a.handle(req('CarStartIntent'));
    const w1 = await m.a.handle(req('CodeIntent', { code: '1111' }, a.sessionAttributes));
    if (!w1.response.shouldEndSession) await m.a.handle(req('CodeIntent', { code: '2222' }, w1.sessionAttributes));
  }
  assert.match(said(await m.a.handle(req('CarStartIntent'))), /Too many wrong codes/);
  m.t.now += 16 * 60e3;
  const a = await m.a.handle(req('CarStartIntent'));
  assert.match(said(await m.a.handle(req('CodeIntent', { code: '4821' }, a.sessionAttributes))), /Starting the car/);
});

test('the skill ID must look like one, and links survive a restart', async () => {
  const dir = tmp(), m = make({ dir }); await linked(m); m.a.setCode('u1', '4821');
  assert.throws(() => m.a.setSkill('hello'), /amzn1\.ask\.skill/);
  assert.match(m.a.setSkill(SKILL), /Saved/);
  const again = make({ dir });
  assert.equal(again.a.view('u1', 'https://x').echos.length, 1); assert.equal(again.a.view('u1', 'https://x').hasCode, true);
  assert.equal(again.a.view('u1', 'https://x').skillSet, true);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'alexa.json'), 'utf8'), /4821|SHERRY/, 'no code or Amazon id kept in the clear');
  assert.match(again.a.forget('u1', ''), /unlinked/);
  assert.match(said(await again.a.handle(req('launch'))), /isn’t linked/);
});

// ---------- Amazon's signature ----------
let pki = null;
try {
  const d = tmp(), o = (...a) => execFileSync('openssl', a, { cwd: d, stdio: 'pipe' });
  fs.writeFileSync(path.join(d, 'ext.cnf'), 'subjectAltName=DNS:echo-api.amazon.com\n');
  fs.writeFileSync(path.join(d, 'ca.cnf'), 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n');
  o('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=Test Root', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
  const leaf = (name, ext) => { o('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', name + '.key', '-out', name + '.csr', '-subj', '/CN=echo-api.amazon.com');
    o('x509', '-req', '-in', name + '.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', name + '.pem', '-days', '1', '-extfile', ext); };
  leaf('leaf', 'ext.cnf');
  fs.writeFileSync(path.join(d, 'other.cnf'), 'subjectAltName=DNS:example.com\n'); leaf('other', 'other.cnf');
  const r = f => fs.readFileSync(path.join(d, f), 'utf8');
  pki = { ca: r('ca.pem'), leaf: r('leaf.pem') + r('ca.pem'), key: r('leaf.key'), other: r('other.pem') + r('ca.pem'), otherKey: r('other.key') };
} catch { pki = null; }

test('only requests Amazon signed for your skill, in the last 150 seconds, get in', { skip: !pki && 'openssl not here' }, async () => {
  let chain = pki.leaf;
  const m = make({ with: { roots: [pki.ca], fetchChain: async u => { assert.equal(u, CERT_URL); return chain; } } });
  m.a.setSkill(SKILL);
  const body = req('launch'), raw = Buffer.from(JSON.stringify(body));
  const sign = (b, key = pki.key) => crypto.sign('sha256', b, key).toString('base64');
  const h = (b, extra = {}) => ({ signaturecertchainurl: CERT_URL, 'signature-256': sign(b), ...extra });
  assert.equal(await m.a.verify(h(raw), raw, body), '');
  const tampered = Buffer.from(raw.toString().replace('LaunchRequest', 'LaunchRequesT'));
  assert.equal(await m.a.verify(h(raw), tampered, body), 'bad signature');
  assert.equal(await m.a.verify({ 'signature-256': sign(raw) }, raw, body), 'not signed');
  for (const u of ['http://s3.amazonaws.com/echo.api/x.pem', 'https://s3.amazonaws.com/EcHo.aPi/x.pem', 'https://s3.amazonaws.com:563/echo.api/x.pem', 'https://evil.com/echo.api/x.pem', 'https://s3.amazonaws.com/invalid.path/x.pem'])
    assert.equal(await m.a.verify(h(raw, { signaturecertchainurl: u }), raw, body), 'not signed', u);
  const old = req('launch'); old.request.timestamp = new Date(Date.now() - 200e3).toISOString();
  const oldRaw = Buffer.from(JSON.stringify(old));
  assert.equal(await m.a.verify(h(oldRaw), oldRaw, old), 'too old');
  const theirs = req('launch'); theirs.context.System.application.applicationId = 'amzn1.ask.skill.00000000-0000-0000-0000-000000000000';
  const theirsRaw = Buffer.from(JSON.stringify(theirs));
  assert.equal(await m.a.verify(h(theirsRaw), theirsRaw, theirs), 'not your skill');
  // a certificate that isn't for echo-api.amazon.com, or one nobody trusts, is turned down
  const m2 = make({ with: { roots: [pki.ca], fetchChain: async () => pki.other } }); m2.a.setSkill(SKILL);
  assert.equal(await m2.a.verify({ signaturecertchainurl: CERT_URL, 'signature-256': sign(raw, pki.otherKey) }, raw, body), 'bad certificate');
  const m3 = make({ with: { fetchChain: async () => pki.leaf } }); m3.a.setSkill(SKILL);   // the real roots: our test root isn't one
  assert.equal(await m3.a.verify(h(raw), raw, body), 'bad certificate');
  chain = 'not a certificate';
  const m4 = make({ with: { roots: [pki.ca], fetchChain: async () => chain } }); m4.a.setSkill(SKILL);
  assert.equal(await m4.a.verify(h(raw), raw, body), 'bad certificate');
});
