// Alexa: "Alexa, ask Home it to turn off the lights", "... how much I have", "... to start my car".
//
// A private Alexa skill (made once in Sherry's own Amazon developer account, see alexa/README.md) sends what was said
// to POST /alexa through the tunnel. Home it does the work itself, the same way its own voice does, and Alexa says
// the answer. No Amazon server, no AWS account and no extra cost: Amazon calls Home it straight.
//
// Who may use it, in four checks, every time:
//   1. Amazon signed it      the request carries Amazon's signature (Signature-256 + its certificate from
//                            s3.amazonaws.com/echo.api/), checked against the exact bytes, and is under 150 s old.
//   2. Your skill            the skill ID matches the one saved in Settings, Assistant, Alexa (or ALEXA_SKILL_ID).
//   3. Your Alexa            the Amazon account must be linked: the first time, Alexa says a link code and you type
//                            it into Home it while signed in. Nobody else's Alexa gets anything.
//   4. Your phone, or your voice code   starting the car and money answers go ahead while your phone is on the home
//                            Wi-Fi; otherwise Alexa asks your voice code (money never asks when you switch that off).
//                            The code counts for that one conversation only; 5 wrong codes and Alexa waits 15 minutes.
// Lights, the TV, the weather, timers, lists and the rest work like Home it's own voice, without a code.
'use strict';
const crypto = require('crypto');
const tls = require('tls');
const path = require('path');
const SIDE = require('./sidefile');

const MONEY_ASKS = ['money', 'bills', 'pay', 'budget', 'afford', 'owes'];
const DIGITS = { zero: '0', oh: '0', o: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const MAX_AGE = 150e3, LINK_MS = 10 * 60e3, WAIT_MS = 15 * 60e3, MISSES = 5, SLOW_MS = 6500;
const EXAMPLES = 'turn off the lights, how much do I have, who owes me, how much did I make driving this week, add milk to my list, or start my car';
// An app's answer, made short enough to say: bullets and line breaks become sentences, tool names go
function speakable(text, lines = 3) {
  const out = String(text || '').split(/\n+/).map(l => l.replace(/^\s*[-•*]\s*/, '').replace(/\s*\([a-z_]+(?:, [a-z_]+)*\)/g, '').replace(/\*\*/g, '').trim()).filter(Boolean).slice(0, lines);
  return out.map(l => /[.!?:]$/.test(l) ? l.replace(/:$/, '.') : l + '.').join(' ').slice(0, 600);
}
// Things said that go straight to one app's question (the money ones wait for your phone or your code).
// -> { app, tool, args, lines, money } or null
function appQuestion(w) {
  if (/\b(owes? me|do i owe|i owe|who owes|split it balance|am i square|all square)\b/.test(w)) return { app: 'split', tool: 'get_balances', lines: 5, money: true };
  if (/\b(safe to spend|can i spend|left to spend|spending money|until payday|till payday)\b/.test(w)) return { app: 'budget', tool: 'safe_to_spend', lines: 2, money: true };
  if (/\b(budget|budgets)\b.*\b(left|status|look|doing)\b|\b(left in my budget|how are my budgets)\b/.test(w)) return { app: 'budget', tool: 'budget_status', lines: 1, money: true };
  if (/\b(spend less|spending check ?in|how am i spending|my spending)\b/.test(w)) return { app: 'budget', tool: 'spending_checkin', lines: 3, money: true };
  if (/\b(driv\w*|deliver\w*|instacart|batches)\b/.test(w) && /\b(make|made|earn\w*|pay|week|today|how much|kilomet\w*|km|per hour|an hour|going)\b/.test(w)) return { app: 'drive', tool: 'drive_status', lines: 3, money: true, drive: true };
  return null;
}
// "Drive it at a glance" -> today, then this week, said simply
function sayDrive(text, data) {
  const w = data && data.week, $ = c => '$' + (Math.round(c) / 100).toFixed(2);
  if (!w || typeof w.earned !== 'number') return speakable(text, 2);
  const today = (String(text).split('\n').find(l => /^Today:|^No batches today/.test(l)) || '').replace(/\s*\([a-z_]+\)/g, '');
  return (today ? today.replace(/\.?$/, '. ') : '') + `This week: ${$(w.earned)} earned in ${w.hours.toFixed(1)} hours and ${w.km} kilometres. After gas and wear, ${$(w.net)}` + (w.perHour != null ? `, which is ${$(w.perHour)} an hour.` : '.') + (w.setAside ? ` Set aside ${$(w.setAside)} for taxes.` : '');
}
const FOLLOW_TOOLS = ['add_expense', 'add_cash_purchase', 'chore_done'];

// Words Alexa heard as a code ("four eight two one", "4821", "48 21") -> "4821", or '' when it isn't one
function spokenDigits(t) {
  const w = String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    .filter(x => !['my', 'code', 'is', 'its', 'it', 's', 'the', 'pin', 'number', 'voice'].includes(x));
  let out = '';
  for (const x of w) { if (/^\d+$/.test(x)) out += x; else if (DIGITS[x] != null) out += DIGITS[x]; else return ''; }
  return out;
}

// Budget it's get_balances text -> a short spoken answer. Lines look like:
//   "Chequing" ("TD" ···1234, depository): $1,234.56
//   "Visa" ("TD", credit): $320.00 owing
function sayBalances(text) {
  const t = String(text || '');
  if (/^No accounts/i.test(t)) return 'Budget it doesn’t have any accounts yet.';
  const rows = [];
  for (const line of t.split('\n')) {
    const m = /^"((?:[^"\\]|\\.)*)" \((.*), (\w+)\): (.+)$/.exec(line.trim()); if (!m) continue;
    let name; try { name = JSON.parse('"' + m[1] + '"'); } catch { name = m[1]; }
    const amt = m[4].replace(/\s*\(about [^)]*\)/, '').replace(/\s+owing$/, '').trim(), owing = /owing$/.test(m[4]);
    rows.push({ name: name.slice(0, 40), type: m[3], amt, owing });
  }
  if (!rows.length) return 'I couldn’t read your balances from Budget it.';
  // cash first (chequing, savings), then what you owe, then the rest
  const rank = r => r.type === 'depository' && !r.owing ? 0 : r.owing ? 1 : 2;
  const list = rows.slice().sort((a, b) => rank(a) - rank(b)), said = list.slice(0, 5).map(r => r.owing ? r.name + ': ' + r.amt + ' owing' : r.name + ': ' + r.amt);
  return said.join('. ') + (list.length > 5 ? '. And ' + (list.length - 5) + ' more in Budget it' : '') + '.';
}

