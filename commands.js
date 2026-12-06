// Voice commands: turns what was heard ("oye turn the bedroom lights to thirty percent") into one plain
// action. Simple word rules, no AI: it runs on the laptop and on the preview page the same way.
//
//   wake(text, word)     -> { woke, rest }   did the sentence start with the wake word?
//   parse(text, ctx)     -> { kind, ... }    ctx: { rooms: [], lights: [{ mac, name }], lists: [{ key, name }], scenes: { id: name }, saved: [{ id, name }] }
//
// kinds: multi (several at once), clarify (asks which one), vague ("turn it off"), lights, sleep, todo, timer, alarm, remind, snooze, music, wakeword, goodnight, company, car, page, ask, fun, yes, no, cancel, help, unknown,
//        sound (sleep sounds), scene (one of your own saved scenes), nightcheck, later (said for later, which can't be done yet). An alarm or reminder may carry days: [0..6] when it repeats,
//        or on: 0..6 for one weekday, once ("on monday", "next friday"). Sunday is 0.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./intents'), require('./mywords')); else root.CMD = make(root.INTENTS, root.MYWORDS); })(this, function (INTENTS, MW) {
  'use strict';

  // The wake words Home it listens for. Offline speech hears "oye" a few different ways.
  const WAKES = {
    oye: ['oye', 'oy', 'oi', 'oyeh', 'oyea', 'oh yay', 'oh ye', 'o yay', 'oh yeah', 'o yeah', 'hoy', 'hoye', 'hoya', 'oye home', 'boy ye'],   // offline speech may hear any of these
    'hey home': ['hey home', 'hi home', 'a home', 'hey homie'],
    computer: ['computer'],
    jarvis: ['hey jarvis', 'hi jarvis', 'a jarvis', 'ok jarvis', 'okay jarvis', 'jarvis', 'jervis', 'jarvas', 'jarvi', 'javis', 'jarvus', 'jarves', 'hey jervis'],   // one word is enough: "Jarvis, lights off"
    jar: ['jar', 'jarr', 'jaar', 'hey jarvis', 'hi jarvis', 'jarvis', 'jervis', 'jarvas']   // short and quick; Jarvis still works too
  };
  const WAKE_NAMES = { jar: 'Jar', oye: 'Oye', jarvis: 'Jarvis', 'hey home': 'Hey home', computer: 'Computer' };

  const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

  // lower case, no punctuation, number words as digits ("twenty five" -> "25", "half an hour" -> "30 minutes")
  function norm(t) {
    let s = String(t || '').toLowerCase().replace(/[’']/g, '').replace(/%/g, ' percent').replace(/[^a-z0-9 :]+/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/\b(three|3) quarters of an hour\b/g, '45 minutes').replace(/\b(a |one )?quarter of an hour\b/g, '15 minutes')   // (it used to be a whole hour)
      .replace(/\bhalf an? hour\b/g, '30 minutes').replace(/\ban hour\b/g, '1 hour').replace(/\ba (minute|min)\b/g, '1 minute')
      .replace(/\b(a )?couple( of)? minutes\b/g, '2 minutes').replace(/\bhundred percent\b/g, '100 percent').replace(/\bfull brightness\b/g, '100 percent')
      .replace(/\bper cent\b/g, 'percent');
    const w = s.split(' '), out = [];
    // a number under 100 said in words at w[j]: [value, how many words], or null
    const small = j => TENS[w[j]] != null ? (ONES[w[j + 1]] != null && ONES[w[j + 1]] < 10 ? [TENS[w[j]] + ONES[w[j + 1]], 2] : [TENS[w[j]], 1]) : ONES[w[j]] != null ? [ONES[w[j]], 1] : null;
    for (let i = 0; i < w.length; i++) {
      // hundreds and thousands: "two hundred", "a hundred and twenty", "one hundred fifty", "twelve hundred", "two thousand
      // five hundred". ("A hundred and twenty" used to come out as "100 and 20": $100.20 spent, or a 20-minute timer,
      // and "two hundred" as "2 100", which nothing understood.)
      const head = w[i] === 'a' && /^(hundred|thousand)$/.test(w[i + 1] || '') ? [1, 1] : small(i);
      if (head && /^(hundred|thousand)$/.test(w[i + head[1]] || '') && head[0] >= 1 && head[0] <= 99) {
        let j = i + head[1], n = head[0];
        if (w[j] === 'thousand') { n *= 1000; j++; const h = small(j); if (h && w[j + h[1]] === 'hundred' && h[0] >= 1 && h[0] <= 9) { n += h[0] * 100; j += h[1] + 1; } }
        else { n *= 100; j++; }
        const k = w[j] === 'and' ? j + 1 : j, t = small(k);
        if (t && t[0] >= 1 && !/^(hundred|thousand)$/.test(w[k + t[1]] || '')) { n += t[0]; j = k + t[1]; }
        out.push(String(n)); i = j - 1; continue;
      }
      if (w[i] === 'hundred') { out.push('100'); continue; }
      if (TENS[w[i]] != null) { let n = TENS[w[i]]; if (ONES[w[i + 1]] != null && ONES[w[i + 1]] < 10) { n += ONES[w[i + 1]]; i++; } out.push(String(n)); continue; }
      if (ONES[w[i]] != null && !(w[i] === 'one' && /^(of|more|light|lamp)$/.test(w[i + 1] || ''))) { out.push(String(ONES[w[i]])); continue; }
      out.push(w[i]);
    }
    return fix(out.join(' '));
  }
  // Words speech recognisers often get wrong for Home it ("tenon light" is "turn on light").
  const FIXES = [[/\bten ?on\b/g, 'turn on'], [/\bturnoff\b/g, 'turn off'], [/\bturn of\b/g, 'turn off'], [/\bturned (on|off)\b/g, 'turn $1'],
    [/\b(?:p ?s ?5|ps ?five|p s five|play ?station ?5|play ?station five)\b/g, 'ps5'], [/\bplay station\b/g, 'playstation'], [/\bt ?v\b/g, 'tv'],
    [/\balarm clock\b/g, 'alarm'], [/\blights? bulbs?\b/g, 'lights'], [/\ban? alarms\b/g, 'alarms'], [/\b(\d{1,2}) (\d{2}) ?(a|p) ?m\b/g, '$1 $2 $3m'], [/\bo clock\b/g, 'oclock']];
  function fix(s) { for (const [re, to] of FIXES) s = s.replace(re, to); return s.replace(/\s+/g, ' ').trim(); }

  // extra: more ways of hearing the wake word, learned from your own voice ("jaw", "jaar")
  function wake(text, word, extra) {
    const s = norm(text), list = (WAKES[word] || WAKES.jar).concat((extra || []).map(norm).filter(Boolean)).sort((a, b) => b.length - a.length);
    for (const w of list) {
      if (s === w) return { woke: true, rest: '' };
      if (s.startsWith(w + ' ')) return { woke: true, rest: s.slice(w.length + 1).replace(/^(please|hey|so|okay|ok) /, '') };
    }
    return { woke: false, rest: s };
  }

  const COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'cyan', 'blue', 'purple', 'violet', 'pink', 'magenta'];
  const WHITES = { candle: 2200, candlelight: 2200, warm: 2700, warmer: 2700, soft: 3000, neutral: 4000, white: 4000, cool: 5000, cooler: 5000, cold: 5000, daylight: 6500, bright: null };
  // Extra ways to say WiZ scenes. Scene names from the bulbs themselves are matched too.
  const SCENE_WORDS = { movie: 18, movies: 18, tv: 18, 'tv time': 18, 'movie time': 18, relax: 16, relaxing: 16, chill: 16, focus: 15, study: 15, reading: 15, read: 15,
    party: 4, disco: 26, club: 26, romance: 2, romantic: 2, 'date night': 2, cozy: 6, cosy: 6, sunset: 3, ocean: 1, forest: 7, fireplace: 5, fire: 5,
    'night light': 14, nightlight: 14, bedtime: 10, 'wake up': 9, christmas: 27, halloween: 28, spring: 20, summer: 21, fall: 22, autumn: 22, jungle: 24, mojito: 25,
    pastel: 8, 'deep dive': 23, steampunk: 32, 'golden white': 30, golden: 30, 'true colors': 17, plant: 19 };
  const TV_APPS = { netflix: 'netflix', youtube: 'youtube', 'prime video': 'prime', prime: 'prime', amazon: 'prime', 'disney plus': 'disney', disney: 'disney',
    spotify: 'spotify', 'apple tv': 'appletv', crave: 'crave', plex: 'plex', twitch: 'twitch' };
  const PAGES = { devices: 'devices', tv: 'devices', ps5: 'devices', home: 'today', today: 'today', settings: 'settings', pay: 'pay', hours: 'pay', calendar: 'week', lists: 'lists', list: 'lists', todo: 'lists', todos: 'lists', week: 'week', shifts: 'week', schedule: 'week', weather: 'weather',
    money: 'money', inbox: 'inbox', news: 'inbox', updates: 'inbox', bills: 'inbox', car: 'car', lights: 'lights', light: 'lights' };

  const has = (s, re) => re.test(s);
  const words = s => ' ' + s + ' ';
  const find = (s, name) => { const n = norm(name); return n && words(s).includes(' ' + n + ' ') ? n : ''; };

  // Which lights: a light's own name first, then a room, else all of them.
  function target(s, ctx) {
    let best = null;
    for (const l of ctx.lights || []) { const n = find(s, l.name); if (n && (!best || n.length > best.n.length)) best = { n, t: 'mac:' + l.mac, name: l.name }; }
    for (const r of ctx.rooms || []) { const n = find(s, r); if (n && (!best || n.length > best.n.length)) best = { n, t: 'room:' + r, name: r }; }
    return best;
  }

  // How long, in whole minutes: "20 minutes", "1 hour 30 minutes", "1 hour and a half", "2 and a half hours", "90 seconds".
  // Parts said one after another add up (it used to stop at the first, so "1 hour 30 minutes" was 60).
  const UNIT = '(hours?|hrs?|minutes?|mins?|seconds?|secs?)';
  function minutesIn(s) {
    s = s.replace(new RegExp('\\b(\\d+) and a half ' + UNIT + '\\b', 'g'), (_, n, u) => (+n + .5) + ' ' + u).replace(new RegExp('\\b(\\d+) ' + UNIT + ' and a half\\b', 'g'), (_, n, u) => (+n + .5) + ' ' + u);
    const re = new RegExp('\\b(\\d+(?:\\.\\d+)?) ?' + UNIT + '\\b', 'g');
    let m, total = 0, end = -1;
    while ((m = re.exec(s))) {
      if (end >= 0 && !/^ (and )?$/.test(s.slice(end, m.index))) break;   // only what follows straight on
      const n = +m[1], u = m[2][0];
      total += u === 'h' ? n * 60 : u === 's' ? n / 60 : n; end = re.lastIndex;
    }
    minutesIn.exact = end < 0 ? null : total;   // before rounding, for a timer said in seconds
    return end < 0 ? null : Math.max(1, Math.round(total));
  }


  // "6 30 pm", "7 am", "7 oclock", "half past 6", "quarter to 8", "noon" -> { h, m, ampm } (ampm '' when not said)
  // "10 past 6", "20 to 7", "5 minutes to 9" too: minutes after or before the hour. ("Twenty past seven" used to be
  // read as 20:00, "ten to eight" as 10:00 and "five to nine" as 5:00.) "7 oh 5" is 7:05.
  // clockMatch also gives the words the time was read from (src), so a reminder can drop them and nothing else.
  const AT = '(?:(?:at|for|by) )?', SAID = '(?: ?(?:oclock|o clock|am|pm|a m|p m)\\b)?';
  const RE_NOON = new RegExp('\\b' + AT + '(noon|midday|midnight)\\b'), RE_PART = new RegExp('\\b' + AT + '(?:a )?(half|quarter) (past|after|to|before|til|till) (\\d{1,2})\\b' + SAID);
  const RE_MINS = new RegExp('\\b' + AT + '(\\d{1,2})(?: minutes?)? (past|after|to|before|til|till) (\\d{1,2})\\b(?! ?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|percent|times|people|or))' + SAID);
  const RE_OH = new RegExp('\\b' + AT + '(\\d{1,2}) (?:oh|o) (\\d)\\b' + SAID);
  function clockMatch(s) {
    let m = RE_NOON.exec(s);
    if (m) return { c: m[1] === 'midnight' ? { h: 0, m: 0, ampm: 'am' } : { h: 12, m: 0, ampm: 'pm' }, src: m[0] };
    const around = (H, mi, back) => { let h = +H; if (back) { h = h - 1 || (+H === 1 ? 12 : 0); mi = 60 - mi; } return { h: (h + 24) % 24, m: mi, ampm: ampmIn(s) }; };
    m = RE_PART.exec(s);
    if (m) return { c: around(m[3], m[1] === 'half' ? 30 : 15, !/past|after/.test(m[2])), src: m[0] };
    m = RE_MINS.exec(s);
    if (m && +m[1] >= 1 && +m[1] <= 30 && +m[3] >= 1 && +m[3] <= 12) return { c: around(m[3], +m[1], !/past|after/.test(m[2])), src: m[0] };
    m = RE_OH.exec(s);
    if (m && +m[1] <= 23) return { c: { h: +m[1], m: +m[2], ampm: +m[1] > 12 ? '' : ampmIn(s) }, src: m[0] };
    m = new RegExp('\\b(?:at|for|to|by|until|till)? ?(\\d{1,2})(?::| )(\\d{2})\\b' + SAID).exec(s) || new RegExp('\\b(?:at|for|to|by|until|till) (\\d{1,2})\\b(?! ?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|percent))' + SAID).exec(s) || /\b(\d{1,2}) ?(?:oclock|o clock|am|pm|a m|p m)\b/.exec(s);
    if (!m) return null;
    const h = +m[1], mi = m[2] != null ? +m[2] : 0;
    if (h > 23 || mi > 59) return null;
    return { c: { h, m: mi, ampm: h > 12 ? '' : ampmIn(s) }, src: m[0] };
  }
  const clockIn = s => { const x = clockMatch(s); return x ? x.c : null; };
  function compactClock(s) {
    const m = /\b(\d{1,2})(\d{2})\b(?! ?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|percent))/.exec(s);
    return m && +m[1] <= 23 && +m[2] <= 59 ? { h: +m[1], m: +m[2], ampm: +m[1] > 12 ? '' : ampmIn(s) } : null;
  }
  function ampmIn(s) {
    if (/\b(am|a m|in the morning|this morning|tomorrow morning)\b/.test(s)) return 'am';
    if (/\b(pm|p m|in the afternoon|in the evening|this evening|tonight|at night)\b/.test(s)) return 'pm';
    return '';
  }
  // The words for the part of the day, which a reminder's own text leaves out ("call mom", not "call mom tonight")
  const LATER_DAY = /\b(tomorrow morning|tomorrow afternoon|tomorrow evening|tomorrow night|this afternoon|this evening|tonight|tomorrow)\b/;
  const DAY_WORDS = /\b(in the morning|this morning|tomorrow morning|in the afternoon|in the evening|this evening|tonight|at night|tomorrow|today)\b/g;

  // Music (Spotify): "play taylor swift", "play my chill playlist", "play bad guy by billie eilish on the tv"
  const WHERE = { tv: 'tv', television: 'tv', telly: 'tv', laptop: 'computer', computer: 'computer', phone: 'phone', speaker: 'speaker', speakers: 'speaker' };
  function musicCmd(s) {
    s = s.replace(/ (?:a (?:little )?bit|a little|a touch|a tad|slightly|just a bit|please)$/, '').replace(/^(?:a (?:little|bit|touch|tad)|slightly) (?=louder|quieter|softer)/, '');
    const M = o => Object.assign({ kind: 'music' }, o);
    if (/\bplay ?station\b/.test(s)) return null;   // the PS5, not a song
    if (/^(pause|pause (the )?(music|song|spotify|it)|stop (the )?(music|song|spotify|playing)|turn (off|down) the music completely|music off)$/.test(s)) return M({ act: 'pause' });
    if (/^(resume|continue|unpause|keep playing|play again|resume (the )?(music|song|spotify)|continue (the )?(music|song|playing)|music on|play music again)$/.test(s)) return M({ act: 'resume' });
    if (/^(next|skip|skip (it|this|this one|this song|the song|song|track)|next (song|track|one)|play (the )?next (song|track)|play (something|anything|some(thing)? ?one) else|(play|put on) (a |another |a different )(different )?(song|one|track)|change the song)$/.test(s)) return M({ act: 'next' });   // "play something else" used to search for a song called that
    if (/^(previous|go back|back|last song|previous (song|track)|play (the )?(previous|last) (song|track)|play that (song )?again)$/.test(s)) return M({ act: 'prev' });
    if (/^(restart|start over|restart (the |this )?song|play (this|the) song from the (start|beginning)|play (it|this|this song|this one) (again|one more time|once more))$/.test(s)) return M({ act: 'restart' });
    if (/\bshuffle\b/.test(s)) return M({ act: 'shuffle', on: !/\b(off|stop|no)\b/.test(s) });
    if (/\b(repeat|on repeat|loop)\b/.test(s) && /\b(song|music|this|it|playlist|off|on)\b/.test(s)) return M({ act: 'repeat', on: !/\b(off|stop|no)\b/.test(s), one: /\b(song|this|track)\b/.test(s) });
    if (/^(what|whats|what is|who|whos|who is)\b.*\b(playing|song|singing|sings|this song|artist|track)\b/.test(s) || /^(name this song|what song is (this|that|it)|what (album|band|artist|music|playlist) is (this|that|it|playing))$/.test(s) || /^is (the |any |my )?(music|anything|something|spotify|a song) (still )?(playing|on)( right now| now)?$/.test(s)) return M({ act: 'what' });
    if (/\b(music|song|spotify|songs)\b/.test(s) && /\b(volume|louder|quieter|softer|turn (it |the music |the song )?(up|down)|up|down)\b/.test(s)) {
      const n = /\b(\d{1,3}) ?(percent)?\b/.exec(s);
      if (n && /\b(to|at|volume)\b/.test(s)) return M({ act: 'volume', to: Math.max(0, Math.min(100, +n[1])) });
      return M({ act: 'volume', step: /\b(louder|up)\b/.test(s) ? 10 : -10 });
    }
    if (/^(like|i like|love|i love|save) (this|this song|the song|it|that song)$/.test(s) || /^(add|save|put) (this|this song|the song|it|that song) (to|in|on) (my |the )?(liked songs|likes|favou?rites|library|playlist|saved songs|music)$/.test(s)) return M({ act: 'like' });   // "add this to my playlist" became a to-do
    let m = /^(?:add|put|queue( up)?|play)\s+(.+?)\s+(?:to the queue|in the queue|on the queue|next)$/.exec(s) || /^queue( up)?\s+(.+)$/.exec(s);
    if (m) return Object.assign(M({ act: 'queue' }), what(m[2]));
    m = /^(?:play|put on|start playing|listen to|i want to (?:hear|listen to)|lets (?:hear|listen to))\b\s*(.*)$/.exec(s);
    if (!m) return null;
    let q = m[1], where = '';
    const w = /\s*\b(?:on|in|through) (?:the |my )?(tv|television|telly|laptop|computer|phone|speakers?)$/.exec(q);
    if (w) { where = WHERE[w[1]]; q = q.slice(0, w.index); }
    q = q.replace(/\s*\b(?:in|for) (?:the |my )?(?:kitchen|bedroom|living room|bathroom|office|house|home|room|background)$/, '');   // one speaker: the room is not part of the song
    if (where && where !== 'tv' && /^(spotify|music|some music)$/.test(q)) return M({ act: 'resume', where });
    if (TV_APPS[q] || /^(station|ps ?5|ps five|the ps ?5|playstation|the playstation|a movie|a show|tv|the tv)$/.test(q)) return null;   // "play netflix" opens the TV app
    if (/^(music|some music|something|songs|some songs|spotify|my music|anything|a song|some tunes|tunes|)$/.test(q)) return M({ act: 'resume', where });
    return Object.assign(M({ act: 'play', where }), what(q));
  }
  // what to play: { q, type: 'playlist' | 'album' | 'artist' | 'track' | 'liked' | '', by }
  function what(q) {
    q = q.replace(/^(some|a little bit of|a bit of|a little|the song|the track|song|track) /, '').trim();
    if (/^(my )?(liked|favou?rite|saved) (songs|music|tracks)$/.test(q)) return { type: 'liked', q: '' };
    let m = /^(?:my |the )?(.+?) playlist$/.exec(q) || /^(?:the |my )?playlist (?:called )?(.+)$/.exec(q);
    if (m) return { type: 'playlist', q: m[1] };
    m = /^(?:the )?album (?:called )?(.+)$/.exec(q) || /^(?:the )?(.+?) album$/.exec(q);
    if (m) return { type: 'album', q: m[1] };
    m = /^(?:songs|music|something|anything|stuff) (?:by|from) (.+)$/.exec(q) || /^(?:the )?artist (.+)$/.exec(q);
    if (m) return { type: 'artist', q: m[1] };
    m = /^(.+?) by (.+)$/.exec(q);
    if (m) return { type: 'track', q: m[1], by: m[2] };
    if (/ (music|songs|vibes|mix|hits|radio)$/.test(q)) return { type: 'playlist', q };
    return { type: '', q };
  }

  function lightCmd(s, ctx, t) {
    const where = t ? t.t : 'all';
    const x = { kind: 'lights', target: where, want: {} };
    // "lights off in 20 minutes" / "sleep timer 30 minutes"
    const mins = minutesIn(s);
    if (mins != null && has(s, /\b(off|sleep)\b/) && has(s, /\b(in|after|for|timer)\b/)) return { kind: 'sleep', target: where, minutes: mins };
    if (has(s, /\b(off|out|kill|shut|close)\b/) && !has(s, /\bturn (it|them|the lights?) on\b/)) { x.want = { on: false }; return x; }
    // a number said last is the brightness ("lights 30", "bedroom lights 50"), unless it is part of the light's own name ("Light 2")
    const rest = t ? words(s).replace(' ' + t.n + ' ', ' ').trim() : s;
    const pct = /\b(\d{1,3}) ?percent\b/.exec(s) || /\b(?:to|at|brightness|level)\b \b(\d{1,3})\b/.exec(s) || /(?:^| )(\d{1,3})$/.exec(rest);
    if (pct && +pct[1] === 0) { x.want = { on: false }; return x; }   // "lights 0 percent" is off (it used to be 10%)
    if (pct) x.want.dimming = Math.max(10, Math.min(100, +pct[1]));
    else if (has(s, /\bhalf\b/)) x.want.dimming = 50;
    else if (has(s, /\b(full|max|maximum|all the way up)\b/)) x.want.dimming = 100;
    else if (has(s, /\b(min|minimum|lowest|all the way down|as low as (it|they) (goes?|can))\b/)) x.want.dimming = 10;   // "lights to minimum" used to just switch them on
    else if (has(s, /\b(dim|dimmer|dimming|dimmed|darker|lower|down|less bright|too bright|less light|not so bright|too much light)\b/)) x.want.step = -25;   // ("less light" used to switch them on)
    else if (has(s, /\b(brighter|brighten|lighter|up|more light|too dark)\b/)) x.want.step = 25;
    const c = COLORS.find(k => words(s).includes(' ' + k + ' '));
    if (c) x.want.color = c;
    let scene = null;
    for (const [k, v] of Object.entries(SCENE_WORDS)) if (words(s).includes(' ' + k + ' ') && (!scene || k.length > scene.k.length)) scene = { k, v };
    for (const [id, name] of Object.entries(ctx.scenes || {})) { if (+id >= 11 && +id <= 13) continue;   // plain whites are set as a white, not a scene
      const n = norm(name); if (n && words(s).includes(' ' + n + ' ') && (!scene || n.length > scene.k.length)) scene = { k: n, v: +id }; }
    if (scene && !c) x.want.scene = scene.v;
    if (!c && !scene) for (const [k, v] of Object.entries(WHITES)) if (v && words(s).includes(' ' + k + ' ') && !(k === 'white' && x.want.color)) { x.want.temp = v; break; }
    if (x.want.step) { delete x.want.temp; }
    if (!Object.keys(x.want).length) x.want.on = true;
    return x;
  }

  // "turn off all the lights except the bedroom", "lights off but leave the kitchen on": every light but that one.
  // (It used to do the opposite: the bedroom, the one room named, went off and the rest stayed on.)
  // "lights off in the kitchen and on in the bedroom": two rooms, each its own way (it used to switch the bedroom off).
  function lightsApart(s, ctx) {
    let m = /^(.*\b(?:lights?|lamps?)\b.*?) (?:except for|except|but not|apart from|other than|besides|but leave|and leave|but keep|and keep) (.+)$/.exec(s);
    if (m) {
      if (AT_TIME.test(m[1]) || CLOCK_AT.test(m[1])) return { kind: 'later' };   // "lights off at 11 except the bedroom"
      const keep = target(m[2], ctx), c = keep && !target(m[1], ctx) ? lightCmd(m[1], ctx, null) : null;
      if (c && c.kind === 'lights') return Object.assign(c, { target: 'all-but:' + keep.t });
    }
    // "turn everything off except the bedroom lights": everything off can't leave one thing out yet, and says so
    // (it used to switch the bedroom off with the rest)
    if (/\b(everything|all of it)\b.* (?:except for|except|but not|apart from|other than|besides|but leave|but keep) ./.test(s) && /\b(off|out|down)\b/.test(s)) return { kind: 'cant', what: 'except' };
    m = /^(?:turn |switch |put )?(?:the )?lights? (on|off) in (?:the )?(.+?) (?:and|but) (?:turn (?:them )?|leave (?:them )?|keep (?:them )?)?(on|off) in (?:the )?(.+)$/.exec(s);
    if (m && m[1] !== m[3]) {
      const a = target(m[2], ctx), b = target(m[4], ctx);
      if (a && b && a.t !== b.t) return { kind: 'multi', parts: [{ kind: 'lights', target: a.t, want: { on: m[1] === 'on' } }, { kind: 'lights', target: b.t, want: { on: m[3] === 'on' } }] };
    }
    return null;
  }

  // Priority words: "high priority", "low priority", "medium priority", "urgent", "important"
  const PRIO_WORD = { high: 'high', top: 'high', highest: 'high', urgent: 'high', important: 'high', medium: 'med', normal: 'med', regular: 'med', low: 'low', lowest: 'low' };
  // "call the bank high priority", "urgent call the bank", "milk as low priority" -> { t: 'call the bank', p: 'high' }; null when no priority was said
  function prioIn(t) {
    const J = '(?:with|as|at|its|it is|thats|that is|and (?:make|mark) it|make it|mark it)';   // a bare "important" at the end needs one of these: "buy something important" stays as it is
    let m = new RegExp('^(.+?) (?:' + J + ' )?(?:an? )?(high|top|highest|medium|normal|regular|low|lowest) priority$').exec(t) || new RegExp('^(.+?) ' + J + ' ()(urgent|important)$').exec(t);
    if (m) return { t: m[1], p: PRIO_WORD[m[2] || m[3]] };
    m = /^(?:an? )?(?:(high|top|highest|medium|normal|regular|low|lowest) priority|(urgent|important))(?: (?:to ?do|task|item))?(?: to)? (.+)$/.exec(t);
    return m ? { t: m[3], p: PRIO_WORD[m[1] || m[2]] } : null;
  }
  // a to-do with what it is and, when said, its priority
  const withPrio = c => { const p = prioIn(c.t); return p && p.t ? Object.assign(c, p) : c; };
  // "make call the bank high priority", "set laundry to low priority", "mark the hoodie as urgent", "laundry is low priority"
  function prioSet(s) {
    let m = /^(?:make|set|mark|change|move|put) (?:the |my )?(.+?) (?:to |as |at |a |an )*(?:(high|top|highest|medium|normal|regular|low|lowest) priority|(urgent|important))$/.exec(s)
      || /^(?:the |my )?(.+?) (?:is|should be) (?:a |an )?(?:(high|top|highest|medium|normal|regular|low|lowest) priority|(urgent|important))$/.exec(s);
    if (!m || /^(it|that|this|them)$/.test(m[1])) return null;
    return { kind: 'prio', t: m[1].replace(/ (to ?do|task)$/, ''), p: PRIO_WORD[m[2] || m[3]] };
  }

  // A list by the name someone said: its own name, part of it, or "shopping" / "groceries" / "to-do" for the two built-in ones
  function listNamed(ln, ctx) {
    const lists = ctx.lists || [];
    return lists.find(l => norm(l.name) === ln) || lists.find(l => ln && (ln.includes(norm(l.name)) || norm(l.name).includes(ln))) ||
      (/(shop|grocer|store)/.test(ln) && lists.find(l => l.key === 'shop')) || (/(to ?do|today)/.test(ln) && lists.find(l => l.key === 'today')) || null;
  }
  // "remove milk from the shopping list", "cross off milk", "take eggs off my list", "I bought milk": tick it off.
  // (The first ones used to read the whole list out, because any sentence ending in "list" was a question about it.)
  // "clear the shopping list", "move milk to the groceries list", "delete the camping list": not by voice yet, and it says so.
  function listOff(s, ctx) {
    if (/^(?:clear|empty|wipe|erase|reset|delete|remove) (?:out )?(?:the |my )?(?:whole |entire )?\w+(?: \w+)? list$/.test(s) || /^move .+ (?:to|onto|into|on) (?:the |my )?.+ list$/.test(s)) return { kind: 'cant', what: 'list' };
    let m = /^(?:remove|delete|take|cross|scratch|strike|check|tick) (?:off |out )?(?:the |my )?(.+?) (?:from|off of|off|on|in) (?:the |my )?(.+?)$/.exec(s);
    if (m && !/\b(alarms?|timers?|reminders?|lights?|tv|word)\b/.test(m[1])) {
      const ln = m[2].replace(/ list$/, '').trim(), hit = /^(list|to ?do|to ?dos|to do list)$/.test(ln) ? null : listNamed(ln, ctx);
      if (hit) return { kind: 'chore', t: m[1], list: hit.key, listName: hit.name };
      if (/ list$/.test(m[2]) || /^(list|to ?do|to ?dos)$/.test(ln)) return { kind: 'chore', t: m[1], lists: true };
    }
    m = /^(?:cross|check|tick|scratch|strike) (?:off|out) (?:the |my )?(.+)$/.exec(s) || /^(?:cross|check|tick|scratch|strike) (?:the |my )?(.+?) (?:off|out)$/.exec(s);
    if (m && !/\b(alarms?|timers?|reminders?|lights?|tv)\b/.test(m[1])) return { kind: 'chore', t: m[1].replace(/ (?:from|off|on) (?:the |my )?list$/, ''), lists: true };
    m = /^(?:i|we) (?:just |already )?(?:bought|picked up|have bought|ve bought) (?:the |some |more |a |an )?(.+)$/.exec(s);
    const shop = (ctx.lists || []).find(l => l.key === 'shop');
    if (m && shop && m[1].split(' ').length <= 4 && !/\d/.test(m[1])) return { kind: 'chore', t: m[1], lists: true };   // the shopping list first, then the others
    return null;
  }
  // "we're out of toilet paper", "we need more coffee", "running low on milk": onto the shopping list
  function shopAdd(s, ctx) {
    const shop = (ctx.lists || []).find(l => l.key === 'shop'); if (!shop) return null;
    const m = /^(?:we are|were|we re|im|i am|i m) (?:all |almost |nearly |completely )?out of (.+)$/.exec(s) || /^(?:(?:we are|were|im|i am) )?running (?:low on|out of) (.+)$/.exec(s) || /^(?:we|i) (?:ran|have run|ve run) out of (.+)$/.exec(s)
      || /^(?:we|i) (?:need|should get|should buy|have to get|have to buy|need to get|need to buy) (?:some more|more|some) (.+)$/.exec(s);
    const ABSTRACT = /^(time|money|space|room|ideas|luck|patience|gas|sleep|help|light|lights|rest|air|quiet|peace|answers|directions|more|it|that|this|you|them|him|her|one|something|anything|nothing|everything)$/;
    if (m) return m[1].split(' ').length > 4 || ABSTRACT.test(m[1]) ? null : { kind: 'todo', t: m[1], list: shop.key, listName: shop.name };
    // "we need milk", "I need eggs and bread": the same, when it is a thing and not something to do ("I need to call mom" is a to-do)
    const n = /^(?:we|i) need (?!to\b|a\b|an\b|the\b|my\b|your\b|you\b|it\b|that\b|this\b|some\b|more\b)(.+)$/.exec(s);
    if (!n || n[1].split(' ').length > 3 || /\d/.test(n[1]) || ABSTRACT.test(n[1].split(' ')[0])) return null;
    return { kind: 'todo', t: n[1], list: shop.key, listName: shop.name };
  }
  // "make a new list called costco", "add a list named camping", "create a costco list": a new list
  function listNew(s) {
    const m = /^(?:add|make|create|start|new)(?: me)?(?: a| an)?(?: new)? list (?:called|named|for) (.+)$/.exec(s) || /^(?:make|create|start)(?: me)? (?:a |an )(?:new )?(.+?) list$/.exec(s);
    if (!m || m[1].split(' ').length > 3 || /^(to ?do|shopping|new|of|for)\b/.test(m[1])) return null;
    return { kind: 'newlist', name: m[1] };
  }
  // "is milk on the list", "do we have eggs on the shopping list", "did I put bread on the list": yes or no
  function listHas(s, ctx) {
    const m = /^(?:is|are) (?:there )?(?:any |the |some )?(.+?) (?:on|in) (?:the |my |our )?(.+)$/.exec(s) || /^(?:do (?:we|i) have|did (?:i|we) (?:add|put|write)) (?:any |the |some )?(.+?) (?:on|in|to) (?:the |my |our )?(.+)$/.exec(s);
    if (!m || !/(^| )list$|^to ?dos?$/.test(m[2]) || m[1].split(' ').length > 5) return null;
    const ln = m[2].replace(/ ?list$/, '').trim(), hit = ln ? listNamed(ln, ctx) : null;
    if (ln && !hit) return null;
    if (/^(anything|something|stuff|much|a lot|things|anything left|anything else)$/.test(m[1])) {   // "is there anything on my list": the list, read out
      const l = hit || (ctx.lists || []).find(x => x.key === 'today'); return l ? { kind: 'ask', what: 'list', list: l.key, listName: l.name } : null;
    }
    if (/^(anyone|anybody|someone|it|that|this|he|she|they)$/.test(m[1])) return null;
    return Object.assign({ kind: 'ask', what: 'onlist', t: m[1] }, hit ? { list: hit.key, listName: hit.name } : {});
  }

  // "add milk to groceries", "put eggs on the shopping list" -> the to-do and its list, or null
  function listAdd(s, ctx) {
    // a priority said after the list ("add milk to the shopping list high priority") is set aside first
    const tail = /^(.+ (?:to|on|in|onto) .+?) (?:(?:with|as|at) )?(?:an? )?(?:(high|top|highest|medium|normal|regular|low|lowest) priority|(urgent|important))$/.exec(s);
    if (tail) { const c = listAdd(tail[1], ctx); if (c) return Object.assign(c, { p: c.p || PRIO_WORD[tail[2] || tail[3]] }); }
    const m = /^(?:add|put|write( down)?|note)\s+(.+?)\s+(?:to|on|in|onto)\s+(?:the |my )?(.+?)(?:\s+list)?$/.exec(s);
    if (!m) return null;
    const ln = m[3].trim(), lists = ctx.lists || [];
    const hit = lists.find(l => norm(l.name) === ln) || lists.find(l => ln.includes(norm(l.name)) || norm(l.name).includes(ln)) ||
      (/(shop|grocer|store)/.test(ln) && lists.find(l => l.key === 'shop')) || (/(to ?do|today)/.test(ln) && lists.find(l => l.key === 'today'));
    if (hit) return withPrio({ kind: 'todo', t: m[2], list: hit.key, listName: hit.name });
    if (/^(list|to ?do|to ?dos|to do list)$/.test(ln)) return withPrio({ kind: 'todo', t: m[2], list: 'today', listName: 'Today' });
    // "add tent to the camping list" with no such list: say so (it used to add "tent to the camping list" to Today)
    if (/ list$/.test(s) && /^(add|put|write|note)\b/.test(s) && ln.split(' ').length <= 3) return { kind: 'todo', t: m[2], nolist: ln };
    return null;
  }

  // "every day", "every weekday", "every monday and thursday" -> { days: [0..6] (Sunday = 0), rest: the sentence without it, hint: 'am' | 'pm' | '' }
  const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  // once: one day, said once ("on monday", "this friday", "next monday"): that day and no other. It used to repeat every
  // Monday ("on monday"), or the day was dropped and the alarm set for the next time that hour came round ("next monday").
  function repeatIn(s) {
    const D = '(?:' + DAY_NAMES.join('|') + ')s?';
    const m = new RegExp('\\b(?:every ?day|daily|each day|every (night|evening|morning)|every weekday|on weekdays|weekdays|every weekend|on weekends|weekends|(?:every|each|on|on this|on next|this coming|this|next) (' + D + '(?:(?: and | )' + D + ')*))\\b').exec(s);
    if (!m) return null;
    const w = m[0], days = m[2] ? DAY_NAMES.map((d, i) => new RegExp('\\b' + d + 's?\\b').test(m[2]) ? i : -1).filter(i => i >= 0)
      : /weekday/.test(w) ? [1, 2, 3, 4, 5] : /weekend/.test(w) ? [0, 6] : [0, 1, 2, 3, 4, 5, 6];
    const once = !!m[2] && days.length === 1 && !/^(every|each)\b/.test(w) && (!/s$/.test(m[2]) || /^(on )?(this|next)\b/.test(w));
    return { days, once, rest: (s.slice(0, m.index) + ' ' + s.slice(m.index + w.length)).replace(/\s+/g, ' ').trim(), hint: m[1] === 'morning' ? 'am' : m[1] ? 'pm' : '' };
  }
  // Sleep sounds: "play rain for 30 minutes", "fan sound", "stop the rain"
  const SOUNDS = { rain: 'rain', 'rain sounds': 'rain', 'rain sound': 'rain', 'the rain': 'rain', fan: 'fan', 'the fan': 'fan', 'fan sound': 'fan', 'fan sounds': 'fan', 'fan noise': 'fan', 'a fan': 'fan',
    noise: 'noise', 'white noise': 'noise', 'soft noise': 'noise', 'pink noise': 'noise', 'brown noise': 'noise', 'sleep sounds': 'noise', 'sleep sound': 'noise', 'some noise': 'noise', 'some white noise': 'noise', 'some rain': 'rain' };
  function soundCmd(s) {
    let m = /^(?:stop|turn off|pause|end|no more) (?:the |that )?(rain|fan|noise|white noise|soft noise|pink noise|brown noise|sleep sounds?|sounds?)(?: sounds?| noise)?$/.exec(s);
    if (m) return { kind: 'sound', act: 'stop' };
    // "stop the rain sounds in 20 minutes" is for later (it used to be read as a question about the weather)
    if (/^(?:stop|turn off|pause|end) (?:the |that )?(?:rain|fan|noise|white noise|soft noise|pink noise|brown noise|sleep sounds?|sounds?)(?: sounds?| noise)? (?:in|after|at) .+$/.test(s)) return { kind: 'later' };
    m = /^(?:(?:play|start|put on|turn on|give me) )?(.+?)(?: (?:for|until) (.+))?$/.exec(s);
    const kind = m && SOUNDS[m[1].replace(/^(the |some |a )/, '')] || (m && SOUNDS[m[1]]);
    if (!kind) return null;
    // the bare word needs "play" in front ("rain" alone is a weather question, "fan" alone is nothing)
    if (!/^(play|start|put on|turn on|give me) /.test(s) && !/ (sounds?|noise)\b/.test(m[1]) && !/^sleep sounds?$/.test(m[1])) return null;
    return { kind: 'sound', act: 'play', sound: kind, minutes: m[2] ? minutesIn(m[2]) : null };
  }
  // ---------- money, chores and pay, for Split it and Budget it ----------
  // An amount as it comes out of norm(): "40", "12 50" ($12.50), "12 dollars 50", "12 dollars and 50 cents"
  const AMT = '(\\d{1,5})(?: (\\d{2})(?= |$))?(?: (?:dollars?|bucks))?(?: (?:and )?(\\d{1,2})(?: cents?)?(?= |$))?';
  const amountOf = (a, b, c) => { const v = +a + (b ? +b / 100 : c ? +c / 100 : 0); return v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null; };
  const WHAT = '(.{2,40}?)', GROUP = '(?: (?:with|in|for) (?:the )?(.{2,30}?)(?: group)?)?';
  const MONEY = [
    // Split it: shared with the house
    ['split', new RegExp('^split ' + AMT + ' (?:for|on) ' + WHAT + GROUP + '$')],
    ['split', new RegExp('^(?:add|put|log) (?:an expense (?:of )?)?' + AMT + ' (?:for|on) ' + WHAT + ' (?:to|in|on|into) split ?it' + GROUP + '$')],
    ['split', new RegExp('^(?:i )?(?:paid|spent) ' + AMT + ' (?:for|on) ' + WHAT + ' for (?:the )?(house|home|apartment|group)$')],
    // Budget it: cash (a card charge comes in from the bank by itself)
    ['budget', new RegExp('^(?:i )?(?:paid|spent) ' + AMT + ' (?:in cash |cash |with cash )?(?:for|on) ' + WHAT + '(?: in cash| with cash| cash)?$'), /\bcash\b/],
    ['budget', new RegExp('^(?:add|log|put) (?:a )?cash (?:purchase |expense |spending )?(?:of )?' + AMT + ' (?:for|on) ' + WHAT + '$')],
    ['budget', new RegExp('^(?:add|log|put) ' + AMT + ' (?:cash )?(?:for|on) ' + WHAT + ' (?:to|in|on|into) budget ?it$')],
    // either one: Home it asks which
    [null, new RegExp('^(?:i )?(?:paid|spent) ' + AMT + ' (?:for|on) ' + WHAT + '$')],
    // "add 15 dollars for coffee" (it used to be a to-do called "15 dollars for coffee")
    [null, new RegExp('^(?:add|log|put) ' + AMT + ' (?:for|on) ' + WHAT + '$'), /\b(dollars?|bucks)\b/]
  ];
  function moneyCmd(s) {
    for (const [app, re, need] of MONEY) {
      const m = re.exec(s); if (!m || (need && !need.test(s))) continue;
      const amount = amountOf(m[1], m[2], m[3]), what = (m[4] || '').replace(/^(the|some|a|an|my) /, '').trim();
      if (!amount || !what || /^\d+$/.test(what)) continue;
      const g = m[5] && !/^(house|home|apartment|group)$/.test(m[5]) ? m[5] : null;
      return { kind: 'spend', amount, what, app, group: g };
    }
    return null;
  }
  // "I did the dishes", "finished the vacuuming", "mark the recycling done", "the dishes are done"
  function choreCmd(s) {
    const m = /^(?:i )?(?:just )?(?:did|finished|have done|ve done|have finished|ve finished|am done with|im done with|done with|completed) (?:the |my )?(.+?)(?: chore)?$/.exec(s)
      || /^(?:mark|tick|check) (?:off )?(?:the |my )?(.+?) (?:chore )?(?:as )?(?:done|finished|complete|completed)$/.exec(s)
      || /^(?:the |my )?(.+?) (?:chore )?(?:is|are) (?:done|finished)$/.exec(s);
    if (!m) return null;
    const t = m[1].trim();
    // "did Alex pay me", "did you hear me": a question, not a chore that is done ("did the dishes" still is)
    if (/^did /.test(s) && (/^(i|you|we|he|she|they|it|anyone|anybody|someone|somebody)\b/.test(t) || (t.split(' ').length >= 3 && !/^did (the|my) /.test(s)))) return null;
    if (/^did /.test(s) && /\b(?:pay|paycheque|paycheck|cheque|deposit)\b/.test(t)) return null;   // "did my paycheque come in": about pay
    if (!t || t.split(' ').length > 5 || /^(it|that|this|them|everything|all|work|for (the|to)day|today|my shift|the timer|timer|the alarm|alarm)$/.test(t) || /\b(lights?|tv|ps5|music|car|alarm|timer)\b/.test(t)) return null;
    return { kind: 'chore', t };
  }
  // "when do I get paid", "when is payday", "how much is my next paycheque"
  function payAsk(s) {
    if (/^(?:when (?:do|will) i (?:get paid|get my (?:pay|paycheque|paycheck|cheque|check))(?: next)?|when is (?:my )?(?:next )?(?:pay ?day|pay|paycheque|paycheck|pay cheque)|whens (?:my )?(?:next )?(?:pay ?day|paycheque|paycheck)|(?:how much|what) (?:is|will) (?:my )?(?:next )?(?:pay|paycheque|paycheck|pay cheque)(?: be)?|how much (?:will|do) i (?:get paid|make)(?: next| this (?:time|week|pay))?|next (?:pay ?day|paycheque|paycheck)|pay ?day)$/.test(s)) return { kind: 'ask', what: 'pay' };
    // "did I get paid", "has my pay come in" (it was taken for a chore: "Did you mean I did the dishes?")
    if (/^(?:did i get paid|have i (?:been|got) paid|did (?:my |the )?(?:pay|paycheque|paycheck|deposit)(?: cheque)? (?:come|go) (?:in|through)|has (?:my |the )?(?:pay|paycheque|paycheck|deposit)(?: cheque)? (?:come|gone)(?: in| through)?)(?: yet| today)?$/.test(s)) return { kind: 'ask', what: 'pay', did: true };
    return null;
  }

  // One of your own scenes, by its name: "movie night", "run movie night", "movie night scene"
  function savedScene(s, ctx) {
    const m = /^(?:(?:run|start|do|set|activate|turn on|switch to|go to) )?(?:the |my )?(.+?)(?: (?:scene|mode|time))?$/.exec(s), q = m ? m[1] : '';
    for (const sc of ctx.saved || []) { const n = norm(sc.name); if (n && (n === q || n === s)) return { kind: 'scene', id: sc.id, name: sc.name }; }
    return null;
  }

  // Your own words (ctx.mine, see mywords.js) are swapped in first. When that reads worse than what was heard
  // ("lights of" taught as "lights off", but the sentence was something else), the plain reading wins.
  // "turn off the tv in 5 minutes", "lights off at 11", "everything off in an hour": said for later, and these can only
  // be done right away. Doing it now would be the wrong thing, so the sentence gets kind 'later' instead, and the answer
  // says that it can't be done for later yet (it used to count as not understood: "Sorry, I didn't catch that").
  // (Lights do have a timer: "lights off in 10 minutes" is read before this as its own command.)
  const LATER = /\b(?:in|after) (?:\d+|a|an|half an?|a few|a couple of) ?(?:more )?(?:second|sec|minute|min|hour|hr)s?\b/;
  const AT_TIME = /\bat (?:\d{1,2}(?:(?::| )\d{2})?(?: ?(?:am|pm|a m|p m|oclock))?|noon|midnight)$/;
  // "don't turn off the lights", "do not wake me up at 7", "I don't want the lights on", "please don't turn everything
  // off": a sentence that starts by saying no is never the thing itself. (It used to switch the lights off, set the
  // alarm, and so on.) "Don't forget to …" means do it, and words inside a to-do or a reminder are left alone.
  const SAYS_NO = /^(?:(?:please|ok|okay|hey|no|and|so|actually|jarvis) )*(?:dont|do not|never|i dont want|i do not want|we dont want|you dont need to|no need to)\b(?! forget\b)/;
  // The same in the middle of a sentence, when the "not" sits right before the doing word: "can you not turn off the
  // lights", "you don't have to turn off the lights", "let's not turn on the TV", "I said don't turn off the TV",
  // "it's not time to turn off the lights", "I'm not going to bed". "Lights not too bright" and "wake me at 7, not 8"
  // have no doing word after the "not" and are left alone.
  const NOT_DO = /(?<!\bwhy )\b(?:dont|do not|never|not|shouldnt|no need to)(?: (?:have to|need to|want to|want you to|ever|even|you|please|time to))* (?:turn|switch|shut|set|start|stop|lock|unlock|wake|open|close|play|pause|dim|put|kill|cut|arm|go|going)\b/;
  // "stop turning off the lights", "quit dimming the lights": asks for it to end, not for it to be done.
  const STOP_ING = /\b(?:stop|quit) (?:turning|switching|shutting|dimming|changing|setting|locking|unlocking)\b/;
  const NOT_ACTS = ['todo', 'remind', 'unknown', 'vague', 'ask', 'page', 'teach', 'train', 'yes', 'no', 'cancel', 'help'];
  // A question is answered, never acted on. "When does my alarm go off?" turned the alarm off, "is away mode on?"
  // switched away mode on, "what is company mode?" hid the money and "did I turn everything off?" turned everything off.
  // Whatever the sentence would have done, it becomes the question about that thing.
  const ASKS = /^(?:is|are|was|were|am i|did|does|has|have i|why|how come|who|whos|when|whens|what|whats|should i|shall i)\b/;
  const NOT_ASKS = /^(?:what about|why dont you|why do not you|why not|when (?:i|we|its|it is|the|my)\b(?!.*\balarm\b))/;
  function askOnly(c) {
    const h = c.heard || '';
    if (!ASKS.test(h) || NOT_ASKS.test(h)) return c;
    const ask = o => Object.assign({ kind: 'ask', heard: h }, o);
    switch (c.kind) {
      case 'lights': return ask({ what: 'lights', target: c.target || 'all' });
      case 'scene': return ask({ what: 'lights', target: 'all' });
      case 'tv': return ask({ what: 'tv' });
      case 'ps5': return ask({ what: 'ps5' });
      case 'alarm': return ask({ what: 'alarms' });
      case 'remind': return ask({ what: 'reminders' });
      case 'timer': return ask({ what: 'timer' });
      case 'away': return ask({ what: 'away' });
      case 'company': return ask({ what: 'company' });
      case 'alloff': return { kind: 'nightcheck', heard: h };
      case 'goodnight': case 'sound': return { kind: 'unknown', heard: h };
      case 'car': return { kind: 'page', page: 'car', heard: h };
      case 'music': return c.act === 'what' ? c : { kind: 'music', act: 'what', heard: h };
      case 'multi': return Object.assign({}, c, { parts: c.parts.map(x => askOnly(Object.assign({ heard: h }, x))).map(x => { const y = Object.assign({}, x); delete y.heard; return y; }) });
    }
    return c;
  }
  function nowOnly(c) {
    if (c.kind && !NOT_ACTS.includes(c.kind) && !(c.kind === 'alarm' && c.act === 'off' && /^(?:dont|do not) wake me\b/.test(c.heard || '')) && (SAYS_NO.test(c.heard || '') || NOT_DO.test(c.heard || '') || STOP_ING.test(c.heard || ''))) return { kind: 'no', heard: c.heard };
    return forLater(c, c.heard || '') ? { kind: 'later', heard: c.heard } : otherDay(c);
  }
  // An alarm or a reminder for another day (tomorrow, a weekday, or one that repeats) with no am or pm said. For today
  // the hour is whichever comes first, which is right for today only: "wake me up at 6 30 every weekday" said in the
  // afternoon rang at 6:30 PM on weekdays, and "remind me at 5 tomorrow" came at 5 in the morning. For another day an
  // alarm is a morning one, and a reminder is in the day: 7 to 11 in the morning, 12 to 6 in the afternoon.
  function otherDay(c) {
    if (c.kind === 'multi') { (c.parts || []).forEach(otherDay); return c; }
    // (an alarm for tomorrow already takes the first one after midnight, which is the morning one)
    if ((c.kind === 'alarm' ? c.act === 'set' : c.kind === 'remind' && c.act !== 'off') && c.at && !c.at.ampm && c.at.h >= 1 && c.at.h <= 12 && ((c.tomorrow && c.kind === 'remind') || c.on != null || (c.days && c.days.length)))
      c.at.ampm = c.at.h === 12 || (c.kind === 'remind' && c.at.h <= 6) ? 'pm' : 'am';
    return c;
  }
  // The same goes for switching things on: "start the car at 7", "turn the TV on in 5 minutes", "I'm leaving in ten
  // minutes", "I'm going to bed at 11" and "lights on at 6 pm" were all done right away (the lights went to 10%, the
  // 6 read as a brightness). A bare number after "lights at" is still a brightness ("lights at 50"); it is a time when it
  // has am, pm or minutes, or is 1 to 12 in a sentence that says on or off. In "turn off the lights and wake me at 7" each
  // half is looked at by itself, so the alarm's time doesn't stop the lights.
  const CLOCK_AT = /\bat (?:\d{1,2}(?::| )\d{2}(?: ?(?:am|pm|a m|p m))?|\d{1,2} ?(?:am|pm|a m|p m|oclock)|noon|midnight)$/;
  // "start the car tomorrow morning", "turn off the TV later", "lights off tomorrow", "turn on the TV on Friday", "I'm
  // leaving tomorrow": another day, or just "later". ("See you tomorrow" and "see you later" are goodbyes, and goodnight
  // is left out: "going to bed, see you tomorrow" is still Goodnight.)
  const OTHER_DAY = new RegExp('(?<!\\bsee you )(?<!\\btalk to you )(?<!\\buntil )(?<!\\btill )\\b(?:tomorrow|later|next week|(?:on|this|next) (?:' + DAY_NAMES.join('|') + ')s?)\\b');
  // "turn the TV off when this episode ends", "lights off when I leave", "start the car once I'm ready": not now either
  const WHEN_DONE = /\b(?:when|after|once|as soon as) (?:this|the|my|that|it|i|im|we|were|he|she|they)\b.*\b(?:ends?|finish(?:es|ed)?|over|done|stops?|ready|home|leave|leaving|asleep|bed|up|back)$|\bafter this(?: one| episode| show| song| movie| game| video)?$/;
  const SUN_AT = /\b(?:at|after|before|by|until|till) (?:sunset|sunrise|sundown|sunup|dawn|dusk|dark)$/;
  const LATER_END = new RegExp(LATER.source + '$');
  function forLater(c, h) {
    if (c.kind === 'multi') return (c.parts || []).some(p => forLater(p, p.said != null ? p.said : h));
    if (['alloff', 'tv', 'ps5', 'car', 'away', 'lights'].includes(c.kind) && (OTHER_DAY.test(h) || WHEN_DONE.test(h) || SUN_AT.test(h))) return true;   // "lights on at sunset" used to set the Sunset scene
    if (c.kind === 'music' && ['play', 'resume', 'pause'].includes(c.act) && LATER_END.test(h)) return true;   // "play music in 10 minutes"

    if (!LATER.test(h) && !AT_TIME.test(h)) return false;
    if (['alloff', 'tv', 'ps5', 'car', 'away', 'goodnight'].includes(c.kind)) return true;
    if (c.kind !== 'lights') return false;
    if ((c.want && c.want.on === false) || LATER.test(h) || CLOCK_AT.test(h)) return true;
    const m = /\bat (\d{1,2})$/.exec(h);
    return !!m && +m[1] >= 1 && +m[1] <= 12 && /\b(on|off)\b/.test(h);
  }
  // "stop the music in 30 minutes", "pause the music at 10": not understood as a whole, but the same sentence without
  // its time is a thing Home it does. So it is for later, and gets that answer instead of "I didn't get that".
  function laterToo(c, ctx) {
    if (c.kind !== 'unknown' || !c.heard) return c;
    const m = LATER_END.exec(c.heard) || AT_TIME.exec(c.heard);
    if (!m || !m.index) return c;
    const r = parseOne(c.heard.slice(0, m.index).trim(), ctx);
    return ['music', 'sound', 'tv', 'ps5', 'lights', 'alloff'].includes(r.kind) ? { kind: 'later', heard: c.heard } : c;
  }
  // "turn off the lights and lock the car", "lock the car and turn off the TV", "dim the lights and play jazz": two or
  // three things in one breath. The sentence used to go to whichever thing had the strongest word in it: only the car
  // was locked, and "turn off the lights and lock the car and set an alarm for 7" cancelled an alarm. When every part
  // is a thing Home it does by itself, each part is done. A part with no doing word of its own takes the first part's
  // ("turn off the alarm and the lights"). Free text is left whole: "play rock and roll", "remind me to call mom and dad".
  const THINGS = ['lights', 'tv', 'ps5', 'car', 'alarm', 'timer', 'music', 'sound', 'goodnight', 'away', 'alloff', 'scene', 'sleep'];
  const DOING = /^(?:turn|switch|shut|set|start|stop|lock|unlock|play|pause|resume|skip|dim|brighten|wake|open|close|mute|unmute|cancel|good ?night|lights?|tv|im|i am|make|put|snooze|run|preheat|warm|volume|next|previous)\b/;
  // "90 seconds", "1 minute 30 seconds", "30 seconds": a timer keeps its seconds (they used to round to whole minutes)
  function secsToo(c) {
    if (c.kind !== 'timer' || !c.min || c.min >= 60 || minutesIn(c.heard || '') == null) return c;
    const ex = minutesIn.exact;
    if (Math.abs(Math.round(ex) - c.min) < 1.01 && Math.abs(ex * 60 - Math.round(ex) * 60) > 0.5) c.sec = Math.max(5, Math.round(ex * 60));
    return c;
  }
  // Two or three rooms (or lights) named for one thing to do: "kitchen and bedroom lights off", "lights off in the
  // kitchen and bedroom", "dim the kitchen and bedroom to 30". Each gets the same. (Only the last room named was done,
  // and "dim the kitchen and bedroom to 30" dimmed one a step and set the other to 30.)
  function roomsToo(c, ctx) {
    const h = c.heard || '';
    if (c.kind !== 'lights' || !/^(room|mac):/.test(c.target || '')) return c;
    const parts = h.split(/ (?:and then|and also|and|then) /);
    if (parts.slice(1).some(p => DOING.test(p))) return c;   // "kitchen lights off and turn on the bedroom": two things to do, read part by part
    const named = [];
    for (const r of ctx.rooms || []) { const n = find(h, r); if (n) named.push({ t: 'room:' + r, n }); }
    for (const l of ctx.lights || []) { const n = find(h, l.name); if (n) named.push({ t: 'mac:' + l.mac, n }); }
    const ts = named.filter(x => !named.some(y => y !== x && y.n.length > x.n.length && y.n.includes(x.n))).map(x => x.t).filter((t, i, a) => a.indexOf(t) === i);
    if (ts.length < 2 || ts.length > 4 || !ts.includes(c.target)) return c;
    return Object.defineProperty({ kind: 'multi', parts: ts.map(t => ({ kind: 'lights', target: t, want: c.want })), heard: h }, 'score', { value: ts.length + 1 });
  }
  function andToo(c, ctx) {
    const h = c.heard || '';
    if (!THINGS.includes(c.kind) || !/ (?:and|then) /.test(h)) return c;
    const parts = h.split(/ (?:and then|and also|and|then) /).map(x => x.replace(/^(?:also|please) /, '').trim());
    if (parts.length < 2 || parts.length > 4 || parts.some(x => x.split(' ').length < 2)) return c;
    // ("play" is not carried over: "play Florence and the Machine" is one thing to play)
    const verb = (/^(turn on|turn off|switch on|switch off|shut off|turn|switch|start|stop|pause|open|cancel)\b/.exec(parts[0]) || [''])[0];
    const cs = [];
    for (let i = 0; i < parts.length; i++) {
      const said = i && verb && !DOING.test(parts[i]) ? verb + ' ' + parts[i] : parts[i];
      const x = secsToo(nowOnly(askOnly(parseOne(said, ctx))));
      if (!THINGS.includes(x.kind) || x.need) return c;
      const { heard, ...part } = x;
      cs.push(Object.defineProperty(part, 'said', { value: said }));
    }
    return Object.defineProperty({ kind: 'multi', parts: cs, heard: h }, 'score', { value: parts.length + 1 });
  }
  function parse(text, ctx) {
    ctx = ctx || {};
    const mine = MW && ctx.mine && ctx.mine.length ? ctx.mine : null, s = norm(text);
    const one = t => andToo(roomsToo(laterToo(secsToo(nowOnly(askOnly(parseOne(t, ctx)))), ctx), ctx), ctx);
    if (!mine || teachIn(s)) return one(s);   // teaching a word is read as said
    const swapped = MW.apply(s, mine);
    if (swapped === s) return one(s);
    const plain = one(s), own = one(swapped), sc = c => c.score != null ? c.score : 1;
    if (own.kind === 'unknown' || (plain.kind !== 'unknown' && sc(plain) > sc(own))) return plain;
    return own;
  }

  // "lite means lights", "when I say lite I mean lights", "forget the word lite", "learn my voice"
  const TRAIN = /^(?:(?:can you|could you|please) )?(?:learn (?:my (?:voice|accent)|how i (?:talk|speak|say things)|the way i (?:talk|speak))|train (?:my voice|on my voice|jar|yourself)|get used to my (?:voice|accent)|(?:start )?voice training|practi[cs]e my voice)(?: please)?$/;
  function teachIn(s) {
    if (TRAIN.test(s)) return { kind: 'train', act: 'start' };
    if (/^(?:stop|end|cancel|quit|finish) (?:the )?(?:voice )?training$/.test(s)) return { kind: 'train', act: 'stop' };
    let m = /^(?:forget|unlearn|delete|remove) the word (.{1,30})$/.exec(s);
    if (m) return { kind: 'teach', act: 'forget', w: m[1] };
    m = /^(?:when|if) i say (.{1,30}?) (?:i mean|it means|that means|means|i want) (.{1,40})$/.exec(s) || /^(?:the word )?(.{1,30}?) (?:means|is the same as|is short for) (.{1,40})$/.exec(s);
    if (m && m[1].split(' ').length <= 3 && m[2].split(' ').length <= 4 && !/^(what|who|how|does|do|why|which|it|that|this)\b/.test(m[1])) return { kind: 'teach', act: 'add', w: m[1], means: m[2].replace(/^(the word|just) /, '') };
    return null;
  }

  function parseOne(s, ctx) {
    if (!s) return { kind: 'unknown', heard: '' };
    const tw = teachIn(s);
    if (tw) return Object.defineProperty(Object.assign({ heard: s }, tw), 'score', { value: 5 });
    const out = o => Object.defineProperties(Object.assign({ heard: s }, o), { score: { value: o.score }, intent: { value: o.intent } });

    // Things with a name of their own come first: your saved scenes and the sleep sounds
    const mine = savedScene(s, ctx) || soundCmd(s);
    if (mine) return out(Object.assign(mine, { score: 5 }));
    // "every day at 9 pm remind me to take my vitamins", "wake me up at 6 30 every weekday": the same sentence without the
    // "every …" part, set to come back on those days
    const rep = repeatIn(s);
    if (rep && rep.rest) {
      // "at 9 pm remind me to …" (the time said first) reads the same with the time moved to the end
      const moved = rep.rest.replace(/^((?:at )?\d{1,2}(?:(?::| )\d{2})? ?(?:am|pm|a m|p m|oclock)?|at noon|at midnight) ((?:remind|wake|set|get|dont|do not|help) .+)$/, '$2 at $1').replace(/ at at /, ' at ');
      for (const t of moved === rep.rest ? [rep.rest] : [rep.rest, moved]) {
        const c = parse(t, ctx);
        if ((c.kind === 'remind' || c.kind === 'alarm') && !c.need && c.act !== 'off' && c.at) {
          if (rep.hint && !c.at.ampm && c.at.h <= 12) c.at.ampm = rep.hint;
          return out(Object.assign({}, c, { heard: s, tomorrow: false, score: 5 }, rep.once ? { on: rep.days[0] } : { days: rep.days }));
        }
      }
    }
    if (has(s, /^(night check|run (the )?night check|is everything (locked|off|set)( up)?( for (the night|tonight|bed))?|am i (all )?set for (the night|tonight|bed)|did i lock (up|the car))$/)) return out({ kind: 'nightcheck', score: 5 });
    if (has(s, /^(are there |is there |any |do we have |what are the )?(any )?(weather )?(warnings?|alerts?)( today| right now| in effect| out)?$/) && has(s, /\b(warnings?|alerts?)\b/)) return out({ kind: 'ask', what: 'alerts', score: 5 });

    if (has(s, /^(cancel|stop|never ?mind|forget it|nothing|no thanks|shut up|quiet|(cancel|stop|forget|scratch|never ?mind) (that|it|this)|no thank you|not now|maybe later)$/)) return out({ kind: 'cancel' });
    if (has(s, /^((yes|yeah|yep|yup|sure|ok|okay) )?(yes|yeah|yep|yup|sure|ok|okay|do it|do that|go|go ahead|go for it|confirm|start it|please do|yes please)( please)?$/)) return out({ kind: 'yes' });
    if (has(s, /^(no|nope|nah|dont|do not|no dont|no no|wait no|no wait|no stop|no dont do (it|that)|dont do (it|that))$/)) return out({ kind: 'no' });
    if (has(s, /^(help|what can (you|i) (do|say)|commands)$/)) return out({ kind: 'help' });


    // the wake word itself: "change the wake word to jar"
    let wm = /\b(?:wake ?word|wake up word|call you|name you)\b.*\b(jar|jarvis|oye|computer|hey home)$/.exec(s);
    if (wm) return out({ kind: 'wakeword', word: wm[1] });

    // "make call the bank high priority": checked before everything that goes by one word in the sentence
    const ps = prioSet(s);
    if (ps) return out(Object.assign(ps, { score: 5 }));
    // money and chores in the other apps: "split 40 for groceries", "I spent 12 cash on lunch", "I did the dishes",
    // "when do I get paid" (Split it and Budget it do the work; Home it asks first and says what happened)
    const money = moneyCmd(s) || choreCmd(s) || listOff(s, ctx) || listNew(s) || listHas(s, ctx) || shopAdd(s, ctx) || payAsk(s);
    if (money) return out(Object.assign(money, { score: 5 }));
    // "is the TV on?" is a question: it gets an answer (it used to switch the TV on)
    const q = /^(?:is|are|was|did i leave|have i left) (?:the |my )?(tv|television|telly|ps5|playstation)(?: still| turned| switched| left)? (?:on|off|running|playing)(?: right now| now| still)?$/.exec(s);
    if (q) return out({ kind: 'ask', what: /ps5|playstation/.test(q[1]) ? 'ps5' : 'tv', score: 5 });
    // "is Spotify on the TV?", "why is the TV on?", "who turned the TV off?", "did I turn off the TV?": the same
    const q2 = /^(?:is|are|was|were|did (?:i|we|you|someone|anyone)|have i|why|how come|who|when did)\b.*\b(tv|television|telly|ps5|playstation)\b/.exec(s);
    if (q2 && /\b(on|off|running|playing)\b/.test(s) && !/\b(lights?|lamps?|timer|alarm|list)\b/.test(s)) return out({ kind: 'ask', what: /ps5|playstation/.test(q2[1]) ? 'ps5' : 'tv', score: 5 });
    // "volume 20", "set the volume to 50": the music's volume when it is playing; the TV can only go up or down
    // (these used to open the Devices page and say nothing)
    const vol = /^(?:(?:set|turn|put|change|make) )?(?:the )?(tv |television |music |spotify )?volume (?:to |at )?(\d{1,3})(?: percent)?$/.exec(s);
    if (vol && !/^(music|spotify)/.test(vol[1] || '')) return out({ kind: 'tv', act: 'volset', arg: Math.max(0, Math.min(100, +vol[2])), score: 5 });
    // Shifts can't be added, moved or cancelled by voice yet. Saying so beats what these used to do: "add a shift
    // tomorrow 9 to 5" became a to-do, and "I work Friday from 2 to 10" and "cancel my shift tomorrow" read the day out.
    // money between people is recorded in Split it, not by voice ("Alex paid me 50" was not understood)
    if (/^(?:\w+ (?:paid|sent|gave|e ?transferred) me(?: back)?\b|i (?:paid|sent|gave|e ?transferred) \w+(?: back)? \d|i paid \w+ back$|(?:record|add|log) a payment\b|settle up\b)/.test(s) && !/^i (?:paid|sent|gave) (?:(?:the|a|an|my)\b|\d)/.test(s)) return out({ kind: 'cant', what: 'payment', score: 5 });
    if (/^did \w+ (?:pay|send|e ?transfer|give) me\b|^(?:has|have) \w+ paid me\b/.test(s)) return out({ kind: 'ask', what: 'money', score: 5 });
    // events are added on the screen: "add a meeting tomorrow at 10" used to become a to-do with that whole name, and
    // "schedule a dentist appointment for Friday at 3" read today out
    if (!/ list$/.test(s) && !/^remind\b/.test(s) && (
      /^(?:add|put|new|create|make|schedule|book|plan|set up|cancel|delete|remove|move|reschedule) (?:a |an |my |the |new )?(?:\w+ ){0,2}?(?:event|appointment|meeting)(?:$| (?:with|for|on|at|to|tomorrow|today|tonight|next|this|called|named)\b)/.test(s) ||
      /^(?:add|put|schedule|book) .+ (?:to|on|in|into) (?:my|the) calendar\b/.test(s) ||
      /^(?:i|we) (?:have|got|ve got) (?:a |an |my )?(?:\w+ ){0,3}?(?:appointment|meeting)\b.*\b(?:tomorrow|today|tonight|at \d|on \w+day|next \w+)/.test(s))) return out({ kind: 'cant', what: 'event', score: 5 });
    // "when is sunset", "what time does the sun rise", "when does it get dark" (the second one used to say the time now)
    const sun = /\b(?:(sunrise|sun ?up|sun (?:rise|rises|come up|comes up)|get(?:s|ting)? light|dawn)|(sunset|sun ?down|sun (?:set|sets|go down|goes down)|get(?:s|ting)? dark|dusk))\b/.exec(s);
    if (sun && /^(?:when|what time|whats|what is|how long|at what time)\b/.test(s)) return out({ kind: 'ask', what: 'sun', which: sun[1] ? 'rise' : 'set', score: 5 });
    if (/\b(?:forecast|the high|the low|high today|low tonight|degrees|freezing|chilly|sunny|cloudy|stormy)\b|\bnice (?:out|outside|today|tomorrow)\b/.test(s) && /^(?:is|will|how|whats|what is|what will|what are|tell me|give me|weekly|todays|tomorrows|the|forecast)\b/.test(s) && !/\b(?:lights?|lamp|tv|volume|music|heat|thermostat)\b/.test(s))
      return out({ kind: 'ask', what: 'weather', when: /\btomorrows?\b/.test(s) ? 'tomorrow' : /\b(?:week|weekly|weekend)\b/.test(s) ? 'week' : '', score: 5 });
    // the calendar: "what's on my calendar", "any events this week", "when is my next appointment", "when is the dentist"
    const cal = /^(?:whats|what is|anything|is there anything|do i have anything|what do i have) on (?:my|the) (?:calendar|schedule|agenda)(?: (?:for )?(today|tomorrow|this week|the week))?$/.exec(s)
      || /^(?:do i have |are there |have i got )?(?:any |my )?(?:events?|appointments?|meetings?)(?: (?:on )?(?:my|the) (?:calendar|schedule))?(?: (?:for )?(today|tomorrow|this week|the week))?$/.exec(s);
    if (cal) return out(/week/.test(cal[1] || '') ? { kind: 'page', page: 'week', score: 5 } : cal[1] === 'tomorrow' ? { kind: 'ask', what: 'tomorrow', score: 5 } : cal[1] ? { kind: 'ask', what: 'today', score: 5 } : { kind: 'ask', what: 'event', score: 5 });
    if (/^(?:when is|whens|what is|whats|what time is) (?:my |the )?next (?:appointment|event|meeting|thing on (?:my|the) calendar)$|^next (?:appointment|event|meeting)$/.test(s)) return out({ kind: 'ask', what: 'event', score: 5 });
    const ev = /^(?:when is|whens|what time is|what day is|when do i have|what time do i have) (?:my |the |our )?(.+?)(?: appointment| meeting| event| booked| again)?$/.exec(s);
    if (ev && !/^(?:it|time|that|this|the time)\b/.test(ev[1]) && !/\b(?:alarms?|timers?|reminders?|pay ?day|pay|paycheque|paycheck|rent|bills?|due|sunset|sunrise|sun|shift|work|next|garbage|trash|recycling|day off|holiday|weekend|bed ?time|wake|christmas|easter|thanksgiving|halloween|new years?|today|tomorrow|date|leave|start|finish|done|over|turn|chores?|tv|lights?|car|music|weather|rain|snow)\b/.test(ev[1]) && ev[1].split(' ').length <= 5)
      return out({ kind: 'ask', what: 'event', q: ev[1], score: 3 });
    if (/^(?:is it|will it be|how|whats|what is) .*\b(?:windy|wind|humid|humidity)\b/.test(s)) return out({ kind: 'ask', what: 'weather', when: has(s, /\btomorrow\b/) ? 'tomorrow' : '', score: 5 });
    if (!/ list$/.test(s) && /^(?:add|put|new|create|schedule|cancel|delete|remove|move|change|swap) (?:in )?(?:a |an |my |the )?(?:\w+ )?shift\b/.test(s) || /^(?:i|im|i am) (?:work|working|have work|have a shift|got a shift)\b.*\b(?:from|at|to) \d/.test(s)) return out({ kind: 'cant', what: 'shift', score: 5 });
    // "how many hours do I work this week": the week's hours (it used to read today out)
    const hw = /^how (?:many|much) hours? (?:do i|am i|have i|did i|will i)?\s*(?:have|work|working|worked|got)?\s*(this|next|last) week$/.exec(s);
    if (hw) return out({ kind: 'ask', what: 'hours', week: hw[1], score: 5 });
    // "what time do I finish", "when do I get off work", "when does my shift end" (the first used to say the time now)
    if (/^(?:what time|when) (?:do|will|does) (?:i|my shift|work) (?:finish|get off|end|get out|get done)(?: work| my shift)?(?: today| tomorrow| tonight)?$|^(?:what time|when) (?:am i|is my shift|is work) (?:done|off|finished|over)(?: work)?(?: today| tomorrow| tonight)?$/.test(s)) return out({ kind: 'ask', what: 'finish', day: has(s, /\btomorrow\b/) ? 'tomorrow' : 'today', score: 5 });
    // "how long is my shift", "how many hours do I work today" (they read the whole day out)
    const hd = /^how (?:long is my shift|long do i work|long am i working|many hours (?:do i|am i) (?:work|working|have))(?: (today|tomorrow))?$/.exec(s);
    if (hd) return out({ kind: 'ask', what: 'hours', day: hd[1] || 'today', score: 5 });
    // "do I work this weekend" (it answered about today), "when is my next day off", "is today a holiday", "when is the next holiday"
    if (/^(?:do i (?:work|have work|have a shift|have to work)|am i (?:working|off|free)|any (?:work|shifts)) (?:on |at |over )?(?:this |the )?weekend$/.test(s)) return out({ kind: 'ask', what: 'weekend', score: 5 });
    if (/^(?:when is|whens|whats|what is) my next day off$|^when am i (?:next off|off next)$|^when do i (?:next )?have (?:a|my next) day off$|^(?:my )?next day off$/.test(s)) return out({ kind: 'ask', what: 'dayoff', score: 5 });
    const hol = /^is (today|tomorrow) a (?:stat |statutory |public )?holiday$/.exec(s);
    if (hol) return out({ kind: 'ask', what: 'holiday', day: hol[1], score: 5 });
    if (/^(?:when is|whens|whats|what is) the next (?:stat |statutory |public )?holiday$/.test(s)) return out({ kind: 'ask', what: 'holiday', score: 5 });
    // "what do I have this week", "what's on this week": the Week page (it read today out)
    if (/^(?:what do i have|whats on|what is on|whats happening|whats my schedule|what is my schedule)(?: for)? this week$/.test(s)) return out({ kind: 'page', page: 'week', score: 5 });
    // Money questions with an answer of their own. They all used to get the same two totals ("Split it: ... owed to
    // you in total. Budget it: ... safe to spend"), whatever was asked.
    const NOBODY = /^(?:anyone|anybody|someone|somebody|people|everyone|everybody|money|anything|you|me|much|total)$/;
    let mq = /^who owes me(?: money| anything)?$|^(?:does|do) (?:anyone|anybody|people) owe me(?: money| anything)?$/.exec(s);
    if (mq) return out({ kind: 'ask', what: 'owes', dir: 'me', score: 5 });
    mq = /^(?:how much|what) (?:does|do) (\w+) owe me$|^(?:does|do) (\w+) owe me(?: (?:any )?money| anything)?$/.exec(s);
    if (mq && !NOBODY.test(mq[1] || mq[2])) return out({ kind: 'ask', what: 'owes', dir: 'me', who: mq[1] || mq[2], score: 5 });
    mq = /^who do i owe(?: money)?(?: to)?$|^(?:how much|what) do i owe(?: in total| people| everyone)?$|^do i owe (?:anyone|anybody|people)(?: (?:any )?money| anything)?$/.exec(s);
    if (mq) return out({ kind: 'ask', what: 'owes', dir: 'i', score: 5 });
    mq = /^(?:how much|what) do i owe (\w+)$|^do i owe (\w+)(?: (?:any )?money| anything)?$/.exec(s);
    if (mq && !NOBODY.test(mq[1] || mq[2])) return out({ kind: 'ask', what: 'owes', dir: 'i', who: mq[1] || mq[2], score: 5 });
    if (/^am i over (?:my |the )?budget$|^how(?:s| is) (?:my|the) budget(?: doing| looking)?$|^how am i doing (?:on|with) (?:my |the )?budgets?$|^am i (?:on|within|under) budget$/.test(s)) return out({ kind: 'ask', what: 'budget', score: 5 });
    mq = /^how much (?:is|do i have) left in (?:my |the )?(.+?) budget$|^how much (?:is|do i have) left for (.+)$|^am i over (?:my |the )?(.+?) budget$|^am i over on (.+)$|^how(?:s| is) my (.+?) budget(?: doing)?$/.exec(s);
    if (mq) return out({ kind: 'ask', what: 'budget', cat: mq[1] || mq[2] || mq[3] || mq[4] || mq[5], score: 5 });
    mq = /^(?:how much|what) (?:did|have) i spen[dt](?: so far)?(?: on (.+?))?(?: this month| so far)?$/.exec(s);
    if (mq) return out({ kind: 'ask', what: 'budget', spent: true, ...(mq[1] ? { cat: mq[1] } : {}), score: 5 });
    // "what are my chores", "whose turn is it to take out the trash", "is it my turn for the dishes": Split it's chores
    if (/^(?:what|which) (?:are my chores|chores (?:do i have|are mine|are due|are left|do i need to do)(?: today| this week)?|chores)$|^(?:do i have|are there|any) (?:any )?chores(?: today| this week| to do| left)*$|^(?:my )?chores$/.test(s)) return out({ kind: 'ask', what: 'chores', score: 5 });
    const turn = /^whose turn (?:is it )?(?:to do |to |for |on )?(?:the |my )?(.+?)(?: chore)?$/.exec(s) || /^is it my turn (?:to do |to |for |on )?(?:the |my )?(.+?)(?: chore)?$/.exec(s) || /^who (?:does|is doing|takes out|is taking out) (?:the |my )?(.+?)(?: chore)?(?: this week| today| next)?$/.exec(s);
    if (turn && /^(is it|it|next)$/.test(turn[1])) return out({ kind: 'ask', what: 'chores', score: 5 });
    if (turn && turn[1].split(' ').length <= 5 && !/\b(lights?|tv|ps5|music|car|alarm|timer)\b/.test(turn[1])) return out({ kind: 'ask', what: 'chores', t: turn[1].replace(/ (this week|today|next)$/, ''), score: 5 });
    // "can I afford 300", "can I afford a 200 dollar jacket": Budget it's answer (the jacket used to get the weather)
    const af = /^can (?:i|we) afford (?:to (?:spend|buy|pay|get) )?(.+)$/.exec(s), an = af && /(\d{1,6})(?: (\d{2})(?= cents?\b|$))?/.exec(af[1]);
    if (af) return out(an && +an[1] > 0 ? { kind: 'ask', what: 'afford', amount: +an[1], score: 5 } : { kind: 'ask', what: 'money', score: 5 });
    const apart = lightsApart(s, ctx);
    if (apart) return out(Object.assign(apart, { score: 5 }));

    // Home it's sentence templates first (intents.js): the most specific sentence wins, and a tie asks which one
    const hit = intentOf(s, ctx);
    if (hit) return out(hit);

    // a ringing alarm or timer: "stop" ends it (handled where it rings), "snooze" gives 9 more minutes
    if (has(s, /^(snooze|snooze (it|that|the alarm|alarm|the reminder|reminder|the timer)( for .+)?|(5|five|9|nine|10|ten) more minutes|remind me again( later| in a bit| in a few minutes| in \d+ minutes?)?)$/)) return out({ kind: 'snooze' });   // "remind me again in 10 minutes" used to make a reminder called "again"

    // "add car wash to the shopping list", "put tv batteries on my list": a to-do, whatever it mentions. Checked before the
    // car, the TV and alarms, which used to take any sentence with their word in it. "Put the lights on later" and the like
    // (only a device, no "list") are left for them.
    const early = listAdd(s, ctx);
    if (early && !(/^put\b/.test(s) && !/ list$/.test(s) && /^(the |my |all the |all )?(\w+ )?(lights?|lamps?|tv|television|telly|car|music|volume|alarm|timer|heat|heating|it|them)$/.test(early.t))) return out(early);

    // "nap for 20 minutes", "power nap, 20 minutes": an alarm that long from now
    if (/^(?:im (?:going to |gonna )?(?:take|taking|have|having) a |i am (?:going to )?(?:take|taking) a |(?:take|taking) a )?(?:power |quick |short )?nap\b/.test(s) && minutesIn(s) != null) return out({ kind: 'alarm', act: 'set', music: false, tomorrow: false, at: null, inMin: minutesIn(s) });
    // alarms: "wake me up at 6 30", "set an alarm for 7 am with music", "cancel my alarm", "when is my alarm"
    if (has(s, /\balarms?\b|\bwake me( up)?\b|\bget me up\b|\b(need|have|want) to (wake|get) up\b|\bwake up (at|by)\b/)) {
      // "skip tomorrow's alarm" (it read the alarms out), "don't wake me tomorrow" (it was taken for a no): tomorrow's alarm, off
      if (/^(?:skip|no) (?:tomorrows?|my|the) (?:morning )?alarm(?: tomorrow)?$|^(?:dont|do not) wake me(?: up)?(?: tomorrow| in the morning| tomorrow morning)?$/.test(s)) return out({ kind: 'alarm', act: 'off', all: false, tomorrow: true });
      // "wake me up an hour before my shift": that long before the next shift starts (it set an alarm for an hour from now)
      if (/\bbefore (?:work|my shift|the shift|my next shift|i start)\b/.test(s) && minutesIn(s) != null && !has(s, /\b(cancel|delete|remove|clear|turn off|stop|off)\b/)) return out({ kind: 'alarm', act: 'set', before: minutesIn(s), music: has(s, /\b(music|spotify|song|songs|playlist)\b/) });
      if (has(s, /\b(cancel|delete|remove|clear|turn off|stop|off|no)\b/)) return out({ kind: 'alarm', act: 'off', all: has(s, /\b(all|alarms)\b/) });
      if (has(s, /^(when|what|whats|is|do i have|did i set|are there|any)\b|\bwhat time is my\b/)) return out({ kind: 'ask', what: 'alarms' });
      const mins = minutesIn(s), c = clockIn(s) || (mins == null ? compactClock(s) : null);
      // "set an alarm for 7 and 7 30": two alarms (only the second used to be set)
      const T1 = '\\d{1,2}(?: \\d{2})? ?(?:am|pm)?', MORE = '(?:another(?: 1| one| alarm)? |(?:1|one) more )?(?:at |for )?';
      const two = mins == null && new RegExp('^.*?(' + T1 + '(?: and ' + MORE + T1 + '){1,3})$').exec(s.replace(/ (tomorrow morning|in the morning|tomorrow|tonight|today)$/, ''));
      if (two) {
        const ats = two[1].split(' and ').map(x => clockIn('at ' + x.replace(new RegExp('^' + MORE), '')));
        if (ats.every(Boolean)) {
          const ap = (ats.find(x => x.ampm) || {}).ampm;
          const uniq = ats.map(x => Object.assign(x, x.ampm ? {} : { ampm: ap || '' })).filter((x, k) => ats.findIndex(y => y.h === x.h && y.m === x.m) === k);
          const one = at => ({ kind: 'alarm', act: 'set', at, inMin: null, music: has(s, /\b(music|spotify|song|songs|playlist)\b/), tomorrow: has(s, /\btomorrow\b/) });
          return out(uniq.length === 1 ? one(uniq[0]) : { kind: 'multi', parts: uniq.map(one), score: 5 });
        }
      }
      // "change my alarm to 8", "move my alarm to 7 30": the alarm you have, at a new time (it used to add a second one)
      const change = has(s, /^(?:can you |could you |please )?(change|move|switch|update|reschedule|push|make) (my|the) (\w+ )?alarm\b/);
      if (c || mins != null) return out(Object.assign({ kind: 'alarm', act: 'set', at: c, inMin: c ? null : mins, music: has(s, /\b(music|spotify|song|songs|playlist)\b/), tomorrow: has(s, /\btomorrow\b/) }, change ? { change: true } : {}));
      if (has(s, /\b(set|turn on|make|put|add|new|create|start|need|want|wake|get me up)\b/) || /^alarms?$/.test(s)) return out({ kind: 'alarm', act: 'set', need: 'time', music: has(s, /\b(music|spotify|song|songs|playlist)\b/), tomorrow: has(s, /\btomorrow\b/) });   // asks "What time?"
      return out({ kind: 'ask', what: 'alarms' });
    }
    // reminders with a time: "remind me in 20 minutes to check the oven", "remind me at 5 to call mom"
    // "what are my reminders", "when is my reminder": the list ("what time is my reminder" used to say the time now)
    if (/^(?:what|whats|when|whens|which|show|list|read|tell me|do i have|have i got|are there)\b.*\breminders?\b/.test(s) && !/\b(set|add|make|create|cancel|delete|remove|stop|clear)\b/.test(s)) return out({ kind: 'ask', what: 'reminders' });
    let rm = /^(?:remind me|(?:set |make |add |create )?(?:a |an )?reminder|dont let me forget|do not let me forget|help me remember)(?: (?:for|to|that|about)\b)?\s*(.*)$/.exec(s);
    if (rm && !rm[1]) return out({ kind: 'remind', need: 'what' });   // "set a reminder": asks what and when
    if (rm) {
      const cm = clockMatch(rm[1]), c = cm ? cm.c : null, mins = minutesIn(rm[1]);
      if (c || mins != null) {
        // What to remind about: the sentence without its time. Only the words the time was read from go, so the
        // other numbers stay ("take 2 pills at 8" used to become "take pills", and "check gate 7 at noon" "check gate at").
        let t = rm[1].replace(new RegExp('\\b(in|after) \\d+(?:\\.\\d+)? ?' + UNIT + '(?: (?:and )?\\d+ ?' + UNIT + ')*(?: and a half)?\\b'), '');
        if (cm) t = t.replace(cm.src, ' ');
        t = t.replace(DAY_WORDS, ' ').replace(/\s+/g, ' ').trim().replace(/^(to|that|about)\s+/, '').replace(/\s+(at|for|by|on)$/, '').trim();
        if (t) return out({ kind: 'remind', t, at: c, inMin: c ? null : (minutesIn(rm[1]), minutesIn.exact != null && minutesIn.exact < 5 ? minutesIn.exact : mins), tomorrow: has(rm[1], /\btomorrow\b/) });   // "in 90 seconds" is 90 seconds, not 2 minutes
        return out({ kind: 'remind', need: 'what' });   // "remind me at 3", "remind me in half an hour": a time and nothing to say (it was not understood)
      } else if (!/^remind me to /.test(s) || has(rm[1], LATER_DAY)) {   // asks "When?"
        // "remind me tomorrow morning to take out the trash": the day is kept for the answer and stays out of the words
        // (the reminder used to be called "tomorrow morning to take out the trash"; "remind me to call mom tomorrow"
        // used to be a to-do for today called "call mom tomorrow")
        // a when that can't be kept yet: in 2 days, next week, on the 15th, every hour, before work, when I get home. It
        // used to ask "What time?" and then call the reminder "in 2 days to water the plants".
        if (/\b(?:in (?:\d+|a|a few|a couple of|two|three) (?:days?|weeks?|months?)|next (?:week|month|year)|this weekend|on the \d+(?:st|nd|rd|th)?|every (?:hour|other day|\d+ (?:hours|minutes|days))|(?:before|after) (?:work|my shift|dinner|lunch|breakfast|school)|when (?:i|im|we|the)\b|later|sometime|some time|soon)\b/.test(rm[1])) return out({ kind: 'cant', what: 'remindwhen' });
        const day = (rm[1].match(LATER_DAY) || [])[0];
        const t = (day ? rm[1].replace(LATER_DAY, ' ') : rm[1]).replace(/\s+/g, ' ').trim().replace(/^(to|that|about)\s+/, '').replace(/\s+(at|for|by|on)$/, '').trim();
        if (!t) return out({ kind: 'remind', need: 'what' });
        return out(Object.assign({ kind: 'remind', need: 'time', t }, day ? { day } : {}));
      }
      // "remind me to wash the car", with no time: a to-do, whatever it is about (it used to open the Car page)
      else return out(withPrio({ kind: 'todo', t: rm[1].replace(/\s+(today|to my list|to the list|to my to ?do list)$/, ''), list: 'today', listName: 'Today' }));
    }

    // music
    const mc = musicCmd(s);
    if (mc) return out(mc);

    // Goodnight: the screen goes dark and the lights go off
    // ("not a good night", "I'm not going to bed yet" are not it)
    if (has(s, /\bgood ?night\b|\bgoing to (bed|sleep)\b|\bbed ?time mode\b/) && !has(s, /\b(dont|do not|never|not|isnt|wasnt)\b/) && !has(s, /^(what|whats|how|why|when|who|does|did|is|if|tell me what)\b/)) return out({ kind: 'goodnight' });

    // "honk the horn", "open the trunk", "roll down the windows": the car, though the word isn't said, and not something Home it can do
    if (has(s, /^(?:please )?(?:honk|beep|sound) (?:the |my )?horn\b|^(?:please )?(?:open|close|pop|shut|unlock|lock) (?:the |my )?(?:trunk|sunroof|tailgate)\b|^(?:please )?roll (?:down|up) (?:the |my )?windows?\b/)) return out({ kind: 'cant', what: 'car' });

    // the car
    if (has(s, /\b(car|engine|elantra|hyundai)\b/) && !has(s, /\btimer\b|\bcount ?down\b/)) {
      // "don't start the car", "cancel the car start", "never mind the car": a no, never a start
      // (any "don't" in a sentence about the car, whatever comes after it: "don't unlock the car" used to unlock it.
      // "Don't forget to lock the car" is the one that means do it.)
      if (has(s, /\b(?:dont|do not|never|not|no need to|shouldnt|wont|cant|cannot)\b(?! forget\b)/)) return out({ kind: 'no' });
      if (has(s, /^(cancel|never ?mind|forget)\b/)) return out({ kind: 'cancel' });
      // a question ("is the car on", "is the car locked", "how much gas") shows the Car page; it doesn't ask to start
      if (has(s, /^(is|are|did|does|do|was|whats|what|how|where|wheres|when|why|which)\b/)) return out({ kind: 'page', page: 'car' });
      // the horn, the lights, the trunk and the windows are not something Home it can reach
      // ("flash the lights on the car" used to ask to start it, because of the "on")
      if (has(s, /\b(flash|honk|horn|beep|trunk|windows?|sunroof|hood)\b/)) return out({ kind: 'cant', what: 'car' });
      if (has(s, /\b(unlock)\b/)) return out({ kind: 'car', act: 'unlock' });
      if (has(s, /\block\b/)) return out({ kind: 'car', act: 'lock' });
      if (has(s, /\b(stop|off|turn off|shut)\b/)) return out({ kind: 'car', act: 'stop' });
      if (has(s, /\b(start|warm|heat|pre ?heat|defrost|defog|turn on|on|cool)\b/)) return out({ kind: 'car', act: 'start' });
      return out({ kind: 'page', page: 'car' });
    }

    // the car asked about without the word: "how much gas do I have", "what's my range", "what's the odometer"
    if (has(s, /^(how much (gas|fuel)( do i have| is left| left| have i got)?|(whats|what is) (my|the) (range|odometer|mileage|gas level|fuel level)|how far can i (drive|go))$/)) return out({ kind: 'page', page: 'car' });

    // leaving and coming home
    if (has(s, /\b(im|i am) (leaving|heading out|going out|off to work|out)\b|\baway mode\b|\bleaving (now|home)\b|^bye\b/)) return out({ kind: 'away', on: !has(s, /\baway mode off\b/) });
    if (has(s, /\b(im|i am) (home|back)\b|\bhome mode\b/)) return out({ kind: 'away', on: false });
    if (has(s, /\b(everything|all) off\b|\bturn (off|out) (everything|it all)\b|\bshut (it all|everything) (down|off)\b/)) return out({ kind: 'alloff' });

    // the PS5 (through the TV)
    if (has(s, /\b(ps ?5|ps five|playstation|play station|ps)\b/)) {
      if (has(s, /\b(off|rest|sleep|stop)\b/)) return out({ kind: 'ps5', act: 'off' });
      return out({ kind: 'ps5', act: 'on' });
    }
    // the TV
    const app = Object.keys(TV_APPS).find(k => words(s).includes(' ' + k + ' '));
    if (app && has(s, /\b(open|put on|play|start|launch|watch|go to)\b|^\w+$/)) return out({ kind: 'tv', act: 'app', arg: TV_APPS[app] });
    if (!has(s, /^(tv|movie) (time|mode|scene|lights?)$/) && has(s, /\b(tv|television|telly)\b|\bvolume\b|\b(mute|unmute)\b|\b(louder|quieter|softer)\b|\bhdmi ?\d\b|^(turn|crank) (it|that) (up|down)( a (little )?bit| a little| a touch| a tad| slightly| some| more| a lot)?$/)) {
      if (has(s, /\b(mute|unmute)\b/)) return out({ kind: 'tv', act: 'mute' });
      const n = /\b(\d{1,2})\b/.exec(s.replace(/\bhdmi ?\d\b/, ''));
      if (has(s, /\b(louder|volume up|turn (it )?up|up)\b/)) return out({ kind: 'tv', act: 'volup', arg: n ? +n[1] : 3 });
      if (has(s, /\b(quieter|softer|volume down|turn (it )?down|down)\b/)) return out({ kind: 'tv', act: 'voldown', arg: n ? +n[1] : 3 });
      const h = /\bhdmi ?(\d)\b/.exec(s); if (h && +h[1] >= 1 && +h[1] <= 4) return out({ kind: 'tv', act: 'input', arg: 'KEY_HDMI' + h[1] });
      if (has(s, /\b(off|shut|close)\b/)) return out({ kind: 'tv', act: 'off' });
      if (has(s, /\bon\b|\bturn on\b|\bstart\b/)) return out({ kind: 'tv', act: 'on' });
      return out({ kind: 'page', page: 'devices' });
    }

    // timer
    if (has(s, /^how (much time|long) (is )?(left|remaining)\b/)) return out({ kind: 'ask', what: 'timer' });
    if (has(s, /\btimer\b|\bcount ?down\b/) || has(s, /^(set|start) (a )?\d+ ?(minute|min|hour|second)/)) {
      if (has(s, /\b(cancel|stop|off|clear|delete|remove|end)\b/)) return out({ kind: 'timer', min: 0 });
      if (has(s, /\b(how (long|much)|left|remaining)\b|^(?:show|check)(?: me)? (?:the|my) timer$|^(?:is|are|was|do i have|did i set|have i got) (?:the |my |a |there a |there any )?timers?\b/)) return out({ kind: 'ask', what: 'timer' });   // "show the timer" used to ask "For how long?"
      // Adding time to the one that is running, or pausing it, can't be done yet. Saying so beats what it used to do:
      // "add 5 minutes to the timer" threw the running timer away for a new 5-minute one, and "pause the timer" asked "For how long?"
      if (has(s, /^(add|put) .*\b(to|on) (the|my|that) timer\b|\bextend (the|my) timer\b|\b\d+ (more|extra) (minutes?|mins?|seconds?|hours?)\b|\b(more|extra) time\b/)) return out({ kind: 'timer', cant: 'add' });
      if (has(s, /\b(pause|unpause|resume|hold)\b/)) return out({ kind: 'timer', cant: 'pause' });
      const m = minutesIn(s) ?? (/\b(\d+)\b/.exec(s) ? +/\b(\d+)\b/.exec(s)[1] : null);
      // up to a day ("set a timer for 4 hours" used to become a 3 hour timer without a word); past that it says so
      if (m > 1440) return out({ kind: 'timer', cant: 'long' });
      if (m) return out({ kind: 'timer', min: Math.max(1, Math.round(m)) });
      return out({ kind: 'timer', need: 'time' });   // asks "For how long?"
    }

    // to-dos: "add milk to groceries", "put eggs on the shopping list", "remind me to call mom"
    const la = listAdd(s, ctx);
    if (la) return out(la);
    let m = /^(?:remind me to|i need to|add a to ?do|add|todo|to do)\s+(.+)$/.exec(s);
    if (m && !has(s, /\b(lights?|lamps?)\b/)) return out(withPrio({ kind: 'todo', t: m[1].replace(/\s+(today|to my list|to the list|to my to ?do list)$/, ''), list: 'today', listName: 'Today' }));

    // company mode
    if (has(s, /\bcompany\b|\bguest mode\b|\bhide (my )?money\b/)) return out({ kind: 'company', on: !has(s, /\b(off|stop|end|show)\b/) || has(s, /\bhide\b/) });

    // lights: anything that names lights, a room, a colour or a scene
    const t = target(s, ctx);
    const lightWord = has(s, /\b(lights?|lamps?|bulbs?|lighting|brightness|bright|dim|dimmer|dimming|dimmed|darker|brighter)\b|\btoo dark\b|\bcant see\b/);
    const colourish = COLORS.some(k => words(s).includes(' ' + k + ' ')) && has(s, /\b(make|turn|set|change|go|switch)\b/);
    const sceneish = has(s, /\b(mode|scene|vibe)\b/) || Object.keys(SCENE_WORDS).some(k => s === k || s === k + ' mode' || s === k + ' time');
    const whiteish = has(s, /^(make it |make them |set it to |go )?(warm|warmer|cool|cooler|soft|neutral|daylight|candle|candlelight)( white)?( lights?)?$/);
    if (has(s, /^(show|go to|switch to|take me to) (me )?(the |my )?lights?( page)?$/)) return out({ kind: 'page', page: 'lights' });
    if (lightWord || t || colourish || sceneish || whiteish || has(s, /^(turn|switch) (it |them )?(on|off)$/)) {
      // "is the kitchen light off?", "did I turn off the lights?", "why are the lights on?": questions, answered
      // (they used to switch the lights: asking whether the kitchen light was off turned it off)
      if (has(s, /^(are|is) (the |my )?(\w+ )?lights? on\b|^which lights\b|^what lights\b/)
        || (has(s, /^(is|are|was|were|did (i|we|you|someone|somebody|anyone|anybody)|have i|has (someone|anyone)|why|how come|who|when did)\b/) && !has(s, /^(why dont you|why do not you|why not)\b/) && has(s, /\b(lights?|lamps?|bulbs?)\b/) && has(s, /\b(on|off)\b/)))
        return out({ kind: 'ask', what: 'lights', target: t ? t.t : 'all' });
      const lc = lightCmd(s, ctx, t);
      // "sleep mode", "night mode": a mode that isn't a scene. Say so, instead of turning every light on (it did, even at night).
      if (!(sceneish && !lightWord && !t && !colourish && !whiteish && lc.kind === 'lights' && lc.want.on === true && Object.keys(lc.want).length === 1)) return out(lc);
    }

    // pages: "show the inbox", "open weather"
    // ("show home" asked the screen for a page called home, which it doesn't have, so nothing happened; "go home" and
    // "go to the home screen" weren't understood)
    m = /^(?:show|open|go to|go back to|switch to|take me to)\s+(?:me\s+)?(?:the |my )?(\w+)(?: page| screen)?$/.exec(s);
    if (m && PAGES[m[1]]) return out({ kind: 'page', page: PAGES[m[1]] });
    if (/^(?:go (?:back )?home|(?:the )?(?:home|main) (?:screen|page))$/.test(s)) return out({ kind: 'page', page: 'today' });

    // questions
    if (has(s, /\bwhat (day|date) is it\b|\bwhats the date\b|\bwhat is the date\b|\btodays date\b|\bwhat day is today\b|^(date|the date)$|\bwhat (?:day|date) is tomorrow\b|\btomorrows date\b/)) return out({ kind: 'ask', what: 'date' });   // "what day is tomorrow" got tomorrow's shifts, not the day
    if (has(s, /\bgood ?morning\b|\bmorning (briefing|update|report)\b|\bbrief me\b|\bwhats (new|up) today\b/)) return out({ kind: 'ask', what: 'morning' });
    if (has(s, /\b(bills?|due|payments?)\b/) && has(s, /\b(what|whats|which|any|when|whens|do i|have i|did i|is|are|show|tell)\b|^bills?$/)) return out({ kind: 'ask', what: 'bills' });
    if (has(s, /^(is|was|did|has) (the |my )?(rent|hydro|internet|phone|insurance|car payment|\w+ bill)\b.*\b(paid|pay|due|late|gone out|come out)\b|^(did i pay|have i paid) (the |my )?(rent|hydro|internet|phone|insurance|car payment|\w+ bill)\b/)) return out({ kind: 'ask', what: 'bills' });   // "is rent paid"
    if (has(s, /\b(when should i leave|when do i (have to |need to )?leave|what time (do|should) i (have to |need to )?(leave|go|head out)|time to leave|how long (until|till|before) (my )?(shift|work))\b/)) return out({ kind: 'ask', what: 'leave' });
    if (!has(s, /\btomorrow\b/) && has(s, /\b(next shift|work next|working next|when do i work|when am i working|next day (at|of) work|what time (do i|am i) (work|working|start|starting)|what time is (my )?(next )?(shift|work)|when is my (next )?shift|when do i start)\b/)) return out({ kind: 'ask', what: 'nextshift' });
    if (has(s, /\btomorrow\b/) && !has(s, /\b(weather|rain|snow|cold|hot|warm|temperature|jacket|umbrella|coat)\b/)) return out({ kind: 'ask', what: 'tomorrow' });
    // "do I work on Monday", "am I working Saturday", "what's on this Friday": that day, not today (it used to answer about today)
    m = new RegExp('\\b(?:(next) )?(' + DAY_NAMES.join('|') + ')\\b').exec(s);
    if (m && has(s, /\b(work|working|shift|whats on|what is on|what do i have|what have i got|what am i doing|plans?|schedule|anything on|busy|free|off)\b/) && has(s, /^(do|am|is|are|have|what|whats|when|any|anything|which)\b/)
      && !has(s, /\b(weather|rain|snow|cold|hot|warm|temperature|jacket|umbrella|coat|list)\b/)) return out({ kind: 'ask', what: 'day', on: DAY_NAMES.indexOf(m[2]), next: !!m[1] });
    if (has(s, /\bwhats next\b|\bwhat is next\b|\bwhats coming up\b|\bwhat do i have next\b/)) return out({ kind: 'ask', what: 'next' });
    if (has(s, /^(whats|what is) (on|happening|going on) (today|for today)$/)) return out({ kind: 'ask', what: 'today' });   // the day, not the To-do list read out
    m = /^(?:whats|what is|read|read me|tell me|check|show me)?\s*(?:on )?(?:the |my )?(.+?) list$|^whats on (?:the |my )?(.+?)(?: list)?$/.exec(s);
    if (m && !/^(remove|delete|take|clear|empty|move|add|put|cross|tick|mark|make|create|new|rename|share|send|print|sort|wipe|erase|scratch|strike|start|open|close|buy|get|find|update|change|edit|save|copy)\b/.test((m[1] || m[2] || '').trim())) {
      const ln = (m[1] || m[2] || '').trim(), lists = ctx.lists || [];
      const hit = lists.find(l => norm(l.name) === ln) || lists.find(l => ln && (ln.includes(norm(l.name)) || norm(l.name).includes(ln))) ||
        (/(shop|grocer|store)/.test(ln) && lists.find(l => l.key === 'shop')) || (/^(my|the|to ?do|to ?dos|today)?$/.test(ln) && lists.find(l => l.key === 'today')) || (/(to ?do|today)/.test(ln) && lists.find(l => l.key === 'today'));
      if (hit) return out({ kind: 'ask', what: 'list', list: hit.key, listName: hit.name });
    }
    if (/^what (?:do|did|should) (?:i|we) (?:need|have) (?:to (?:buy|get|pick up)|(?:to (?:buy|get|pick up) )?(?:from|at) (?:the )?(?:store|shop|shops|grocery store|supermarket|market))$|^what (?:do|did) we need$|^what(?:s| is) (?:there )?to (?:buy|get|pick up)$/.test(s)) {
      const shop = (ctx.lists || []).find(l => l.key === 'shop');
      if (shop) return out({ kind: 'ask', what: 'list', list: shop.key, listName: shop.name });
    }
    if (has(s, /^(whats|what is|hows|how is|what does) (my|this|the) week( like| look like| looking)?$/)) return out({ kind: 'page', page: 'week' });
    if (has(s, /\b(weather|temperature|cold|hot|warm|rain|raining|snow|snowing|umbrella|jacket|coat)\b|^what (should|do) i wear\b/)) { const wd = new RegExp('\\b(' + DAY_NAMES.join('|') + ')\\b').exec(s);   // "what's the weather on Friday": that day, not right now
      return out(Object.assign({ kind: 'ask', what: 'weather', when: has(s, /\btomorrow\b/) ? 'tomorrow' : has(s, /\b(this week|week|weekend)\b/) ? 'week' : wd ? 'day' : '' }, wd && !has(s, /\btomorrow\b|\b(this week|week|weekend)\b/) ? { on: DAY_NAMES.indexOf(wd[1]) } : {})); }
    if (has(s, /\bwhat time\b|^time$|\bthe time\b/)) return out({ kind: 'ask', what: 'time' });
    if (has(s, /\b(owe|owed|balance|money|spend|budget|safe to spend)\b/)) return out({ kind: 'ask', what: 'money' });
    if (has(s, /\b(shift|work|working|today|my day|plans?|schedule|agenda|to ?dos?)\b/)) return out({ kind: 'ask', what: 'today' });

    if (has(s, /^(what needs me|what needs my attention|anything urgent|is there anything urgent|anything i need to (do|know|deal with)|what do i need to deal with|anything need(s|ing)? me)$/)) return out({ kind: 'ask', what: 'inbox' });
    // small talk, kept short
    if (has(s, /\b(tell me a joke|a joke|make me laugh|something funny)\b|^(jokes?|another joke|one more joke)$/)) return out({ kind: 'fun', what: 'joke' });
    if (has(s, /\bflip a coin\b|\bheads or tails\b|\bcoin (flip|toss)\b/)) return out({ kind: 'fun', what: 'coin' });
    if (has(s, /\broll (a |the )?(die|dice)\b/)) return out({ kind: 'fun', what: 'dice' });
    if (has(s, /^(thank you|thanks|thanks a lot|thank you so much|cheers)$/)) return out({ kind: 'fun', what: 'thanks' });
    if (has(s, /^(hi|hello|hey|hey there|how are you|how are you doing|whats up|you there|are you there)$/)) return out({ kind: 'fun', what: 'hello' });
    if (has(s, /^(i love you|love you)$/)) return out({ kind: 'fun', what: 'love' });

    // "don't forget to call mom", "note to self call the vet": a to-do, once nothing above took the sentence
    // ("don't forget to lock the car" locks the car)
    m = /^(?:dont|do not) forget (?:to |that |about )?(.+)$/.exec(s) || /^(?:note to self|make a note|take a note)(?: to| that| about)? (.+)$/.exec(s) || /^(?:please )?(?:i (?:have|need) to )?remember to (.+)$/.exec(s);
    if (m && m[1].split(' ').length <= 12) return out(withPrio({ kind: 'todo', t: m[1], list: 'today', listName: 'Today' }));

    return out({ kind: 'unknown' });
  }

  function intentOf(s, ctx) {
    if (!INTENTS) return null;
    const m = INTENTS.match(s, ctx, K);
    if (m.length) {
      const top = m[0], other = m.find(x => x.score === top.score && topic(x.cmd) !== topic(top.cmd));
      if (other) return Object.defineProperty({ kind: 'clarify', options: [top.cmd, other.cmd] }, 'score', { value: top.score });
      return Object.defineProperties(Object.assign({}, top.cmd), { score: { value: top.score }, intent: { value: top.id } });   // hidden: only for choosing between hearings
    }
    // "turn off the lights and the tv": each part on its own, the first verb carried over
    if (/ (and|then|and then|and also) /.test(s)) {
      const parts = s.split(/ (?:and then|and also|and|then) /), verb = (/^(turn on|turn off|switch on|switch off|shut off|turn|switch|start|stop|pause|open|cancel|play)\b/.exec(parts[0]) || [''])[0];
      const cmds = [];
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i].replace(/^also /, '');
        if (i && /^\d+(?: \d+)?(?: ?(?:am|pm))?$/.test(p)) return null;   // "set an alarm for 7 and 8": a bare number is not a new command (it became "set 8", the lights at 10 percent)
        const c = INTENTS.match(p, ctx, K)[0] || (i && verb ? INTENTS.match(verb + ' ' + p, ctx, K)[0] : null);
        if (!c || c.cmd.kind === 'clarify' || c.cmd.kind === 'vague') return null;
        cmds.push(Object.defineProperty(Object.assign({}, c.cmd), 'said', { value: p }));   // hidden: what this half said, for nowOnly
      }
      if (cmds.length > 1) return Object.defineProperty({ kind: 'multi', parts: cmds }, 'score', { value: parts.length + 1 });
    }
    return null;
  }
  // What a command is about, for "did you mean the alarms or the lights?"
  const TOPICS = { alarm: 'the alarms', lights: 'the lights', sleep: 'the lights', tv: 'the TV', ps5: 'the PS5', music: 'the music', timer: 'the timer', remind: 'the reminders', alloff: 'everything',
    car: 'the car', todo: 'your list', prio: 'your list', spend: 'money', chore: 'a chore', snooze: 'the alarm', goodnight: 'goodnight', away: 'away mode', sound: 'the sleep sound', scene: 'your scene', nightcheck: 'the night check' };
  function topic(c) { return c.kind === 'ask' ? 'ask:' + c.what : TOPICS[c.kind] || c.kind; }
  function topicName(c) { return c.kind === 'ask' ? ({ alarms: 'your alarms', weather: 'the weather', bills: 'your bills', reminders: 'your reminders', inbox: 'your inbox', time: 'the time' }[c.what] || 'that') : TOPICS[c.kind] || c.kind; }

  // What "help" says, and what the voice settings show as examples.
  const EXAMPLES = ['Lights off', 'Play some music', 'Wake me up at 6 30', 'What’s the weather tomorrow', 'Remind me in 20 minutes to check the oven', 'What bills are due',
    'Bedroom lights 30 percent', 'Make the lights blue', 'Movie mode', 'Lights off in 20 minutes', 'Play my chill playlist on the TV', 'Next song', 'Turn the music up', 'What’s playing',
    'Add milk to shopping', 'Add call the bank, high priority', 'Make laundry low priority', 'What’s on my shopping list', 'Remind me to call mom', 'Timer 10 minutes', 'When do I work next', 'What’s my day', 'Good morning',
    'Start the car', 'TV off', 'Open Netflix', 'PS5 on', 'I’m leaving', 'Everything off', 'Goodnight', 'Tell me a joke',
    'Play rain for 30 minutes', 'Every day at 9 pm remind me to take my vitamins', 'Wake me up at 6 30 every weekday', 'Any weather warnings', 'Night check',
    'Split 40 dollars for groceries', 'I spent 12 dollars cash on lunch', 'I did the dishes', 'When do I get paid'];

  // When nothing matches: the example that shares the most words with what was heard ("turn alarm" -> "Wake me up at 6 30")
  const STOP = new Set('the a an my me to of on in at for it is please can you could would i im and this that be with jar jarvis oye hey turn set make what whats do get go up down off'.split(' '));
  const KEYS = { alarm: 'Set an alarm', wake: 'Set an alarm', timer: 'Set a timer', remind: 'Set a reminder', reminder: 'Set a reminder', light: 'Lights on', lights: 'Lights on', lamp: 'Lights on',
    music: 'Play some music', song: 'Next song', play: 'Play some music', tv: 'TV on', netflix: 'Open Netflix', youtube: 'Open YouTube', weather: 'What’s the weather', rain: 'What’s the weather',
    time: 'What time is it', bills: 'What bills are due', bill: 'What bills are due', work: 'When do I work next', shift: 'When do I work next', list: 'What’s on my shopping list',
    shopping: 'What’s on my shopping list', joke: 'Tell me a joke', playstation: 'PS5 on', ps5: 'PS5 on', car: 'Start the car', goodnight: 'Goodnight', morning: 'Good morning', volume: 'Turn the music up' };
  function closest(text) {
    const w = norm(text).split(' ').filter(x => x && !STOP.has(x));
    for (const x of w) if (KEYS[x]) return KEYS[x];
    let best = null, score = 0;
    for (const e of EXAMPLES) { const ew = new Set(norm(e).split(' ').filter(x => !STOP.has(x))); const n = w.filter(x => ew.has(x)).length; if (n > score) { score = n; best = e; } }
    return best;
  }

  // The words the offline recogniser should expect (it hears these much better than random words).
  function vocab(ctx) {
    const base = ('turn switch on off lights light lamp bulbs the my all set make to percent brighter dimmer dim bright brightness up down full warm cool white daylight candle soft neutral ' +
      'red orange yellow green teal cyan blue purple violet pink magenta mode scene movie tv time relax focus party cozy sunset ocean forest fireplace night bedtime romance reading ' +
      'add put remind me shopping list today later priority high medium low urgent important mark on in for minutes minute hours hour seconds timer cancel stop start car lock unlock goodnight good company ' +
      'what whats is it how weather temperature cold outside time day shift work owe money balance show open news inbox updates bills week lists home yes no okay please never mind help ' +
      'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred half an a ' +
      'oye oy oi hoy hey computer tv television volume mute louder quieter netflix youtube prime video disney spotify playstation leaving im back everything hdmi ' +
      'play pause resume continue skip next previous song songs track music playlist album artist by shuffle repeat queue playing who sings like love liked favorite volume up down ' +
      'alarm alarms wake snooze am pm oclock morning afternoon evening tonight tomorrow noon midnight past quarter at when date bills bill due pay leave next ' +
      'joke coin dice flip roll thanks thank hello word called jar jarvis laptop phone speaker ' +
      'split spent paid cash dollars dollar bucks cents expense purchase chore chores did done finished paycheque paycheck payday paid get much ' +
      'rain fan noise sound sounds sleep every daily each weekday weekdays weekend weekends sunday monday tuesday wednesday thursday friday saturday warnings warning alerts alert check locked run').split(' ');
    const extra = [];
    for (const list of Object.values(WAKES)) for (const w of list) extra.push(...w.split(' '));
    for (const l of (ctx && ctx.lights) || []) extra.push(...norm(l.name).split(' '));
    for (const r of (ctx && ctx.rooms) || []) extra.push(...norm(r).split(' '));
    for (const l of (ctx && ctx.lists) || []) extra.push(...norm(l.name).split(' '));
    for (const n of (ctx && ctx.music) || []) extra.push(...norm(n).split(' '));   // playlist and artist names from Spotify
    for (const sc of (ctx && ctx.saved) || []) extra.push(...norm(sc.name).split(' '));   // your own scenes
    for (const w of (ctx && ctx.mine) || []) extra.push(...norm(w.heard).split(' '), ...norm(w.means || '').split(' '));   // your own words
    const NOT_IN_VOSK = new Set(['jaar', 'jarr', 'jarvas', 'oclock', 'oyea', 'oyeh', 'paycheque', 'javis', 'jarvus', 'jarves', 'jarvi', 'jervis']);   // the speech model doesn't know these, and says so every time
    return [...new Set(base.concat(extra).filter(w => w && !/^\d+$/.test(w) && !NOT_IN_VOSK.has(w)))];
  }

  // Every word Home it understands for this home, for "which words didn't it know?"
  function known(ctx) {
    const k = new Set(vocab(ctx));
    if (INTENTS && INTENTS.words) for (const w of INTENTS.words()) k.add(w);
    for (const w of Object.keys(SCENE_WORDS).concat(Object.keys(TV_APPS), Object.keys(PAGES), Object.keys(SOUNDS))) for (const x of w.split(' ')) k.add(x);
    for (const w of (ctx && ctx.skip) || []) k.add(w);
    return k;
  }
  // The words a word it didn't know might have been: the ones that name things and actions
  function candidates(ctx) {
    const wakes = new Set([].concat(...Object.values(WAKES)).join(' ').split(' '));
    return vocab(Object.assign({}, ctx, { mine: [] })).filter(w => w.length > 1 && !wakes.has(w) && ONES[w] == null && TENS[w] == null);
  }

  const K = { norm, clockIn, SCENE_WORDS, WHITES, COLORS, TV_APPS };
  return { norm, wake, parse, known, candidates, teachIn, vocab, closest, topicName, clockIn, repeatIn, WAKES, WAKE_NAMES, EXAMPLES, COLORS, PAGES };
});
