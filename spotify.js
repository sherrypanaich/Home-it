// Music by voice through Spotify ("Jar, play Taylor Swift on the TV"). Kept in data/spotify.json, readable by
// this computer's user only. No AI: Spotify's own search picks the song, artist or playlist.
//
// Setting it up (once, in Settings, Music):
//   1. Make a free "app" at developer.spotify.com/dashboard with the redirect address Home it shows.
//      Spotify asks the app's owner to have Premium, and allows up to five people per app.
//   2. Paste its Client ID into Home it and tap Connect Spotify. Home it uses the PKCE sign-in, so no secret is stored.
//
// Spotify plays on a "device": the Spotify app on the TV, the phone or a computer. Home it plays on the one
// you pick in Settings, or the one already playing. When that's the TV and Spotify isn't open there, Home it
// opens it on the TV first.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ACCOUNTS = process.env.SPOTIFY_ACCOUNTS_URL || 'https://accounts.spotify.com';
const API = process.env.SPOTIFY_API_URL || 'https://api.spotify.com/v1';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-top-read user-library-read user-library-modify';
const KINDS = { TV: 'tv', Computer: 'computer', Smartphone: 'phone', Speaker: 'speaker', Tablet: 'phone', CastAudio: 'speaker', CastVideo: 'tv', AVR: 'speaker', STB: 'tv', AudioDongle: 'speaker', GameConsole: 'tv', Automobile: 'car' };