module.exports = function alexa({ DATA_DIR, run, parse, balances, appAsk = async () => { throw new Error('That app isn’t linked to Home it yet.'); }, followUp = async () => ({ say: 'Okay.' }), carStart, carLock, carStop, phoneHome = async () => ({ near: false }), nameFor = () => '', now = () => Date.now(),
  roots = tls.rootCertificates, fetchChain = defaultFetch, skillEnv = () => process.env.ALEXA_SKILL_ID || '' }) {
  const FILE = path.join(DATA_DIR, 'alexa.json');
  // { skill: 'amzn1.ask.skill...', people: { uid: { code: { salt, hash }, money: 'code' | 'open', echos: [{ id, at, last }] } } }
  const db = SIDE.readJson(FILE, () => ({ skill: '', people: {} }));
  if (!db.people || typeof db.people !== 'object') db.people = {};
  const save = () => SIDE.writeJson(FILE, db);
  const me = uid => db.people[uid] || (db.people[uid] = { code: null, money: 'code', echos: [] });
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 40);
  const skillId = () => skillEnv() || db.skill || '';
  const linkCodes = new Map();   // code -> { who: sha(Alexa user), exp }
  const misses = new Map();      // uid or 'link:' + uid -> { n, at }
  const missOf = k => { const m = misses.get(k); return m && now() - m.at < WAIT_MS ? m.n : 0; };
  const miss = k => misses.set(k, { n: missOf(k) + 1, at: now() });

  // ---------- 1. Amazon signed it ----------
  const chains = new Map();   // certificate address -> { leaf, until }
  const rootList = () => (roots || []).map(p => { try { return new crypto.X509Certificate(p); } catch { return null; } }).filter(Boolean);
  let rootCache = null;
  function goodCertUrl(u) {
    let x; try { x = new URL(u); } catch { return false; }
    return x.protocol === 'https:' && x.hostname.toLowerCase() === 's3.amazonaws.com' && x.pathname.startsWith('/echo.api/') && (x.port === '' || x.port === '443') && !x.username && !x.password;
  }
  async function signingCert(u) {
    const hit = chains.get(u); if (hit && hit.until > now()) return hit.leaf;
    const pem = String(await fetchChain(u));
    const certs = (pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || []).map(p => new crypto.X509Certificate(p));
    if (!certs.length) throw new Error('no certificate');
    const t = now(), inDate = c => Date.parse(c.validFrom) <= t && t <= Date.parse(c.validTo);
    const leaf = certs[0];
    if (!certs.every(inDate)) throw new Error('certificate out of date');
    if (!String(leaf.subjectAltName || '').split(/,\s*/).includes('DNS:echo-api.amazon.com')) throw new Error('not Alexa’s certificate');
    for (let i = 0; i < certs.length - 1; i++) if (!certs[i].checkIssued(certs[i + 1]) || !certs[i].verify(certs[i + 1].publicKey)) throw new Error('broken chain');
    const top = certs[certs.length - 1], R = rootCache || (rootCache = rootList());
    if (!R.some(r => r.fingerprint256 === top.fingerprint256 || (top.checkIssued(r) && top.verify(r.publicKey)))) throw new Error('untrusted chain');
    chains.set(u, { leaf, until: Math.min(Date.parse(leaf.validTo), t + 24 * 3600e3) });
    if (chains.size > 20) chains.delete(chains.keys().next().value);
    return leaf;
  }
  async function verify(headers, raw, body) {
    const u = headers['signaturecertchainurl'], sig = headers['signature-256'];
    if (!u || !sig || !goodCertUrl(u)) return 'not signed';
    const leaf = await signingCert(u).catch(() => null); if (!leaf) return 'bad certificate';
    let ok = false; try { ok = crypto.verify('sha256', raw, leaf.publicKey, Buffer.from(String(sig), 'base64')); } catch {}
    if (!ok) return 'bad signature';
    const at = Date.parse(body && body.request && body.request.timestamp);
    if (!at || Math.abs(now() - at) > MAX_AGE) return 'too old';
    const app = (body.context && body.context.System && body.context.System.application && body.context.System.application.applicationId) || (body.session && body.session.application && body.session.application.applicationId);
    if (!skillId() || app !== skillId()) return 'not your skill';
    return '';
  }

  // ---------- answers ----------
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function answer(text, { end = true, attrs = {}, card, ssml, reprompt } = {}) {
    const r = { outputSpeech: ssml ? { type: 'SSML', ssml: '<speak>' + ssml + '</speak>' } : { type: 'PlainText', text: String(text || 'Done.').slice(0, 7000) }, shouldEndSession: end };
    if (card) r.card = { type: 'Simple', title: 'Home it', content: card };
    if (!end) r.reprompt = { outputSpeech: { type: 'PlainText', text: reprompt || 'Go ahead.' } };
    return { version: '1.0', sessionAttributes: end ? {} : attrs, response: r };
  }
  const whoIs = alexaUser => { const h = sha(alexaUser); for (const [uid, p] of Object.entries(db.people)) if ((p.echos || []).some(e => e.id === h)) return uid; return null; };
  function linkAnswer(alexaUser) {
    const who = sha(alexaUser);
    let code = [...linkCodes].find(([, v]) => v.who === who && v.exp > now())?.[0];
    if (!code) {
      for (const [k, v] of linkCodes) if (v.exp <= now()) linkCodes.delete(k);
      do code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'); while (linkCodes.has(code));
      linkCodes.set(code, { who, exp: now() + LINK_MS });
    }
    return answer('', { ssml: 'This Alexa isn’t linked to Home it yet. Your link code is <say-as interpret-as="digits">' + code + '</say-as>. Again: <say-as interpret-as="digits">' + code + '</say-as>. In Home it, open Settings, Assistant, and type it under Alexa.',
      card: 'Link code: ' + code + '\nIn Home it, open Settings > Assistant and type it under Alexa. It works for 10 minutes.' });
  }
  const slow = p => Promise.race([p, new Promise(r => setTimeout(() => r(null), SLOW_MS))]);
  const errText = e => String(e && e.message || e || 'That didn’t work.').replace(/["“”]/g, '');

  // What a sentence needs: 'car' (always the code), 'money' (the code unless switched off), or '' (just do it)
  function needOf(c) {
    if (!c) return '';
    if (c.kind === 'multi') { const n = (c.parts || []).map(needOf); return n.includes('car') ? 'car-multi' : n.includes('money') ? 'money' : ''; }
    if (c.kind === 'car' && c.act === 'start') return 'car';
    if (c.kind === 'ask' && MONEY_ASKS.includes(c.what)) return 'money';
    if (c.kind === 'spend') return 'money';   // "split 40 for groceries": read back, and only a yes adds it
    return '';
  }
  const isBalance = w => /\b(balance|balances|how much (money )?(do i have|have i got|is (there )?in)|in my (bank|account|accounts|chequing|checking|savings))\b/.test(w);

  // Does what was asked; want = { kind: 'car' | 'balance' | 'lock' | 'stop' | 'words', words }
  async function act(uid, want) {
    try {
      if (want.kind === 'car') { const r = await slow(carStart(uid)); return r === null ? 'Asking the car now. Home it shows when it’s running.' : r; }
      if (want.kind === 'lock') { const r = await slow(carLock(uid)); return r === null ? 'Asking the car to lock.' : (typeof r === 'string' && r ? r : 'Locking the car.'); }
      if (want.kind === 'stop') { const r = await slow(carStop(uid)); return r === null ? 'Asking the car to turn off.' : (r || 'Turning the car off.'); }
      if (want.kind === 'balance') { const r = await slow(balances(uid)); return r === null ? 'Budget it is slow to answer. Try again in a moment.' : sayBalances(r); }
      if (want.kind === 'app') {
        const r = await slow(appAsk(uid, want.q.app, want.q.tool, want.q.args || {}));
        if (r === null) return 'That app is slow to answer. Try again in a moment.';
        return want.q.drive ? sayDrive(r.text, r.data) : speakable(r.text, want.q.lines || 3);
      }
      const r = await slow(run(uid, want.words));
      if (r === null) return 'Still working on it. Check Home it in a moment.';
      if (r.follow && ['app-do', 'spend-where', 'spend-group'].includes(r.follow.k)) return { say: r.say, follow: r.follow };
      if (r.say) return r.say;
      if (r.do && r.do.car) return 'Say: start my car.';
      if (r.do && r.do.page) return 'That one is on the Home it screen.';
      return 'Done.';
    } catch (e) { return errText(e); }
  }
  // Asks for the voice code first when it's needed; acts straight away when it isn't
  async function ask(uid, want, attrs) {
    const p = me(uid), need = want.kind === 'car' ? 'car' : want.kind === 'balance' ? 'money' : want.need || '';
    let codeNeeded = need === 'car' || (need === 'money' && p.money !== 'open');
    // Sherry's rule (Dec 8): your phone on the home Wi-Fi is enough; away from it, the voice code
    if (codeNeeded && !attrs.ok) { const n = await Promise.race([phoneHome(uid).catch(() => null), new Promise(r => setTimeout(() => r(null), 3000))]); if (n && n.near) codeNeeded = false; }
    if (codeNeeded && !attrs.ok) {
      if (!p.code) return answer(need === 'car' ? 'Starting the car needs a voice code. Set one in Home it, Settings, Assistant, Alexa.' : 'Money needs a voice code. Set one in Home it, Settings, Assistant, Alexa, or switch the code off for money there.');
      if (missOf(uid) >= MISSES) return answer('Too many wrong codes. Wait 15 minutes.');
      return answer('What’s your voice code?', { end: false, attrs: { want, tries: 0 }, reprompt: 'Say your voice code, or say stop.' });
    }
    return reply(await act(uid, want));
  }
  // An answer that asks back ("Add 40 dollars for groceries to Split it? Say yes or no.") keeps listening
  function reply(r) {
    if (r && typeof r === 'object' && r.follow) return answer(r.say, { end: false, attrs: { follow: r.follow }, reprompt: r.follow.k === 'app-do' ? 'Say yes or no.' : r.say });
    return answer(r, { end: true });
  }
  async function answerFollow(uid, f, words, attrs) {
    if (f.k === 'app-do' && !(f.act && FOLLOW_TOOLS.includes(f.act.tool))) return answer('Okay.');
    if (/^(no|nope|cancel|stop|never ?mind|don'?t)\b/.test(words)) return answer('Okay, I left it.');
    const r = await followUp(uid, f, words).catch(e => ({ say: errText(e) }));
    return reply(r && r.follow ? r : (r && r.say) || 'Okay.');
  }
  function codeIs(uid, said) {
    const c = me(uid).code; if (!c) return false;
    const h = crypto.scryptSync(String(said), Buffer.from(c.salt, 'hex'), 32);
    return crypto.timingSafeEqual(h, Buffer.from(c.hash, 'hex'));
  }
  async function gotCode(uid, said, attrs) {
    if (!attrs.want) return answer('There’s nothing waiting for a code. Say what you’d like first.', { end: false, attrs });
    if (missOf(uid) >= MISSES) return answer('Too many wrong codes. Wait 15 minutes.');
    if (!said || !codeIs(uid, said)) {
      miss(uid);
      const tries = (attrs.tries || 0) + 1;
      if (tries >= 2 || missOf(uid) >= MISSES) return answer('That’s not your code. Try again later.');
      return answer('That’s not it. Try once more.', { end: false, attrs: { want: attrs.want, tries }, reprompt: 'Say your voice code, or say stop.' });
    }
    misses.delete(uid);
    return reply(await act(uid, attrs.want));
  }

  // ---------- 3 + 4. what was said ----------
  async function handle(body) {
    const req = body.request || {}, user = body.session?.user?.userId || body.context?.System?.user?.userId || '';
    const attrs = (body.session && body.session.attributes) || {};
    if (req.type === 'SessionEndedRequest') return { version: '1.0', response: {} };
    if (!user) return answer('I can’t tell who’s asking.');
    const uid = whoIs(user);
    const name = req.intent && req.intent.name, slots = (req.intent && req.intent.slots) || {}, val = k => String(slots[k] && slots[k].value || '').trim();
    if (!uid) return name === 'AMAZON.StopIntent' || name === 'AMAZON.CancelIntent' || name === 'AMAZON.NoIntent' ? answer('Okay.') : linkAnswer(user);
    if (attrs.follow && req.type === 'IntentRequest') {   // answering Home it's question: yes, no, split or cash, a group
      const words = name === 'AMAZON.YesIntent' ? 'yes' : name === 'AMAZON.NoIntent' || name === 'AMAZON.StopIntent' || name === 'AMAZON.CancelIntent' ? 'no'
        : (Object.values(slots).map(x => x && x.value).filter(Boolean).join(' ') || '').toLowerCase().slice(0, 100);
      if (words) return answerFollow(uid, attrs.follow, words, attrs);
    }
    if (name === 'AMAZON.StopIntent' || name === 'AMAZON.CancelIntent' || name === 'AMAZON.NoIntent') return answer('Okay.');
    const p = me(uid), e = p.echos.find(x => x.id === sha(user)); if (e && now() - (e.last || 0) > 60e3) { e.last = now(); save(); }
    if (req.type === 'LaunchRequest') return answer('Home it here. What should I do?', { end: false, attrs: {}, reprompt: 'Try: ' + EXAMPLES + '.' });
    if (req.type !== 'IntentRequest') return answer('Okay.');
    switch (name) {
      case 'AMAZON.HelpIntent': return answer('You can say: ' + EXAMPLES + '. What should I do?', { end: false, attrs: {} });
      case 'AMAZON.FallbackIntent': return answer('I didn’t catch that. Try: ' + EXAMPLES + '.', { end: false, attrs, reprompt: 'What should I do?' });
      case 'CodeIntent': return gotCode(uid, spokenDigits(val('code')), attrs);
      case 'CarStartIntent': return ask(uid, { kind: 'car' }, attrs);
      case 'CarLockIntent': return ask(uid, { kind: 'lock' }, attrs);
      case 'CarStopIntent': return ask(uid, { kind: 'stop' }, attrs);
      case 'BalanceIntent': return ask(uid, { kind: 'balance' }, attrs);
      case 'OwesIntent': return ask(uid, { kind: 'app', need: 'money', q: appQuestion('who owes me') }, attrs);
      case 'SafeToSpendIntent': return ask(uid, { kind: 'app', need: 'money', q: appQuestion('safe to spend') }, attrs);
      case 'BudgetIntent': return ask(uid, { kind: 'app', need: 'money', q: appQuestion('how are my budgets') }, attrs);
      case 'DriveWeekIntent': return ask(uid, { kind: 'app', need: 'money', q: appQuestion('how much did i make driving this week') }, attrs);
      case 'OfferIntent': {   // "is 12 dollars for 8 kilometres worth it", "check an offer: 15 dollars, 10 km, 40 minutes"
        const pay = +val('pay'), km = +val('km'), min = +val('minutes');
        if (!(pay > 0) || !(km > 0)) return answer('Say the pay and the distance, like: is 12 dollars for 8 kilometres worth it.', { end: false, attrs: {}, reprompt: 'Try: is 12 dollars for 8 kilometres worth it.' });
        return ask(uid, { kind: 'app', q: { app: 'drive', tool: 'check_batch', args: { pay, km, ...(min > 0 ? { minutes: min } : {}) }, lines: 1 } }, attrs);
      }
      case 'LightsIntent': {
        const st = /off/i.test(val('state')) ? 'off' : 'on', room = val('room').toLowerCase().replace(/[^a-z0-9 '-]/g, '').slice(0, 40);
        return ask(uid, { kind: 'words', words: 'turn ' + st + ' the ' + (room && !/^(all|all the)$/.test(room) ? room + ' ' : '') + 'lights' }, attrs);
      }
      case 'CommandIntent': case 'AMAZON.YesIntent': {
        const words = name === 'AMAZON.YesIntent' ? 'yes' : val('words').toLowerCase().slice(0, 200);
        if (!words) return answer('What should I do?', { end: false, attrs });
        // a code said while one is waiting ("four eight two one") can land here too
        if (attrs.want && spokenDigits(words)) return gotCode(uid, spokenDigits(words), attrs);
        if (isBalance(words)) return ask(uid, { kind: 'balance' }, attrs);
        const q = appQuestion(words); if (q) return ask(uid, { kind: 'app', need: q.money ? 'money' : '', q }, attrs);
        const c = parse(words), need = needOf(c);
        if (need === 'car-multi') return answer('Ask for the car on its own: say, start my car.');
        if (c && c.kind === 'car') return ask(uid, { kind: c.act === 'start' ? 'car' : c.act === 'lock' ? 'lock' : c.act === 'unlock' ? 'words' : 'stop', words }, attrs);
        return ask(uid, { kind: 'words', words, need }, attrs);
      }
      default: return answer('I didn’t catch that. Try: ' + EXAMPLES + '.');
    }
  }

  // POST /alexa, from Amazon through the tunnel. Anything not signed by Amazon for your skill gets a plain 400.
  async function http(req, res) {
    const bad = (code, why) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ error: why })); };
    if (req.method !== 'POST') return bad(405, 'POST only');
    if (!skillId()) return bad(400, 'Alexa isn’t set up in Home it');
    let raw;
    try {
      raw = await new Promise((ok, no) => { let n = 0; const parts = [];
        req.on('data', c => { n += c.length; if (n > 64e3) { no(new Error('too big')); req.destroy(); } else parts.push(c); });
        req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no); });
    } catch { return bad(413, 'too big'); }
    let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return bad(400, 'bad request'); }
    const why = await verify(req.headers, raw, body);
    if (why) { console.error('Alexa: turned down a request (' + why + ').'); return bad(400, 'bad request'); }
    let out; try { out = await handle(body); } catch (e) { console.error('Alexa:', e.message); out = answer('Something went wrong in Home it.'); }
    const buf = Buffer.from(JSON.stringify(out));
    res.writeHead(200, { 'Content-Type': 'application/json;charset=UTF-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store' }); res.end(buf);
  }

  // ---------- Settings, Assistant, Alexa ----------
  function view(uid, base) {
    const p = db.people[uid] || { echos: [], money: 'code', code: null };
    return { skillSet: !!skillId(), skillFromEnv: !!skillEnv(), skill: skillId() ? skillId().slice(0, 22) + '…' + skillId().slice(-6) : '', endpoint: String(base || '').replace(/\/$/, '') + '/alexa',
      hasCode: !!p.code, money: p.money === 'open' ? 'open' : 'code', car: p.car === 'code' ? 'code' : 'phone', devicesReady: !!db.lambda, echos: (p.echos || []).map(e => ({ id: e.id, at: e.at, last: e.last || null })) };
  }
  function setSkill(id) {
    const v = String(id || '').trim();
    if (v && !/^amzn1\.ask\.skill\.[0-9a-f-]{36}$/i.test(v)) throw new Error('A skill ID looks like amzn1.ask.skill.1a2b3c4d-… Copy it from the Alexa developer console.');
    db.skill = v; save();
    return v ? 'Saved. Alexa can reach Home it now.' : 'Alexa is switched off.';
  }
  function link(uid, code) {
    const k = 'link:' + uid; if (missOf(k) >= MISSES) throw new Error('Too many wrong link codes. Wait 15 minutes.');
    const c = String(code || '').replace(/\D/g, ''), hit = linkCodes.get(c);
    if (!hit || hit.exp < now()) { miss(k); throw new Error('That link code isn’t right, or it’s older than 10 minutes. Ask Alexa again for a new one.'); }
    linkCodes.delete(c); misses.delete(k);
    for (const p of Object.values(db.people)) p.echos = (p.echos || []).filter(e => e.id !== hit.who);   // one Home it person per Amazon account
    const p = me(uid); p.echos.push({ id: hit.who, at: now() }); save();
    return 'Alexa is linked. Try: Alexa, ask Home it to turn off the lights.';
  }
  function setCode(uid, code) {
    const c = String(code || '').trim();
    if (c === '') { me(uid).code = null; save(); return 'Voice code removed. Alexa won’t start the car until you set one.'; }
    if (!/^\d{4}$/.test(c)) throw new Error('The voice code is 4 numbers.');
    if (/^(\d)\1{3}$/.test(c) || ['1234', '4321', '0123', '9876'].includes(c)) throw new Error('Pick a code that’s harder to guess than ' + c + '.');
    const salt = crypto.randomBytes(16);
    me(uid).code = { salt: salt.toString('hex'), hash: crypto.scryptSync(c, salt, 32).toString('hex') }; misses.delete(uid); save();
    return 'Voice code saved.';
  }
  // The Lambda key (alexa-home.js): made with the Alexa sign-in details, only its scrambled form is kept
  function newLambdaKey() { const k = 'hil_' + crypto.randomBytes(24).toString('base64url'); db.lambda = sha(k); save(); return k; }
  const keyOk = k => !!db.lambda && typeof k === 'string' && k.length > 10 && crypto.timingSafeEqual(Buffer.from(sha(k)), Buffer.from(db.lambda));
  // 'phone': "Alexa, turn on the car" works while your phone is home (after "Are you sure?"); 'code': the car isn't an Alexa device
  const carMode = uid => (db.people[uid] && db.people[uid].car) === 'code' ? 'code' : 'phone';
  function setCarMode(uid, mode) { me(uid).car = mode === 'code' ? 'code' : 'phone'; save(); return mode === 'code' ? 'The car is only started with “Alexa, ask Home it” and your code.' : '“Alexa, turn on the car” works while your phone is home.'; }
  function setMoney(uid, open) { me(uid).money = open ? 'open' : 'code'; save(); return open ? 'Alexa answers money questions without the code.' : 'Money questions need your voice code.'; }
  function forget(uid, id) { const p = me(uid), n = p.echos.length; p.echos = p.echos.filter(e => id && e.id !== id); save(); return n === p.echos.length ? 'Nothing to remove.' : 'Alexa unlinked.'; }

  return { http, handle, verify, view, setSkill, link, setCode, setMoney, forget, newLambdaKey, keyOk, carMode, setCarMode, sayBalances, spokenDigits, needOf };
};
module.exports.sayBalances = sayBalances;
module.exports.spokenDigits = spokenDigits;
module.exports.speakable = speakable;
module.exports.appQuestion = appQuestion;
module.exports.sayDrive = sayDrive;

function defaultFetch(u) {
  return fetch(u, { signal: AbortSignal.timeout(4000), redirect: 'error' }).then(r => { if (!r.ok) throw new Error('certificate ' + r.status); return r.text(); });
}
