// The evening sets up the morning.
//
//   Wake me for work   one alarm for the next shift (start, minus travel, minus getting ready), set when that shift is
//                      under 20 hours away. It follows the shift if it moves, and a wake-up light starts 15 minutes before
//                      it when it's dark and you're home. Removing it by hand means "not that morning"; nothing else is touched.
//   Wake earlier?      snow or freezing rain around the time you leave: Home it asks. It never moves an alarm by itself.
//   Night check        after Goodnight: is the car locked, are the lights and the TV off, is there an alarm for tomorrow's
//                      shift, is there fuel, and anything unusual in the weather.
//   Spoken heads-ups   "Leave in ten minutes" before a shift, and the morning summary when you stop the alarm.
//   Weather warnings   each one goes to the Inbox once, and is finished there when it ends.
//
// Everything here reads; the only things it changes are its own work alarm, the wake-up light and those Inbox items.
'use strict';

module.exports = function plans({ H, stateOf, applyOp, alarms, lights, devices, car, weatherFor, alertsFor, announce, changed, isDark, morning, quiet = () => false, now = () => Date.now() }) {
  const HORIZON = 20 * 3600e3;
  const lit = new Set(), said = new Set(), sent = new Set();
  const time = t => H.fmtTime(t);
  const clock = ms => { const d = new Date(ms); return time(H.hhmm(d.getHours() * 60 + d.getMinutes())); };
  const autos = uid => alarms.list(uid, 'alarm').filter(a => a.auto === 'work');
  const nextWork = (s, t) => { const p = H.wakePlan(s, new Date(t)); return p && p.startAt - t <= HORIZON ? p : null; };
  // A shift more than 20 hours away (up to a day and a half): its work alarm isn't set yet, but it is still tomorrow's work.
  // (Asked at 4 PM before a noon shift, the night check said "No work tomorrow, no alarm".)
  const laterWork = (s, t) => { const p = H.wakePlan(s, new Date(t)); return p && p.startAt - t > HORIZON ? p : null; };

  // Keeps the one work alarm right. Called every minute and whenever shifts or settings change.
  function planWake(uid) {
    const s = stateOf(uid), set = s.settings, t = now(), cur = autos(uid);
    const drop = () => { if (cur.length) alarms.remove(uid, a => a.auto === 'work', true); };
    if (set.wakeWork !== 'on') { drop(); return null; }
    const p = nextWork(s, t);
    if (!p || (s.plan && s.plan.skip === p.date)) { drop(); return null; }
    if (p.at <= t + 60e3) {   // its time has passed (or is this minute): one already waiting for that morning may still ring, nothing new is set
      if (cur.some(a => a.for !== p.date)) alarms.remove(uid, a => a.auto === 'work' && a.for !== p.date, true);
      return null;
    }
    const have = cur.find(a => a.for === p.date && Math.abs(a.at - p.at) < 30e3 && !!a.light === (set.wakeLight === 'on'));
    if (have && cur.length === 1) return have;
    drop();
    try { return alarms.add(uid, 'alarm', { when: p.at, t: 'Time to get up. Work at ' + time(p.start), auto: 'work', for: p.date, light: set.wakeLight === 'on' }); }
    catch { return null; }
  }
  // Removed by hand (the screen, the phone or "cancel my alarm"): not that morning. Home it replacing its own alarm doesn't come through here.
  function removed(uid, a) { if (a && a.auto === 'work' && a.for) { try { applyOp(uid, 'plan.skip', { date: a.for }); changed(uid); } catch {} } }

  // "Snow before you leave. Wake 10 minutes earlier?" -> { date, min, why, at, start } or null (nothing to ask, or already answered).
  async function earlierAsk(uid) {
    const s = stateOf(uid), set = s.settings, t = now(), min = Math.round(+set.snowExtra) || 0;
    if (set.wakeWork !== 'on' || !min) return null;
    const p = nextWork(s, t);
    if (!p || p.at - t < 30 * 60e3 || (s.plan && s.plan.skip === p.date)) return null;
    const e = s.plan && s.plan.earlier; if (e && e.date === p.date) return null;
    const wx = await weatherFor(set).catch(() => null), risk = wx && wx.ok ? H.roadRisk(wx, (p.leaveAt - t) / 60e3) : null;
    if (!risk || !(risk.snow || risk.ice)) return null;
    return { date: p.date, min, why: risk.why, at: p.at, start: p.start };
  }

  // ---------- night check ----------
  // The alarm row for a shift more than 20 hours away: an alarm already there for it, the one Wake me for work will set,
  // or none yet. "Tomorrow" is the person's: at 1 AM it is still the night before.
  function laterRow(s, set, t, list) {
    const w = laterWork(s, t); if (!w) return null;
    const d = new Date(t), base = d.getHours() < 4 ? H.addDays(H.ymd(d), -1) : H.ymd(d);
    const day = w.date === H.addDays(base, 1) ? 'tomorrow' : H.DAYS_LONG[H.dow(w.date)], work = 'Work ' + day + ' at ' + time(w.start);
    const a = list.find(x => x.at <= w.leaveAt && x.at >= w.at - 3 * 3600e3);
    if (a) return { k: 'alarm', ok: true, t: 'Alarm at ' + clock(a.at), sub: work };
    if (set.wakeWork === 'on' && !(s.plan && s.plan.skip === w.date)) return { k: 'alarm', ok: true, t: work, sub: 'Wake me for work sets the alarm for ' + clock(w.at) };
    return { k: 'alarm', ok: false, t: 'No alarm for work ' + day + ' at ' + time(w.start), fix: 'alarm', sub: 'Set one for ' + clock(w.at) + '?' };
  }

  // -> { rows: [{ k, ok: true | false | null (couldn't tell), t, sub?, fix? }], say }
  async function nightCheck(uid) {
    const s = stateOf(uid), set = s.settings, t = now(), rows = [];
    const [rep, lv, tv, wx, al, ask] = await Promise.all([
      car && car.linked(uid) ? car.report(uid, 10 * 60e3).catch(() => null) : undefined,
      lights.has(uid) ? lights.view(uid, true).catch(() => null) : undefined,
      devices.has(uid) ? devices.tvPower(uid) : undefined,
      weatherFor(set).catch(() => null), alertsFor(uid).catch(() => ({ list: [] })), earlierAsk(uid).catch(() => null)]);
    if (rep === null) rows.push({ k: 'car', ok: null, t: 'The car didn’t answer' });
    else if (rep) {
      const open = rep.doorsOpen || rep.trunkOpen;
      if (open) rows.push({ k: 'car', ok: false, t: rep.trunkOpen && !rep.doorsOpen ? 'The trunk is open' : 'A car door is open' });
      else if (rep.locked === false) rows.push({ k: 'car', ok: false, t: 'The car is unlocked', fix: 'lock' });
      else if (rep.locked === true) rows.push({ k: 'car', ok: true, t: 'Car locked' });
    }
    if (lv) {
      const on = lv.bulbs.filter(b => !b.gone && b.now && b.now.on), gone = lv.bulbs.filter(b => b.gone).length;
      rows.push(on.length ? { k: 'lights', ok: false, t: on.length === 1 ? on[0].name + ' is still on' : on.length + ' lights are still on', fix: 'lights' }
        : { k: 'lights', ok: true, t: 'Lights off', ...(gone ? { sub: gone + ' didn’t answer' } : {}) });
    }
    if (tv === 'on') rows.push({ k: 'tv', ok: false, t: 'The TV is still on', fix: 'tv' });
    else if (tv === 'off') rows.push({ k: 'tv', ok: true, t: 'TV off' });
    // an alarm in time for tomorrow's shift
    const p = nextWork(s, t), list = alarms.list(uid, 'alarm').filter(a => a.at > t);
    if (p) {
      // one that wakes you for it: from three hours before the time the work alarm would ring, up to leaving. (An 11:30 PM
      // "bedtime" alarm counted, and the night check said "All set. Alarm at 11:30 PM" with nothing for the 7 AM shift.)
      const a = list.find(x => x.at <= p.leaveAt && x.at >= p.at - 3 * 3600e3);
      if (a) rows.push({ k: 'alarm', ok: true, t: 'Alarm at ' + clock(a.at), sub: 'Work at ' + time(p.start) });
      else if (p.at > t + 60e3) rows.push({ k: 'alarm', ok: false, t: 'No alarm for work at ' + time(p.start), fix: 'alarm', sub: 'Set one for ' + clock(p.at) + '?' });
    } else rows.push(laterRow(s, set, t, list) || (list[0] && list[0].at - t < HORIZON ? { k: 'alarm', ok: true, t: 'Alarm at ' + clock(list[0].at) }
      : { k: 'alarm', ok: true, t: 'No work tomorrow, no alarm' }));
    if (rep) {
      const need = Math.max(60, (+set.travel || 0) * 2 + 20);   // roughly work and back, with some to spare
      if (rep.lowFuel || (rep.range != null && rep.range < need)) rows.push({ k: 'fuel', ok: false, t: 'Fuel is low' + (rep.range != null ? ': about ' + rep.range + ' km left' : '') });
      else if (rep.range != null) rows.push({ k: 'fuel', ok: true, t: 'Fuel for about ' + rep.range + ' km' });
    }
    for (const a of (al && al.list || []).filter(x => x.kind !== 'statement').slice(0, 2)) rows.push({ k: 'alert', ok: false, t: a.name + ' in effect' });
    if (ask) rows.push({ k: 'earlier', ok: false, t: ask.why + ' before you leave. Wake ' + ask.min + ' minutes earlier?', fix: 'earlier', date: ask.date, min: ask.min });
    else if (p && wx && wx.ok) {
      const risk = H.roadRisk(wx, (p.leaveAt - t) / 60e3);
      if (risk && (risk.snow || risk.ice)) rows.push({ k: 'weather', ok: false, t: risk.why + ' around the time you leave' });
      else if (risk && risk.frost) rows.push({ k: 'weather', ok: false, t: 'Frost overnight: the windshield will need scraping' });
    }
    const bad = rows.filter(r => r.ok === false), alarm = rows.find(r => r.k === 'alarm' && r.ok);
    const say = bad.length ? bad.map(r => r.t.replace(/\?$/, '')).join('. ') + '.' : 'All set.' + (alarm && /^Alarm/.test(alarm.t) ? ' ' + alarm.t + '.' : '');
    return { rows, say, at: t };
  }

  // ---------- every minute ----------
  async function tick(uid) {
    const s = stateOf(uid), set = s.settings, t = now();
    planWake(uid);
    const home = devices.awayState(uid) !== 'away';
    // the wake-up light: 15 minutes before the work alarm, when it's dark and someone is there to wake
    const a = autos(uid).find(x => x.light && x.at > t && x.at - t <= 15 * 60e3);
    if (a && !lit.has(a.id)) {
      lit.add(a.id); if (lit.size > 50) lit.clear();
      if (set.wakeLight === 'on' && home && lights.has(uid) && await Promise.resolve(isDark(uid)).catch(() => false)) {
        const room = (lights.words(uid).rooms || []).find(r => /bed/i.test(r));
        try { lights.fade(uid, room ? 'room:' + room : 'all', Math.max(1, Math.round((a.at - t) / 60e3))); } catch {}
      }
    }
    // "Leave in ten minutes"
    if (set.sayLeave === 'on' && home) {
      const wx = await weatherFor(set).catch(() => null), v = H.dayView(s, new Date(t), wx && wx.ok ? { wx } : null);
      if ((v.phase === 'before' || v.phase === 'soon') && v.toLeave <= 10 && v.toLeave >= 8) {
        const key = 'leave' + uid + v.date + v.shift.start;
        if (!said.has(key)) {
          said.add(key);
          if (!quiet(uid)) announce(uid, 'Leave in ' + (v.toLeave === 10 ? 'ten' : v.toLeave) + ' minutes' + (v.extra ? '. The roads may be slippery' : '') + (v.scrape ? '. The windshield needs scraping' : '') + '.');
        }
      }
    }
    // weather warnings: each goes to the Inbox once, and is finished there when it ends
    if (set.alerts !== 'off') {
      const al = await alertsFor(uid).catch(() => null);
      if (al && al.ok) {
        const live = new Set(al.list.map(x => 'alert:' + x.id)); let touched = false;
        for (const x of al.list) {
          if (x.kind === 'statement' || sent.has(uid + x.id) || (s.inbox || []).some(i => i.key === 'alert:' + x.id)) continue;
          sent.add(uid + x.id); if (sent.size > 300) sent.clear();
          try { applyOp(uid, 'inbox.add', { t: x.name + (x.area ? ' for ' + x.area : ''), note: x.text, kind: 'info', from: 'Weather', key: 'alert:' + x.id, hi: x.kind === 'warning' }); touched = true; } catch {}
        }
        for (const i of (s.inbox || []).filter(i => i.key && i.key.startsWith('alert:') && !i.done && !live.has(i.key))) { try { applyOp(uid, 'inbox.done', { id: i.id }); touched = true; } catch {} }
        if (touched) changed(uid);
      }
    }
    if (said.size > 200) said.clear();
  }

  // The alarm was stopped: the morning summary, once a morning, when that switch is on.
  function stopped(uid, a) {
    const set = stateOf(uid).settings, d = new Date(now()), key = 'morning' + uid + H.ymd(d);
    if (!a || a.kind !== 'alarm' || set.sayMorning !== 'on' || d.getHours() < 3 || d.getHours() >= 11 || said.has(key)) return;
    said.add(key);
    const t = setTimeout(async () => { try { announce(uid, await morning(uid)); } catch {} }, +process.env.MORNING_WAIT_MS || 2500);
    t.unref && t.unref();
  }

  return { planWake, removed, stopped, earlierAsk, nightCheck, tick, nextWork: uid => nextWork(stateOf(uid), now()), laterWork: uid => laterWork(stateOf(uid), now()) };
};
