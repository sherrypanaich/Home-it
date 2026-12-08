// Alexa devices: Home it's lights, scenes, TV, PlayStation and car show up in the Alexa app by themselves, so plain
// "Alexa, turn off the lights" and "Alexa, turn on the car" work with no "ask Home it" and no routines.
//
// Amazon only sends smart home requests to an AWS Lambda function, so a tiny one (alexa/lambda/index.mjs, pasted once
// into a free AWS account) passes each request on to POST /alexa/home here, with the Lambda key from Settings.
// Each request carries the token Alexa got when you linked the skill with your Home it name and password (mcp.js,
// alexaUser): the token says who it is, and only Alexa's own sign-in counts.
//
// The car: "Alexa, turn on the car" makes Alexa ask "Are you sure?" (Alexa can't ask a code for a plain phrase), and
// Home it starts it only while your phone is on the home Wi-Fi (away from it: "Alexa, ask Home it to start my car" and the code). "Turn off the car" turns it off. It is never unlocked.
'use strict';
const crypto = require('crypto');

const ID = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
const SLOW_MS = 6500;

module.exports = function alexaHome({ userOf, keyOk, lights, devices, car, carMode = () => 'phone', phoneHome, now = () => Date.now() }) {
  const slow = (p, ms = SLOW_MS) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('Home it took too long'), { type: 'ENDPOINT_UNREACHABLE' })), ms))]);
  const iso = () => new Date(now()).toISOString();
  const mid = () => crypto.randomUUID();

  // ---------- what Alexa sees ----------
  async function endpoints(uid) {
    const out = [], P = (extra = {}) => ({ type: 'AlexaInterface', interface: 'Alexa.PowerController', version: '3', properties: { supported: [{ name: 'powerState' }], retrievable: true, proactivelyReported: false }, ...extra });
    const base = { type: 'AlexaInterface', interface: 'Alexa', version: '3' };
    const health = { type: 'AlexaInterface', interface: 'Alexa.EndpointHealth', version: '3.2', properties: { supported: [{ name: 'connectivity' }], retrievable: true, proactivelyReported: false } };
    const L = await lights.view(uid).catch(() => ({ bulbs: [] })), bulbs = L.bulbs || [];
    const rooms = [...new Set(bulbs.map(b => b.room).filter(Boolean))];
    // one light per room (the way the Room page shows them), and any light without a room on its own
    for (const r of rooms) out.push({ endpointId: 'room-' + ID(r), friendlyName: r + ' lights', description: 'WiZ lights in ' + r + ', through Home it', manufacturerName: 'Home it',
      displayCategories: ['LIGHT'], cookie: { t: 'room:' + r }, capabilities: [base, P(), bright(), health] });
    for (const b of bulbs.filter(x => !x.room)) out.push({ endpointId: 'bulb-' + ID(b.mac), friendlyName: String(b.name || 'Light').slice(0, 60), description: 'A WiZ light, through Home it', manufacturerName: 'Home it',
      displayCategories: ['LIGHT'], cookie: { t: 'mac:' + b.mac }, capabilities: [base, P(), bright(), health] });
    for (const sc of (lights.savedNames ? lights.savedNames(uid) : [])) out.push({ endpointId: 'scene-' + ID(sc.id), friendlyName: String(sc.name).slice(0, 60), description: 'A Home it scene', manufacturerName: 'Home it',
      displayCategories: ['SCENE_TRIGGER'], cookie: { scene: sc.id }, capabilities: [base, { type: 'AlexaInterface', interface: 'Alexa.SceneController', version: '3', supportsDeactivation: false }] });
    const D = await devices.view(uid).catch(() => ({}));
    if (D.tv) out.push({ endpointId: 'tv', friendlyName: 'TV', description: (D.tv.name || 'Samsung TV') + ', through Home it', manufacturerName: 'Home it', displayCategories: ['TV'], cookie: {}, capabilities: [base, P(), health] });
    if (D.ps5) out.push({ endpointId: 'ps5', friendlyName: 'PlayStation', description: 'PS5, through Home it', manufacturerName: 'Home it', displayCategories: ['GAME_CONSOLE'], cookie: {}, capabilities: [base, P(), health] });
    if (car.linked(uid) && carMode(uid) !== 'code') {
      out.push({ endpointId: 'car', friendlyName: 'Car', description: 'Remote start through Home it. Asks “Are you sure?”' + (carMode(uid) === 'phone' ? ' and needs your phone at home' : ''), manufacturerName: 'Home it',
        displayCategories: ['OTHER'], cookie: {}, capabilities: [base, P({ verificationsRequired: [{ directive: 'TurnOn', methods: [{ '@type': 'Confirmation' }] }] })] });
    }
    return out;
  }
  function bright() { return { type: 'AlexaInterface', interface: 'Alexa.BrightnessController', version: '3', properties: { supported: [{ name: 'brightness' }], retrievable: true, proactivelyReported: false } }; }

  // ---------- doing it ----------
  const lightTarget = id => id;   // resolved below against the current lights
  async function targetOf(uid, endpointId) {
    const L = await lights.view(uid), bulbs = L.bulbs || [];
    if (endpointId.startsWith('room-')) { const r = [...new Set(bulbs.map(b => b.room).filter(Boolean))].find(x => 'room-' + ID(x) === endpointId); if (r) return { target: 'room:' + r, bulbs: bulbs.filter(b => b.room === r) }; }
    if (endpointId.startsWith('bulb-')) { const b = bulbs.find(x => 'bulb-' + ID(x.mac) === endpointId); if (b) return { target: 'mac:' + b.mac, bulbs: [b] }; }
    return null;
  }
  const fail = (type, message) => Object.assign(new Error(message), { type });
  async function powerOf(uid, endpointId) {
    if (endpointId === 'tv') { const D = await devices.view(uid); return D.tv && D.tv.power === 'on' ? 'ON' : 'OFF'; }
    if (endpointId === 'ps5') { const D = await devices.view(uid); return D.ps5 && D.ps5.state === 'on' ? 'ON' : 'OFF'; }
    if (endpointId === 'car') { const v = await car.view(uid).catch(() => ({})); return v.run && v.run.state === 'on' ? 'ON' : 'OFF'; }
    const t = await targetOf(uid, endpointId); if (!t) throw fail('NO_SUCH_ENDPOINT', 'That device isn’t in Home it any more.');
    const lit = t.bulbs.filter(b => !b.gone && b.now && b.now.on);
    return { power: lit.length ? 'ON' : 'OFF', bri: lit.length ? Math.round(lit.reduce((n, b) => n + (+b.now.dimming || 100), 0) / lit.length) : 0, gone: t.bulbs.every(b => b.gone) };
  }
  async function power(uid, endpointId, on) {
    if (endpointId === 'tv') return devices.tvDo(uid, on ? 'on' : 'off');
    if (endpointId === 'ps5') return devices.psDo(uid, on ? 'on' : 'off');
    if (endpointId === 'car') {
      if (!on) return car.stop(uid);
      const mode = carMode(uid);
      if (mode === 'code') throw fail('NOT_SUPPORTED_IN_CURRENT_MODE', 'Say: Alexa, ask Home it to start my car.');
      if (mode === 'phone') { const n = await phoneHome(uid); if (!n.near) throw fail('NOT_SUPPORTED_IN_CURRENT_MODE', 'Your phone isn’t home. Say: Alexa, ask Home it to start my car, and give your voice code.'); }
      return car.start(uid, { from: 'alexa' });
    }
    const t = await targetOf(uid, endpointId); if (!t) throw fail('NO_SUCH_ENDPOINT', 'That light isn’t in Home it any more.');
    return lights.apply(uid, t.target, lights.want({ on }));
  }
  async function brightness(uid, endpointId, value, delta) {
    const t = await targetOf(uid, endpointId); if (!t) throw fail('NO_SUCH_ENDPOINT', 'That light isn’t in Home it any more.');
    let v = value;
    if (delta != null) { const s = await powerOf(uid, endpointId); v = (s.power === 'ON' ? s.bri : 0) + delta; }
    v = Math.max(0, Math.min(100, Math.round(+v || 0)));
    if (v === 0) { await lights.apply(uid, t.target, lights.want({ on: false })); return 0; }
    await lights.apply(uid, t.target, lights.want({ on: true, dimming: Math.max(10, v) }));
    return Math.max(10, v);
  }

  // ---------- one request ----------
  const header = (d, name, ns = 'Alexa') => ({ namespace: ns, name, messageId: mid(), ...(d.header.correlationToken ? { correlationToken: d.header.correlationToken } : {}), payloadVersion: '3' });
  const errorOut = (d, type, message) => ({ event: { header: header(d, 'ErrorResponse'), ...(d.endpoint ? { endpoint: { endpointId: d.endpoint.endpointId } } : {}), payload: { type, message: String(message).slice(0, 200) } } });
  const prop = (namespace, name, value) => ({ namespace, name, value, timeOfSample: iso(), uncertaintyInMilliseconds: 1000 });
  async function handle(event) {
    const d = event && event.directive;
    if (!d || !d.header || d.header.payloadVersion !== '3') return { event: { header: { namespace: 'Alexa', name: 'ErrorResponse', messageId: mid(), payloadVersion: '3' }, payload: { type: 'INVALID_DIRECTIVE', message: 'Not a smart home directive' } } };
    const ns = d.header.namespace, name = d.header.name;
    const token = (d.endpoint && d.endpoint.scope && d.endpoint.scope.token) || (d.payload && d.payload.scope && d.payload.scope.token) || (d.payload && d.payload.grantee && d.payload.grantee.token);
    const uid = userOf(token);
    if (!uid) return errorOut(d, 'INVALID_AUTHORIZATION_CREDENTIAL', 'Link Home it again in the Alexa app.');
    try {
      if (ns === 'Alexa.Authorization' && name === 'AcceptGrant') return { event: { header: header(d, 'AcceptGrant.Response', 'Alexa.Authorization'), payload: {} } };
      if (ns === 'Alexa.Discovery' && name === 'Discover') return { event: { header: header(d, 'Discover.Response', 'Alexa.Discovery'), payload: { endpoints: await slow(endpoints(uid)) } } };
      const id = d.endpoint && d.endpoint.endpointId; if (!id) return errorOut(d, 'INVALID_DIRECTIVE', 'No device');
      const done = props => ({ event: { header: header(d, 'Response'), endpoint: { scope: d.endpoint.scope, endpointId: id }, payload: {} }, context: { properties: props } });
      if (ns === 'Alexa' && name === 'ReportState') {
        const s = await slow(powerOf(uid, id));
        const props = typeof s === 'string' ? [prop('Alexa.PowerController', 'powerState', s)] : [prop('Alexa.PowerController', 'powerState', s.power), prop('Alexa.BrightnessController', 'brightness', s.bri), prop('Alexa.EndpointHealth', 'connectivity', { value: s.gone ? 'UNREACHABLE' : 'OK' })];
        return { event: { header: header(d, 'StateReport'), endpoint: { scope: d.endpoint.scope, endpointId: id }, payload: {} }, context: { properties: props } };
      }
      if (ns === 'Alexa.PowerController' && (name === 'TurnOn' || name === 'TurnOff')) {
        await slow(power(uid, id, name === 'TurnOn'));
        return done([prop('Alexa.PowerController', 'powerState', name === 'TurnOn' ? 'ON' : 'OFF')]);
      }
      if (ns === 'Alexa.BrightnessController' && (name === 'SetBrightness' || name === 'AdjustBrightness')) {
        const v = await slow(brightness(uid, id, d.payload.brightness, name === 'AdjustBrightness' ? +d.payload.brightnessDelta || 0 : null));
        return done([prop('Alexa.PowerController', 'powerState', v ? 'ON' : 'OFF'), prop('Alexa.BrightnessController', 'brightness', v)]);
      }
      if (ns === 'Alexa.SceneController' && name === 'Activate') {
        const sc = (lights.savedNames ? lights.savedNames(uid) : []).find(x => 'scene-' + ID(x.id) === id); if (!sc) return errorOut(d, 'NO_SUCH_ENDPOINT', 'That scene isn’t in Home it any more.');
        await slow(lights.runScene(uid, sc.id));
        return { event: { header: header(d, 'ActivationStarted', 'Alexa.SceneController'), endpoint: { scope: d.endpoint.scope, endpointId: id }, payload: { cause: { type: 'VOICE_INTERACTION' }, timestamp: iso() } }, context: {} };
      }
      return errorOut(d, 'INVALID_DIRECTIVE', 'Home it can’t do that one.');
    } catch (e) {
      const type = e.type || (e.status === 409 || e.status === 429 ? 'NOT_SUPPORTED_IN_CURRENT_MODE' : 'ENDPOINT_UNREACHABLE');
      return errorOut(d, type, e.message || 'That didn’t work.');
    }
  }

  // POST /alexa/home, from your Lambda. The Lambda key comes first; then the token inside says who.
  async function http(req, res) {
    const out = (code, body) => { const b = Buffer.from(JSON.stringify(body)); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); res.end(b); };
    if (req.method !== 'POST') return out(405, { error: 'POST only' });
    if (!keyOk(String(req.headers['x-home-it-key'] || ''))) return out(401, { error: 'wrong key' });
    let raw;
    try { raw = await new Promise((ok, no) => { let n = 0; const parts = []; req.on('data', c => { n += c.length; if (n > 64e3) { no(new Error('too big')); req.destroy(); } else parts.push(c); }); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no); }); }
    catch { return out(413, { error: 'too big' }); }
    let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return out(400, { error: 'bad request' }); }
    let r; try { r = await handle(body); } catch (e) { console.error('Alexa devices:', e.message); r = { event: { header: { namespace: 'Alexa', name: 'ErrorResponse', messageId: mid(), payloadVersion: '3' }, payload: { type: 'INTERNAL_ERROR', message: 'Something went wrong in Home it' } } }; }
    return out(200, r);
  }
  return { handle, http, endpoints, lightTarget };
};
