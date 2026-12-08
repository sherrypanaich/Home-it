// Voice commands, WiZ lights, the TV, the PS5 and Away mode, against stand-ins on 127.0.0.1. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

Object.assign(process.env, { WIZ_BROADCAST: '127.0.0.1:40101,127.0.0.1:40102', WIZ_FIND_MS: '400', WIZ_TIMEOUT_MS: '150',
  TV_HTTP_PORT: '40111', TV_WS_PORT: '40112', TV_WS_PLAIN: '1', TV_SSDP_HOST: '127.0.0.1', TV_SSDP_PORT: '40113', TV_FIND_MS: '200', PS5_PORT: '40121', PS5_BROADCAST: '127.0.0.1', PS5_FIND_MS: '300', WOL_HOST: '127.0.0.1' });
const C = require('../commands');
const fake = require('./fake-home');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-voice-'));
let b1, b2, tv, ps;
test.before(async () => { b1 = await fake.bulb(40101, 'a8bb50000001'); b2 = await fake.bulb(40102, 'a8bb50000002'); tv = await fake.tv(40111, 40112); ps = await fake.ps5(40121); });
test.after(() => { b1.close(); b2.close(); tv.close(); ps.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

const ctx = { rooms: ['Bedroom', 'Kitchen'], lights: [{ mac: 'x1', name: 'Desk lamp' }], lists: [{ key: 'today', name: 'Today' }, { key: 'shop', name: 'Shopping' }, { key: 'lg', name: 'Groceries' }], scenes: require('../wiz').SCENES };
const say = t => { const w = C.wake(t, 'oye'); assert.ok(w.woke, 'should wake: ' + t); return C.parse(w.rest, ctx); };

test('the wake word, heard a few ways', () => {
  for (const t of ['Oye, lights off', 'oy lights off', 'oh yay lights off', 'hoy lights off', 'OYE']) assert.equal(C.wake(t, 'oye').woke, true, t);
  for (const t of ['lights off', 'boyfriend is here', 'oyster sauce']) assert.equal(C.wake(t, 'oye').woke, false, t);
  assert.equal(C.wake('computer lights off', 'computer').rest, 'lights off');
  assert.equal(C.wake('hey home lights off', 'oye').woke, false);
});

test('light commands', () => {
  assert.deepEqual(say('oye turn off the lights'), { heard: 'turn off the lights', kind: 'lights', target: 'all', want: { on: false } });
  assert.deepEqual(say('oye bedroom lights to thirty five percent').want, { dimming: 35 });
  assert.equal(say('oye bedroom lights to thirty five percent').target, 'room:Bedroom');
  assert.equal(say('oye desk lamp on').target, 'mac:x1');
  assert.deepEqual(say('oye make the lights blue').want, { color: 'blue' });
  assert.deepEqual(say('oye movie mode').want, { scene: 18 });
  assert.deepEqual(say('oye cozy').want, { scene: 6 });
  assert.deepEqual(say('oye warm white').want, { temp: 2700 });
  assert.deepEqual(say('oye dim the kitchen').want, { step: -25 });
  assert.deepEqual(say('oye lights off in half an hour'), { heard: 'lights off in 30 minutes', kind: 'sleep', target: 'all', minutes: 30 });
});

test('Jar, music, alarms, reminders and the new questions', () => {
  const jar = t => { const w = C.wake(t, 'jar'); assert.ok(w.woke, 'should wake: ' + t); return C.parse(w.rest, ctx); };
  assert.deepEqual(C.wake('jar lights off', 'jar'), { woke: true, rest: 'lights off' });
  assert.equal(C.wake('jarvis lights off', 'jar').rest, 'lights off');   // Jarvis still works with Jar picked
  assert.equal(C.wake('are lights off', 'jar').woke, false);
  assert.ok(C.vocab(ctx).includes('jar') && C.vocab(ctx).includes('jarvis') && C.vocab({ music: ['Chill Vibes'] }).includes('vibes'));
  assert.deepEqual(jar('jar play taylor swift'), { heard: 'play taylor swift', kind: 'music', act: 'play', where: '', type: '', q: 'taylor swift' });
  assert.deepEqual([jar('jar play my chill playlist on the tv').type, jar('jar play my chill playlist on the tv').q, jar('jar play my chill playlist on the tv').where], ['playlist', 'chill', 'tv']);
  assert.deepEqual([jar('jar play bad guy by billie eilish').q, jar('jar play bad guy by billie eilish').by], ['bad guy', 'billie eilish']);
  assert.equal(jar('jar play songs by drake').type, 'artist');
  assert.equal(jar('jar play some music').act, 'resume');
  assert.equal(jar('jar pause').act, 'pause');
  assert.equal(jar('jar next song').act, 'next');
  assert.equal(jar('jar turn the music up').step, 10);
  assert.equal(jar('jar music volume to 30').to, 30);
  assert.equal(jar('jar whats playing').act, 'what');
  assert.equal(jar('jar add bohemian rhapsody to the queue').act, 'queue');
  assert.equal(jar('jar play netflix').kind, 'tv');   // still opens the TV app
  assert.equal(jar('jar volume up').kind, 'tv');      // plain volume is still the TV's
  let a = jar('jar wake me up at six thirty');
  assert.deepEqual([a.kind, a.act, a.at.h, a.at.m], ['alarm', 'set', 6, 30]);
  a = jar('jar set an alarm for 7 am with music'); assert.deepEqual([a.at.h, a.at.ampm, a.music], [7, 'am', true]);
  assert.equal(jar('jar set an alarm for half past six').at.m, 30);
  assert.equal(jar('jar cancel my alarm').act, 'off');
  assert.equal(jar('jar when is my alarm').what, 'alarms');
  assert.equal(jar('jar snooze').kind, 'snooze');
  a = jar('jar remind me in 20 minutes to check the oven'); assert.deepEqual([a.kind, a.t, a.inMin], ['remind', 'check the oven', 20]);
  a = jar('jar remind me at 5 pm to call mom'); assert.deepEqual([a.kind, a.t, a.at.h, a.at.ampm], ['remind', 'call mom', 5, 'pm']);
  assert.equal(jar('jar remind me to call mom').kind, 'todo');   // no time: a to-do, like before
  assert.equal(jar('jar what bills are due').what, 'bills');
  assert.equal(jar('jar when do i work next').what, 'nextshift');
  assert.equal(jar('jar when should i leave').what, 'leave');
  assert.equal(jar('jar whats on my shopping list').list, 'shop');
  assert.equal(jar('jar whats the weather tomorrow').when, 'tomorrow');
  assert.equal(jar('jar whats tomorrow').what, 'tomorrow');
  assert.equal(jar('jar what day is it').what, 'date');
  assert.equal(jar('jar good morning').what, 'morning');
  assert.equal(jar('jar tell me a joke').what, 'joke');
  assert.equal(jar('jar flip a coin').what, 'coin');
  assert.deepEqual([jar('jar change the wake word to oye').kind, jar('jar change the wake word to oye').word], ['wakeword', 'oye']);
});

test('everything else', () => {
  assert.deepEqual(say('oye add milk to groceries'), { heard: 'add milk to groceries', kind: 'todo', t: 'milk', list: 'lg', listName: 'Groceries' });
  assert.equal(say('oye put eggs on the shopping list').list, 'shop');
  assert.equal(say('oye remind me to call mom').t, 'call mom');
  assert.equal(say('oye set a timer for ten minutes').min, 10);
  assert.equal(say('oye cancel the timer').min, 0);
  assert.equal(say('oye start the car').act, 'start');
  assert.equal(say('oye lock the car').act, 'lock');
  assert.equal(say('oye goodnight').kind, 'goodnight');
  assert.deepEqual([say('oye tv off').kind, say('oye tv off').act], ['tv', 'off']);
  assert.deepEqual([say('oye open netflix').act, say('oye open netflix').arg], ['app', 'netflix']);
  assert.equal(say('oye volume down two').arg, 2);
  assert.equal(say('oye switch to hdmi two').arg, 'KEY_HDMI2');
  assert.deepEqual([say('oye turn on the ps5').kind, say('oye turn on the ps5').act], ['ps5', 'on']);
  assert.equal(say('oye playstation off').act, 'off');
  assert.equal(say('oye im leaving').kind, 'away');
  assert.equal(say('oye im home').on, false);
  assert.equal(say('oye turn off everything').kind, 'alloff');
  assert.equal(say('oye whats the weather').what, 'weather');
  assert.equal(say('oye what do i owe').what, 'owes');   // v2.15.1: who you owe, person by person (it was the two totals)
  assert.equal(say('oye how much money do i have').what, 'money');
  assert.equal(say('oye show me the inbox').page, 'inbox');
  assert.equal(say('oye yes').kind, 'yes');
  assert.equal(say('oye blah blah').kind, 'unknown');
  // times and amounts are heard whole
  assert.equal(say('oye timer one hour thirty minutes').min, 90);
  assert.equal(say('oye set a timer for an hour and a half').min, 90);
  assert.equal(say('oye lights off in one hour and fifteen minutes').minutes, 75);
  assert.deepEqual([say('oye set an alarm for 630').at.h, say('oye set an alarm for 630').at.m], [6, 30]);
  let rm = say('oye remind me tomorrow at 9 to call the bank'); assert.deepEqual([rm.t, rm.at.h, rm.tomorrow], ['call the bank', 9, true]);
  rm = say('oye remind me in one hour and thirty minutes to check the oven'); assert.deepEqual([rm.t, rm.inMin], ['check the oven', 90]);
  // lights: a number said last is the brightness, "close" is off, and a mode that isn't a scene isn't "everything on"
  assert.deepEqual(say('oye lights 30').want, { dimming: 30 });
  assert.deepEqual(say('oye bedroom lights 50'), { heard: 'bedroom lights 50', kind: 'lights', target: 'room:Bedroom', want: { dimming: 50 } });
  assert.deepEqual(C.parse('turn on light 2', { lights: [{ mac: 'x2', name: 'Light 2' }] }).want, { on: true }, 'the 2 is the light’s name');
  assert.deepEqual(say('oye close the lights').want, { on: false });
  assert.deepEqual(say('oye tv time').want, { scene: 18 });
  assert.equal(say('oye sleep mode').kind, 'unknown');
  assert.equal(say('oye show the lights').page, 'lights');
  // questions about work that start with "what time"
  assert.equal(say('oye what time do i work').what, 'nextshift');
  assert.equal(say('oye what time do i have to leave').what, 'leave');
  assert.equal(say('oye what time is it').what, 'time');
  assert.equal(say('oye whats on my list').list, 'today');
  assert.ok(C.vocab(ctx).includes('groceries') && C.vocab(ctx).includes('desk'));
});

test('lights: find, name, rooms, set, brighter, scenes, a bulb that stops answering', async () => {
  const L = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {} });
  assert.equal(await L.find('u1', true), 2);
  let v = await L.view('u1', true);
  assert.deepEqual(v.bulbs.map(b => b.name), ['Light 1', 'Light 2']);
  await assert.rejects(L.apply('u1', 'room:Bedroom', { on: false }), /don’t know/);
  // name and room (as the Lights page does)
  const data = JSON.parse(fs.readFileSync(path.join(DATA, 'lights.json')));
  assert.equal(data.u1.bulbs.length, 2);
  const me = L.words('u1'); assert.equal(me.lights.length, 2);
  assert.match(await L.apply('u1', 'all', L.want({ on: true, dimming: 40 })), /All lights at 40%/);
  assert.equal(b1.st.state, true); assert.equal(b2.st.dimming, 40);
  assert.match(await L.apply('u1', 'all', L.want({ step: 25 })), /brighter/); assert.equal(b1.st.dimming, 65);
  assert.match(await L.apply('u1', 'mac:a8bb50000001', L.want({ color: 'blue' })), /Light 1 blue/); assert.deepEqual([b1.st.r, b1.st.g, b1.st.b], [0, 60, 255]);
  assert.match(await L.apply('u1', 'all', L.want({ scene: 6 })), /Cozy/); assert.equal(b2.st.sceneId, 6);
  assert.throws(() => L.want({ scene: 99 }), /scenes/);
  bulb_mute('a8bb50000002', true);
  assert.match(await L.apply('u1', 'all', { on: false }), /All lights off \(1 didn’t answer\)/);
  bulb_mute('a8bb50000002', false);
  assert.equal(b1.st.state, false);
  assert.match(L.sleepIn('u1', 'all', 20), /off in 20 min/);
  L.stop();
});
test('your own scenes: the lights as they are now, saved under a name and brought back', async () => {
  const L = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {} });
  await L.find('u1', true);
  await L.apply('u1', 'mac:a8bb50000001', L.want({ on: true, dimming: 20, temp: 2700 }));
  await L.apply('u1', 'mac:a8bb50000002', { on: false });
  assert.equal(await L.saveScene('u1', 'Movie'), 'Saved Movie');
  await assert.rejects(L.saveScene('u1', '   '), /name/);
  await L.apply('u1', 'all', L.want({ on: true, dimming: 100, temp: 6500 }));
  assert.equal(b2.st.state, true);
  assert.equal(await L.runScene('u1', 'movie'), 'Movie');
  assert.equal(b1.st.state, true); assert.equal(b1.st.dimming, 20); assert.equal(b1.st.temp, 2700);
  assert.equal(b2.st.state, false, 'a light that was off in the scene goes off');
  let v = await L.view('u1', true);
  assert.deepEqual(v.saved.map(x => [x.name, x.n]), [['Movie', 2]]);
  assert.ok(v.bulbs[0].ip && v.bulbs[0].seen > 0, 'each light says where it is and when it last answered');
  // the same name again replaces it; a bulb that doesn't answer keeps its last-answered time
  assert.equal(await L.saveScene('u1', 'MOVIE'), 'Updated MOVIE');
  assert.equal((await L.view('u1')).saved.length, 1);
  bulb_mute('a8bb50000002', true);
  v = await L.view('u1', true);
  assert.equal(v.bulbs[1].gone, true); assert.ok(v.bulbs[1].seen > 0);
  assert.match(await L.runScene('u1', v.saved[0].id), /1 didn’t answer/);
  bulb_mute('a8bb50000002', false);
  await assert.rejects(L.runScene('u1', 'nope'), /gone/);
  L.stop();
});
const bulb_mute = (mac, on) => on ? fake.bulb.mute.add(mac) : fake.bulb.mute.delete(mac);

