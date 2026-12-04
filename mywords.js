// Your own words: how Jar learns the way you talk. No AI and nothing leaves the laptop.
//
// Each word you teach is { heard, means, role }:
//   heard  what the speech recogniser writes when you say it ("lite", "jaw", "lights of")
//   means  what Home it should read instead ("lights", "", "lights off")
//   role   call (the wake word, so "jaw" wakes Jar), where (a light, a room, the TV), action (on, off, dim...) or other
//
// Words come from three places: you teach one (Settings, Voice, My words, or "Jar, lite means lights"), you answer
// Jar when it asks about a word it didn't know, or voice training finds them by comparing what you read out with
// what the recogniser wrote.
//
//   apply(s, words)            -> s with your words swapped in (s already normalised by commands.js)
//   unknownIn(s, known)        -> the words in s Home it doesn't know
//   soundsLike(w, candidates)  -> the known word w most likely is ("lite" -> "light"), or ''
//   align(expected, heard)     -> what training learns from one sentence: [{ heard, means, call }]
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.MYWORDS = make(); })(this, function () {
  'use strict';
  const ROLES = ['call', 'where', 'action', 'other'];
  const ROLE_NAMES = { call: 'Call', where: 'Where', action: 'Action', other: 'Other' };

  // Everyday words that are never worth asking about. Home it's own command words are added to these by the caller.
  const COMMON = new Set(('a an the and or but if then so to of in on at by for from with without into onto about over under up down out off ' +
    'i me my mine im ive id ill you your youre we us our they them their he him his she her hers it its itself this that these those there here ' +
    'is are was were be been being am do does did done have has had having will would can could should shall may might must ' +
    'not no yes yeah yep nope ok okay oh hey hi hello um uh hmm ah please thanks thank sorry just only also too very really ' +
    'what whats which who whos whom whose when where why how all any some every each both few more most other another such ' +
    'one ones lot lots bit little much many again now still already yet ever never always maybe ' +
    'go going gone get got give make made put take let lets say said tell know think want wanna gonna need like see look come ' +
    'good bad new old big small right left next last first back way thing things stuff something anything nothing everything ' +
    'day night today tonight tomorrow morning evening afternoon week time minute minutes hour hours second seconds').split(' '));

  const WORD = /^[a-z][a-z' ]{0,29}$/;
  const clean = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Swap your words in. Longest first, whole words only, each word of the sentence swapped at most once
  // (so "lite" -> "light" and "light" -> "lamp" can't chain).
  function apply(s, words) {
    const list = (words || []).filter(w => w && w.role !== 'call' && w.heard && w.means != null)
      .map(w => ({ h: clean(w.heard).split(' '), m: clean(w.means) })).filter(w => w.h[0]).sort((a, b) => b.h.length - a.h.length);
    if (!list.length || !s) return s;
    const t = s.split(' '), out = [];
    for (let i = 0; i < t.length;) {
      const hit = list.find(w => w.h.every((x, k) => t[i + k] === x));
      if (hit) { if (hit.m) out.push(hit.m); i += hit.h.length; } else out.push(t[i++]);
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }

  // The words in s that aren't in known (a Set). Numbers and single letters don't count.
  function unknownIn(s, known) {
    const seen = new Set(), out = [];
    for (const w of String(s || '').split(' ')) {
      if (!w || w.length < 2 || /\d/.test(w) || COMMON.has(w) || known.has(w) || known.has(w.replace(/s$/, '')) || known.has(w.replace(/(ing|ed)$/, '')) || seen.has(w)) continue;
      seen.add(w); out.push(w);
    }
    return out;
  }

  // A rough "how it sounds" key: vowels mostly gone, letters that sound alike made the same. It allows for an accent
  // that swaps v and w, says t or d for th, or softens the end of a word.
  function key(w) {
    w = clean(w).replace(/ /g, '');
    if (!w) return '';
    w = w.replace(/ph/g, 'f').replace(/gh/g, '').replace(/th/g, 't').replace(/ck/g, 'k').replace(/sh/g, 's').replace(/ch/g, 'j')
      .replace(/[cq]/g, 'k').replace(/w/g, 'v').replace(/z/g, 's').replace(/x/g, 'ks').replace(/d/g, 't').replace(/b/g, 'p');
    const first = /[aeiouy]/.test(w[0]) ? 'a' : w[0];
    return (first + w.slice(1).replace(/[aeiouyh]/g, '')).replace(/(.)\1+/g, '$1').replace(/s$/, '');
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // The candidate that sounds most like w: same sound key first, then one sound apart, then plain spelling.
  function soundsLike(w, candidates) {
    w = clean(w); const k = key(w);
    if (!k || w.length < 2) return '';
    let best = '', score = Infinity;
    for (const c of candidates || []) {
      if (!c || c === w || c.length < 2) continue;
      const kc = key(c), dk = lev(k, kc), dw = lev(w, c);
      if (dk > 1 || (dk === 1 && dw > 2) || dw > Math.max(2, Math.ceil(c.length * 0.6))) continue;
      const sc = dk * 10 + dw;
      if (sc < score || (sc === score && c.length < best.length)) { best = c; score = sc; }
    }
    return best;
  }

  // ---------- voice training: what you read out against what the recogniser wrote ----------
  const same = (a, b) => a === b || a.replace(/s$/, '') === b.replace(/s$/, '');
  // Word-by-word alignment: runs of words that differ, with the matched word before and after each run.
  function runs(exp, got) {
    const n = exp.length, m = got.length, d = Array.from({ length: n + 1 }, (_, i) => Array(m + 1).fill(0).map((_, j) => i + j));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (same(exp[i - 1], got[j - 1]) ? 0 : 1));
    const steps = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (same(exp[i - 1], got[j - 1]) ? 0 : 1)) { steps.push({ e: exp[i - 1], g: got[j - 1], ok: same(exp[i - 1], got[j - 1]) }); i--; j--; }
      else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { steps.push({ g: got[j - 1] }); j--; }
      else { steps.push({ e: exp[i - 1] }); i--; }
    }
    steps.reverse();
    const out = []; let cur = null, prev = null;
    for (const s of steps) {
      if (s.ok) { if (cur) { cur.after = s.g; out.push(cur); cur = null; } prev = s.g; continue; }
      if (!cur) cur = { E: [], H: [], before: prev, start: !out.length && prev == null };
      if (s.e) cur.E.push(s.e); if (s.g) cur.H.push(s.g);
    }
    if (cur) out.push(cur);
    return out;
  }
  // exp, got: normalised sentences. wake: the wake word the sentence starts with ('' when it doesn't).
  // known(w): is this a word Home it already understands? Returns [{ heard, means, call }].
  function align(exp, got, wake, known) {
    const E = exp.split(' ').filter(Boolean), G = got.split(' ').filter(Boolean), out = [];
    if (!E.length || !G.length) return out;
    const add = (h, m, call) => { h = h.join(' '); m = m.join(' '); if (h && h !== m && h.length <= 30 && m.length <= 40 && !out.some(x => x.heard === h)) out.push({ heard: h, means: m, call: !!call }); };
    for (const r of runs(E, G)) {
      if (!r.H.length || !r.E.length || r.H.length > 3 || r.E.length > 3) continue;   // a word missed or added, or a mess: nothing to learn
      // the wake word, heard as something else ("jaw lights off"): only a word that isn't an everyday one
      if (r.start && wake && r.E[0] === wake) {
        const h = r.H.slice(0, r.H.length - (r.E.length - 1));
        if (h.length && h.length <= 2 && h.every(x => !COMMON.has(x) && !known(x))) add(h, [], true);
        if (r.E.length > 1 && r.H.length === r.E.length) for (let k = 1; k < r.E.length; k++) if (!same(r.E[k], r.H[k])) pair([r.H[k]], [r.E[k]], k === 1 ? null : r.H[k - 1], r.after);
        continue;
      }
      if (r.H.length === r.E.length && r.H.length > 1) { for (let k = 0; k < r.H.length; k++) if (!same(r.E[k], r.H[k])) pair([r.H[k]], [r.E[k]], k ? r.H[k - 1] : r.before, k === r.H.length - 1 ? r.after : r.H[k + 1]); }
      else pair(r.H, r.E, r.before, r.after);
    }
    // A word Home it already knows ("of" for "off") is only swapped next to the word it came with ("lights of"),
    // so "all of the lights" still reads right. A word it doesn't know ("lite") is swapped everywhere.
    function pair(h, e, before, after) {
      if (h.every(x => !known(x) && !COMMON.has(x))) return add(h, e);
      if (before) return add([before].concat(h), [before].concat(e));
      if (after) return add(h.concat([after]), e.concat([after]));
    }
    return out;
  }

  // What a word is, for the My words list: Where for a light, room or device, Action for what you do to it.
  const ACTIONS = new Set('on off up down dim dimmer brighter bright brighten darker lower raise turn switch set start stop pause play resume skip next previous cancel open close mute unmute louder quieter lock unlock warm cool snooze'.split(' '));
  const DEVICES = new Set('light lights lamp lamps bulb bulbs tv television ps5 playstation music song car alarm alarms timer reminder list everything'.split(' '));
  function roleOf(means, ctx) {
    const m = clean(means), ws = m.split(' ');
    if (!m) return 'call';
    const places = new Set([].concat((ctx && ctx.rooms) || [], ((ctx && ctx.lights) || []).map(l => l.name)).map(clean));
    if (places.has(m) || ws.some(w => DEVICES.has(w)) && !ws.some(w => ACTIONS.has(w))) return 'where';
    if (ws.every(w => ACTIONS.has(w) || w === 'the' || w === 'it')) return 'action';
    if (ws.some(w => ACTIONS.has(w))) return 'action';
    return 'other';
  }

  return { ROLES, ROLE_NAMES, COMMON, WORD, clean, apply, unknownIn, soundsLike, key, align, roleOf };
});
