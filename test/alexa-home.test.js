// Alexa devices (alexa-home.js): what shows up in the Alexa app and what each plain phrase does. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const HOME = require('../alexa-home');

function make(o = {}) {
  const did = [], st = { phone: o.phone ?? true, mode: o.mode || 'phone' };
  const bulbs = [{ mac: 'aa', name: 'Light 1', room: 'Bedroom', now: { on: true, dimming: 60 } }, { mac: 'bb', name: 'Light 2', room: 'Bedroom', now: { on: false } }, { mac: 'cc', name: 'Desk lamp', room: '', now: { on: false } }];
  const h = HOME({ userOf: t => t === 'good' ? 'u1' : null, keyOk: k => k === 'key',
    lights: { view: async () => ({ bulbs }), apply: async (uid, t, w) => { did.push(['light', t, w]); return 'ok'; }, want: w => w, savedNames: () => [{ id: 's1', name: 'Movie' }], runScene: async (u, id) => did.push(['scene', id]) },
    devices: { view: async () => ({ tv: { name: 'Samsung', power: 'on' }, ps5: { state: 'rest' } }), tvDo: async (u, a) => did.push(['tv', a]), psDo: async (u, a) => did.push(['ps5', a]) },
    car: { linked: () => true, view: async () => ({ run: null }), start: async (u, b) => { did.push(['car', b.from]); return 'Starting'; }, stop: async () => did.push(['carstop']) },
    carMode: () => st.mode, phoneHome: async () => ({ near: st.phone }) });
  return { h, did, st };
}
const dir = (ns, name, endpointId, payload = {}, token = 'good') => ({ directive: { header: { namespace: ns, name, messageId: 'm', correlationToken: 'ct', payloadVersion: '3' },
  ...(endpointId ? { endpoint: { endpointId, scope: { type: 'BearerToken', token } } } : {}), payload: endpointId ? payload : { scope: { type: 'BearerToken', token }, ...payload } } });

test('discovery: one light per room, lone lights, scenes, the TV, the PS5 and the car (with Are you sure)', async () => {
  const { h } = make();
  const r = await h.handle(dir('Alexa.Discovery', 'Discover'));
  assert.equal(r.event.header.name, 'Discover.Response');
  const eps = r.event.payload.endpoints, names = eps.map(e => e.friendlyName);
  assert.deepEqual(names, ['Bedroom lights', 'Desk lamp', 'Movie', 'TV', 'PlayStation', 'Car']);
  const car = eps.find(e => e.endpointId === 'car');
  assert.deepEqual(car.capabilities.find(c => c.interface === 'Alexa.PowerController').verificationsRequired, [{ directive: 'TurnOn', methods: [{ '@type': 'Confirmation' }] }]);
  assert.ok(eps.every(e => /^[A-Za-z0-9_\-=#;:?@&]{1,256}$/.test(e.endpointId)), 'endpoint ids Alexa accepts');
  const off = make({ mode: 'code' });
  assert.ok(!(await off.h.handle(dir('Alexa.Discovery', 'Discover'))).event.payload.endpoints.some(e => e.endpointId === 'car'), 'car left out in code mode');
});

test('a token that isn’t Alexa’s sign-in gets nothing', async () => {
  const { h, did } = make();
  const r = await h.handle(dir('Alexa.PowerController', 'TurnOff', 'tv', {}, 'stolen'));
  assert.equal(r.event.payload.type, 'INVALID_AUTHORIZATION_CREDENTIAL'); assert.equal(did.length, 0);
});

test('lights, brightness, scenes, TV and PS5 do what was said', async () => {
  const { h, did } = make();
  const eps = (await h.handle(dir('Alexa.Discovery', 'Discover'))).event.payload.endpoints, room = eps[0].endpointId, lamp = eps[1].endpointId, scene = eps[2].endpointId;
  const r = await h.handle(dir('Alexa.PowerController', 'TurnOff', room));
  assert.equal(r.event.header.name, 'Response'); assert.equal(r.event.header.correlationToken, 'ct');
  assert.equal(r.context.properties[0].value, 'OFF');
  await h.handle(dir('Alexa.PowerController', 'TurnOn', lamp));
  await h.handle(dir('Alexa.BrightnessController', 'SetBrightness', room, { brightness: 30 }));
  const adj = await h.handle(dir('Alexa.BrightnessController', 'AdjustBrightness', room, { brightnessDelta: -25 }));
  assert.equal(adj.context.properties[1].value, 35, '60 minus 25');
  await h.handle(dir('Alexa.SceneController', 'Activate', scene));
  await h.handle(dir('Alexa.PowerController', 'TurnOn', 'tv'));
  await h.handle(dir('Alexa.PowerController', 'TurnOff', 'ps5'));
  assert.deepEqual(did, [['light', 'room:Bedroom', { on: false }], ['light', 'mac:cc', { on: true }], ['light', 'room:Bedroom', { on: true, dimming: 30 }], ['light', 'room:Bedroom', { on: true, dimming: 35 }], ['scene', 's1'], ['tv', 'on'], ['ps5', 'off']]);
  const rep = await h.handle(dir('Alexa', 'ReportState', room));
  assert.equal(rep.event.header.name, 'StateReport'); assert.equal(rep.context.properties[0].value, 'ON'); assert.equal(rep.context.properties[1].value, 60);
  assert.equal((await h.handle(dir('Alexa.PowerController', 'TurnOff', 'room-nope'))).event.payload.type, 'NO_SUCH_ENDPOINT');
});

test('the car starts from plain Alexa only while your phone is home; turning it off always works', async () => {
  const m = make({ phone: false });
  const away = await m.h.handle(dir('Alexa.PowerController', 'TurnOn', 'car'));
  assert.equal(away.event.payload.type, 'NOT_SUPPORTED_IN_CURRENT_MODE'); assert.match(away.event.payload.message, /ask Home it/);
  assert.deepEqual(m.did, []);
  m.st.phone = true;
  assert.equal((await m.h.handle(dir('Alexa.PowerController', 'TurnOn', 'car'))).event.header.name, 'Response');
  assert.deepEqual(m.did, [['car', 'alexa']]);
  m.st.phone = false; await m.h.handle(dir('Alexa.PowerController', 'TurnOff', 'car'));
  assert.deepEqual(m.did.at(-1), ['carstop']);
  m.st.mode = 'code'; m.st.phone = true;
  assert.equal((await m.h.handle(dir('Alexa.PowerController', 'TurnOn', 'car'))).event.payload.type, 'NOT_SUPPORTED_IN_CURRENT_MODE');
});

test('grants and odd requests get proper answers', async () => {
  const { h } = make();
  const g = await h.handle({ directive: { header: { namespace: 'Alexa.Authorization', name: 'AcceptGrant', messageId: 'm', payloadVersion: '3' }, payload: { grant: { type: 'OAuth2.AuthorizationCode', code: 'x' }, grantee: { type: 'BearerToken', token: 'good' } } } });
  assert.equal(g.event.header.name, 'AcceptGrant.Response');
  assert.equal((await h.handle({})).event.payload.type, 'INVALID_DIRECTIVE');
  assert.equal((await h.handle(dir('Alexa.ThermostatController', 'SetTargetTemperature', 'tv'))).event.payload.type, 'INVALID_DIRECTIVE');
});