test('schedules run at their minute, once', async () => {
  let clock = new Date('2026-12-07T07:00:10');   // a Monday
  const L = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, now: () => clock });
  const data = JSON.parse(fs.readFileSync(path.join(DATA, 'lights.json')));
  data.u1.schedules = [{ id: 's1', at: '07:00', days: [1], target: 'all', act: { on: true, dimming: 80 } }];
  fs.writeFileSync(path.join(DATA, 'lights.json'), JSON.stringify(data));
  const L2 = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, now: () => clock });
  b1.st.state = false; L2.runSchedules(); await new Promise(r => setTimeout(r, 300));
  assert.equal(b1.st.state, true); assert.equal(b1.st.dimming, 80);
  b1.st.state = false; L2.runSchedules(); await new Promise(r => setTimeout(r, 200));
  assert.equal(b1.st.state, false, 'runs once a minute');
  L.stop(); L2.stop();
});

test('turning the lights off ends a wake-up light, so they don’t come back on', async () => {
  process.env.FADE_STEP_MS = '40';
  const L = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {} });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    await L.find('u1', true);
    L.fade('u1', 'all', 15); await wait(60);
    assert.equal(b1.st.state, true, 'the wake-up light is coming on');
    await L.apply('u1', 'all', { on: false }); await wait(160);
    assert.equal(b1.st.state, false, 'off stays off (the wake-up used to turn them back on)');
    // another light is none of the wake-up's business: it carries on
    L.fade('u1', 'mac:a8bb50000001', 15); await wait(60);
    await L.apply('u1', 'mac:a8bb50000002', { on: false }); b1.st.state = false; await wait(160);
    assert.equal(b1.st.state, true, 'still waking');
    await L.apply('u1', 'mac:a8bb50000001', L.want({ on: true, dimming: 40 })); b1.st.state = false; await wait(160);
    assert.equal(b1.st.state, false, 'setting that light yourself ends it too');
  } finally { delete process.env.FADE_STEP_MS; L.stop(); }
});