module.exports = function spotify({ DATA_DIR, readBody, send, changed, openTvApp = async () => {}, fetch: F = fetch, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const FILE = path.join(DATA_DIR, 'spotify.json');
  let all = {};
  all = require('./sidefile').readJson(FILE, () => ({}));   // a damaged file is kept aside and its copy put back
  const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE); try { fs.chmodSync(FILE, 0o600); } catch {} };
  const mine = uid => (all[uid] = all[uid] || { clientId: '', device: '' });
  const bad = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
  const b64url = b => b.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const linked = uid => !!(mine(uid).tok && mine(uid).tok.refresh);
  const low = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // ---------- signing in (Authorization Code with PKCE) ----------
  // Spotify only allows https addresses, or http on 127.0.0.1 (the laptop itself), to come back to.
  function redirectFor(req) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host);
    const port = (/:(\d+)$/.exec(host) || [])[1];
    return local ? 'http://127.0.0.1' + (port ? ':' + port : '') + '/api/music/spotify/back' : 'https://' + host + '/api/music/spotify/back';
  }
  function startUrl(uid, req) {
    const me = mine(uid);
    if (!me.clientId) bad('Paste the Client ID from your Spotify app first.');
    const verifier = b64url(crypto.randomBytes(48)), state = b64url(crypto.randomBytes(18)), redirect = redirectFor(req);
    me.pending = { verifier, state, redirect, at: Date.now() }; save();
    return ACCOUNTS + '/authorize?' + new URLSearchParams({ response_type: 'code', client_id: me.clientId, scope: SCOPES, redirect_uri: redirect, state,
      code_challenge_method: 'S256', code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) });
  }
  async function token(uid, form) {
    const me = mine(uid);
    const r = await F(ACCOUNTS + '/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: me.clientId, ...form }), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant' && form.grant_type === 'refresh_token') { delete me.tok; save(); bad('Spotify signed Home it out. Connect it again in Settings, Music.'); }
      bad('Spotify said no: ' + (j.error_description || j.error || r.status));
    }
    me.tok = { access: j.access_token, refresh: j.refresh_token || (me.tok && me.tok.refresh), exp: Date.now() + (j.expires_in || 3600) * 1000 - 60e3 };
    save();
  }
  async function finish(uid, q) {
    const me = mine(uid), p = me.pending;
    delete me.pending; save();
    if (q.get('error')) bad(q.get('error') === 'access_denied' ? 'You said no on Spotify, so nothing changed.' : 'Spotify said: ' + q.get('error'));
    if (!p || p.state !== q.get('state') || Date.now() - p.at > 15 * 60e3) bad('That sign-in was too old or didn’t start here. Tap Connect Spotify again.');
    await token(uid, { grant_type: 'authorization_code', code: String(q.get('code') || ''), redirect_uri: p.redirect, code_verifier: p.verifier });
    const who = await api(uid, 'GET', '/me').catch(() => null);
    me.who = who && (who.display_name || who.id) || 'Spotify'; me.names = null; save();
  }

  // ---------- talking to Spotify ----------
  async function api(uid, method, p, body, again) {
    const me = mine(uid);
    if (!linked(uid)) bad('Spotify isn’t connected yet. Set it up in Settings, Music.', 409);
    if (!me.tok.access || Date.now() > me.tok.exp) await token(uid, { grant_type: 'refresh_token', refresh_token: me.tok.refresh });
    const r = await F(API + p, { method, headers: { Authorization: 'Bearer ' + me.tok.access, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
    if (r.status === 401 && !again) { me.tok.exp = 0; return api(uid, method, p, body, true); }
    if (r.status === 204 || r.status === 202) return null;
    const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch {}
    if (!r.ok) {
      const reason = j && j.error && (j.error.reason || j.error.message) || '';
      if (r.status === 404 || reason === 'NO_ACTIVE_DEVICE') bad('NO_DEVICE', 404);
      if (r.status === 403 && /PREMIUM/i.test(reason)) bad('Spotify needs Premium to be controlled like this.', 403);
      if (r.status === 429) bad('Spotify asked Home it to slow down. Try again in a minute.', 429);
      bad('Spotify didn’t do that (' + (reason || r.status) + ').', 502);
    }
    return j;
  }

  async function deviceList(uid) {
    const j = await api(uid, 'GET', '/me/player/devices');
    return ((j && j.devices) || []).filter(d => d && d.id).map(d => ({ id: d.id, name: d.name, kind: KINDS[d.type] || 'speaker', type: d.type, active: !!d.is_active, volume: d.volume_percent, canVolume: d.supports_volume !== false }));
  }
  // Where to play: the place asked for ("on the TV"), else what's playing now, else the device picked in Settings, else anything.
  async function pickDevice(uid, where) {
    const me = mine(uid);
    const choose = list => {
      if (where) return list.find(d => d.kind === where) || list.find(d => low(d.name).includes(where));
      return list.find(d => d.active) || (me.device && (list.find(d => d.name === me.device) || list.find(d => d.kind === me.device))) || list[0];
    };
    let list = await deviceList(uid), d = choose(list);
    const wantTv = where === 'tv' || (!where && !d && me.device === 'tv') || (!where && !list.length);
    if (!d && wantTv) {   // Spotify isn't open on the TV: open it there and wait for it to show up
      try { await openTvApp(); } catch { if (where === 'tv') bad('Couldn’t open Spotify on the TV. Is the TV on?'); }
      for (let i = 0; i < 8 && !d; i++) { await wait(1500); list = await deviceList(uid); d = choose(list) || (where === 'tv' ? null : list[0]); }
    }
    if (!d) bad(where ? 'I can’t find Spotify on the ' + (where === 'computer' ? 'laptop' : where) + '. Open Spotify there once, then ask again.' : 'Open Spotify on the TV, your phone or the laptop first, then ask again.');
    return d;
  }

  // Names from your own Spotify, so the offline recogniser expects them: your playlists and the artists you play most.
  async function names(uid) {
    const me = mine(uid);
    if (me.names && Date.now() - me.names.at < 6 * 3600e3) return me.names;
    const n = { at: Date.now(), playlists: [], artists: [] };
    try { const j = await api(uid, 'GET', '/me/playlists?limit=50'); n.playlists = ((j && j.items) || []).filter(Boolean).map(x => ({ name: x.name, uri: x.uri })); } catch {}
    try { const j = await api(uid, 'GET', '/me/top/artists?limit=30&time_range=medium_term'); n.artists = ((j && j.items) || []).filter(Boolean).map(x => ({ name: x.name, uri: x.uri })); } catch {}
    me.names = n; save(); return n;
  }
  const words = uid => { const n = mine(uid).names; return n ? n.playlists.concat(n.artists).map(x => x.name).slice(0, 120) : []; };

  // What to play for what was said. Returns { body: for /me/player/play, say }.
  async function find(uid, c) {
    const q = low(c.q), n = linked(uid) ? await names(uid) : { playlists: [], artists: [] };
    const same = (a, b) => low(a) === b, near = (a, b) => { a = low(a); return a && b && (a.includes(b) || b.includes(a)); };
    if (c.type === 'liked') {
      const j = await api(uid, 'GET', '/me/tracks?limit=50');
      const uris = ((j && j.items) || []).map(x => x.track && x.track.uri).filter(Boolean);
      if (!uris.length) bad('You haven’t liked any songs on Spotify yet.');
      return { body: { uris: shuffle(uris) }, say: 'Playing your liked songs' };
    }
    if (!c.type || c.type === 'playlist') {
      const own = n.playlists.find(p => same(p.name, q)) || (c.type === 'playlist' && n.playlists.find(p => near(p.name, q)));
      if (own) return { body: { context_uri: own.uri }, say: 'Playing your ' + own.name + ' playlist' };
    }
    if (!c.type || c.type === 'artist') {
      const top = n.artists.find(a => same(a.name, q));
      if (top) return { body: { context_uri: top.uri }, say: 'Playing ' + top.name };
    }
    if (!q) bad('What should I play?');
    const types = c.type === 'track' ? 'track' : c.type === 'album' ? 'album' : c.type === 'artist' ? 'artist' : c.type === 'playlist' ? 'playlist' : 'artist,track,playlist';
    const query = c.type === 'track' && c.by ? 'track:' + c.q + ' artist:' + c.by : c.q;
    const j = await api(uid, 'GET', '/search?' + new URLSearchParams({ q: query, type: types, limit: '5' }));
    const first = k => ((j && j[k] && j[k].items) || []).filter(Boolean);
    const artists = first('artists'), tracks = first('tracks'), lists = first('playlists'), albums = first('albums');
    const by = t => (t.artists || []).map(a => a.name).slice(0, 2).join(' and ');
    const a = artists.find(x => same(x.name, q));
    if (a && c.type !== 'track') return { body: { context_uri: a.uri }, say: 'Playing ' + a.name };
    const t = tracks.find(x => same(x.name, low(c.q))) || (c.type === 'track' || !c.type) && tracks[0];
    if (t && c.type !== 'playlist' && c.type !== 'artist') return { body: { uris: [t.uri] }, say: 'Playing ' + t.name + ' by ' + by(t), track: t };
    if (albums[0]) return { body: { context_uri: albums[0].uri }, say: 'Playing the album ' + albums[0].name + ' by ' + by(albums[0]) };
    if (artists[0] && c.type === 'artist') return { body: { context_uri: artists[0].uri }, say: 'Playing ' + artists[0].name };
    if (lists[0]) return { body: { context_uri: lists[0].uri }, say: 'Playing the playlist ' + lists[0].name };
    if (artists[0]) return { body: { context_uri: artists[0].uri }, say: 'Playing ' + artists[0].name };
    bad('I couldn’t find ' + c.q + ' on Spotify.');
  }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const here = d => d.kind === 'tv' ? ' on the TV' : d.kind === 'computer' ? ' on the laptop' : d.kind === 'phone' ? ' on your phone' : ' on ' + d.name;

  async function now(uid) {
    const j = await api(uid, 'GET', '/me/player');
    if (!j || !j.device) return null;
    const it = j.item || {};
    return { playing: !!j.is_playing, device: { id: j.device.id, name: j.device.name, kind: KINDS[j.device.type] || 'speaker', volume: j.device.volume_percent },
      title: it.name || '', by: (it.artists || it.show && [it.show] || []).map(a => a.name).slice(0, 2).join(' and '), uri: it.uri || '', shuffle: !!j.shuffle_state, repeat: j.repeat_state || 'off',
      art: ((it.album && it.album.images) || []).slice(-1)[0]?.url || '' };
  }

  // One voice or button command: { act, q, type, by, where, to, step, on, one }. Returns the sentence to say.
  async function act(uid, c) {
    try {
      if (c.act === 'play') {
        const f = await find(uid, c), d = await pickDevice(uid, c.where);
        await api(uid, 'PUT', '/me/player/play?device_id=' + encodeURIComponent(d.id), f.body);
        changed(uid); return f.say + (c.where || !d.active ? here(d) : '');
      }
      if (c.act === 'resume') {
        const n0 = await now(uid).catch(() => null);
        if (n0 && n0.playing && !c.where) return 'The music is already playing';
        const d = await pickDevice(uid, c.where);
        await api(uid, 'PUT', '/me/player/play?device_id=' + encodeURIComponent(d.id));
        changed(uid); return 'Playing' + (c.where || !d.active ? here(d) : '');
      }
      if (c.act === 'queue') {
        const f = await find(uid, Object.assign({}, c, { type: c.type || 'track' }));
        if (!f.body.uris) bad('I can only add songs to the queue.');
        await api(uid, 'POST', '/me/player/queue?uri=' + encodeURIComponent(f.body.uris[0]));
        return f.say.replace(/^Playing/, 'Added') + ' to the queue';
      }
      const n = await now(uid);
      if (!n) return c.act === 'what' ? 'Nothing is playing' : 'Nothing is playing on Spotify right now';
      const dev = '?device_id=' + encodeURIComponent(n.device.id);
      switch (c.act) {
        case 'pause': if (n.playing) await api(uid, 'PUT', '/me/player/pause' + dev); changed(uid); return 'Paused';
        case 'next': await api(uid, 'POST', '/me/player/next' + dev); changed(uid); return '';
        case 'prev': await api(uid, 'POST', '/me/player/previous' + dev); changed(uid); return '';
        case 'restart': await api(uid, 'PUT', '/me/player/seek?position_ms=0' + dev.replace('?', '&')); return '';
        case 'shuffle': await api(uid, 'PUT', '/me/player/shuffle?state=' + !!c.on + dev.replace('?', '&')); return c.on ? 'Shuffle on' : 'Shuffle off';
        case 'repeat': { const st = !c.on ? 'off' : c.one ? 'track' : 'context'; await api(uid, 'PUT', '/me/player/repeat?state=' + st + dev.replace('?', '&')); return st === 'off' ? 'Repeat off' : st === 'track' ? 'Repeating this song' : 'Repeat on'; }
        case 'volume': {
          const v = Math.max(0, Math.min(100, c.to != null ? c.to : (n.device.volume == null ? 50 : n.device.volume) + (c.step || 0)));
          await api(uid, 'PUT', '/me/player/volume?volume_percent=' + Math.round(v) + dev.replace('?', '&')); changed(uid); return 'Music volume ' + Math.round(v);
        }
        case 'what': return n.title ? (n.playing ? 'This is ' : 'Paused on ') + n.title + (n.by ? ' by ' + n.by : '') : 'Nothing is playing';
        case 'like': {
          if (!n.uri || !/^spotify:track:/.test(n.uri)) return 'I can only like songs';
          await api(uid, 'PUT', '/me/tracks?ids=' + encodeURIComponent(n.uri.split(':')[2])); return 'Added ' + n.title + ' to your liked songs';
        }
      }
      return 'I can’t do that with the music';
    } catch (e) {
      if (e.message === 'NO_DEVICE') return 'Open Spotify on the TV, your phone or the laptop first, then ask again.';
      return e.message;
    }
  }
  const playing = async uid => { if (!linked(uid)) return null; try { return await now(uid); } catch { return null; } };

  async function view(uid, req) {
    const me = mine(uid), out = { linked: linked(uid), clientId: me.clientId ? me.clientId.slice(0, 6) + '…' : '', hasClient: !!me.clientId, who: me.who || '', device: me.device || '', redirect: req ? redirectFor(req) : '' };
    if (out.linked) { try { out.devices = await deviceList(uid); out.now = await now(uid); } catch (e) { out.error = e.message === 'NO_DEVICE' ? '' : e.message; } }
    return out;
  }

  // /api/music and the sign-in pages. Returns true when it answered.
  async function handle(req, res, uid, p, m, url) {
    if (!/^\/api\/music(\/|$)/.test(p)) return false;
    const me = mine(uid);
    try {
      if (p === '/api/music' && m === 'GET') return send(res, 200, await view(uid, req)), true;
      if (p === '/api/music/spotify/start' && m === 'GET') { res.writeHead(302, { Location: startUrl(uid, req), 'Cache-Control': 'no-store' }); res.end(); return true; }
      if (p === '/api/music/spotify/back' && m === 'GET') {
        let msg = 'Spotify is connected';
        try { await finish(uid, url.searchParams); } catch (e) { msg = e.message; }
        res.writeHead(302, { Location: '/?music=' + encodeURIComponent(msg) + '#settings', 'Cache-Control': 'no-store' }); res.end(); return true;
      }
      if (m !== 'POST') return false;
      const b = await readBody(req);
      if (p === '/api/music/setup') {
        if (b.clientId != null) {
          const id = String(b.clientId).trim();
          if (id && !/^[0-9a-f]{32}$/i.test(id)) bad('A Client ID is 32 letters and numbers, from your app’s page on developer.spotify.com.');
          if (id !== me.clientId) { me.clientId = id; delete me.tok; delete me.names; delete me.who; }
        }
        if (b.device != null) me.device = String(b.device).slice(0, 80);
        if (b.forget) { delete me.tok; delete me.names; delete me.who; }
        save(); return send(res, 200, { ok: true, msg: b.forget ? 'Spotify disconnected' : 'Saved', ...(await view(uid, req)) }), true;
      }
      if (p === '/api/music/do') {
        const c = { act: String(b.act || ''), q: b.q ? String(b.q).slice(0, 120) : '', type: String(b.type || ''), where: String(b.where || ''), to: b.to != null ? +b.to : undefined, step: b.step != null ? +b.step : undefined, on: b.on };
        if (b.device) { const d = (await deviceList(uid)).find(x => x.id === b.device); if (!d) bad('That device is gone. Open Spotify there again.'); await api(uid, 'PUT', '/me/player', { device_ids: [d.id], play: true }); changed(uid); return send(res, 200, { ok: true, msg: 'Playing on ' + d.name, ...(await view(uid, req)) }), true; }
        const msg = await act(uid, c);
        return send(res, 200, { ok: true, msg, ...(await view(uid, req)) }), true;
      }
    } catch (e) { return send(res, e.status || 502, { error: e.message }), true; }
    return false;
  }

  return { handle, act, view, linked, names, words, playing, redirectFor };
};
