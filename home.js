// Home it's rules: shifts, to-dos, events, what the screen should show right now, and every change
// a person can make. The server and the page both load this one file, so they can't disagree.
// No dependencies. Dates are 'YYYY-MM-DD', times are 'HH:MM' (24 hour), minutes count from midnight.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.H = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // One to-do list (its key stays 'today' so older data, links and connectors keep working) and Shopping.
  // 'later' was a second to-do list until v2.7.0: its items moved into the to-do list, and 'later' still means it.
  const LISTS = ['today', 'shop'];
  const LIST_NAMES = { today: 'To-do', shop: 'Shopping' };
  // every list this person has: the three built-in ones, then their own
  // ---------- priorities: low, medium (nothing saved), high; on to-dos and on inbox items ----------
  const PRIOS = ['high', 'med', 'low'], PRIO_NAMES = { high: 'High', med: 'Medium', low: 'Low' };
  const prio = x => x && x.p === 'high' ? 'high' : x && x.p === 'low' ? 'low' : 'med';
  const prioRank = x => PRIOS.indexOf(prio(x));
  // "high", "Medium", "low", and the words people use for them; null when it is none of those
  const prioOf = v => { const t = String(v == null ? '' : v).toLowerCase().trim();
    return /^(high|urgent|important|top|highest|3)$/.test(t) ? 'high' : /^(med|medium|normal|middle|regular|none|2)$/.test(t) ? 'med' : /^(low|lowest|minor|1)$/.test(t) ? 'low' : null; };
  // High first, then medium, then low; inside each the order they were added in stays
  const byPrio = l => (l || []).map((x, i) => [x, i]).sort((a, b) => prioRank(a[0]) - prioRank(b[0]) || a[1] - b[1]).map(a => a[0]);
  const listKeys = s => LISTS.concat((s.myLists || []).map(l => l.id));
  const listName = (s, k) => LIST_NAMES[k] || ((s.myLists || []).find(l => l.id === k) || {}).name || '';
  const KEEP_DAYS = 730;   // how long past shifts and plans stay
  const CARDS = ['today', 'todo', 'week', 'coming', 'forecast', 'split', 'budget', 'room', 'points', 'weekahead'];
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const blank = () => ({
    lists: { today: [], shop: [] },
    myLists: [],    // lists the person made themselves: { id, name }; their items live in lists[id]
    inbox: [],      // things that need the person, mostly sent by their assistant: see the inbox section below
    shifts: [],     // one-off: { id, date, start, end, place }
    rules: [],      // weekly: { id, dow, start, end, place, from, until?, skip: [dates] }
    events: [],     // { id, date, time?, t, d?, rep?: 'weekly'|'monthly'|'yearly', done?: the day a repeating one was last ticked }
    settings: { travel: 25, rate: 0, nightFrom: '23:30', nightTo: '07:00', idle: 10, look: 'auto',
      city: 'Belleville, Ontario', lat: 44.1628, lon: -77.3832, splitUrl: '', budgetUrl: '', calUrl: '', company: '', hide: [], voice: 'on', wake: 'jarvis', talk: 'on', tvDuck: 'on', onlyMe: 'off', dimScreen: 'on',
      // v2.8: wake for work (off until you turn it on), the minutes you need to get ready, a wake-up light with it, extra travel
      // minutes on snowy or icy mornings, the two spoken heads-ups, weather warnings and Ontario's public holidays
      wakeWork: 'off', ready: 45, wakeLight: 'on', snowExtra: 10, sayLeave: 'off', sayMorning: 'off', alerts: 'on', holidays: 'on',
      // v2.20: pay that matches the pay stub (unpaid break, overtime, public holidays, a payday to count from), bedtime,
      // a calmer Today, Away for days, photos on the idle clock, points
      brk: 0, brkAfter: 5, otAfter: 44, holPay: 'on', payDay: '', payEvery: '2weeks', sleepGoal: 450, bedNudge: 'on', calm: 'on',
      awayLights: 'off', awayNote: 'on', awayQuiet: 'on', photos: 'on', photoMins: 5, points: 'on' },
    cals: [],       // more calendar links: { id, name, url, color }
    // Jar learning how you talk (mywords.js): words: [{ id, heard, means, role, from: 'you' | 'jar' | 'training', at }],
    // unknown: words it heard and didn't know [{ w, said, n, at }], skip: words you said to ignore, trained: the last voice training
    voice: { words: [], unknown: [], skip: [], trained: null },
    pts: {},        // points: { 'YYYY-MM-DD': { t: [to-do ids ticked], i: [Inbox ids finished], a: alarms stopped without snooze, c: to-do list cleared (true/false), b: in bed on time (true/false) } }
    sleep: [],      // nights: { d: the evening's day, bed: ms, up?: ms, goal?: lights-out 'HH:MM' that night }
    plan: {},       // the work alarm's one-morning answers: { skip: the shift day you cancelled its alarm for, earlier: { date, min, yes } }
    day: ''         // the last day the lists were tidied for
  });

  // ---------- dates and times ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // A real day on the calendar: February 30 is not one (Date.parse quietly rolls it into March).
  const okDate = v => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false; const t = Date.parse(v + 'T12:00:00Z'); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; };
  const okTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const utc = date => new Date(date + 'T12:00:00Z');
  const addDays = (date, n) => new Date(utc(date).getTime() + n * 864e5).toISOString().slice(0, 10);
  const dow = date => (utc(date).getUTCDay() + 6) % 7;            // 0 = Monday
  const weekStart = date => addDays(date, -dow(date));
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const hhmm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  // '14:00' -> '2:00 PM'; short drops ':00' -> '2 PM'
  const fmtTime = (t, short) => { const m = mins(t), h = Math.floor(m / 60), mm = m % 60;
    return ((h % 12) || 12) + (short && !mm ? '' : ':' + pad(mm)) + ' ' + (h >= 12 ? 'PM' : 'AM'); };
  const fmtDur = m => { m = Math.max(0, Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? h + ' h ' + r + ' min' : h + ' h') : r + ' min'; };
  const fmtHours = m => { const h = Math.round(m / 6) / 10; return (h % 1 ? h.toFixed(1) : String(h)) + ' h'; };
  // A year that can be meant: 2062 or 0206 for 2026 is a slip (or an assistant's), and the event was saved where nobody
  // would ever see it while the answer said only "Wednesday, Dec 6".
  const oddYear = (date, today) => +date.slice(0, 4) < 2000 || +date.slice(0, 4) > (+String(today || '').slice(0, 4) || new Date().getFullYear()) + 5 ? 'The year ' + date.slice(0, 4) + ' doesn’t look right. Check the day.' : '';
  const fmtDate = (date, long) => (long ? DAYS_LONG : DAYS)[dow(date)] + (long ? ', ' : ' ') + MONTHS[+date.slice(5, 7) - 1] + ' ' + +date.slice(8);
  const money = n => '$' + Math.round(n).toLocaleString('en-CA');
  // $16.49, or $1,200 when there are no cents
  const cents = n => '$' + (+n).toLocaleString('en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const shiftMins = x => { const d = mins(x.end) - mins(x.start); return d > 0 ? d : d + 1440; };   // an end at or before the start is the next day
  // The time really worked, on the clock on the wall: the night the clocks go back (first Sunday of November) a 10 PM to
  // 6 AM shift is 9 hours, and the night they go forward (second Sunday of March) it is 7. Hours and pay said 8 both times,
  // an hour off the pay stub. `mins` stays the clock length, for the end time on the screen.
  const workedMins = (date, start, m) => { const [y, mo, d] = date.split('-').map(Number), h = +start.slice(0, 2), mi = +start.slice(3, 5);
    const r = Math.round((new Date(y, mo - 1, d, h, mi + m) - new Date(y, mo - 1, d, h, mi)) / 60e3); return r > 0 ? r : m; };

  // ---------- shifts ----------
  // Every shift on one day: the one-off ones plus what the weekly rules give, earliest first.
  function shiftsOn(s, date) {
    const out = [];
    for (const x of s.shifts) if (x.date === date) out.push({ id: x.id, date, start: x.start, end: x.end, place: x.place || 'Work', mins: shiftMins(x), real: workedMins(date, x.start, shiftMins(x)) });
    const d = dow(date);
    for (const r of s.rules) {
      if (r.dow !== d || date < r.from || (r.until && date > r.until) || (r.skip || []).includes(date)) continue;
      out.push({ id: r.id, rule: true, date, start: r.start, end: r.end, place: r.place || 'Work', mins: shiftMins(r), real: workedMins(date, r.start, shiftMins(r)) });
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
  // The shifts that go toward your next pay: worked since the day after your last payday (or the last two weeks when
  // Budget it doesn't know it), and the ones still on the schedule before payday. Hours times your rate, before tax.
  function payHours(s, pay, today, nowM) {
    // (on payday itself, too: "since your last payday" said 72 hours, the two weeks just paid, the day the pay came in)
    if (!(pay && okDate(pay.next))) pay = payDates(s, today) || pay;   // Budget it's payday wins; else the one typed in Settings, Pay
    const from = pay && okDate(pay.last) && pay.last <= today ? addDays(pay.last, 1) : addDays(today, -13);
    const until = pay && okDate(pay.next) && pay.next > today ? pay.next : addDays(today, 1);
    let worked = 0, planned = 0;
    for (let d = from, i = 0; d < until && i < 62; d = addDays(d, 1), i++) for (const x of shiftsOn(s, d)) {
      if (d < today || (d === today && mins(x.end) <= nowM && mins(x.end) > mins(x.start))) worked += x.real; else planned += x.real;
    }
    const rate = +s.settings.rate || 0, p = payOf(s, from, until);
    return { from, until, worked, planned, rate, paid: p.mins, ot: p.ot, hol: p.hol, holPay: p.holPay, breaks: p.breaks, gross: rate ? Math.round(p.gross * 100) / 100 : null };
  }
  // The seven days of the week that holds `date`, with hours and pay added up.
  function week(s, date) {
    const from = weekStart(date), days = []; let total = 0;
    for (let i = 0; i < 7; i++) { const d = addDays(from, i), sh = shiftsOn(s, d); for (const x of sh) total += x.real; days.push({ date: d, shifts: sh }); }
    const p = payOf(s, from, addDays(from, 7));
    return { from, days, mins: total, paid: p.mins, ot: p.ot, hol: p.hol, holPay: p.holPay, pay: s.settings.rate ? p.gross : null };
  }
  // Hours and pay for each month that has a shift, newest first, up to `n` months back from `date`.
  // The month that holds `date` also says how much of it is already worked (`doneMins`): with `nowM`, a shift that ended
  // earlier today counts, as in payHours (at 8 PM the 7 to 3 shift was left out of "worked so far").
  function months(s, date, n = 12, nowM) {
    const out = [];
    let y = +date.slice(0, 4), m = +date.slice(5, 7);
    for (let i = 0; i < n; i++) {
      const ym = y + '-' + String(m).padStart(2, '0'), last = new Date(y, m, 0).getDate();
      let total = 0, done = 0, count = 0;
      for (let d = 1; d <= last; d++) {
        const day = ym + '-' + String(d).padStart(2, '0');
        for (const x of shiftsOn(s, day)) { total += x.real; count++; if (day < date || (day === date && nowM != null && mins(x.end) <= nowM && mins(x.end) > mins(x.start))) done += x.real; }
      }
      if (count) out.push({ ym, mins: total, shifts: count, pay: s.settings.rate ? payOf(s, ym + '-01', addDays(ym + '-' + String(last).padStart(2, '0'), 1)).gross : null, ...(i === 0 ? { doneMins: done } : {}) });
      if (--m === 0) { m = 12; y--; }
    }
    return out;
  }
  // The next shift that starts after `date` + `nowM`, looking up to five weeks ahead.
  function nextShift(s, date, nowM) {
    for (let i = 0; i < 35; i++) {
      const d = addDays(date, i);
      for (const x of shiftsOn(s, d)) if (i > 0 || mins(x.start) > nowM) return x;
    }
    return null;
  }

  // ---------- pay that matches the pay stub (Ontario rules, v2.20.0) ----------
  // A shift's paid minutes: the clock time worked, less the unpaid break on a shift longer than brkAfter hours.
  const paidMins = (s, x) => { const b = +s.settings.brk || 0, after = (s.settings.brkAfter == null ? 5 : +s.settings.brkAfter) * 60; return Math.max(0, x.real - (b && x.real > after ? b : 0)); };
  // Each day's paid minutes and pay from `from` up to (not including) `until`. Overtime is counted week by week (Monday to
  // Sunday): the paid minutes past otAfter hours in a week are paid at time and a half. With holPay on, hours worked on one of
  // Ontario's public holidays are paid at time and a half and don't count toward overtime, and each public holiday also brings
  // public holiday pay: the regular wages of the four weeks before it, divided by 20. Without a rate the minutes still count.
  function payDays(s, from, until, noHol) {
    const rate = +s.settings.rate || 0, ot = (+s.settings.otAfter || 0) * 60, hol = s.settings.holPay !== 'off', out = {};
    for (let wk = weekStart(from); wk < until; wk = addDays(wk, 7)) {
      let sum = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(wk, i), day = { mins: 0, ot: 0, hol: 0, holPay: 0, breaks: 0, pay: 0 }, isHol = hol && !!holiday(d);
        for (const x of shiftsOn(s, d)) {
          const m = paidMins(s, x); day.mins += m; day.breaks += x.real - m;
          if (isHol) { day.hol += m; continue; }
          const over = ot ? Math.max(0, sum + m - ot) - Math.max(0, sum - ot) : 0;
          day.ot += over; sum += m;
        }
        if (isHol && !noHol && rate) {
          // the four work weeks before the week of the holiday, their regular wages (no overtime or premium) / 20
          const back = payDays(s, addDays(weekStart(d), -28), weekStart(d), true);
          let reg = 0; for (const k in back) reg += back[k].mins - back[k].ot - back[k].hol;
          day.holPay = Math.round(reg / 60 * rate / 20 * 100) / 100;
        }
        day.pay = rate ? (day.mins - day.ot - day.hol) / 60 * rate + (day.ot + day.hol) / 60 * rate * 1.5 + day.holPay : 0;
        if (d >= from && d < until) out[d] = day;
      }
    }
    return out;
  }
  // The days from `from` up to (not including) `until`, added up -> { mins (paid), ot, hol, holPay, breaks, gross }
  function payOf(s, from, until) {
    const days = payDays(s, from, until), t = { mins: 0, ot: 0, hol: 0, holPay: 0, breaks: 0, gross: 0 };
    for (const k in days) for (const f in t) t[f] += days[k][f === 'gross' ? 'pay' : f];
    t.gross = Math.round(t.gross * 100) / 100; return t;
  }
  // The pay period around `today` from a payday you typed (Settings, Pay) and how often pay comes: { last, next } or null.
  // Budget it's payday, when it knows one, wins (the server passes it to payHours).
  function payDates(s, today) {
    const a = s.settings.payDay, every = s.settings.payEvery || '2weeks';
    if (!okDate(a)) return null;
    if (every === 'week' || every === '2weeks') {
      const n = every === 'week' ? 7 : 14, gap = Math.round((utc(today) - utc(a)) / 864e5), k = Math.floor(gap / n);
      let last = addDays(a, k * n); if (last > today) last = addDays(last, -n);
      return { last, next: addDays(last, n) };
    }
    // twice a month (the 15th and the last day) or monthly (the day of the month you typed, or the month's last day)
    const y = +today.slice(0, 4), m = +today.slice(5, 7), dayOf = (yy, mm, dd) => { const L = monthLen(yy, mm); return yy + '-' + pad(mm) + '-' + pad(Math.min(dd, L)); };
    const cands = [];
    for (let i = -2; i <= 2; i++) { let yy = y, mm = m + i; while (mm < 1) { mm += 12; yy--; } while (mm > 12) { mm -= 12; yy++; }
      if (every === 'semi') cands.push(dayOf(yy, mm, 15), dayOf(yy, mm, 31)); else cands.push(dayOf(yy, mm, +a.slice(8))); }
    cands.sort();
    const last = cands.filter(d => d <= today).pop(), next = cands.find(d => d > today);
    return last && next ? { last, next } : null;
  }
  // Paid hours by day for Budget it (X3: "your shifts predict your next pay"): every day with a shift from 70 days back up to
  // the last one on the schedule ahead. -> [{ date, hours }]
  function hoursByDay(s, today) {
    const out = [], from = addDays(today, -70);
    let last = today; for (let i = 0; i < 42; i++) { const d = addDays(today, i); if (shiftsOn(s, d).length) last = d; }
    const days = payDays(s, from, addDays(last, 1), true);
    for (const d of Object.keys(days).sort()) if (days[d].mins > 0) out.push({ date: d, hours: Math.round(days[d].mins / 60 * 100) / 100 });
    return out;
  }

  // ---------- your week on Sunday evening (v2.20.0) ----------
  // The week ahead (Monday to Sunday after `date`, or this week when `date` is a Monday to Saturday morning):
  // shifts and hours, the pay they should bring, bills due (Budget it's list) and the weather on the days you work.
  // wxDays: [{ date, code, hi, lo }]. -> { from, to, shifts: [...], mins, paid, pay, bills: [...], work: [...], lines: [] }
  function weekAhead(s, date, bills, wxDays) {
    const from = dow(date) === 6 ? addDays(date, 1) : weekStart(date), to = addDays(from, 6), shifts = [], work = [];
    for (let d = from; d <= to; d = addDays(d, 1)) for (const x of shiftsOn(s, d)) shifts.push(x);
    const p = payOf(s, from, addDays(to, 1)), mins = shifts.reduce((a, x) => a + x.real, 0);
    const due = billList(s, bills, from, 7).filter(b => !b.paid && b.due >= from && b.due <= to);
    for (const d of [...new Set(shifts.map(x => x.date))]) { const w = (wxDays || []).find(x => x && x.date === d); work.push({ date: d, wx: w ? { code: w.code, hi: w.hi, lo: w.lo } : null, snow: !!(w && (SNOWY(w.code) || ICY(w.code))) }); }
    const lines = [];
    lines.push(shifts.length ? `${shifts.length} shift${shifts.length === 1 ? '' : 's'}, ${fmtHours(mins)}` + (s.settings.rate ? `, about ${money(p.gross)} before tax` : '') + '.' : 'No shifts booked.');
    if (shifts.length) lines.push('Work: ' + shifts.map(x => DAYS[dow(x.date)] + ' ' + fmtTime(x.start, true) + '–' + fmtTime(hhmm(mins_(x.start) + x.mins), true)).join(', ') + '.');
    if (due.length) lines.push('Bills: ' + due.map(b => b.n + (b.a != null ? ' ' + cents(b.a) : '') + ' ' + DAYS[dow(b.due)]).join(', ') + '.');
    const bad = work.filter(w => w.snow);
    if (bad.length) lines.push('Snow or ice on ' + bad.map(w => DAYS_LONG[dow(w.date)]).join(' and ') + ': leave a little earlier.');
    return { from, to, shifts, mins, paid: p.mins, pay: s.settings.rate ? p.gross : null, bills: due, work, lines };
  }
  const mins_ = t => mins(t);

  // ---------- points and streaks (v2.20.0) ----------
  // Plain numbers, counted from what Home it already knows. Nothing is judged.
  //   5 for each to-do ticked (once a day each), 5 for each Inbox item finished, 10 for an alarm stopped without a snooze,
  //   10 for a day the to-do list ended cleared, 10 for a night in bed by your lights-out time.
  const PTS = { t: 5, i: 5, a: 10, c: 10, b: 10 };
  const ptsDay = (s, d) => { s.pts = s.pts && typeof s.pts === 'object' && !Array.isArray(s.pts) ? s.pts : {}; return s.pts[d] = s.pts[d] || {}; };
  const dayPoints = x => !x ? 0 : (Array.isArray(x.t) ? x.t.length : 0) * PTS.t + (Array.isArray(x.i) ? x.i.length : 0) * PTS.i + (+x.a || 0) * PTS.a + (x.c === true ? PTS.c : 0) + (x.b === true ? PTS.b : 0);
  function pointsView(s, today) {
    const P = s.pts || {}, from = weekStart(today); let week = 0, total = 0;
    for (const d of Object.keys(P)) { const n = dayPoints(P[d]); total += n; if (d >= from && d <= today) week += n; }
    // A streak counts back from yesterday (today isn't over yet; it joins once it counts). A day with nothing to count
    // (an empty list, a night with no alarm) neither adds nor breaks it.
    const first = Object.keys(P).sort()[0] || today;
    const run = (k, okToday) => { let n = okToday ? 1 : 0;
      for (let d = addDays(today, -1); d >= first; d = addDays(d, -1)) { const v = P[d] && P[d][k]; if (v == null) continue; if (v !== true) break; n++; }
      return n; };
    const todayClear = (() => { const l = (s.lists.today || []).filter(x => !x.rep || x.d); return l.length > 0 && l.every(x => x.d); })();
    const streaks = [
      { key: 'todo_cleared', name: 'Days in a row with the to-do list cleared', count: run('c', todayClear), unit: 'day' },
      { key: 'bed_on_time', name: 'Nights in bed by your lights-out time', count: run('b', P[today] && P[today].b === true), unit: 'day' }
    ];
    return { app: 'Home it', hidden: s.settings.points === 'off', week: { start: from, points: week }, total, streaks };
  }
  const pointsSummary = v => `Home it: ${v.week.points} point${v.week.points === 1 ? '' : 's'} this week` + (v.streaks.filter(x => x.count >= 2).map(x => `, ${x.count}-${x.unit} streak: ${x.name.toLowerCase().replace(/^days in a row with /, '').replace(/^nights /, 'nights ')}`).join('') || '') + '.';

  // ---------- sleep (v2.20.0) ----------
  // Lights out by: the next morning's first alarm (`wakeAt`, ms) minus the hours of sleep you want. -> 'HH:MM' or ''
  function lightsOut(s, wakeAt) { if (!wakeAt) return ''; const d = new Date(wakeAt - (+s.settings.sleepGoal || 450) * 60e3); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  // The last `n` nights: [{ d, bed, up, mins, goal, onTime }] newest first
  function sleepNights(s, n = 14) {
    return (s.sleep || []).slice(-n).reverse().map(x => { const mins = x.up && x.up > x.bed ? Math.round((x.up - x.bed) / 60e3) : null, b = new Date(x.bed), bm = b.getHours() * 60 + b.getMinutes();
      return { d: x.d, bed: x.bed, up: x.up || null, mins, goal: x.goal || '', onTime: x.goal ? (bm >= 720 ? bm : bm + 1440) <= (mins_(x.goal) >= 720 ? mins_(x.goal) : mins_(x.goal) + 1440) : null }; });
  }

  // ---------- keeping the lists tidy as days pass ----------
  // Repeating to-dos come back (daily ones each day, weekly ones each Monday); other finished
  // Today items are cleared the next day; shifts and plans older than two years are dropped. True when something changed.
  function normalize(s, today) {
    if (s.day === today) return false;
    const monday = weekStart(today);
    // points: did the day that just ended finish with the to-do list cleared? (A day with nothing on it doesn't count either way.)
    if (s.day && okDate(s.day) && s.day < today) { const l = (s.lists.today || []).filter(x => !x.rep || x.d); if (l.length) ptsDay(s, s.day).c = l.every(x => x.d); }
    if (s.pts) for (const d of Object.keys(s.pts)) if (d < addDays(today, -400)) delete s.pts[d];
    for (const k of listKeys(s)) {
      s.lists[k] = s.lists[k].filter(x => !(k === 'today' && x.d && !x.rep && x.on && x.on < today));
      for (const x of s.lists[k]) {
        if (x.d && x.rep === 'daily' && x.on < today) { x.d = false; delete x.on; }
        if (x.d && x.rep === 'weekly' && x.on < monday) { x.d = false; delete x.on; }
      }
    }
    // Past shifts and plans are kept for two years, so hours and pay can be looked up later.
    const old = addDays(today, -KEEP_DAYS);
    s.events = s.events.filter(e => e.rep || e.date >= old);
    s.shifts = s.shifts.filter(x => x.date >= old);
    s.rules = s.rules.filter(r => !r.until || r.until >= old);
    // Finished inbox items stay a week, so "Done" can be undone and the assistant can see what was handled.
    const doneBefore = utc(today).getTime() - INBOX_DONE_DAYS * 864e5;
    s.inbox = (s.inbox || []).filter(x => !x.done || x.done > doneBefore);
    s.day = today;
    return true;
  }

  // ---------- the weather on the way to work ----------
  // wx.hours is the next 24 hours, the first one being now. Looks at the three hours up to `minsFromNow` (when you leave).
  // -> { snow, ice (freezing rain), frost (a freezing night with nothing falling), lo, why } or null when it's too far off to know.
  const SNOWY = c => (c >= 71 && c <= 77) || c === 85 || c === 86, ICY = c => c === 56 || c === 57 || c === 66 || c === 67;
  function roadRisk(wx, minsFromNow) {
    const hs = wx && wx.ok !== false && Array.isArray(wx.hours) ? wx.hours : [];
    if (!hs.length || !(minsFromNow >= 0) || minsFromNow / 60 > hs.length) return null;
    const to = Math.min(hs.length - 1, Math.ceil(minsFromNow / 60)), win = hs.slice(Math.max(0, to - 3), to + 1);
    const temps = hs.slice(Math.max(0, to - 8), to + 1).map(h => h.temp).filter(v => typeof v === 'number' && isFinite(v));
    const snow = win.some(h => SNOWY(h.code)), ice = win.some(h => ICY(h.code)), lo = temps.length ? Math.min(...temps) : null;
    const frost = !snow && !ice && lo != null && lo <= -1;
    return { snow, ice, frost, lo, why: ice ? 'Freezing rain' : snow ? 'Snow' : frost ? 'Frost' : '' };
  }

  // ---------- wake for work: when the alarm should ring for the next shift ----------
  // start minus travel minus the minutes you need to get ready (and minus the "earlier" minutes you said yes to for that day).
  // now: a Date. -> { date, start, place, at (ms), startAt (ms), leaveAt (ms), earlier } or null with no shift in the next day and a half.
  function wakePlan(s, now) {
    const today = ymd(now), nowM = now.getHours() * 60 + now.getMinutes(), x = nextShift(s, today, nowM), set = s.settings;
    if (!x) return null;
    const [y, m, d] = x.date.split('-').map(Number), startAt = new Date(y, m - 1, d, +x.start.slice(0, 2), +x.start.slice(3, 5)).getTime();
    const e = s.plan && s.plan.earlier, earlier = e && e.date === x.date && e.yes ? Math.max(0, Math.min(60, +e.min || 0)) : 0;
    const at = startAt - ((+set.travel || 0) + (+set.ready || 0) + earlier) * 60e3;
    if (startAt - now.getTime() > 36 * 3600e3) return null;
    return { date: x.date, start: x.start, place: x.place, at, startAt, leaveAt: startAt - (+set.travel || 0) * 60e3, earlier };
  }

  // ---------- Ontario's public holidays ----------
  const nthMonday = (y, m, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), day = 1 + ((8 - first) % 7) + (n - 1) * 7; return y + '-' + pad(m) + '-' + pad(day); };
  function easter(y) {   // the usual sum for the Gregorian calendar
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return y + '-' + pad(month) + '-' + pad(day);
  }
  const holidayYears = {};
  function holidays(y) {
    if (holidayYears[y]) return holidayYears[y];
    const may25 = new Date(Date.UTC(y, 4, 25)).getUTCDay(), victoria = y + '-05-' + pad(25 - (((may25 + 6) % 7) || 7));   // the Monday before May 25
    return holidayYears[y] = { [y + '-01-01']: 'New Year’s Day', [nthMonday(y, 2, 3)]: 'Family Day', [addDays(easter(y), -2)]: 'Good Friday', [victoria]: 'Victoria Day', [y + '-07-01']: 'Canada Day',
      [nthMonday(y, 9, 1)]: 'Labour Day', [nthMonday(y, 10, 2)]: 'Thanksgiving', [y + '-12-25']: 'Christmas Day', [y + '-12-26']: 'Boxing Day' };
  }
  const holiday = date => holidays(+date.slice(0, 4))[date] || '';

  // ---------- what the screen shows right now ----------
  // now: a Date in the person's own time. sun: { rise, set } in minutes when the weather is known.
  function dayView(s, now, sun) {
    const date = ymd(now), nowM = now.getHours() * 60 + now.getMinutes(), set = s.settings;
    const todays = shiftsOn(s, date);
    // a shift that started yesterday evening and runs past midnight
    const late = shiftsOn(s, addDays(date, -1)).find(x => mins(x.start) + x.mins > 1440 && mins(x.start) + x.mins - 1440 > nowM);
    let shift = null, phase = 'off', risk = null, extra = 0;   // off | before | soon | working | done
    if (late) { shift = late; phase = 'working'; }
    else {
      shift = todays.find(x => mins(x.start) + x.mins > nowM) || null;
      if (shift) {
        const st = mins(shift.start);
        // snow or freezing rain around the time you leave: the extra minutes you picked come off "leave by"
        risk = sun && sun.wx && nowM < st ? roadRisk(sun.wx, Math.max(0, st - set.travel - nowM)) : null;
        extra = risk && (risk.snow || risk.ice) ? Math.max(0, Math.min(60, +set.snowExtra || 0)) : 0;
        const leave = st - set.travel - extra;
        phase = nowM >= st ? 'working' : nowM >= leave - 45 ? 'soon' : 'before';
      } else if (todays.length) { shift = todays[todays.length - 1]; phase = 'done'; }
    }
    const startM = shift && !late ? mins(shift.start) : null;
    const leaveM = startM == null ? null : startM - set.travel - extra;
    // a frosty night before a morning drive: the windshield needs scraping
    const frosty = !!(risk && !risk.snow && !risk.ice && (risk.frost || (sun && sun.wx && sun.wx.nightLo != null && sun.wx.nightLo <= -1)));
    const scrape = frosty && (phase === 'before' || phase === 'soon') && leaveM < 690;
    const inRange = (a, b) => a <= b ? nowM >= a && nowM < b : nowM >= a || nowM < b;
    const night = inRange(mins(set.nightFrom), mins(set.nightTo)) && phase !== 'soon';
    const rise = sun && sun.rise != null ? sun.rise : 420, sunset = sun && sun.set != null ? sun.set : 1140;
    const dark = nowM >= sunset || nowM < rise;
    const todayEvents = eventsOn(s, date);
    const tomorrow = addDays(date, 1);
    const doneM = todays.filter(x => mins(x.start) + x.mins <= nowM).reduce((a, x) => a + x.mins, 0);
    return {
      date, nowM, shift, phase, startM, leaveM, extra, scrape,
      risk: risk && (phase === 'before' || phase === 'soon') ? risk : null,
      toLeave: leaveM == null ? null : leaveM - nowM,
      endM: shift ? (late ? mins(shift.start) + shift.mins - 1440 : mins(shift.start) + shift.mins) : null,
      night, dark, look: set.look === 'auto' ? (dark ? 'dark' : 'light') : set.look,
      events: todayEvents,
      tomorrow: { date: tomorrow, shifts: shiftsOn(s, tomorrow), events: eventsOn(s, tomorrow) },
      next: nextShift(s, date, nowM), doneToday: doneM,
      company: !!set.company && set.company >= date
    };
  }


  // ---------- events: one-off, or repeating every week, month or year from their first day ----------
  const REPS = ['weekly', 'monthly', 'yearly'];
  const monthLen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function falls(e, date) {
    if (!e.rep) return e.date === date;
    if (date < e.date) return false;
    if (e.rep === 'weekly') return dow(e.date) === dow(date);
    const [y, m, d] = date.split('-').map(Number), d0 = +e.date.slice(8);
    if (e.rep === 'yearly' && m !== +e.date.slice(5, 7)) return false;
    return d === Math.min(d0, monthLen(y, m));   // the 31st falls on the last day of a shorter month
  }
  // That day's events in time order. A repeating one comes back as that day's copy, ticked only if ticked that day.
  // s.cal holds rows read from a calendar link (never saved with the rest); they show but can't be ticked or changed here.
  // Rows from a named calendar carry its name and colour; a public holiday shows as an all-day row unless that is switched off.
  const eventsOn = (s, date) => s.events.filter(e => falls(e, date)).map(e => e.rep ? { ...e, date, d: e.done === date } : e)
    .concat((s.cal || []).filter(c => c.date === date).map((c, i) => ({ id: 'cal' + date + i, date, time: c.time, t: c.t, cal: true, from: c.cal || '', color: c.color || '' })))
    .concat(s.settings && s.settings.holidays !== 'off' && holiday(date) ? [{ id: 'hol' + date, date, t: holiday(date), cal: true, hol: true, from: 'Public holiday', color: '' }] : [])
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  // Everything still ahead, soonest first. A repeating event is listed once, at its next day.
  function eventList(s, today) {
    const out = [];
    for (const e of s.events) {
      if (!e.rep) { if (e.date >= today) out.push(e); continue; }
      for (let i = 0, d = e.date > today ? e.date : today; i < 367; i++, d = addDays(d, 1)) if (falls(e, d)) { out.push({ ...e, date: d }); break; }
    }
    return out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }

  // ---------- what's coming up: the next days' shifts and events, in order ----------
  function coming(s, date, max = 5, days = 14) {
    const rows = [];
    for (let i = 1; i <= days && rows.length < max; i++) {
      const d = addDays(date, i), label = i === 1 ? 'Tomorrow' : i < 7 ? DAYS[dow(d)] : fmtDate(d);
      for (const x of shiftsOn(s, d)) rows.push({ date: d, label, kind: 'shift', start: x.start, end: hhmm(mins(x.start) + x.mins), t: x.place });
      for (const e of eventsOn(s, d)) rows.push({ date: d, label, kind: 'event', time: e.time || '', t: e.t });
    }
    return rows.slice(0, max);
  }

  // ---------- money cards: Split it and Budget it answer in sentences; pull out the headline ----------
  // Returns { big, sub, rows }. If the wording ever changes, the first line is shown as it is.
  // `data` is the plain-number copy of the answer, when the app sends one; it wins over reading the sentence:
  //   Split it:  { net: 27.5 (minus = you owe), people: [{ name, amount }] }
  //   Budget it: { safe: 412.3, perDay: 34.36, until: 'YYYY-MM-DD', bills: [{ name, amount, date }] }
  function moneyCard(kind, textIn, data) {
    const t = String(textIn || '').trim(), lines = t.split('\n').map(l => l.trim()).filter(Boolean);
    const plain = { big: '', sub: (lines[0] || '').slice(0, 120), rows: [] };
    const num = v => typeof v === 'number' && isFinite(v), list = (v, n = 3) => Array.isArray(v) ? v.filter(x => x && typeof x === 'object').slice(0, n) : [];
    const cash = v => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (data && kind === 'split' && num(data.net)) {
      // everyone, biggest first: only the first three were kept, so the total didn't match the people listed
      // under it, and the one who owed the most could be left out
      const rows = list(data.people, 12).filter(p => num(p.amount) && Math.abs(p.amount) >= 0.005).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
        .map(p => p.amount < 0 ? 'You owe ' + text(p.name, 30) + ' ' + cash(-p.amount) : text(p.name, 30) + ' owes you ' + cash(p.amount));
      if (Math.abs(data.net) < 0.005 && !rows.length) return { big: 'All square', sub: 'Nobody owes anything', rows: [] };
      return { big: cash(Math.abs(data.net)), sub: data.net < 0 ? 'you owe in total' : 'owed to you in total', owe: data.net < 0, rows };
    }
    if (data && kind === 'budget' && num(data.safe)) {
      // Budget it 1.6 also sends the payday (for "when do I get paid"): kept as numbers, not shown on the card
      const p = data.payday && typeof data.payday === 'object' ? data.payday : null;
      const payday = p && okDate(p.next) ? { next: p.next, last: okDate(p.last) ? p.last : null, amount: num(p.amount) ? p.amount : null, every: text(p.every || '', 30) } : null;
      // below zero there is nothing to spend: "-$300.00, short of what is due before Thu Dec 17", not "safe to spend · $0.00 a day"
      // (the number stays below zero: the screen puts it under "Safe to spend")
      const short = data.safe < 0;
      return { ...(payday ? { payday } : {}), big: cash(data.safe),
        sub: short ? 'short of what is due ' + (okDate(data.until) ? 'before ' + fmtDate(data.until) : 'before payday')
          : 'safe to spend' + (num(data.perDay) ? ' · ' + cash(data.perDay) + ' a day' : '') + (okDate(data.until) ? ' until ' + fmtDate(data.until) : ''), owe: short,
        rows: list(data.bills).filter(b => num(b.amount)).map(b => text(b.name, 30) + ' ' + cash(b.amount) + (okDate(b.date) ? ' · ' + fmtDate(b.date) : '')) };
    }
    if (kind === 'split') {
      if (/all square/i.test(t) && !/^- /m.test(t)) return { big: 'All square', sub: 'Nobody owes anything', rows: [] };
      const o = /Overall: (you’re owed|you owe) (\$[\d,]+(?:\.\d+)?)/.exec(t);
      if (!o) return plain;
      return { big: o[2], sub: o[1] === 'you owe' ? 'you owe in total' : 'owed to you in total', owe: o[1] === 'you owe', rows: lines.filter(l => l.startsWith('- ')).map(l => l.slice(2)).slice(0, 3) };
    }
    const m = /^Safe to spend until (\d{4}-\d\d-\d\d) \((\d+) days?\): (-?\$[\d,]+(?:\.\d+)?), about (-?\$[\d,]+(?:\.\d+)?) a day/.exec(t);
    if (!m) return plain;
    const b = /bills before payday \$[\d,]+(?:\.\d+)? \(([^)]*)\)/.exec(t);
    return { big: m[3], sub: 'safe to spend · ' + m[4] + ' a day until ' + fmtDate(m[1]), owe: m[3][0] === '-',
      rows: b ? b[1].split(', ').map(x => x.replace(/ on (\d{4}-\d\d-\d\d)$/, (_, d) => ' · ' + fmtDate(d))).slice(0, 3) : [] };
  }


  // ---------- inbox: things that need the person, mostly sent by their assistant (Muse, Claude...) ----------
  // { id, t, note, kind, from, who, url, due?: date, time?, amt?: bill amount, key?: the sender's own id for it,
  //   p?: 'high' | 'low' (medium when left out), at: added (ms), upd: last changed (ms), snooze?: hidden until (ms), done?: when it was finished (ms) }
  // Home it does no thinking here: the assistant decides what is worth sending, the person ticks it off or snoozes it.
  const KINDS = ['reply', 'todo', 'remind', 'bill', 'info'];
  const KIND_NAMES = { reply: 'Reply', todo: 'To do', remind: 'Reminder', bill: 'Bill', info: 'FYI' };
  const INBOX_MAX = 150, INBOX_DONE_DAYS = 7;
  // 'late' | 'today' | 'tomorrow' | 'Fri' | 'Dec 12'
  function dueLabel(due, today) {
    if (!okDate(due)) return '';
    if (due < today) return 'late';
    if (due === today) return 'today';
    if (due === addDays(today, 1)) return 'tomorrow';
    return due <= addDays(today, 6) ? DAYS_LONG[dow(due)] : fmtDate(due).replace(/^\S+ /, '');
  }
  // Open items first (high priority, then medium, then low; in each by due day, then newest), then snoozed (soonest back first), then finished.
  function inboxView(s, now, today) {
    // a due day counts when it is within the week (or late); further off it waits its turn with the rest
    const soon = addDays(today, 7), all = s.inbox || [], rank = x => prioRank(x) + (x.due && x.due <= soon ? x.due + (x.time || '99:99') : '9999');
    const open = all.filter(x => !x.done && !(x.snooze > now)).sort((a, b) => rank(a).localeCompare(rank(b)) || b.at - a.at);
    const snoozed = all.filter(x => !x.done && x.snooze > now).sort((a, b) => a.snooze - b.snooze);
    const done = all.filter(x => x.done).sort((a, b) => b.done - a.done);
    return { open, snoozed, done, late: open.filter(x => x.due && x.due < today).length };
  }
  // When a snooze ends. until: 'hour' | 'evening' (6 PM) | 'tomorrow' (8 AM) | 'week' (next Monday 8 AM) | 'YYYY-MM-DD' (8 AM) | 'YYYY-MM-DDTHH:MM'.
  // now is a Date in the person's own time; the answer is a time in ms.
  function snoozeUntil(until, now) {
    const at = (date, t) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +t.slice(0, 2), +t.slice(3, 5)).getTime();
    const today = ymd(now), u = String(until || '');
    let ms = u === 'hour' ? now.getTime() + 3600e3
      : u === 'evening' ? at(now.getHours() < 17 ? today : addDays(today, 1), '18:00')
      // in the small hours (before 4 AM, home from a late shift) tomorrow is the morning ahead: "Later" at 12:30 AM hid it
      // until 8 the morning after, a whole day gone
      : u === 'tomorrow' ? at(now.getHours() < 4 ? today : addDays(today, 1), '08:00')
      : u === 'week' ? at(addDays(weekStart(today), 7), '08:00')
      : okDate(u) ? at(u, '08:00')
      : /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(u) && okDate(u.slice(0, 10)) && okTime(u.slice(11)) ? at(u.slice(0, 10), u.slice(11)) : NaN;
    need(isFinite(ms), 'Snooze until when? An hour, this evening, tomorrow, next week or a day.');
    need(ms > now.getTime(), 'Pick a time that hasn’t passed yet.');
    need(ms < now.getTime() + 92 * 864e5, 'Snooze up to three months at most.');
    return ms;
  }
  const whenBack = (ms, now) => { const d = new Date(ms), day = ymd(d), t = ymd(now);
    return (day === t ? 'today' : day === addDays(t, 1) ? 'tomorrow' : fmtDate(day)) + ' at ' + fmtTime(pad(d.getHours()) + ':' + pad(d.getMinutes()), true); };

  // ---------- bills: what Budget it found (sent along by the server, never saved here) plus bills sent to the inbox ----------
  // budget: [{ name, amount, due, paid, sub, every, varies }] as Budget it's list_bills gives them.
  // Each row: { n, a, due, days, paid, sub, every, varies, src: 'budget' | 'inbox', id? }, soonest first, up to `ahead` days out.
  // How often a Budget it bill comes: month (the default), year, week or 2weeks (biweekly), and how many times a year
  const okEvery = e => ['month', 'year', 'week', '2weeks'].includes(e) ? e : 'month';
  const perYear = b => ({ year: 1, '2weeks': 26, week: 52 })[b && b.every] || 12;
  const PAID_GAP = { week: 7, '2weeks': 14, month: 31, year: 366 };
  function billList(s, budget, today, ahead = 35) {
    const out = [], num = v => typeof v === 'number' && isFinite(v), last = addDays(today, ahead), daysTo = d => Math.round((utc(d) - utc(today)) / 864e5);
    for (const b of Array.isArray(budget) ? budget : []) {
      if (!b || !okDate(b.due) || !num(b.amount) || !text(b.name)) continue;
      // A bill marked paid is "just paid, next <due>" or "paid this month, next <due>": the paid one is the last one and
      // the row's day is the next one, which isn't paid yet. (The car loan paid Dec 7 vanished from every bills list for
      // 3 days, its Dec 21 payment with it. Rent paid Dec 1 was hidden all month, so on Dec 29 "what's due" and the
      // Money page left out the rent due Jan 1.)
      const every = okEvery(b.every), last = !!b.paid;
      out.push({ n: text(nice(b.name), 40), a: b.amount, due: b.due, paid: !!b.paid && !last, lastPaid: last, sub: !!b.sub, every, varies: !!b.varies, src: 'budget' });
    }
    const near = (a, b) => Math.abs(utc(a.due) - utc(b.due)) <= 3 * 864e5;
    const first = n => (n.toLowerCase().match(/[a-z0-9]{3,}/) || [''])[0];
    const same = (a, b) => { const x = a.n.toLowerCase(), y = b.n.toLowerCase(); return x.includes(y) || y.includes(x) || (first(x) !== '' && first(x) === first(y)); };
    for (const x of s.inbox || []) {
      if (x.kind !== 'bill' || x.done || !okDate(x.due)) continue;
      const row = { n: text(x.t, 40), a: num(x.amt) ? x.amt : null, due: x.due, paid: false, sub: false, every: '', varies: false, src: 'inbox', id: x.id };
      if (out.some(b => b.src === 'budget' && same(b, row) && near(b, row))) continue;   // Budget it already knows this one
      // Budget it saw it paid: its row has moved on to the next one (Hydro paid Dec 8, next Jan 8), so the Inbox bill for
      // Dec 8 is done. (It stayed "late" on Home's bill list until Muse or you ticked it off.)
      if (out.some(b => b.src === 'budget' && (b.paid || b.lastPaid) && same(b, row) && row.due < b.due && utc(row.due) >= utc(b.due) - (PAID_GAP[b.every] + 3) * 864e5)) continue;
      out.push(row);
    }
    return out.filter(b => b.due <= last).map(b => ({ ...b, days: daysTo(b.due) })).sort((a, b) => a.due.localeCompare(b.due) || a.n.localeCompare(b.n));
  }
  // Budget it's list_bills answer -> [{ name, amount, due, paid, sub, every, varies }]. Newer Budget it sends data;
  // older ones only sentences like: "Rent": $1,200.00 a month, due 2026-12-01 (subscription)
  function parseBills(textIn, data) {
    if (data && Array.isArray(data.bills)) return data.bills.filter(b => b && typeof b === 'object').slice(0, 60)
      .map(b => ({ name: text(b.name, 40), amount: +b.amount, due: b.due, paid: !!b.paid, sub: !!b.sub, every: okEvery(b.every), varies: !!b.varies }))
      .filter(b => b.name && isFinite(b.amount) && okDate(b.due));
    const out = [];
    for (const l of String(textIn || '').split('\n')) {
      const m = /^"((?:[^"\\]|\\.)*)": (about )?-?[^\d\s-]*([\d,]+(?:\.\d+)?) (a month|a year|a week|every 2 weeks), (paid this month, next|just paid, next|late, was due|due) (\d{4}-\d\d-\d\d)( \(subscription\))?$/.exec(l.trim());
      if (!m || !okDate(m[6])) continue;
      let name = m[1]; try { name = JSON.parse('"' + m[1] + '"'); } catch {}
      out.push({ name: text(name, 40), amount: +m[3].replace(/,/g, ''), due: m[6], paid: /paid/.test(m[5]), sub: !!m[7], every: { 'a year': 'year', 'a week': 'week', 'every 2 weeks': '2weeks' }[m[4]] || 'month', varies: !!m[2] });
    }
    return out.slice(0, 60);
  }
  // Subscriptions in Budget it's list, a month: yearly, weekly and every-2-weeks ones spread over the year.
  const subsMonthly = budget => (Array.isArray(budget) ? budget : []).filter(b => b && b.sub && typeof b.amount === 'number')
    .reduce((t, b) => t + b.amount * perYear(b) / 12, 0);
  // The one line Home shows: "Rent $1,200 due Friday" for the next unpaid bill this week, or null.
  function billNext(rows, within = 6) {
    const b = (rows || []).find(r => !r.paid && r.days <= within);
    if (!b) return null;
    const when = b.days < 0 ? 'late' : b.days === 0 ? 'due today' : b.days === 1 ? 'due tomorrow' : 'due ' + DAYS_LONG[dow(b.due)];
    return { ...b, line: b.n + (b.a != null ? ' ' + cents(b.a) : '') + ' ' + when };
  }

  // ---------- what needs you in Split it and Budget it ----------
  // Their own "what needs me" answers, sent along by the server and never saved here: they clear themselves once the
  // thing is done in the app. Each row: { app: 'split' | 'budget', kind, t: the line to show, note }.
  // Newer apps send the list as data. Split it before 2.5 only sent sentences, which are read line by line.
  //   Split it:  { payments: [{ from, amount, date, group }], bills: [{ title, date, group }], chores: [{ title, due, group }] }
  //   Budget it: { newCharges: 3, budgets: [{ name, state: 'over' | 'near', left }] (not shown), alerts: [{ kind, title }] }
  function appNeeds(kind, textIn, data, today) {
    const out = [], num = v => typeof v === 'number' && isFinite(v), list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object').slice(0, 20) : [];
    const day = d => !okDate(d) ? '' : d === today ? 'today' : d === addDays(today, 1) ? 'tomorrow' : fmtDate(d);
    const add = (k, t, ...notes) => { t = text(t, 80); if (t) out.push({ app: kind, kind: k, t, note: notes.map(n => text(n, 60)).filter(Boolean).join(' · ') }); };
    const pay = (from, amount, date, group) => add('pay', 'Confirm ' + (amount ? amount + ' ' : 'money ') + 'from ' + (text(from, 30) || 'someone'), okDate(date) ? 'They say they paid you ' + day(date) : 'They say they paid you', group);
    const bill = (title, date, group) => add('bill', 'Type in the ' + (text(title, 40) || 'bill') + ' amount', okDate(date) ? 'The bill for ' + fmtDate(date) : '', group);
    const chore = (title, due, group) => add('chore', text(title, 60) || 'Chore', 'Your turn' + (okDate(due) ? (due < today ? ', was due ' + fmtDate(due) : ', due ' + day(due)) : ''), group);
    if (kind === 'split') {
      if (data && [data.payments, data.bills, data.chores].some(Array.isArray)) {
        // charges moved over from Budget it to divide later: one row, however many there are
        const ts = list(data.toSplit);
        if (ts.length === 1) add('tosplit', 'Split ' + (text(ts[0].title, 40) || 'a charge'), num(ts[0].amount) ? cents(ts[0].amount) : '', 'Waiting in To split');
        else if (ts.length) add('tosplit', 'Split ' + ts.length + ' charges', 'Waiting in To split');
        for (const p of list(data.payments)) pay(p.from, num(p.amount) ? cents(p.amount) : '', p.date, p.group);
        for (const b of list(data.bills)) bill(b.title, b.date, b.group);
        for (const c of list(data.chores)) chore(c.title, c.due, c.group);
      } else {
        const unq = v => { try { return String(JSON.parse(v)); } catch { return String(v || '').replace(/^"|"$/g, ''); } };
        for (const l of String(textIn || '').split('\n').slice(0, 60)) {
          let m;
          if ((m = /^Confirm: (.+?) says they paid you (\$[\d,]+(?:\.\d+)?) on (\d{4}-\d\d-\d\d)(?: \[("(?:[^"\\]|\\.)*")\])?\./.exec(l))) pay(m[1], m[2], m[3], m[4] ? unq(m[4]) : '');
          else if ((m = /^Bill amount needed: ("(?:[^"\\]|\\.)*") for (\d{4}-\d\d-\d\d) \[("(?:[^"\\]|\\.)*")\]/.exec(l))) bill(unq(m[1]), m[2], unq(m[3]));
          else if ((m = /^Chore: ("(?:[^"\\]|\\.)*") is your turn, due (\d{4}-\d\d-\d\d) \[("(?:[^"\\]|\\.)*")\]/.exec(l))) chore(unq(m[1]), m[2], unq(m[3]));
        }
      }
    }
    if (kind === 'budget' && data && typeof data === 'object') {
      const n = num(data.newCharges) ? Math.round(data.newCharges) : 0;
      if (n > 0) add('charges', 'Check ' + n + ' new charge' + (n === 1 ? '' : 's'), 'From your bank');
      // A budget that is over isn't something to do: the overspend carries over to next month by itself, and the
      // Money page and Budget it still show it. (Sherry, Dec 10: "there is nothing to fix", so it left Needs you.)
      for (const a of list(data.alerts)) add('alert', (a.kind === 'big' ? 'Big charge: ' : '') + text(a.title, 70));
    }
    return out.slice(0, 12);
  }
  const APP_NAMES = { split: 'Split it', budget: 'Budget it' };

  // ---------- changes ----------
  class Bad extends Error { constructor(m) { super(m); this.status = 400; } }
  const bad = m => { throw new Bad(m); };
  const text = (v, max = 80) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const NEXT_PRIO = { med: 'high', high: 'low', low: 'med' };
  const setPrio = (x, v) => { const p = prioOf(v) || bad('Priority is low, medium or high.'); if (p === 'med') delete x.p; else x.p = p; return p; };
  const listOf = (s, k) => { if (k === 'later') k = 'today'; return listKeys(s).includes(k) ? s.lists[k] : bad('No such list.'); };
  const need = (ok, m) => ok || bad(m);
  const shiftArgs = a => {
    need(okTime(a.start) && okTime(a.end), 'Pick a start and end time.');
    need(a.start !== a.end, 'A shift needs to end at a different time than it starts.');
    return { start: a.start, end: a.end, place: text(a.place, 40) || 'Work' };
  };
  const CAL_COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'grey'];
  const SETTINGS = {
    look: v => ['auto', 'light', 'dark'].includes(v) ? v : bad('Pick auto, light or dark.'),
    travel: v => { v = Math.round(+v); return v >= 0 && v <= 240 ? v : bad('Travel time is 0 to 240 minutes.'); },
    rate: v => { v = Math.round(+v * 100) / 100; return v >= 0 && v <= 1000 ? v : bad('That hourly rate doesn’t look right.'); },
    idle: v => { v = Math.round(+v); return v >= 0 && v <= 120 ? v : bad('Idle time is 0 to 120 minutes (0 turns it off).'); },
    nightFrom: v => okTime(v) ? v : bad('Pick a time.'),
    nightTo: v => okTime(v) ? v : bad('Pick a time.'),
    splitUrl: v => { v = text(v, 200); return !v || /^https?:\/\/[^\s]+$/.test(v) ? v : bad('That should be a web address starting with https://'); },
    calUrl: v => { v = text(v, 400).replace(/^webcal:\/\//i, 'https://'); return !v || /^https?:\/\/[^\s]+$/.test(v) ? v : bad('That should be a calendar link starting with webcal:// or https://'); },
    voice: v => ['on', 'off'].includes(v) ? v : bad('Voice is on or off.'),
    talk: v => ['on', 'off'].includes(v) ? v : bad('Spoken answers are on or off.'),
    tvDuck: v => ['on', 'off'].includes(v) ? v : bad('Muting the TV is on or off.'),
    onlyMe: v => ['on', 'off'].includes(v) ? v : bad('Only my voice is on or off.'),
    dimScreen: v => ['on', 'off'].includes(v) ? v : bad('Dimming the screen is on or off.'),
    wake: v => ['jar', 'oye', 'hey home', 'computer', 'jarvis'].includes(v) ? v : bad('Pick Jarvis, Jar, Oye, Hey home or Computer.'),
    wakeWork: v => ['on', 'off'].includes(v) ? v : bad('Wake me for work is on or off.'),
    wakeLight: v => ['on', 'off'].includes(v) ? v : bad('The wake-up light is on or off.'),
    sayLeave: v => ['on', 'off'].includes(v) ? v : bad('That is on or off.'),
    sayMorning: v => ['on', 'off'].includes(v) ? v : bad('That is on or off.'),
    alerts: v => ['on', 'off'].includes(v) ? v : bad('Weather warnings are on or off.'),
    holidays: v => ['on', 'off'].includes(v) ? v : bad('Public holidays are on or off.'),
    ready: v => { v = Math.round(+v); return v >= 0 && v <= 180 ? v : bad('Getting ready takes 0 to 180 minutes.'); },
    snowExtra: v => { v = Math.round(+v); return v >= 0 && v <= 60 ? v : bad('Extra minutes for snow are 0 to 60.'); },
    budgetUrl: v => { v = text(v, 200); return !v || /^https?:\/\/[^\s]+$/.test(v) ? v : bad('That should be a web address starting with https://'); },
    brk: v => { v = Math.round(+v); return v >= 0 && v <= 120 ? v : bad('An unpaid break is 0 to 120 minutes.'); },
    brkAfter: v => { v = Math.round(+v * 2) / 2; return v >= 0 && v <= 12 ? v : bad('Shifts longer than 0 to 12 hours.'); },
    otAfter: v => { v = Math.round(+v); return v === 0 || (v >= 30 && v <= 80) ? v : bad('Overtime starts after 30 to 80 hours a week (0 turns it off).'); },
    holPay: onOff('Public holiday pay'),
    payDay: v => { v = text(v, 10); return !v || okDate(v) ? v : bad('Pick a payday.'); },
    payEvery: v => ['week', '2weeks', 'semi', 'month'].includes(v) ? v : bad('Pay comes every week, every 2 weeks, twice a month or monthly.'),
    sleepGoal: v => { v = Math.round(+v / 15) * 15; return v >= 300 && v <= 660 ? v : bad('Sleep is 5 to 11 hours.'); },
    bedNudge: onOff('The bedtime nudge'), calm: onOff('A calmer Today'),
    awayLights: onOff('Lights that look lived-in'), awayNote: onOff('The daily all-fine note'), awayQuiet: onOff('Quiet alarms while away'),
    photos: onOff('Photos on the idle clock'),
    photoMins: v => { v = Math.round(+v); return v >= 1 && v <= 60 ? v : bad('Each photo stays 1 to 60 minutes.'); },
    points: onOff('Points')
  };
  function onOff(what) { return v => ['on', 'off'].includes(v) ? v : bad(what + ' is on or off.'); }
  // ctx: { today, rid }. Each returns a short message for the page to show.
  const OPS = {
    'todo.add'(s, a) {
      const t = text(a.t); need(t, 'Type something first.');
      const l = listOf(s, a.list || 'today'); need(l.length < 200, 'That list is full. Clear some finished ones first.');
      const x = { id: this.rid('t'), t, d: false };
      if (a.due) { need(okTime(a.due), 'Pick a time.'); x.due = a.due; }
      if (a.rep) { need(['daily', 'weekly'].includes(a.rep), 'Repeat daily or weekly.'); x.rep = a.rep; }
      if (a.p != null && a.p !== '') setPrio(x, a.p);
      l.push(x); return 'Added';
    },
    'todo.toggle'(s, a) {
      const x = listOf(s, a.list).find(y => y.id === a.id) || bad('That one is gone.');
      x.d = !x.d; if (x.d) x.on = this.today; else delete x.on;
      // points: 5 for a to-do ticked, once a day each (ticking it off and on again doesn't add more)
      if (this.today) { const p = ptsDay(s, this.today), l = p.t = Array.isArray(p.t) ? p.t : [];
        if (x.d && !l.includes(x.id) && l.length < 200) l.push(x.id); else if (!x.d) p.t = l.filter(y => y !== x.id); }
      return x.d ? 'Done' : 'Not done';
    },
    'todo.edit'(s, a) {
      const x = listOf(s, a.list).find(y => y.id === a.id) || bad('That one is gone.');
      const t = text(a.t); need(t, 'Type something first.'); x.t = t;
      if (a.rep != null) { need(['', 'daily', 'weekly'].includes(a.rep), 'Repeat daily or weekly.'); if (a.rep) x.rep = a.rep; else delete x.rep; }
      if (a.p != null && a.p !== '') setPrio(x, a.p);
      return 'Saved';
    },
    // Set a to-do's priority (p: low, medium or high). Without p a tap steps it on: medium, high, low, medium.
    'todo.prio'(s, a) {
      const x = listOf(s, a.list || 'today').find(y => y.id === a.id) || bad('That one is gone.');
      return PRIO_NAMES[setPrio(x, a.p == null || a.p === '' ? NEXT_PRIO[prio(x)] : a.p)] + ' priority';
    },
    'todo.del'(s, a) { const l = listOf(s, a.list), i = l.findIndex(y => y.id === a.id); need(i >= 0, 'That one is gone.'); l.splice(i, 1); return 'Removed'; },
    'todo.clear'(s, a) { const k = a.list === 'later' ? 'today' : a.list, l = listOf(s, k), n = l.filter(x => x.d && !x.rep).length; s.lists[k] = l.filter(x => !x.d || x.rep); return n ? 'Cleared ' + n : 'Nothing to clear'; },
    'list.add'(s, a) {
      const name = text(a.name, 24); need(name, 'Give the list a name.');
      need(s.myLists.length < 8, 'That is a lot of lists. Remove one first.');
      need(!listKeys(s).some(k => listName(s, k).toLowerCase() === name.toLowerCase()), 'You already have a list called that.');
      const id = this.rid('l'); s.myLists.push({ id, name }); s.lists[id] = []; return 'List added';
    },
    'list.rename'(s, a) {
      const l = s.myLists.find(x => x.id === a.id) || bad('That list is gone.'), name = text(a.name, 24); need(name, 'Give the list a name.');
      need(!listKeys(s).some(k => k !== l.id && listName(s, k).toLowerCase() === name.toLowerCase()), 'You already have a list called that.');
      l.name = name; return 'Saved';
    },
    'list.del'(s, a) {
      const i = s.myLists.findIndex(x => x.id === a.id); need(i >= 0, 'That list is gone.');
      const id = s.myLists[i].id; s.myLists.splice(i, 1); delete s.lists[id]; return 'List removed';
    },
    // ---------- the inbox ----------
    // An item with the same key as one already there (the assistant's own id for it, like an email thread) is updated, not added twice.
    'inbox.add'(s, a) {
      const t = text(a.t, 140); need(t, 'Say what needs doing.');
      const kind = a.kind == null || a.kind === '' ? 'todo' : a.kind; need(KINDS.includes(kind), 'Kind is reply, todo, remind, bill or info.');
      const url = text(a.url, 400); need(!url || /^https:\/\/[^\s]+$/.test(url), 'The link should start with https://');
      need(!a.due || okDate(a.due), 'The due day should look like 2026-12-05.');
      need(!a.time || okTime(a.time), 'The time should look like 14:30.');
      const amt = a.amt == null || a.amt === '' ? null : Math.round(+a.amt * 100) / 100; need(amt == null || (isFinite(amt) && amt >= 0 && amt < 1e7), 'That amount doesn’t look right.');
      const key = text(a.key, 100), now = this.now || Date.now();
      s.inbox = s.inbox || [];
      const old = key && s.inbox.find(x => x.key === key);
      const x = old || { id: this.rid('i'), at: now, note: '', kind, from: '', who: '', url: '' }, wasDue = old && old.due;
      // an update only changes what it was sent; anything left out stays as it was
      const f = { t, note: a.note == null ? undefined : text(a.note, 600), kind: a.kind == null || a.kind === '' ? undefined : kind,
        from: a.from == null ? undefined : text(a.from, 30), who: a.who == null ? undefined : text(a.who, 40), url: a.url == null ? undefined : url };
      for (const k of Object.keys(f)) if (f[k] !== undefined) x[k] = f[k];
      x.upd = now;
      for (const [k, v, given] of [['due', a.due, a.due != null], ['time', a.time, a.time != null], ['amt', amt, a.amt != null], ['key', key, !!key]])
        if (!given && old) continue; else if (v == null || v === '') delete x[k]; else x[k] = v;
      // priority: p is low, medium or high; the older "urgent" switch (hi) still means high
      if (a.p != null && a.p !== '') setPrio(x, a.p); else if (a.hi != null) setPrio(x, a.hi ? 'high' : 'med');
      // A finished one sent again with a later due day is the next one (next month's Rogers bill under the same key):
      // it comes back. It stayed finished, so the new bill was on no list until it was too late.
      const next = old && old.done && wasDue && x.due && x.due > wasDue;
      if (old) { if (a.reopen || next) { delete x.done; delete x.snooze; } return next ? 'Back in your inbox, due ' + fmtDate(x.due) : 'Updated in your inbox'; }
      if (s.inbox.length >= INBOX_MAX) {   // make room by dropping the oldest finished one
        const i = s.inbox.reduce((b, y, j) => y.done && (b < 0 || y.done < s.inbox[b].done) ? j : b, -1);
        need(i >= 0, 'The inbox is full. Finish or remove some first.'); s.inbox.splice(i, 1);
      }
      s.inbox.unshift(x); return 'Added to your inbox';
    },
    'inbox.done'(s, a) {
      const x = (s.inbox || []).find(y => y.id === a.id) || bad('That one is gone.');
      const p = this.today ? ptsDay(s, this.today) : null, l = p ? (p.i = Array.isArray(p.i) ? p.i : []) : null;
      if (x.done) { delete x.done; if (p) p.i = l.filter(y => y !== x.id); return 'Back in your inbox'; }
      x.done = this.now || Date.now(); delete x.snooze;
      if (l && !l.includes(x.id) && l.length < 200 && x.from !== 'Home it') l.push(x.id);   // points for what needed you, not Home it's own heads-ups
      return x.kind === 'bill' ? 'Marked paid' : 'Done';
    },
    'inbox.snooze'(s, a) {
      const x = (s.inbox || []).find(y => y.id === a.id) || bad('That one is gone.'), now = new Date(this.now || Date.now());
      if (!a.until) { delete x.snooze; return 'Back in your inbox'; }
      x.snooze = snoozeUntil(a.until, now); delete x.done; return 'Back ' + whenBack(x.snooze, now);
    },
    // Set an inbox item's priority (p: low, medium or high). Without p a tap steps it on: medium, high, low, medium.
    'inbox.prio'(s, a) {
      const x = (s.inbox || []).find(y => y.id === a.id) || bad('That one is gone.');
      return PRIO_NAMES[setPrio(x, a.p == null || a.p === '' ? NEXT_PRIO[prio(x)] : a.p)] + ' priority';
    },
    'inbox.del'(s, a) { const i = (s.inbox || []).findIndex(y => y.id === a.id); need(i >= 0, 'That one is gone.'); s.inbox.splice(i, 1); return 'Removed'; },
    'inbox.clear'(s) { const n = (s.inbox || []).filter(x => x.done).length; s.inbox = (s.inbox || []).filter(x => !x.done); return n ? 'Cleared ' + n : 'Nothing to clear'; },
    // Turn an inbox item into a to-do on one of the lists (today when left out); the item counts as done.
    'inbox.todo'(s, a) {
      const x = (s.inbox || []).find(y => y.id === a.id) || bad('That one is gone.'), l = listOf(s, a.list || 'today');
      need(l.length < 200, 'That list is full. Clear some finished ones first.');
      const td = { id: this.rid('t'), t: text(x.t, 80), d: false }; if (x.time && (!x.due || x.due === this.today)) td.due = x.time;
      if (x.p) td.p = x.p;   // it keeps its priority
      l.push(td); x.done = this.now || Date.now(); delete x.snooze; return 'Moved to ' + listName(s, a.list || 'today');
    },
    'todo.move'(s, a) {
      const l = listOf(s, a.list), to = listOf(s, a.to), i = l.findIndex(y => y.id === a.id); need(i >= 0, 'That one is gone.');
      to.push(l.splice(i, 1)[0]); return 'Moved';
    },
    'shift.add'(s, a) {
      need(okDate(a.date), 'Pick a day.');
      need(!oddYear(a.date, this.today), oddYear(a.date, this.today));
      const f = shiftArgs(a);
      need(!shiftsOn(s, a.date).some(x => x.start === f.start), 'There’s already a shift at that time on that day.');
      if (a.repeat) { need(s.rules.length < 60, 'Too many repeating shifts.'); s.rules.push({ id: this.rid('r'), dow: dow(a.date), ...f, from: a.date, skip: [] }); return 'Shift added, every ' + DAYS_LONG[dow(a.date)]; }
      need(s.shifts.length < 2000, 'Too many shifts.');
      s.shifts.push({ id: this.rid('s'), date: a.date, ...f }); return 'Shift added';
    },
    // a.day moves the shift to another day. A repeating shift changes from a.date (the day you picked,
    // or today) onward, so the weeks already worked keep their hours and pay.
    'shift.edit'(s, a) {
      const f = shiftArgs(a), one = s.shifts.find(y => y.id === a.id);
      if (a.day != null && a.day !== '') need(okDate(a.day), 'Pick a day.');
      const clash = (date, id) => shiftsOn(s, date).some(x => x.id !== id && x.start === f.start);
      if (one) {
        const date = a.day || one.date;
        need(!clash(date, one.id), 'There’s already a shift at that time on that day.');
        Object.assign(one, f, { date }); return 'Shift changed';
      }
      const r = s.rules.find(y => y.id === a.id) || bad('That shift is gone.');
      const at = okDate(a.date) ? a.date : this.today, from = a.day || at;
      need(!clash(from, r.id), 'There’s already a shift at that time on that day.');
      if (at <= r.from && dow(from) === r.dow) { Object.assign(r, f); return 'Shift changed'; }
      if (at <= r.from) { Object.assign(r, f, { dow: dow(from), from, skip: [] }); return 'Shift changed, now every ' + DAYS_LONG[dow(from)]; }
      need(s.rules.length < 60, 'Too many repeating shifts.');
      const next = { id: this.rid('r'), dow: dow(from), ...f, from, skip: (r.skip || []).filter(d => d >= from) };
      if (r.until && r.until >= from) next.until = r.until;
      r.until = addDays(at, -1); s.rules.push(next);
      return dow(from) === r.dow ? 'Shift changed from ' + fmtDate(at) + ' on' : 'Shift changed, now every ' + DAYS_LONG[dow(from)];
    },
    // A repeating shift: just this day (needs date), or this day and every one after (all).
    'shift.del'(s, a) {
      const i = s.shifts.findIndex(y => y.id === a.id);
      if (i >= 0) { s.shifts.splice(i, 1); return 'Shift removed'; }
      const r = s.rules.find(y => y.id === a.id) || bad('That shift is gone.');
      need(okDate(a.date), 'Pick a day.');
      if (a.all) { if (a.date <= r.from) s.rules = s.rules.filter(y => y !== r); else r.until = addDays(a.date, -1); return 'Repeating shift stopped'; }
      r.skip = [...(r.skip || []).filter(d => d >= addDays(this.today, -KEEP_DAYS) && d !== a.date), a.date]; return 'Shift removed for that day';
    },
    'shift.copyweek'(s, a) {
      need(okDate(a.week), 'Pick a week.');
      const to = weekStart(a.week), from = addDays(to, -7); let n = 0;
      for (const x of s.shifts.filter(y => y.date >= from && y.date < to)) {
        const date = addDays(x.date, 7);
        if (shiftsOn(s, date).some(y => y.start === x.start)) continue;   // a repeating shift already there counts too
        s.shifts.push({ id: this.rid('s'), date, start: x.start, end: x.end, place: x.place }); n++;
      }
      return n ? 'Copied ' + n + ' shift' + (n === 1 ? '' : 's') : 'Nothing to copy from last week';
    },
    'event.add'(s, a) {
      const t = text(a.t); need(t, 'Give it a name.'); need(okDate(a.date), 'Pick a day.'); need(s.events.length < 2000, 'Too many events.');
      need(!oddYear(a.date, this.today), oddYear(a.date, this.today));
      const e = { id: this.rid('e'), date: a.date, t };
      if (a.time) { need(okTime(a.time), 'Pick a time.'); e.time = a.time; }
      if (a.rep) { need(REPS.includes(a.rep), 'Repeat weekly, monthly or yearly.'); e.rep = a.rep; }
      s.events.push(e); return e.rep ? 'Added, repeats ' + e.rep : 'Added';
    },
    'event.edit'(s, a) {
      const e = s.events.find(y => y.id === a.id) || bad('That one is gone.');
      const t = text(a.t); need(t, 'Give it a name.'); need(okDate(a.date), 'Pick a day.');
      need(a.date === e.date || !oddYear(a.date, this.today), oddYear(a.date, this.today));
      need(!a.time || okTime(a.time), 'Pick a time.'); need(!a.rep || REPS.includes(a.rep), 'Repeat weekly, monthly or yearly.');
      e.t = t; e.date = a.date;
      if (a.time) e.time = a.time; else delete e.time;
      if (a.rep) e.rep = a.rep; else { delete e.rep; delete e.done; }
      return 'Saved';
    },
    // A repeating event is ticked for one day (date, today when left out); the next time it comes round it is fresh.
    'event.toggle'(s, a) {
      const e = s.events.find(y => y.id === a.id) || bad('That one is gone.');
      if (e.rep) { const day = okDate(a.date) ? a.date : this.today; if (e.done === day) delete e.done; else e.done = day; return e.done ? 'Done' : 'Not done'; }
      e.d = !e.d; return e.d ? 'Done' : 'Not done';
    },
    'event.del'(s, a) { const i = s.events.findIndex(y => y.id === a.id); need(i >= 0, 'That one is gone.'); s.events.splice(i, 1); return 'Removed'; },
    'settings.set'(s, a) {
      const fn = Object.prototype.hasOwnProperty.call(SETTINGS, a.key) ? SETTINGS[a.key] : bad('No such setting.');
      s.settings[a.key] = fn(a.value); return 'Saved';
    },
    // points: an alarm stopped without a snooze (the server calls this when one is)
    'points.alarm'(s) { const p = ptsDay(s, this.today); p.a = Math.min(5, (+p.a || 0) + 1); return 'Points'; },
    // sleep log: in bed (Goodnight, or the bedroom screen going dark with everything off) and up (the alarm stopped)
    'sleep.bed'(s, a) {
      const ms = +a.ms || this.now || Date.now(), d = new Date(ms), h = d.getHours(); if (h >= 4 && h < 18) return 'Not bedtime';
      const day = ymd(h < 4 ? new Date(ms - 864e5) : d); s.sleep = Array.isArray(s.sleep) ? s.sleep : [];
      let x = s.sleep.find(y => y.d === day); if (x && x.up) return 'Already up';
      if (!x) { x = { d: day }; s.sleep.push(x); s.sleep.sort((p, q) => p.d.localeCompare(q.d)); if (s.sleep.length > 90) s.sleep.splice(0, s.sleep.length - 90); }
      x.bed = ms; if (a.goal && okTime(a.goal)) x.goal = a.goal;
      if (x.goal) { const bm = h * 60 + d.getMinutes(), g = mins(x.goal), n = m => m >= 720 ? m : m + 1440; ptsDay(s, day).b = n(bm) <= n(g); }
      return 'Goodnight';
    },
    'sleep.up'(s, a) {
      const ms = +a.ms || this.now || Date.now(), x = (Array.isArray(s.sleep) ? s.sleep : []).filter(y => y.bed && !y.up && ms > y.bed && ms - y.bed < 16 * 3600e3).pop();
      if (!x) return 'No night to end'; x.up = ms; return 'Good morning';
    },
    'card.toggle'(s, a) {
      need(CARDS.includes(a.card), 'No such card.');
      const h = new Set(s.settings.hide); if (h.has(a.card)) h.delete(a.card); else h.add(a.card);
      s.settings.hide = CARDS.filter(c => h.has(c)); return h.has(a.card) ? 'Hidden' : 'Shown';
    },
    // "Snow tonight. Wake 15 minutes earlier?": the answer for one shift day. Home it never moves the alarm by itself.
    'plan.earlier'(s, a) {
      need(okDate(a.date), 'Pick a day.');
      const min = Math.max(5, Math.min(60, Math.round(+a.min) || 15));
      s.plan = s.plan || {}; s.plan.earlier = { date: a.date, min, yes: !!a.yes };
      return a.yes ? 'Okay, ' + min + ' minutes earlier that morning' : 'Okay, the alarm stays where it is';
    },
    // The work alarm for one shift day was removed by hand: don't set it again for that day (on: false brings it back).
    'plan.skip'(s, a) {
      need(a.on === false || okDate(a.date), 'Pick a day.');
      s.plan = s.plan || {}; if (a.on === false) delete s.plan.skip; else s.plan.skip = a.date;
      return a.on === false ? 'The work alarm is back' : 'No work alarm for that day';
    },
    // More calendars: a share link each, with a name and a colour
    'cal.add'(s, a) {
      const name = text(a.name, 24), url = text(a.url, 400).replace(/^webcal:\/\//i, 'https://');
      need(name, 'Give the calendar a name.'); need(/^https?:\/\/[^\s]+$/.test(url), 'That should be a calendar link starting with webcal:// or https://');
      s.cals = s.cals || []; need(s.cals.length < 6, 'That is a lot of calendars. Remove one first.');
      need(!s.cals.some(c => c.url === url) && s.settings.calUrl !== url, 'That calendar is already here.');
      s.cals.push({ id: this.rid('k'), name, url, color: CAL_COLORS.includes(a.color) ? a.color : CAL_COLORS[s.cals.length % CAL_COLORS.length] }); return 'Calendar added';
    },
    'cal.edit'(s, a) {
      const c = (s.cals || []).find(x => x.id === a.id) || bad('That calendar is gone.');
      if (a.name != null) { const name = text(a.name, 24); need(name, 'Give the calendar a name.'); c.name = name; }
      if (a.color != null) { need(CAL_COLORS.includes(a.color), 'Pick one of the colours.'); c.color = a.color; }
      return 'Saved';
    },
    'cal.del'(s, a) { const i = (s.cals || []).findIndex(x => x.id === a.id); need(i >= 0, 'That calendar is gone.'); s.cals.splice(i, 1); return 'Calendar removed'; },
    // ---------- Jar learning your words ----------
    // heard: what the recogniser writes; means: what to read instead ('' for the wake word); role: call, where, action or other
    'words.teach'(s, a) {
      const heard = word(a.heard), role = VOICE_ROLES.includes(a.role) ? a.role : 'other', means = role === 'call' ? '' : word(a.means, 40);
      need(heard && heard.split(' ').length <= 3, 'Type the word Jar hears, up to three words.');
      need(role === 'call' || means, 'Say what it means.');
      // another way to say the wake word must not be a word people say all the time, or Jar wakes up at every sentence
      need(role !== 'call' || !heard.split(' ').every(w => EVERYDAY.has(w)), '“' + heard + '” is said all the time, so it can’t wake Jar. Pick a word that sounds like Jar.');
      need(heard !== means, 'That word already means itself.');
      const v = s.voice, old = v.words.find(x => x.heard === heard);
      if (old && old.from === 'you' && a.from === 'training') return 'Kept your own meaning for “' + heard + '”';
      need(old || v.words.length < 300, 'That is a lot of words. Remove some first.');
      const x = old || { id: this.rid('w') };
      Object.assign(x, { heard, means, role, from: ['jar', 'training'].includes(a.from) ? a.from : 'you', at: this.now || Date.now() });
      if (!old) v.words.push(x);
      v.unknown = v.unknown.filter(u => u.w !== heard && !heard.split(' ').includes(u.w));
      v.skip = v.skip.filter(w => w !== heard);
      doneAsk(s, heard, this.now);
      return role === 'call' ? '“' + heard + '” wakes Jar now' : '“' + heard + '” means ' + means + ' now';
    },
    'words.forget'(s, a) { const v = s.voice, i = v.words.findIndex(x => x.id === a.id || (a.heard && x.heard === word(a.heard))); need(i >= 0, 'That word is gone.'); const w = v.words.splice(i, 1)[0]; return 'Forgot “' + w.heard + '”'; },
    // a word not worth learning (a name on the TV, a cough): never asked about again
    'words.skip'(s, a) {
      const w = word(a.w); need(w, 'Which word?');
      const v = s.voice; v.unknown = v.unknown.filter(u => u.w !== w);
      if (!v.skip.includes(w)) { v.skip.push(w); if (v.skip.length > 300) v.skip.shift(); }
      doneAsk(s, w, this.now);
      return 'Okay, Jar will ignore “' + w + '”';
    },
    'words.unskip'(s, a) { const w = word(a.w); s.voice.skip = s.voice.skip.filter(x => x !== w); return 'Jar will ask about “' + w + '” again'; },
    // the server notes a word Jar heard and didn't know; said is the sentence it came in
    'words.heard'(s, a) {
      const w = word(a.w), v = s.voice; need(w && !w.includes(' '), 'One word.');
      if (v.skip.includes(w) || v.words.some(x => x.heard === w)) return '';
      const now = this.now || Date.now(), old = v.unknown.find(u => u.w === w);
      if (old) { old.n++; old.at = now; old.said = text(a.said, 120) || old.said; return 'seen'; }
      v.unknown.unshift({ w, said: text(a.said, 120), n: 1, at: now });
      v.unknown = v.unknown.slice(0, 40);
      return 'new';
    },
    'words.trained'(s, a) {
      s.voice.trained = { at: this.now || Date.now(), said: Math.max(0, Math.min(50, +a.said || 0)), right: Math.max(0, Math.min(50, +a.right || 0)), learned: Math.max(0, Math.min(200, +a.learned || 0)) };
      return 'Saved';
    },
    // Company mode hides the money cards until tomorrow morning.
    'company.set'(s, a) { s.settings.company = a.on ? this.today : ''; return a.on ? 'Money and pay hidden until tomorrow' : 'Money and pay are showing again'; }
  };
  const VOICE_ROLES = ['call', 'where', 'action', 'other'];
  const word = (v, max) => String(v == null ? '' : v).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 30).trim();
  // the Inbox question about a word ("What does “lite” mean?") is done once the word is taught or skipped
  function doneAsk(s, w, now) { for (const x of s.inbox || []) if (x.key === 'jar-word:' + w && !x.done) x.done = now || Date.now(); }
  function apply(s, op, args, ctx) {
    const fn = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : bad('Unknown change: ' + op);
    const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    // Days and times are always text (2026-12-05, 14:30): a list or an object where one belongs is refused here,
    // before any change, so it can never be saved by an op that forgets to check
    for (const k of DATE_KEYS) if (a[k] != null && typeof a[k] !== 'string') bad('The ' + k + ' should be text, like 2026-12-05 or 14:30.');
    return fn.call(ctx, s, a);
  }
  const EVERYDAY = new Set(('a an the and or but if so to of in on at by for from with up down out off i me my you your we it its this that there here ' +
    'is are was be do does did have has can will no yes yeah ok okay oh hey hi hello um uh hmm ah please thanks just what how why who when where ' +
    'one two go get got like know see now well right yep nope sure').split(' '));
  const DATE_KEYS = ['date', 'day', 'due', 'time', 'start', 'end', 'until', 'from', 'at'];
  // Fill in anything an older or hand-edited file is missing, so the rest can trust the shape.
  function fix(s) {
    const b = blank();
    for (const k of Object.keys(b)) if (s[k] === undefined) s[k] = b[k];
    if (!Array.isArray(s.myLists)) s.myLists = [];
    s.myLists = s.myLists.filter(l => l && typeof l.id === 'string' && /^l[\w-]+$/.test(l.id) && !LISTS.includes(l.id) && l.id !== 'later' && typeof l.name === 'string' && l.name);
    // Today and Later became one to-do list (v2.7.0): Later's items go to the end of it, nothing is lost
    if (s.lists && Array.isArray(s.lists.later)) { s.lists.today = (Array.isArray(s.lists.today) ? s.lists.today : []).concat(s.lists.later); delete s.lists.later; }
    for (const k of listKeys(s)) if (!Array.isArray(s.lists[k])) s.lists[k] = [];
    for (const k of listKeys(s)) for (const x of s.lists[k]) if (x && x.p !== 'high' && x.p !== 'low') delete x.p;
    delete s.picks; delete s.settings.newsUrl;   // the News page is gone (v1.6.0); the Inbox took its place
    s.inbox = (Array.isArray(s.inbox) ? s.inbox : []).filter(x => x && typeof x.id === 'string' && typeof x.t === 'string' && x.t && typeof x.at === 'number')
      .map(x => { if (!KINDS.includes(x.kind)) x.kind = 'todo'; if (x.url && !/^https:\/\/[^\s]+$/.test(x.url)) x.url = ''; if (x.due && !okDate(x.due)) delete x.due;
        if (x.hi) { if (!x.p) x.p = 'high'; } delete x.hi;   // "urgent" became High priority (v2.10.0)
        if (x.p !== 'high' && x.p !== 'low') delete x.p; return x; }).slice(0, INBOX_MAX);
    for (const k of Object.keys(b.settings)) if (s.settings[k] === undefined) s.settings[k] = b.settings[k];
    s.cals = (Array.isArray(s.cals) ? s.cals : []).filter(c => c && typeof c.id === 'string' && typeof c.url === 'string' && /^https?:\/\/[^\s]+$/.test(c.url) && typeof c.name === 'string' && c.name).slice(0, 6);
    if (!s.plan || typeof s.plan !== 'object' || Array.isArray(s.plan)) s.plan = {};
    if (!s.pts || typeof s.pts !== 'object' || Array.isArray(s.pts)) s.pts = {};
    s.sleep = (Array.isArray(s.sleep) ? s.sleep : []).filter(x => x && okDate(x.d) && typeof x.bed === 'number').slice(-90);
    const v = s.voice && typeof s.voice === 'object' && !Array.isArray(s.voice) ? s.voice : {};
    s.voice = {
      words: (Array.isArray(v.words) ? v.words : []).filter(x => x && typeof x.id === 'string' && typeof x.heard === 'string' && x.heard && typeof x.means === 'string' && VOICE_ROLES.includes(x.role)).slice(0, 300),
      unknown: (Array.isArray(v.unknown) ? v.unknown : []).filter(x => x && typeof x.w === 'string' && x.w).slice(0, 40),
      skip: (Array.isArray(v.skip) ? v.skip : []).filter(x => typeof x === 'string' && x).slice(-300),
      trained: v.trained && typeof v.trained === 'object' ? v.trained : null
    };
    return s;
  }
  // Made-up data to try things out (and for the preview page).
  function sample(today) {
    const s = blank(), mon = weekStart(today), id = (p, i) => p + 'sample' + i;
    s.lists.today = [{ id: id('t', 1), t: 'Laundry', d: false }, { id: id('t', 2), t: 'Email the landlord', d: false, due: '12:00', p: 'high' },
      { id: id('t', 3), t: 'Pack lunch for work', d: false, rep: 'daily' }, { id: id('t', 4), t: 'Take out recycling', d: true, on: today }];
    s.lists.today.push({ id: id('t', 5), t: 'Book oil change', d: false }, { id: id('t', 6), t: 'Return the hoodie', d: false, p: 'low' });
    s.lists.shop = [{ id: id('t', 7), t: 'Rice', d: false }, { id: id('t', 8), t: 'Eggs', d: false }, { id: id('t', 9), t: 'Coffee', d: false }];
    [[0, '09:00', '17:00'], [1, '14:00', '22:00'], [3, '14:00', '22:00'], [4, '14:00', '22:00']].forEach(([d, a, b], i) =>
      s.shifts.push({ id: id('s', i), date: addDays(mon, d), start: a, end: b, place: 'Work' }));
    if (!shiftsOn(s, today).length) s.shifts.push({ id: id('s', 9), date: today, start: '14:00', end: '22:00', place: 'Work' });
    s.events = [{ id: id('e', 1), date: today, time: '09:00', t: 'Gym', d: true }, { id: id('e', 2), date: today, time: '11:30', t: 'Call the dentist' },
      { id: id('e', 3), date: addDays(today, 2), time: '19:00', t: 'Dinner with Maya' }, { id: id('e', 4), date: addDays(today, 4), t: 'Rent due' }];
    const ago = m => Date.now() - m * 60e3;
    s.inbox = [
      { id: id('i', 1), t: 'Reply to Maya about Saturday dinner', note: 'She asked if 7 PM at Tony’s works and whether to book for four.', kind: 'reply', from: 'Muse', who: 'Maya', due: today, at: ago(40), upd: ago(40), p: 'high' },
      { id: id('i', 2), t: 'Hydro bill', note: 'Elexicon e-bill came in. Auto-pay is off, so pay it by the due day.', kind: 'bill', from: 'Muse', amt: 84.12, due: addDays(today, 5), at: ago(90), upd: ago(90) },
      { id: id('i', 3), t: 'Book a dentist cleaning', note: 'Last one was in May. They have openings next Tuesday and Thursday mornings.', kind: 'todo', from: 'Muse', at: ago(180), upd: ago(180) },
      { id: id('i', 4), t: 'Answer the landlord’s email about the furnace check', kind: 'reply', from: 'Muse', who: 'Landlord', due: addDays(today, 1), at: ago(300), upd: ago(300) },
      { id: id('i', 5), t: 'Your parcel arrives tomorrow', note: 'Canada Post, before 9 PM. Nobody needs to sign.', kind: 'info', from: 'Muse', at: ago(420), upd: ago(420) },
      { id: id('i', 6), t: 'Renew your G2 licence', note: 'It runs out in five weeks. You can do it online.', kind: 'remind', from: 'Muse', due: addDays(today, 20), at: ago(1500), upd: ago(1500), snooze: Date.now() + 2 * 864e5 },
      { id: id('i', 7), t: 'Send rent e-transfer', kind: 'bill', from: 'You', amt: 1200, at: ago(2000), upd: ago(2000), done: ago(1400), due: addDays(today, -1) }];
    s.settings.rate = 17.5; s.day = today;
    return s;
  }

  // Lights as they show on the screen: bulbs that share a room are one light
  // named after the room; a bulb alone in its room (or with none) stays itself.
  // Each: { key: 'room:Bedroom' | 'mac:…', name, n, nOn, on, gone, dimming }
  function lightGroups(bulbs) {
    const by = new Map();
    for (const b of bulbs || []) {
      const r = String(b.room || '').trim(), k = r ? 'room:' + r.toLowerCase() : 'mac:' + b.mac;
      if (!by.has(k)) by.set(k, { room: r, list: [] });
      by.get(k).list.push(b);
    }
    const out = [];
    for (const g of by.values()) {
      const sets = g.room && g.list.length > 1 ? [g.list] : g.list.map(b => [b]);
      for (const list of sets) {
        const live = list.filter(b => !b.gone), lit = live.filter(b => b.now && b.now.on);
        out.push({ key: list.length > 1 ? 'room:' + g.room : 'mac:' + list[0].mac, name: list.length > 1 ? g.room : list[0].name,
          n: list.length, nOn: lit.length, on: lit.length > 0, gone: live.length === 0,
          dimming: lit.reduce((m, b) => Math.max(m, b.now.dimming || 0), 0) || null });
      }
    }
    return out;
  }

  // ---- Names as people say them --------------------------------------------------------------------------------
  // A bank writes "NETFLIX.COM 866-579-7172 ON" or "JANE DOE -40213"; people say "Netflix" and "Jane Doe".
  // nice() is for showing only: what is stored, matched and searched stays the bank's own text.
  // (The same block is in Budget it's budget.js, Drive it's drive.js and Home it's home.js. Change one, copy it to the others.)
  const NICE_UP = new Set(['TD', 'RBC', 'BMO', 'CIBC', 'LCBO', 'IKEA', 'ATM', 'KFC', 'UPS', 'CAA', 'TTC', 'ETR', 'CRA', 'HST', 'GST', 'NSF', 'IGA', 'BBQ', 'TV', 'USA', 'US', 'UK', 'DQ', 'BC', 'GO', 'PC', 'CN', 'CP', 'BP', 'DHL', 'EQ', 'CPP', 'EI', 'GM', 'BMW', 'VW', 'YMCA', 'TFSA', 'RRSP', 'FHSA', 'RESP', 'GIC', 'USD', 'CAD', 'II', 'III', 'A&W', 'H&M', 'M&M', 'HSBC', 'ING', 'MTO', 'OLG', 'UHAUL', 'AMC', 'CAA', 'EV', 'ID']);
  const NICE_SMALL = new Set(['of', 'and', 'the', 'de', 'du', 'la', 'le', 'at', 'for', 'in', 'on', 'to', 'a', 'by']);
  const NICE_PROV = 'ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|PEI|YT|NT|NU';
  const NICE_CITY = 'toronto|brampton|mississauga|etobicoke|scarborough|north york|vaughan|markham|oakville|burlington|hamilton|ottawa|belleville|kingston|london|windsor|kitchener|waterloo|guelph|oshawa|whitby|ajax|pickering|barrie|trenton|quinte west|caledon|milton|georgetown|richmond hill|newmarket|montreal|vancouver|calgary|edmonton|winnipeg|halifax|cambridge|peterborough|cobourg|napanee|woodbridge|concord|thornhill|bolton|orangeville|niagara falls|st catharines|picton|brighton|stirling|tweed|madoc|deseronto';
  const NICE_BRANDS = [[/\bUBER\s*\*?\s*EATS\b/i, 'Uber Eats'], [/\bUBER\b/i, 'Uber'], [/\bLYFT\b/i, 'Lyft'], [/\bPRIME VIDEO\b/i, 'Prime Video'], [/\bAMZN\b|\bAMAZON\b/i, 'Amazon'],
    [/\bREAL (CDN|CANADIAN) SUPERSTORE\b|\bRCSS\b/i, 'Real Canadian Superstore'], [/\bNO ?FRILLS\b/i, 'No Frills'], [/\bCOSTCO GAS\b/i, 'Costco Gas'], [/\bCOSTCO\b/i, 'Costco'], [/\bWAL-?MART\b/i, 'Walmart'],
    [/\bCDN TIRE\b|\bCANADIAN TIRE\b/i, 'Canadian Tire'], [/\bMAPLEBEAR\b|\bINSTACART\b/i, 'Instacart'], [/\bAIR CAN(ADA)?\b/i, 'Air Canada'], [/\bMCDONALD'?S?\b/i, 'McDonald’s'], [/\bDOORDASH\b/i, 'DoorDash'],
    [/\bSKIP ?THE ?DISHES\b/i, 'SkipTheDishes'], [/\bDISNEY ?(PLUS|\+)/i, 'Disney+'], [/\bAPPLE\.COM\/BILL\b/i, 'Apple'], [/\bLCBO\b/i, 'LCBO'], [/\b407 ?ETR\b/i, '407 ETR'], [/\bYOUTUBE\b/i, 'YouTube'], [/\bPLAYSTATION\b/i, 'PlayStation'],
    [/\bPETRO-?CANADA\b/i, 'Petro-Canada'], [/\bGOODLIFE\b/i, 'GoodLife Fitness'], [/\bSHOPPERS ?DRUG ?MART\b/i, 'Shoppers Drug Mart'], [/\bTIM HORTONS?\b/i, 'Tim Hortons']];
  const niceShouts = s => { const l = s.replace(/[^A-Za-z]/g, ''); return l.length >= 4 && l.replace(/[^A-Z]/g, '').length / l.length > 0.7; };
  const niceWord = (w, first) => {
    const bare = w.replace(/[^A-Za-z&]/g, ''), up = bare.toUpperCase();
    if (NICE_UP.has(up) || /^([A-Z]\.){2,}$/.test(w)) return w.toUpperCase();
    if (!first && NICE_SMALL.has(w.toLowerCase())) return w.toLowerCase();
    if (bare.length >= 2 && bare.length <= 4 && !/[AEIOUY]/i.test(bare)) return w.toUpperCase();   // CDN, QPS: letters, not a word
    return w.toLowerCase().replace(/(^|[-/.&])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/^Mc([a-z])/, (m, a) => 'Mc' + a.toUpperCase()).replace(/'S$/, '’s');
  };
  const niceCase = s => s.split(' ').filter(Boolean).map((w, i) => niceWord(w, i === 0)).join(' ');
  const niceMemo = new Map();
  function nice(raw) {
    const src = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!src) return '';
    let hit = niceMemo.get(src); if (hit !== undefined) return hit;
    const shouts = niceShouts(src);
    // only the bank's own text is touched: a name someone typed ("Mika's birthday", "Payroll · Northwind Co.") is left alone
    const rawish = shouts || /[#*]\s*\w|\d{3}[- .]\d{3,4}|_[A-Z]\b|\s-\s?\d{3,}$|\b\d{5,}\b|\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,}\b/i.test(src) || (src.match(/\b[A-Z]{4,}\b/g) || []).length >= 2;
    const done = v => { if (niceMemo.size >= 20000) niceMemo.clear(); niceMemo.set(src, v); return v; };
    if (!rawish) return done(src);
    let s = src;
    // the bank's own words for a movement of money
    if (/\bE-?(TFR|TRANSFER)\b/i.test(s)) {
      const out = /\b(SEND|SENT|TO)\b/i.test(s), back = /\b(RECEIVED?|RECVD|FROM|DEPOSIT|AUTODEPOSIT)\b/i.test(s);
      const who = s.replace(/\b(INTERAC|E-?TFR|E-?TRANSFER|SEND|SENT|TO|RECEIVED?|RECVD|FROM|DEPOSIT|AUTODEPOSIT|FEE|TFR|CA)\b/gi, ' ').replace(/[*]+\w*/g, ' ').replace(/\b\w*\d\w*\b/g, ' ').replace(/[^A-Za-z' .&-]/g, ' ').replace(/(^|\s)[-.]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
      return done('e-Transfer' + (who.length > 2 ? (out ? ' to ' : back ? ' from ' : ' · ') + niceCase(who) : out ? ' sent' : back ? ' received' : ''));
    }
    if (/^(TD |RBC |BMO |CIBC |SCOTIA )?(ATM|ABM) (W\/?D|WITHDRAWAL)\b/i.test(s)) return done('ATM withdrawal');
    if (/^(TD |RBC |BMO |CIBC |SCOTIA )?(ATM|ABM) (DEP|DEPOSIT)\b/i.test(s)) return done('ATM deposit');
    if (/PAYMENT\s*-?\s*THANK YOU|PAIEMENT\s*-?\s*MERCI/i.test(s)) return done('Card payment');
    if (/^MONTHLY (ACCOUNT |PLAN )?FEE\b/i.test(s)) return done('Monthly account fee');
    // "PRE-AUTHORIZED DEBIT ...", "... PREAUTHORIZED", "POS PURCHASE ...": how it was paid, not who was paid
    const HOW = '(?:PRE-?AUTHORI[SZ]ED(?: DEBIT| PAYMENT| PMT)?|PAD|POS (?:PURCHASE|W\\/D)|POINT OF SALE PURCHASE|(?:CONTACTLESS )?INTERAC (?:RETAIL )?PURCHASE|IDP PURCHASE|VISA DEBIT (?:RETAIL )?PURCHASE|RECURRING (?:PAYMENT|PYMT)|BILL (?:PAYMENT|PYMT|PMT)|MISC(?:ELLANEOUS)? PAYMENT|ONLINE PURCHASE|DIRECT (?:DEPOSIT|DEBIT)|PAYROLL (?:DEPOSIT|DEP)|EFT (?:CREDIT|DEBIT)|PENDING)';
    const cut = t => t.replace(new RegExp('^' + HOW + '\\s*[-:–]?\\s+', 'i'), '').replace(new RegExp('\\s+[-:–]?\\s*' + HOW + '$', 'i'), '');
    for (let k = 0; k < 2; k++) { const t = cut(s); if (t && t !== s && /[A-Za-z]{2}/.test(t)) s = t; }
    for (const [re, name] of NICE_BRANDS) if (re.test(s)) return done(name);
    // "SQ *CORNER CAFE", "TST* KINKA": the card machine's maker comes first; "CRAVE*CRAVE.CA": the store comes first
    s = s.replace(/^(SQ|SQU|TST|PAYPAL|PP|SP|IC|DD|CKO|FS|ZSK|BT|WPY|TWP|GOOGLE|APL|PAY|PY)\s*\*\s*/i, '');
    if (/\w\s*\*\s*\S/.test(s)) s = s.split(/\s*\*\s*/)[0] || s;
    s = s.replace(/[*x]{2,}\s*\d+/gi, ' ').replace(/\*+\w*/g, ' ')                               // ****0093
      .replace(/\b(?:1[- ]?)?\d{3}[- .]\d{3}[- .]?\d{4}\b/g, ' ').replace(/\b8(?:00|33|44|55|66|77|88)\d{7}\b/g, ' ')   // phone numbers
      .replace(/#\s*[A-Za-z]?\d+\b/g, ' ').replace(/\s-\s?\d{3,}\b/g, ' ').replace(/\s_[A-Z]\b/g, ' ')          // #1520, -40213, _F
      .replace(/\bWWW\./i, '').replace(/\.(COM|CA|NET|ORG|IO|CO)(\/\S*)?(?=(?:ON|QC|BC|AB)?\b)/i, ' ')
      .replace(/\s+/g, ' ').trim();
    const prov = new RegExp('\\s(?:' + NICE_PROV + ')$'), hadProv = prov.test(s);
    s = s.replace(prov, '');
    s = s.split(' ').filter((w, i) => i === 0 || !(/^\d{3,}$/.test(w) || (/\d/.test(w) && /[A-Za-z]/.test(w) && w.replace(/[^A-Za-z0-9]/g, '').length >= 5 && !/[a-z]/.test(w)))).join(' ');
    if (hadProv || shouts) { const t = s.replace(new RegExp('\\s(?:' + NICE_CITY + ')$', 'i'), ''); if (t.split(' ').length >= 1 && t.length >= 3) s = t; }
    s = s.replace(/^[\s\-–,.*/]+|[\s\-–,.*/]+$/g, '').replace(/\s+/g, ' ');
    if (s.replace(/[^A-Za-z]/g, '').length < 2) s = src;
    return done(niceShouts(s) ? niceCase(s) : s);
  }
  // A bank's account name: "TD UNLIMITED CHEQUING ACCOUNT" reads "TD Unlimited Chequing". A name you typed is kept.
  function niceAcct(raw) {
    const src = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!src || !niceShouts(src)) return src.replace(/[*®™]+/g, '').replace(/\s+/g, ' ').trim() || src;
    const s = src.replace(/[*®™]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s+(ACCOUNT|ACCT|CARD)$/i, '');
    return niceCase(s) || src;
  }

  return { nice, niceAcct, PRIOS, PRIO_NAMES, prio, prioRank, prioOf, byPrio, lightGroups, KINDS, KIND_NAMES, INBOX_MAX, dueLabel, inboxView, snoozeUntil, whenBack, billList, parseBills, subsMonthly, billNext, appNeeds, APP_NAMES, LISTS, listKeys, listName, CARDS, DAYS, DAYS_LONG, MONTHS, blank, fix, sample, ymd, okDate, okTime, addDays, dow, weekStart, mins, hhmm, fmtTime, fmtDur, fmtHours, fmtDate, money, cents,
    shiftMins, shiftsOn, week, payHours, months, nextShift, paidMins, payDays, payOf, payDates, hoursByDay, weekAhead, PTS, ptsDay, dayPoints, pointsView, pointsSummary, lightsOut, sleepNights, KEEP_DAYS, normalize, roadRisk, wakePlan, holiday, holidays, CAL_COLORS, SNOWY, ICY, dayView, coming, moneyCard, eventsOn, eventList, REPS, OPS, apply, text, Bad };
});