test('TV: Allow token kept, on from standby, off, volume, apps, PS5 through HDMI, away mode', async () => {
  const L = require('../lights')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {} });
  let nb = [{ ip: '192.168.1.20', mac: '3a:1f:9c:22:7b:e0', state: 'REACHABLE' }];
  const D = require('../devices')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, lights: L, isDark: async () => true, neighbours: async () => nb });
  assert.match(await D.findAll('u1'), /Found Samsung Q60 · found PS5-Sherry/);
  tv.t.power = 'standby';
  assert.equal(await D.tvDo('u1', 'on'), 'TV on'); assert.equal(tv.t.power, 'on');
  assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'devices.json'))).u1.tv.token, 'tok123');
  await D.tvDo('u1', 'volup', 2); assert.deepEqual(tv.t.keys.slice(-2), ['KEY_VOLUP', 'KEY_VOLUP']);
  assert.equal(await D.tvDo('u1', 'app', 'netflix'), 'Opening Netflix'); assert.equal(tv.t.apps.pop(), '3201907018807');
  assert.equal(tv.t.rest, 1, 'opened with a plain web request first');
  tv.t.noRest = true;   // a TV that refuses the web request: the remote-control connection is tried instead
  assert.equal(await D.tvDo('u1', 'app', 'youtube'), 'Opening YouTube'); assert.equal(tv.t.apps.pop(), '111299001912'); assert.equal(tv.t.rest, 1);
  tv.t.noRest = false;
  assert.match(tv.t.lastUrl, /token=tok123/);
  assert.match(await D.psDo('u1', 'on'), /PS5 waking/); assert.equal(tv.t.keys.pop(), 'KEY_HDMI1');
  assert.equal(await D.tvDo('u1', 'off'), 'TV off'); assert.equal(tv.t.power, 'standby');
  const n = tv.t.keys.length; await D.tvDo('u1', 'off'); assert.equal(tv.t.keys.length, n, 'never presses power on a sleeping TV');
  assert.equal((await D.view('u1')).ps5.state, 'rest');
  // the router gave the TV a new address: Home it finds it again by its Wi-Fi address and carries on
  const moved = JSON.parse(fs.readFileSync(path.join(DATA, 'devices.json'))); assert.equal(moved.u1.tv.mac, 'aa:bb:cc:dd:ee:ff');
  moved.u1.tv.ip = '127.0.0.9'; fs.writeFileSync(path.join(DATA, 'devices.json'), JSON.stringify(moved));
  const Dm = require('../devices')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, lights: L, isDark: async () => true,
    neighbours: async () => [{ ip: '127.0.0.1', mac: 'aa:bb:cc:dd:ee:ff', state: 'REACHABLE' }] });
  tv.t.power = 'on'; assert.equal(await Dm.tvDo('u1', 'mute'), 'Mute pressed'); assert.equal(tv.t.keys.pop(), 'KEY_MUTE');
  assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'devices.json'))).u1.tv.ip, '127.0.0.1');
  Dm.stop(); tv.t.power = 'standby';
  // away: phone gone for longer than the wait -> lights and TV off; back after dark -> lights on
  await L.apply('u1', 'all', { on: true }); tv.t.power = 'on';
  const dev = JSON.parse(fs.readFileSync(path.join(DATA, 'devices.json')));
  const D2 = require('../devices')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, lights: L, isDark: async () => true, neighbours: async () => nb });
  const me = { auto: true, after: 15, mac: '3a:1f:9c:22:7b:e0', phone: 'iPhone', welcome: true, state: 'home', since: Date.now() - 3600e3, seen: Date.now() - 20 * 60e3, log: [] };
  dev.u1.away = me; fs.writeFileSync(path.join(DATA, 'devices.json'), JSON.stringify(dev));
  const D3 = require('../devices')({ DATA_DIR: DATA, readBody: null, send: null, changed: () => {}, lights: L, isDark: async () => true, neighbours: async () => nb });
  nb = [];
  await D3.watch();
  let v = await D3.view('u1');
  assert.equal(v.away.state, 'away'); assert.match(v.away.log[0].t, /lights off, TV off/);
  assert.equal(b1.st.state, false); assert.equal(tv.t.power, 'standby');
  nb = [{ ip: '192.168.1.20', mac: '3a:1f:9c:22:7b:e0', state: 'REACHABLE' }];
  await D3.watch();
  v = await D3.view('u1');
  assert.equal(v.away.state, 'home'); assert.match(v.away.log[0].t, /Lights on/); assert.equal(b1.st.state, true); assert.equal(b1.st.temp, 2700);
  [D, D2, D3].forEach(x => x.stop()); L.stop();
});

