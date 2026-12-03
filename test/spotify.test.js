// Music through Spotify (spotify.js) against a pretend Spotify. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('sign in with PKCE, then play, pause, skip and pick where it plays', async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-spotify-'));
  const calls = [], devices = [{ id: 'd-phone', name: 'Sherry’s phone', type: 'Smartphone', is_active: false, volume_percent: 40 }];
  let player = null, tvOpened = 0;
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => body == null ? '' : JSON.stringify(body) });
  async function fakeFetch(url, o = {}) {
    const u = new URL(url), m = o.method || 'GET'; calls.push(m + ' ' + u.pathname + u.search);
    if (u.pathname === '/api/token') {
      const f = new URLSearchParams(o.body);
      if (f.get('grant_type') === 'authorization_code') { assert.equal(f.get('code'), 'the-code'); assert.ok(f.get('code_verifier').length > 40); }
      return reply(200, { access_token: 'acc', refresh_token: 'ref', expires_in: 3600 });
    }
    assert.equal(o.headers.Authorization, 'Bearer acc');
    if (u.pathname === '/v1/me') return reply(200, { display_name: 'Sherry' });
    if (u.pathname === '/v1/me/playlists') return reply(200, { items: [{ name: 'Chill Vibes', uri: 'spotify:playlist:chill' }] });
    if (u.pathname === '/v1/me/top/artists') return reply(200, { items: [{ name: 'Taylor Swift', uri: 'spotify:artist:ts' }] });
    if (u.pathname === '/v1/me/player/devices') return reply(200, { devices });
    if (u.pathname === '/v1/search') return reply(200, { tracks: { items: [{ name: 'Bad Guy', uri: 'spotify:track:bg', artists: [{ name: 'Billie Eilish' }] }] }, artists: { items: [] }, playlists: { items: [] } });
    if (u.pathname === '/v1/me/player/play') { const d = devices.find(x => x.id === u.searchParams.get('device_id')); devices.forEach(x => x.is_active = x === d); player = { body: JSON.parse(o.body || 'null'), device: d, playing: true }; return reply(204); }
    if (u.pathname === '/v1/me/player') return player ? reply(200, { is_playing: player.playing, device: player.device, item: { name: 'Bad Guy', uri: 'spotify:track:bg', artists: [{ name: 'Billie Eilish' }] } }) : reply(204);
    if (u.pathname === '/v1/me/player/pause') { player.playing = false; return reply(204); }
    if (u.pathname === '/v1/me/player/next') return reply(204);
    if (u.pathname === '/v1/me/player/volume') { player.device.volume_percent = +u.searchParams.get('volume_percent'); return reply(204); }
    return reply(404, { error: { status: 404, message: 'nope' } });
  }
  const S = require('../spotify')({ DATA_DIR: DATA, readBody: async () => ({}), send() {}, changed() {}, fetch: fakeFetch, wait: async () => {},
    openTvApp: async () => { tvOpened++; devices.push({ id: 'd-tv', name: 'Living room TV', type: 'TV', is_active: false, volume_percent: 20 }); } });
  const req = { headers: { host: '127.0.0.1:8100' } };
  assert.equal(S.redirectFor(req), 'http://127.0.0.1:8100/api/music/spotify/back');
  assert.equal(S.redirectFor({ headers: { host: 'localhost:8100' } }), 'http://127.0.0.1:8100/api/music/spotify/back');   // Spotify no longer takes "localhost"
  assert.equal(S.redirectFor({ headers: { host: 'home.example.ca', 'x-forwarded-host': 'home.example.ca' } }), 'https://home.example.ca/api/music/spotify/back');
  assert.match(await S.act('u', { act: 'pause' }), /isn’t connected/);

  // sign in: start sends you to Spotify with a PKCE challenge, back checks the state
  const sent = [];
  const res = { writeHead: (st, h) => sent.push(h.Location), end() {} }, url = q => ({ searchParams: new URLSearchParams(q) });
  const H = (p, q = '') => S.handle(req, res, 'u', p, 'GET', url(q));
  await assert.rejects(async () => { const x = require('../spotify')({ DATA_DIR: DATA, readBody: async () => ({ clientId: 'short' }), send: (r, st, j) => { throw new Error(j.error); }, changed() {}, fetch: fakeFetch }); await x.handle(req, res, 'u', '/api/music/setup', 'POST'); }, /32 letters/);
  const S2 = require('../spotify')({ DATA_DIR: DATA, readBody: async () => ({ clientId: 'a'.repeat(32) }), send() {}, changed() {}, fetch: fakeFetch });
  await S2.handle(req, res, 'u', '/api/music/setup', 'POST');
  const S3 = require('../spotify')({ DATA_DIR: DATA, readBody: async () => ({}), send() {}, changed() {}, fetch: fakeFetch, wait: async () => {},
    openTvApp: async () => { tvOpened++; devices.push({ id: 'd-tv', name: 'Living room TV', type: 'TV', is_active: false, volume_percent: 20 }); } });
  await S3.handle(req, res, 'u', '/api/music/spotify/start', 'GET', url(''));
  const go = new URL(sent.at(-1));
  assert.equal(go.searchParams.get('code_challenge_method'), 'S256'); assert.equal(go.searchParams.get('client_id'), 'a'.repeat(32));
  await S3.handle(req, res, 'u', '/api/music/spotify/back', 'GET', url('code=the-code&state=wrong'));
  assert.match(decodeURIComponent(sent.at(-1)), /too old or didn’t start here/);
  await S3.handle(req, res, 'u', '/api/music/spotify/start', 'GET', url(''));
  await S3.handle(req, res, 'u', '/api/music/spotify/back', 'GET', url('code=the-code&state=' + new URL(sent.at(-1)).searchParams.get('state')));
  assert.match(decodeURIComponent(sent.at(-1)), /Spotify is connected/);
  assert.ok(S3.linked('u'));
  assert.equal((fs.statSync(path.join(DATA, 'spotify.json')).mode & 0o777).toString(8), '600');

  // your own playlist and top artist are found by name; the phone is the only Spotify open
  assert.equal(await S3.act('u', { act: 'play', q: 'chill vibes', type: '' }), 'Playing your Chill Vibes playlist on your phone');
  assert.deepEqual(player.body, { context_uri: 'spotify:playlist:chill' });
  assert.deepEqual(S3.words('u'), ['Chill Vibes', 'Taylor Swift']);
  // "on the TV": Spotify isn't open there, so Home it opens it first
  assert.equal(await S3.act('u', { act: 'play', q: 'bad guy', type: 'track', by: 'billie eilish', where: 'tv' }), 'Playing Bad Guy by Billie Eilish on the TV');
  assert.equal(tvOpened, 1); assert.equal(player.device.id, 'd-tv'); assert.deepEqual(player.body, { uris: ['spotify:track:bg'] });
  assert.ok(calls.some(c => c.startsWith('GET /v1/search?') && c.includes('limit=5')));
  assert.equal(await S3.act('u', { act: 'what' }), 'This is Bad Guy by Billie Eilish');
  assert.equal(await S3.act('u', { act: 'volume', step: 10 }), 'Music volume 30');
  assert.equal(await S3.act('u', { act: 'pause' }), 'Paused');
  assert.equal(await S3.act('u', { act: 'next' }), '');
  fs.rmSync(DATA, { recursive: true, force: true });
});
