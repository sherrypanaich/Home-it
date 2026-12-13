// Home it v2.20.0: the assistant tools for the December 13 ideas. Each answers in a sentence and in numbers
// (structuredContent, with the sentence first as summary, see withSummary in mcp.js). All of them only read.
'use strict';
module.exports = function moreTools({ H, stateOf, today, extras, money }) {
  const tm = t => H.fmtTime(t);
  const cash = v => '$' + Math.round(+v || 0).toLocaleString('en-CA');
  return () => [
    { name: 'my_points', title: 'Points and streaks in Home it', annotations: { readOnlyHint: true },
      description: 'The person’s Home it points this week (Monday to Sunday) and their streaks: 5 for each to-do ticked, 5 for each Inbox item finished, 10 for an alarm stopped without a snooze, 10 for a day the to-do list ended cleared and 10 for a night in bed by their lights-out time. Plain numbers counted by the app; nothing is judged. hidden is true when they turned Home it’s points off. Split it, Budget it and Drive it answer the same tool for their own points.',
      inputSchema: { type: 'object', properties: {} },
      run(uid) {
        const v = H.pointsView(stateOf(uid), today()), summary = v.hidden ? 'Home it: points are turned off.' : H.pointsSummary(v);
        return { text: summary, data: { summary, ...v } };
      } },
    { name: 'points_all_apps', title: 'Points from all four apps', annotations: { readOnlyHint: true },
      description: 'This week’s points from Home it, Split it, Budget it and Drive it together, as the line on Home it’s Today shows them: each app’s points and its best streak. Apps that are not linked, or whose points are turned off, are left out.',
      inputSchema: { type: 'object', properties: {} },
      async run(uid) {
        const p = await extras.points(uid);
        if (!p.apps.length) return { text: 'Points are turned off in every app.', data: p };
        return { text: `${p.week} points this week: ` + p.apps.map(a => `${a.app} ${a.week.points}`).join(', ') + '.' + (p.best ? ` Best streak: ${p.best.count} ${p.best.unit}s, ${p.best.name.toLowerCase()} (${p.best.app}).` : ''), data: p };
      } },
    { name: 'week_ahead', title: 'The week ahead', annotations: { readOnlyHint: true },
      description: 'The coming week in one answer, as Home it’s Sunday evening card shows it: the shifts and hours, the pay they should bring before tax (when the hourly rate is set), the bills due that week from Budget it, and snow or ice on the days they work. On Sunday it is the week starting tomorrow; on other days it is this week.',
      inputSchema: { type: 'object', properties: {} },
      async run(uid) {
        const s = stateOf(uid), m = await money(uid).catch(() => ({})), w = await extras.weatherDays(uid).catch(() => []);
        const hide = !!(s.settings.company && s.settings.company >= today()), x = H.weekAhead(s, today(), hide ? [] : m.budget && m.budget.bills, w);
        const lines = hide ? x.lines.filter(l => !/\$/.test(l)) : x.lines;
        return { text: `Week of ${H.fmtDate(x.from, true)}: ` + lines.join(' '), data: { from: x.from, to: x.to, hours: Math.round(x.mins / 6) / 10, paid_hours: Math.round(x.paid / 6) / 10, pay: hide ? null : x.pay,
          shifts: x.shifts.map(y => ({ date: y.date, start: y.start, end: H.hhmm(H.mins(y.start) + y.mins), place: y.place })), bills: hide ? [] : x.bills.map(b => ({ name: b.n, amount: b.a, due: b.due })), snow_days: x.work.filter(y => y.snow).map(y => y.date) } };
      } },
    { name: 'pay_period', title: 'This pay period', annotations: { readOnlyHint: true },
      description: 'Hours and pay for the current pay period the way a pay stub counts them: the unpaid break taken off long shifts, overtime after the weekly limit at time and a half, Ontario public holidays (time and a half for hours worked, plus public holiday pay). Uses Budget it’s payday when it knows one, else the payday typed in Home it’s Settings. Pay is before tax and only when the hourly rate is set. Hidden while company mode is on.',
      inputSchema: { type: 'object', properties: {} },
      async run(uid) {
        const s = stateOf(uid), t = today(), m = await money(uid).catch(() => ({})), d = new Date(), p = H.payHours(s, m.budget && m.budget.payday, t, d.getHours() * 60 + d.getMinutes());
        if (s.settings.company && s.settings.company >= t) return 'Pay is hidden while company mode is on.';
        const hrs = Math.round(p.paid / 6) / 10, rate = +s.settings.rate || 0, x3 = extras.store().x3[uid];
        const text = `This pay period (${H.fmtDate(p.from)} to ${H.fmtDate(H.addDays(p.until, -1))}): ${hrs} paid hours` + (rate ? `, about ${cash(p.gross)} before tax at $${rate}/hour` : '') + '.'
          + (p.ot ? ` ${H.fmtHours(p.ot)} of it is overtime.` : '') + (p.hol ? ` ${H.fmtHours(p.hol)} on a public holiday.` : '') + (p.holPay ? ` Public holiday pay ${cash(p.holPay)}.` : '') + (p.breaks ? ` ${H.fmtHours(p.breaks)} of unpaid breaks left out.` : '')
          + (rate ? '' : ' The hourly rate isn’t set in Home it yet, so only hours are known.') + (x3 && x3.ok && x3.data && x3.data.expected ? ` Budget it expects about ${cash(x3.data.expected)}${x3.data.payday ? ' on ' + H.fmtDate(x3.data.payday) : ''}.` : '');
        return { text, data: { from: p.from, until: p.until, paid_hours: hrs, overtime_hours: Math.round(p.ot / 6) / 10, holiday_hours: Math.round(p.hol / 6) / 10, holiday_pay: p.holPay, unpaid_break_hours: Math.round(p.breaks / 6) / 10, rate: rate || null, gross: rate ? p.gross : null } };
      } },
    { name: 'sleep_log', title: 'Sleep and bedtime', annotations: { readOnlyHint: true },
      description: 'The last nights from Home it’s sleep log (from Goodnight, or the bedroom screen going dark with everything off, to the alarm being stopped), whether each night started by the lights-out time, and tonight’s lights-out time for the next alarm. No watch involved: it is only what Home it saw.',
      inputSchema: { type: 'object', properties: { nights: { type: 'number', description: '1 to 14, default 7' } } },
      run(uid, a) {
        const s = stateOf(uid), n = Math.max(1, Math.min(14, Math.round(+a.nights || 7))), ni = H.sleepNights(s, n), nx = extras.nextAlarm(uid), lo = nx ? H.lightsOut(s, nx.at) : '';
        const line = x => `${H.fmtDate(x.d)}: in bed ${H.fmtTime(H.hhmm(new Date(x.bed).getHours() * 60 + new Date(x.bed).getMinutes()))}` + (x.mins ? `, ${H.fmtDur(x.mins)}` : ', no alarm stopped') + (x.onTime === true ? ', by lights-out' : x.onTime === false ? ', after lights-out' : '');
        return { text: (ni.length ? ni.map(line).join('\n') : 'No nights logged yet.') + (lo ? `\nTonight: lights out by ${tm(lo)} for the alarm at ${H.fmtTime(H.hhmm(new Date(nx.at).getHours() * 60 + new Date(nx.at).getMinutes()))}.` : ''), data: { nights: ni, goal_minutes: s.settings.sleepGoal, lights_out: lo || null } };
      } },
    { name: 'laptop_health', title: 'The Home it laptop', annotations: { readOnlyHint: true },
      description: 'The laptop all four apps run on: free disk space, temperature, how long it has been on, each app running or not and its version, the last daily backup and whether its copy off the laptop reads back. For checking that everything is fine; it changes nothing.',
      inputSchema: { type: 'object', properties: {} },
      async run(uid) {
        const x = await extras.health(uid), d = x.disk, word = { ok: 'running', down: 'not answering', key: 'not taking Home it’s key', unlinked: 'not linked', checking: 'being checked' };
        const t = x.backup.test;
        const text = [d ? `Disk: ${(d.free / 1e9).toFixed(1)} GB free of ${(d.total / 1e9).toFixed(0)} GB (${Math.round(d.used * 100)}% used).` : '', x.temp != null ? `Temperature: ${x.temp}°C.` : '', `On for ${H.fmtDur(Math.round(x.uptime / 60))}.`,
          'Apps: ' + x.apps.map(a => `${a.name} ${word[a.state] || a.state}${a.version ? ' (v' + a.version + ')' : ''}`).join(', ') + '.',
          `Backup: last daily copy ${x.backup.last || 'not yet'}; copy off the laptop ${x.backup.copyDir ? x.backup.copy : 'not set up (BACKUP_COPY_DIR)'}.` + (t ? ` Restore test ${H.fmtDate(H.ymd(new Date(t.at)))}: ${t.ok ? 'it read back' : 'failed, ' + t.why}.` : '')].filter(Boolean).join('\n');
        return { text, data: x };
      } }
  ];
};