test('the server: voice commands, the Lights page answers, and the assistant tools', async () => {
  const DATA2 = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-voice2-'));
  const PORT = 8931, BASE = 'http://127.0.0.1:' + PORT, SERVER = path.join(__dirname, '..', 'server.js');
  const env = { ...process.env, DATA_DIR: DATA2, PORT: String(PORT), HOST: '127.0.0.1', WEATHER_URL: 'http://127.0.0.1:1/wx' };
  execFileSync('node', [SERVER, 'add-user', 'Sherry'], { env: { ...env, NEW_PASSWORD: 'correct horse' } });
  const proc = spawn('node', [SERVER], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => proc.stdout.on('data', d => String(d).includes('running at') && res()));
  try {
    const login = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sherry', password: 'correct horse' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const post = async (p, body) => (await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })).json();
    const get = async p => (await fetch(BASE + p, { headers: { Cookie: cookie } })).json();
    await post('/api/op', { op: 'settings.set', args: { key: 'wake', value: 'jar' } });   // these are the “Jar” tests; new homes start on “Jarvis” (jarvis.test.js)
    let r = await get('/api/lights');   // finds the bulbs by itself the first time
    assert.equal(r.bulbs.length, 2);
    r = await post('/api/lights/edit', { mac: 'a8bb50000001', name: 'Bed lamp', room: 'Bedroom' });
    assert.deepEqual(r.rooms, ['Bedroom']);
    r = await post('/api/voice', { text: 'bedroom lights to twenty percent' });
    assert.equal(r.say, 'Bedroom lights at 20%'); assert.equal(b1.st.dimming, 20);
    // a question about a light is answered and switches nothing (asking whether it was off used to turn it off)
    r = await post('/api/voice', { text: 'is the bedroom light off' }); assert.equal(r.say, 'The Bedroom light is on.'); assert.equal(b1.st.state, true);
    r = await post('/api/voice', { text: 'did i turn off the bedroom light' }); assert.equal(r.say, 'The Bedroom light is on.'); assert.equal(b1.st.state, true);
    // an event asked for by name, and the next thing on the calendar
    const HH = require('../home'), soon = HH.addDays(HH.ymd(new Date()), 3);
    await post('/api/op', { op: 'event.add', args: { t: 'Dentist', date: soon, time: '15:30' } });
    r = await post('/api/voice', { text: 'when is my dentist appointment' }); assert.match(r.say, /^Dentist is on \w+day at 3:30 PM$/);
    r = await post('/api/voice', { text: 'what time is the dentist' }); assert.match(r.say, /^Dentist is on \w+day at 3:30 PM$/);
    r = await post('/api/voice', { text: 'when is the hockey game' }); assert.equal(r.say, 'I can’t find hockey game on your calendar');
    r = await post('/api/voice', { text: 'when is my next appointment' }); assert.match(r.say, /^Next is Dentist, on \w+day at 3:30 PM$/);
    await post('/api/op', { op: 'event.del', args: { id: (await get('/api/state')).state.events.find(e => e.t === 'Dentist').id } });
    r = await post('/api/voice', { text: 'is company mode on' }); assert.match(r.say, /^Company mode is off/); assert.equal((await get('/api/state')).state.settings.company || '', '');
    r = await post('/api/voice', { text: 'is away mode on' }); assert.match(r.say, /^Away mode is off/);
    r = await post('/api/voice', { text: 'why are the lights on' }); assert.match(r.say, /Bed lamp.* (is|are) on\.$/); assert.equal(b1.st.dimming, 20);
    r = await post('/api/voice', { text: 'add milk to shopping' });
    assert.equal(r.say, 'Added milk to Shopping');
    assert.equal((await get('/api/state')).state.lists.shop[0].t, 'milk');
    r = await post('/api/voice', { text: 'add milk to the shopping list' }); assert.equal(r.say, 'milk is already on Shopping');   // said twice: on the list once
    assert.equal((await get('/api/state')).state.lists.shop.length, 1);
    // lists by voice: yes or no, the to-do list by its name, a new list
    r = await post('/api/voice', { text: 'is milk on the list' }); assert.equal(r.say, 'Yes, milk is on Shopping');
    r = await post('/api/voice', { text: 'is bread on the shopping list' }); assert.equal(r.say, 'No, bread isn’t on Shopping');
    r = await post('/api/voice', { text: 'remember to call the dentist' }); assert.equal(r.say, 'Added call the dentist to your to-do list');
    r = await post('/api/voice', { text: 'is call the dentist on my to do list' }); assert.equal(r.say, 'Yes, call the dentist is on your to-do list');
    r = await post('/api/voice', { text: 'make a new list called cottage' }); assert.equal(r.say, 'Added a list called Cottage');
    r = await post('/api/voice', { text: 'make a new list called cottage' }); assert.equal(r.say, 'You already have a list called that.');
    r = await post('/api/voice', { text: 'add towels to the cottage list' }); assert.equal(r.say, 'Added towels to Cottage');
    r = await post('/api/voice', { text: 'what do we need' }); assert.equal(r.say, 'Shopping: milk');
    r = await post('/api/voice', { text: 'start the car' }); assert.deepEqual(r.do, { car: 'confirm' });
    // A timer set by voice is kept by the server and rings like an alarm. (It used to be left to the open screen,
    // which never counted it down: the timer was said and nothing rang.)
    const timers = async () => (await get('/api/alarms')).alarms.filter(a => a.kind === 'timer');
    r = await post('/api/voice', { text: 'timer five minutes' }); assert.equal(r.say, 'Timer for 5 minutes'); assert.ok(!r.do || r.do.timer == null, JSON.stringify(r.do));
    let tm = await timers(); assert.equal(tm.length, 1); assert.ok(Math.abs(tm[0].at - Date.now() - 5 * 60e3) < 5000, 'it rings in five minutes');
    r = await post('/api/voice', { text: 'how long is left on the timer' }); assert.equal(r.say, 'About 5 minutes left on the timer');
    r = await post('/api/voice', { text: 'set a timer for 90 seconds' }); assert.equal(r.say, 'Timer for 1 minute 30 seconds');
    tm = await timers(); assert.equal(tm.length, 1, 'a new timer takes over'); assert.ok(Math.abs(tm[0].at - Date.now() - 90e3) < 5000, 'ninety seconds, not two minutes');
    r = await post('/api/voice', { text: 'set a timer for 30 seconds' }); assert.equal(r.say, 'Timer for 30 seconds');
    r = await post('/api/voice', { text: 'how much time is left' }); assert.equal(r.say, 'Less than a minute left on the timer');
    r = await post('/api/voice', { text: 'cancel the timer' }); assert.equal(r.say, 'Timer off'); assert.equal((await timers()).length, 0);
    r = await post('/api/voice', { text: 'cancel the timer' }); assert.equal(r.say, 'There’s no timer');
    r = await post('/api/voice', { text: 'how long is left on the timer' }); assert.equal(r.say, 'There’s no timer running');
    r = await post('/api/voice', { text: 'set a timer for 2 hours' }); assert.equal(r.say, 'Timer for 2 hours');
    r = await post('/api/voice', { text: 'what is this' }); assert.equal(r.missed, true);
    // v2.15.1: said for later is not done now, a question about a weekday is about that day, and "on <day>" is that day once
    r = await post('/api/voice', { text: 'start the car at 7' }); assert.match(r.say, /can’t do that for later yet/); assert.ok(!r.do || !r.do.car, JSON.stringify(r.do));
    r = await post('/api/voice', { text: 'start the car tomorrow morning' }); assert.match(r.say, /can’t do that for later yet/);
    // adding time to a timer or pausing it isn't there yet: it says so and leaves the running timer alone
    r = await post('/api/voice', { text: 'add five minutes to the timer' }); assert.match(r.say, /can’t add time to a timer yet/); assert.equal((await timers()).length, 1, 'the running timer is left alone');
    // taking something off a list ticks it off (it used to read the list out); a list that isn't there says so
    r = await post('/api/voice', { text: 'add bread to the shopping list' }); assert.equal(r.say, 'Added bread to Shopping');
    r = await post('/api/voice', { text: 'remove bread from the shopping list' }); assert.equal(r.say, 'Ticked off bread');
    assert.ok((await get('/api/state')).state.lists.shop.find(x => x.t === 'bread').d, 'bread is ticked');
    r = await post('/api/voice', { text: 'cross off bananas' }); assert.equal(r.say, 'bananas isn’t on your lists');
    r = await post('/api/voice', { text: 'clear the shopping list' }); assert.match(r.say, /can’t clear a list/);
    r = await post('/api/voice', { text: 'add tent to the camping list' }); assert.match(r.say, /^There’s no list called camping\. Your lists are /);
    assert.ok(!(await get('/api/state')).state.lists.today.some(x => /camping/.test(x.t)), 'nothing was added to Today');
    r = await post('/api/voice', { text: 'is the tv on' }); assert.match(r.say, /TV/); assert.ok(!/^(TV on|Turning)/.test(r.say), r.say);
    r = await post('/api/voice', { text: 'how many hours do I work this week' }); assert.match(r.say, /hours? this week, over \d+ days?$|^No shifts this week$/);
    r = await post('/api/voice', { text: 'add a shift tomorrow 9 to 5' }); assert.match(r.say, /can’t change shifts by voice yet/);
    // alarms: two in one sentence are both set, and "change my alarm" moves the one you have instead of adding a second
    await post('/api/voice', { text: 'cancel all alarms' });
    r = await post('/api/voice', { text: 'set an alarm for 6 and 6 30 am' }); assert.match(r.say, /^Alarm set for 6 AM.*\. Alarm set for 6:30 AM/);
    r = await post('/api/voice', { text: 'change my alarm to 9' }); assert.match(r.say, /^Alarm set for 9 .*Your other 2 alarms are still set$/);
    await post('/api/voice', { text: 'cancel all alarms' });
    r = await post('/api/voice', { text: 'wake me up at 7 every weekday' }); assert.match(r.say, /^Alarm set for 7 AM.*every weekday$/);
    r = await post('/api/voice', { text: 'move my alarm to 7 30' }); assert.match(r.say, /^Alarm moved to 7:30 AM.*every weekday$/);   // stays a morning alarm, on its days
    r = await post('/api/voice', { text: 'what alarms do I have' }); assert.match(r.say, /^One alarm, 7:30 AM/);
    await post('/api/voice', { text: 'cancel all alarms' });
    r = await post('/api/voice', { text: 'flash the lights on the car' }); assert.match(r.say, /^I can only start, stop and lock the car/); assert.ok(!r.do || !r.do.car, JSON.stringify(r.do));
    r = await post('/api/voice', { text: 'stop turning off the lights' }); assert.equal(r.say, 'Okay, I won’t');
    // the same alarm or reminder said twice is kept once (two were set, and they rang one after the other)
    const mine = async kind => (await get('/api/alarms')).alarms.filter(a => a.kind === kind && !a.auto);
    await post('/api/voice', { text: 'cancel all my alarms' });
    r = await post('/api/voice', { text: 'set an alarm for 5 15 am' }); assert.match(r.say, /^Alarm set for 5:15 AM/);
    r = await post('/api/voice', { text: 'set an alarm for 5 15 am' }); assert.match(r.say, /^You already have an alarm for 5:15 AM/); assert.equal((await mine('alarm')).length, 1);
    r = await post('/api/voice', { text: 'set an alarm for 5 15 am every monday' }); assert.match(r.say, /^Alarm set for/); assert.equal((await mine('alarm')).length, 2, 'one that repeats is a different alarm');
    const before = (await mine('remind')).length;
    r = await post('/api/voice', { text: 'remind me at 4 10 am to feed the cat' }); r = await post('/api/voice', { text: 'remind me at 4 10 am to feed the cat' });
    assert.match(r.say, /^Okay, I’ll remind you at 4:10 AM/); assert.equal((await mine('remind')).length, before + 1);
    r = await post('/api/voice', { text: 'remind me at 4 10 am to water the plants' }); assert.equal((await mine('remind')).length, before + 2, 'other words: another reminder');
    await post('/api/voice', { text: 'cancel all my alarms' });
    // two things in one breath are both done, and what a part leaves to the screen (the car's question) is passed on
    r = await post('/api/voice', { text: 'set a timer for 10 minutes and turn off the lights' });
    assert.equal(r.say, 'Timer for 10 minutes. All lights off'); tm = await timers(); assert.equal(tm.length, 1); assert.ok(Math.abs(tm[0].at - Date.now() - 10 * 60e3) < 5000, 'the timer runs (it used to be dropped)');
    r = await post('/api/voice', { text: 'turn off the lights and start the car' });
    assert.equal(r.say, 'All lights off. Start the car? Say yes or tap Start'); assert.deepEqual(r.do, { car: 'confirm' });
    // this one used to cancel an alarm and do nothing else
    r = await post('/api/voice', { text: 'turn off the lights and lock the car and set an alarm for 7 am' });
    assert.match(r.say, /^All lights off\. .+\. Alarm set for 7 AM/);
    await post('/api/voice', { text: 'cancel all alarms' });
    r = await post('/api/voice', { text: 'add a meeting tomorrow at 10' }); assert.match(r.say, /can’t add or change events by voice yet/);
    assert.ok(!(await get('/api/state')).state.lists.today.some(x => /meeting/.test(x.t)), 'no to-do called "a meeting tomorrow at 10"');
    r = await post('/api/voice', { text: 'volume 20' }); assert.match(r.say, /can’t set the TV’s volume to a number/);
    r = await post('/api/voice', { text: 'when is sunset' }); assert.match(r.say, /^Sunset is at \d+(:\d\d)? PM today$|^I can’t get the weather right now\.$/);
    assert.ok(!(await get('/api/state')).state.lists.today.some(x => /shift/.test(x.t)), 'no to-do called "a shift tomorrow 9 to 5"');
    r = await post('/api/voice', { text: 'pause the timer' }); assert.match(r.say, /can’t pause a timer yet/); assert.equal((await timers()).length, 1);
    r = await post('/api/voice', { text: 'remind me to take 2 pills at 8 pm' }); assert.match(r.say, /to take 2 pills$|to take 2 pills\b/);
    { const H2 = require('../home'), td = H2.ymd(new Date()), d3 = H2.addDays(td, 3), d4 = H2.addDays(td, 4), name = d => new Date(d + 'T12:00').toLocaleDateString('en-CA', { weekday: 'long' });
      r = await post('/api/op', { op: 'shift.add', args: { date: d3, start: '09:00', end: '17:00' } });
      r = await post('/api/voice', { text: 'do i work on ' + name(d3).toLowerCase() }); assert.match(r.say, new RegExp('^Work on ' + name(d3) + ' 9(:00)? AM to 5(:00)? PM'), r.say);
      r = await post('/api/voice', { text: 'am i working on ' + name(d4).toLowerCase() }); assert.match(r.say, new RegExp('^No work on ' + name(d4)), r.say);
      r = await post('/api/voice', { text: 'wake me at 7 on ' + name(d3).toLowerCase() }); assert.match(r.say, new RegExp('^Alarm set for 7(:00)? AM on ' + name(d3) + '$'), r.say);
      const al = (await get('/api/alarms')).alarms || []; const mine = al.find(a => a.kind === 'alarm');
      if (mine) { assert.equal(H2.ymd(new Date(mine.at)), d3); assert.ok(!mine.days, 'once, not every week'); }
      r = await post('/api/voice', { text: 'cancel all alarms' }); }
    // the TV on: Jar turns it down while you talk and back up after, and TV talk without a clear "Jar" is ignored
    r = await post('/api/devices/find', {}); assert.ok((await get('/api/devices')).tv, JSON.stringify(r));
    tv.t.power = 'on';
    const lk = JSON.parse(fs.readFileSync(path.join(DATA2, 'server.lock'), 'utf8'));
    const local = body => fetch(BASE + '/api/local/voice', { method: 'POST', headers: { 'X-Local-Token': lk.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json());
    await local({ hearing: true }); await new Promise(res => setTimeout(res, 400));   // the first check of the TV's power runs in the background
    const vol = () => -(tv.t.keys.filter(k => k === 'KEY_MUTE').length % 2);   // 0: sound on, -1: muted
    let v0 = vol();
    for (const text of ['And then he said, are you far from here?', 'Yeah', 'Okay, so jaw dropping news tonight.', 'The jar of honey is on the shelf.'])
      assert.equal((await local({ text, woke: true, via: 'vosk' })).ignored, true, text);   // TV talk: whisper didn't hear "Jar" first
    r = await local({ text: 'Jar, something something about the game', woke: true, via: 'vosk' }); assert.equal(r.ignored, true);   // TV on: not a clear command
    r = await local({ text: 'what time is it', woke: true, via: 'answer' }); assert.equal(r.ignored, true);   // an "answer" when nothing was asked
    await new Promise(res => setTimeout(res, 300)); assert.equal(vol(), v0, 'sound as it was');
    await local({ hearing: true }); await new Promise(res => setTimeout(res, 300));
    assert.ok(vol() < v0, 'muted while listening');
    r = await local({ text: 'Jar, what time is it?', woke: true, via: 'vosk' }); assert.match(r.say || JSON.stringify(r), /^It’s /);
    await new Promise(res => setTimeout(res, 1000)); assert.equal(vol(), v0, 'and the sound is back after the answer ' + tv.t.keys.slice(-14).join());
    await local({ hearing: true }); await new Promise(res => setTimeout(res, 300));
    r = await local({ text: 'Jar, turn off the TV.', woke: true, via: 'vosk' }); assert.equal(r.say, 'TV off');
    await new Promise(res => setTimeout(res, 300)); assert.equal(vol(), v0, 'the sound is given back before the TV goes off, so it is not muted when it next comes on');
    r = await post('/api/lights/schedule', { at: '07:30', days: [1, 2, 3, 4, 5], target: 'room:Bedroom', act: 'wake', fade: 20 });
    assert.equal(r.schedules[0].fade, 20);
    assert.equal((await post('/api/lights/schedule', { at: '7', days: [1], act: 'on' })).error, 'Pick a time.');
    assert.equal((await get('/api/voice/words')).ready, false);
    // the assistant (Muse, Claude): a key, then the home tools
    const key = execFileSync('node', [SERVER, 'mcp-key', 'Sherry'], { env, encoding: 'utf8' }).match(/[A-Za-z0-9_-]{30,}/)[0];
    const tool = async (name, args) => (await (await fetch(BASE + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result.content[0].text;
    assert.equal(await tool('set_lights', { which: 'bedroom', color: 'purple' }), 'Bedroom lights purple.');
    assert.match(await tool('set_lights', { scene: 'nope' }), /WiZ scenes/);
    assert.match(await tool('home_status', {}), /Bed lamp \(Bedroom\): on/);
    assert.equal(await tool('home_command', { command: 'start the car' }), 'The car can only be started from the home screen or the phone.');
    // an assistant's timer runs too (it was told "say it there" while a hidden timer started), and two things in one
    // command say what was done and what wasn't (the lights went off and only the car's no was said)
    await post('/api/voice', { text: 'cancel the timer' });
    assert.equal(await tool('home_command', { command: 'set a timer for 5 minutes' }), 'Timer for 5 minutes'); assert.equal((await timers()).length, 1);
    assert.equal(await tool('home_command', { command: 'lock the car and turn off the lights' }), 'The car can only be locked or turned off from the home screen or the phone. All lights off');
    // "wake me up an hour before my shift": that long before the next shift (it set an alarm for an hour from now)
    { const H3 = require('../home'), tm = H3.addDays(H3.ymd(new Date()), 1);
      await post('/api/op', { op: 'shift.add', args: { date: tm, start: '09:00', end: '17:00' } });
      await post('/api/voice', { text: 'cancel all alarms' });
      r = await post('/api/voice', { text: 'wake me up an hour before my shift' }); assert.equal(r.say, 'Alarm set for 8 AM tomorrow, 1 hour before your 9 AM shift');
      r = await post('/api/voice', { text: 'wake me up 90 minutes before work' }); assert.equal(r.say, 'Alarm set for 7:30 AM tomorrow, 1 hour 30 minutes before your 9 AM shift');
      r = await post('/api/voice', { text: 'skip tomorrows alarm' }); assert.match(r.say, /^Cancelled your (7:30|8) AM tomorrow alarm$/);
      r = await post('/api/voice', { text: 'dont wake me tomorrow' }); assert.match(r.say, /^Cancelled your (7:30|8) AM tomorrow alarm$/);
      r = await post('/api/voice', { text: 'nap for 20 minutes' }); assert.match(r.say, /^Alarm set for /);
      await post('/api/voice', { text: 'cancel all alarms' });
      const st = (await get('/api/state')).state; for (const x of st.shifts.filter(x => x.date === tm)) await post('/api/op', { op: 'shift.del', args: { id: x.id } }); }
    // yes or no is true or false: the word "false" is read as no (it counted as yes, so Away went on and everything was
    // switched off), and anything else is refused
    await post('/api/voice', { text: 'bedroom lights on' }); assert.equal(b1.st.state, true);
    assert.doesNotMatch(await tool('set_away', { away: 'false' }), /Away: lights off/); assert.equal(b1.st.state, true);
    assert.match(await tool('set_away', { away: 'maybe' }), /away has to be true or false/); assert.equal(b1.st.state, true);
    assert.match(await tool('set_away', { away: { a: 1 } }), /away has to be true or false/); assert.equal(b1.st.state, true);
    assert.match(await tool('add_todo', { text: true }), /text has to be text/);
    assert.match(await tool('set_away', { away: true }), /Away: lights off/);
    assert.equal(b1.st.state, false);
  } finally { proc.kill(); await new Promise(r => proc.on('exit', r)); fs.rmSync(DATA2, { recursive: true, force: true }); }
});

test('phone nearby: none saved, gone, back, seen recently by Away mode', async () => {
  const DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'home-it-near-'));
  let nb = [];
  const D = require('../devices')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, lights: null, neighbours: async () => nb });
  let r = await D.phoneNear('u9');
  assert.equal(r.near, false); assert.match(r.why, /Save your phone/);
  fs.writeFileSync(path.join(DIR, 'devices.json'), JSON.stringify({ u9: { away: { auto: false, mac: 'aa:bb:cc:dd:ee:ff', phone: 'Pixel', seen: 0 } } }));
  const D2 = require('../devices')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, lights: null, neighbours: async () => nb });
  r = await D2.phoneNear('u9'); assert.equal(r.near, false); assert.match(r.why, /Pixel/);
  nb = [{ ip: '192.168.1.30', mac: 'aa:bb:cc:dd:ee:ff', state: 'STALE' }];
  assert.equal((await D2.phoneNear('u9')).near, false, 'an old neighbour entry doesn’t count');
  nb = [{ ip: '192.168.1.30', mac: 'aa:bb:cc:dd:ee:ff', state: 'REACHABLE' }];
  assert.equal((await D2.phoneNear('u9')).near, true);
  D.stop(); D2.stop(); fs.rmSync(DIR, { recursive: true, force: true });
});

