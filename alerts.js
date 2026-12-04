// Weather warnings: Environment Canada's alerts for the place the weather is set to. Free, no key, no account.
//
// Asked at most every 10 minutes per place (the last answer is kept if the internet drops), from the public
// "weather-alerts" collection at api.weather.gc.ca, for a small box around the town. An alert counts when its
// area covers the town, it hasn't ended, and it hasn't expired.
//
//   forPlace({ lat, lon })  ->  { ok, at, list: [{ id, name, kind, colour, area, from, until, text }] }
//     kind: 'warning' | 'watch' | 'advisory' | 'statement'      colour: 'red' | 'orange' | 'yellow' | ''
//
// The feed's field names have changed before, so each one is read under the names it has gone by.
'use strict';
const crypto = require('crypto');

const KINDS = ['warning', 'watch', 'advisory', 'statement'];
const first = (p, keys) => { for (const k of keys) if (p[k] != null && p[k] !== '') return p[k]; return ''; };
const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const when = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

// Is the point inside the shape? (GeoJSON Polygon or MultiPolygon; rings are [lon, lat] pairs)
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolygon = (lon, lat, rings) => Array.isArray(rings) && rings.length > 0 && inRing(lon, lat, rings[0]) && !rings.slice(1).some(h => inRing(lon, lat, h));
function covers(geo, lon, lat) {
  if (!geo || !geo.coordinates) return null;   // no shape given: can't tell
  try {
    if (geo.type === 'Polygon') return inPolygon(lon, lat, geo.coordinates);
    if (geo.type === 'MultiPolygon') return geo.coordinates.some(p => inPolygon(lon, lat, p));
    if (geo.type === 'GeometryCollection') return (geo.geometries || []).some(g => covers(g, lon, lat));
  } catch {}
  return null;
}

// One feature from the feed -> an alert, or null when it's over or isn't one.
function read(f, lon, lat, now) {
  const p = (f && f.properties) || {};
  const name = clean(first(p, ['alert_name_en', 'alert_short_name_en', 'headline_en', 'headline', 'name_en', 'name', 'event']), 80);
  if (!name) return null;
  const status = clean(first(p, ['status_en', 'alert_status_en', 'status', 'alert_status', 'msg_type', 'message_type']), 30).toLowerCase();
  if (/ended|cancel|expired/.test(status) || /\b(ended|has ended|no longer in effect)\b/i.test(name)) return null;
  const until = when(first(p, ['expiration_datetime', 'expires', 'expiry', 'end_datetime', 'validity_datetime']));
  if (until != null && until < now) return null;
  if (covers(f.geometry, lon, lat) === false) return null;
  const typed = clean(first(p, ['alert_type', 'alert_type_en', 'type_en', 'type', 'severity']), 30).toLowerCase();
  const kind = KINDS.find(k => typed.includes(k)) || KINDS.find(k => name.toLowerCase().includes(k)) || 'statement';
  const col = clean(first(p, ['risk_colour_en', 'risk_color_en', 'colour_en', 'colour', 'color']), 12).toLowerCase();
  const colour = ['red', 'orange', 'yellow'].find(c => col.includes(c)) || (kind === 'warning' ? 'orange' : kind === 'watch' || kind === 'advisory' ? 'yellow' : '');
  const area = clean(first(p, ['feature_name_en', 'area_en', 'area', 'zone_name_en', 'location_en']), 80);
  const from = when(first(p, ['publication_datetime', 'sent', 'effective', 'onset', 'issue_datetime']));
  const text = clean(first(p, ['alert_text_en', 'text_en', 'description_en', 'description', 'summary_en']), 600);
  const id = clean(first(p, ['id', 'identifier', 'alert_id']) || f.id || '', 80) || crypto.createHash('sha1').update(name + '|' + area + '|' + (from || '')).digest('hex').slice(0, 16);
  return { id, name: name.charAt(0).toUpperCase() + name.slice(1), kind, colour, area, from, until, text };
}

function parse(json, lon, lat, now = Date.now()) {
  const seen = new Map();
  for (const f of (json && Array.isArray(json.features) ? json.features : [])) {
    const a = read(f, lon, lat, now); if (!a) continue;
    const key = a.name.toLowerCase(), had = seen.get(key);
    if (!had || (a.from || 0) > (had.from || 0)) seen.set(key, a);   // the same alert for several zones: keep the newest
  }
  return [...seen.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (b.from || 0) - (a.from || 0)).slice(0, 6);
}

module.exports = function alerts({ url = process.env.ALERTS_URL || 'https://api.weather.gc.ca/collections/weather-alerts/items', getJson, every = 10 * 60e3 } = {}) {
  const cache = new Map();   // 'lat,lon' -> { at, data, busy }
  getJson = getJson || (async u => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'home-it', Accept: 'application/geo+json, application/json' } }); if (!r.ok) throw new Error('alerts ' + r.status); return r.json(); });
  async function forPlace(set) {
    const lat = +set.lat, lon = +set.lon, key = lat + ',' + lon, hit = cache.get(key);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, list: [] };
    const live = d => ({ ...d, list: d.list.filter(a => a.until == null || a.until > Date.now()) });   // one that ran out since it was read
    if (hit && Date.now() - hit.at < every) return live(hit.data);
    try {
      const q = new URLSearchParams({ f: 'json', limit: '100', bbox: [lon - 0.35, lat - 0.25, lon + 0.35, lat + 0.25].map(n => n.toFixed(3)).join(',') });
      const data = { ok: true, at: Date.now(), list: parse(await getJson(url + (url.includes('?') ? '&' : '?') + q), lon, lat) };
      cache.set(key, { at: Date.now(), data });
      if (cache.size > 20) cache.delete(cache.keys().next().value);
      return data;
    } catch (e) {
      if (hit) { hit.at = Date.now() - every + 2 * 60e3; return { ...live(hit.data), stale: true }; }   // try again in a couple of minutes
      cache.set(key, { at: Date.now() - every + 2 * 60e3, data: { ok: false, list: [] } });
      return { ok: false, list: [] };
    }
  }
  return { forPlace, parse };
};
module.exports.parse = parse;
module.exports.KINDS = KINDS;