test('phone nearby: only a real answer counts, not an address the laptop is still asking', async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-near2-')), mac = 'aa:bb:cc:dd:ee:ff';
  const make = auto => {
    fs.writeFileSync(path.join(DIR, 'devices.json'), JSON.stringify({ u9: { away: { auto, after: 15, mac, phone: 'Pixel', state: 'home', since: 0, seen: 0, log: [] } } }));
    const o = { seq: [], i: 0 };   // what the network says, look after look
    o.D = require('../devices')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, lights: null, neighbours: async () => { const st = o.seq[Math.min(o.i++, o.seq.length - 1)]; return st ? [{ ip: '192.168.1.30', mac, state: st }] : []; } });
    o.near = async seq => { o.seq = seq; o.i = 0; return (await o.D.phoneNear('u9')).near; };
    return o;
  };
  const a = make(false);
  assert.equal(await a.near(['DELAY', 'PROBE', 'REACHABLE']), true, 'asked, and it answered');
  assert.equal(await a.near(['DELAY', 'PROBE', 'FAILED']), false, 'asked, and nothing answered: the phone left a while ago');
  assert.equal(await a.near(['DELAY']), false, 'still being asked when the wait ran out');
  a.seq = ['PROBE', 'PROBE', null]; a.i = 0;
  assert.equal(await a.D.macNear(mac), false, 'the passenger’s phone gets the same check');
  a.D.stop();
  // Away mode's own look is gentler (a sleeping phone can be slow), but what it saw only counts for the car when the phone really answered
  const b = make(true);
  b.seq = ['PROBE']; b.i = 0; await b.D.watch();
  assert.ok((await b.D.view('u9')).away.seen > 0, 'Away mode gives it the benefit of the doubt');
  assert.equal(await b.near(['STALE']), false, 'the car check doesn’t');
  b.seq = ['REACHABLE']; b.i = 0; await b.D.watch();
  assert.equal(await b.near(['STALE']), true, 'it answered a moment ago');
  b.D.stop(); fs.rmSync(DIR, { recursive: true, force: true });
});

test('“Heading out” stays away while the phone is still here, and welcomes you back after it has left', async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-hold-')), mac = '3a:1f:9c:22:7b:e0', here = [{ ip: '192.168.1.20', mac, state: 'REACHABLE' }];
  fs.writeFileSync(path.join(DIR, 'devices.json'), JSON.stringify({ u1: { away: { auto: true, after: 15, mac, phone: 'iPhone', welcome: true, state: 'home', since: Date.now() - 3600e3, seen: Date.now(), log: [] } } }));
  process.env.AWAY_GONE_MS = '0';
  let nb = here;
  const D = require('../devices')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, lights: null, neighbours: async () => nb });
  const state = async () => (await D.view('u1')).away.state, wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    assert.match(await D.goAway('u1', 'button'), /^Away/);
    await D.watch(); await D.watch();
    assert.equal(await state(), 'away', 'the phone in your pocket doesn’t undo it (it used to, within a minute)');
    nb = []; await wait(5); await D.watch();
    assert.equal(await state(), 'away');
    nb = here; await D.watch();
    assert.equal(await state(), 'home', 'the phone left and came back: welcome home');
    // changed your mind without leaving: saying or pressing "I'm home" still works
    await D.goAway('u1', 'voice'); await D.watch();
    assert.equal(await state(), 'away');
    assert.match(await D.comeHome('u1', 'voice'), /Welcome home/);
    assert.equal(await state(), 'home');
  } finally { delete process.env.AWAY_GONE_MS; D.stop(); fs.rmSync(DIR, { recursive: true, force: true }); }
});

test('lights: every address on the home network is asked by itself too', () => {
  const W = require('../wiz');
  const h = W.hosts({ wlan0: [{ family: 'IPv4', internal: false, address: '192.168.0.27', netmask: '255.255.255.0' }], lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1', netmask: '255.0.0.0' }] });
  assert.equal(h.length, 253); assert.ok(h.includes('192.168.0.28')); assert.ok(!h.includes('192.168.0.27')); assert.ok(!h.includes('192.168.0.255')); assert.ok(!h.includes('192.168.0.0'));
  assert.deepEqual(W.hosts({ big: [{ family: 'IPv4', internal: false, address: '10.0.0.5', netmask: '255.255.0.0' }] }), [], 'a huge network is left alone');
});
