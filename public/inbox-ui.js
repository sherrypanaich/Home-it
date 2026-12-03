// The Inbox page (things that need you, mostly sent by your assistant) and the Bills list, shared by the big screen and the phone.
// InboxUI.init({ op, toast, esc, phone, state, money, now }), then InboxUI.needs(), InboxUI.bills(), InboxUI.click(e), InboxUI.submit(e).
//   op(name, args, quiet) makes a change; state() is the person's Home it; money() is what /api/money said; now() is a Date.
// Home it does no thinking here: what shows up is what the assistant (or you) sent. You tick it off, snooze it or make it a to-do.
(function(){
  'use strict';
  var o = null, H = window.H, openId = '', showDone = false;
  var ICON = {
    reply: '<svg viewBox="0 0 24 24"><path d="M10 8V4l-7 7 7 7v-4c5 0 8.5 1.5 11 5-1-5-4-10-11-11z"/></svg>',
    todo: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
    remind: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    bill: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>'
  };
  var css = '.ib{display:flex;flex-direction:column;gap:0;min-width:0}'
    + '.ib-add{display:flex;gap:8px;margin-bottom:8px}.ib-add input{flex:1;min-width:0}'
    + '.ib-l{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}'
    + '.ib-i{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:start;border-top:1.5px solid var(--line);padding:10px 0}'
    + '.ib-l > .ib-i:first-child{border-top:0;padding-top:2px}'
    + '.ib-x{width:46px;height:46px;border-radius:12px;border:2.5px solid var(--edge);background:var(--surface);display:grid;place-items:center;padding:0;color:var(--ink)}'
    + '.ib-x svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;opacity:0}'
    + '.ib-x[aria-pressed="true"]{background:var(--good,#16A765);border-color:var(--good,#16A765);color:#fff}.ib-x[aria-pressed="true"] svg{opacity:1}'
    + '.ib-t{min-width:0;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:0;display:flex;flex-direction:column;gap:2px;cursor:pointer}'
    + '.ib-t b{font-weight:800;font-size:1.05rem;line-height:1.25}'
    + '.ib-t .k{display:inline-flex;align-items:center;gap:5px;font-size:.76rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--kc,var(--muted))}'
    + '.ib-t .k svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}'
    + '.ib-t small{font-size:.88rem;font-weight:600;color:var(--muted);line-height:1.3}'
    + '.ib-t .nt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.ib-i.open .ib-t .nt{display:block;-webkit-line-clamp:none}'
    + '.ib-d{font-size:.84rem;font-weight:800;white-space:nowrap;border-radius:999px;padding:3px 10px;background:var(--surface2);align-self:center}'
    + '.ib-d.late{background:var(--bad,#E23D3D);color:#fff}.ib-d.today{background:var(--hl,#FFD23F);color:var(--hl-ink,#14112A)}'
    + '.ib-i.hi .ib-t b::before{content:"!";display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--bad,#E23D3D);color:#fff;font-size:.8rem;margin-right:7px;vertical-align:2px}'
    + '.k-reply{--kc:#2D5BFF}.k-todo{--kc:#16A765}.k-remind{--kc:#C98A00}.k-bill{--kc:#E0458B}.k-info{--kc:#8B5CF6}'
    + '.ib-i.done .ib-t b{text-decoration:line-through;opacity:.55}.ib-i.done .ib-t small,.ib-i.done .ib-t .k{opacity:.55}'
    + '.ib-more{grid-column:2/-1;display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}'
    + '.ib-more button,.ib-more a{border:2px solid var(--edge);border-radius:999px;padding:6px 14px;min-height:44px;font-weight:800;background:var(--surface2);color:var(--ink);font-size:.92rem;text-decoration:none;display:inline-flex;align-items:center}'
    + '.ib-more .sep{flex-basis:100%;height:0}.ib-more .rm{background:none;border-style:dashed}'
    + '.ib-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0 2px;font-size:.84rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}'
    + '.ib-h button{border:2px solid var(--edge);border-radius:999px;padding:4px 12px;min-height:40px;font-weight:800;background:var(--surface2);color:var(--ink);text-transform:none;letter-spacing:0}'
    + '.ib-empty{margin:auto;padding:24px 8px;text-align:center;display:flex;flex-direction:column;gap:6px;color:var(--muted);font-weight:700;max-width:380px}.ib-empty b{color:var(--ink);font-size:1.15rem;font-weight:800}'
    + '.bl-st{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}'
    + '.bl-st div{border:2.5px solid var(--edge);border-radius:12px;padding:8px 12px;background:var(--surface2);display:flex;flex-direction:column}'
    + '.bl-st small{font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.bl-st b{font-size:1.6rem;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.15}.bl-st span{font-size:.84rem;font-weight:600;color:var(--muted)}'
    + '.bl-r{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;align-items:center;border-top:1.5px solid var(--line);padding:8px 0;font-weight:700;min-height:52px}'
    + '.bl-r:first-of-type{border-top:0}.bl-r > span{min-width:0}.bl-r b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bl-r small{display:block;font-size:.84rem;color:var(--muted);font-weight:600}'
    + '.bl-r .amt{font-weight:800;font-variant-numeric:tabular-nums;text-align:right}'
    + '.bl-r .pl{font-size:.8rem;font-weight:800;border-radius:999px;padding:3px 10px;background:var(--surface2);white-space:nowrap}.bl-r .pl.good{background:var(--good,#16A765);color:#fff}.bl-r .pl.late{background:var(--bad,#E23D3D);color:#fff}.bl-r .pl.soon{background:var(--hl,#FFD23F);color:var(--hl-ink,#14112A)}'
    + '.bl-r button.pl{border:2px solid var(--edge);min-height:40px;padding:4px 12px;color:var(--ink)}'
    + '.bl-r.paid{opacity:.6}'
    + 'form.ib-add{flex-direction:row!important;align-items:stretch}'
    + '@media (max-width:600px){.ib-i{grid-template-columns:auto minmax(0,1fr)}.ib-d{grid-column:2;justify-self:start;order:3}.ib-x{width:42px;height:42px}.ib-more{grid-column:1/-1}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function esc(s){ return o.esc(s); }
  function S(){ return o.state(); }
  function today(){ return H.ymd(o.now()); }
  function ago(at){ var m = Math.max(0, Math.round((o.now().getTime() - at) / 60e3)); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : m < 2880 ? 'yesterday' : H.fmtDate(H.ymd(new Date(at))); }
  function view(){ return H.inboxView(S(), o.now().getTime(), today()); }
  // Money is private: while Company is on, or Budget it isn't linked, only bills sent to the Inbox show.
  function hidden(){ var m = o.money() || {}; return !!m.hidden; }
  function billRows(ahead){ var m = o.money() || {}; return H.billList(S(), hidden() ? [] : m.budget && m.budget.bills, today(), ahead || 35); }

  // ---------- what needs you ----------
  function dueHtml(x){
    if (!x.due) return '';
    var l = H.dueLabel(x.due, today()), cls = l === 'late' ? ' late' : l === 'today' ? ' today' : '';
    return '<span class="ib-d' + cls + '">' + esc(l === 'late' ? 'Late' : l.charAt(0).toUpperCase() + l.slice(1)) + (x.time && l !== 'late' ? ' ' + H.fmtTime(x.time, true) : '') + '</span>';
  }
  function item(x, mode){
    var done = mode === 'done', open = openId === x.id, meta = [];
    if (x.who) meta.push(x.who);
    if (x.amt != null) meta.push(H.cents(x.amt));
    if (mode === 'snoozed') meta.push('back ' + H.whenBack(x.snooze, o.now()));
    else meta.push((x.from ? 'from ' + x.from + ', ' : '') + ago(x.at));
    var h = '<li class="ib-i k-' + x.kind + (x.hi && !done ? ' hi' : '') + (done ? ' done' : '') + (open ? ' open' : '') + '">'
      + '<button class="ib-x" data-ibdone="' + esc(x.id) + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Not done: ' : x.kind === 'bill' ? 'Paid: ' : 'Done: ') + esc(x.t) + '"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>'
      + '<button class="ib-t" data-ibopen="' + esc(x.id) + '" aria-expanded="' + open + '"><span class="k">' + ICON[x.kind] + esc(H.KIND_NAMES[x.kind]) + '</span><b>' + esc(x.t) + '</b>'
      + (x.note ? '<small class="nt">' + esc(x.note) + '</small>' : '') + '<small>' + esc(meta.join(' · ')) + '</small></button>'
      + (done ? '' : dueHtml(x));
    if (open){
      h += '<div class="ib-more">';
      if (done) h += '<button data-ibdone="' + esc(x.id) + '">Put it back</button>';
      else {
        if (mode === 'snoozed') h += '<button data-ibsz="' + esc(x.id) + '" data-v="">Bring it back now</button>';
        else [['hour', 'In an hour'], ['evening', 'This evening'], ['tomorrow', 'Tomorrow'], ['week', 'Next week']].forEach(function(p){ h += '<button data-ibsz="' + esc(x.id) + '" data-v="' + p[0] + '">' + p[1] + '</button>'; });
        h += '<span class="sep"></span><button data-ibtodo="' + esc(x.id) + '">Make it a to-do</button>';
      }
      if (x.url && o.phone) h += '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">Open link</a>';
      h += '<button class="rm" data-ibrm="' + esc(x.id) + '">Remove</button></div>';
    }
    return h + '</li>';
  }
  // The whole "Needs you" list: an add box, what's open, then snoozed, then (on request) what was done this week.
  function needs(){
    var v = view(), h = '<div class="ib"><form class="ib-add" data-ibadd><input class="kb" type="text" maxlength="140" placeholder="Add something to handle" aria-label="Add something to handle" autocomplete="off"><button class="btn primary" type="submit">Add</button></form>';
    if (!v.open.length) h += '<div class="ib-empty"><b>' + (v.done.length ? 'All handled!' : 'Nothing needs you') + '</b><span>' + (v.done.length ? v.done.length + ' done this week.' : 'Things to reply to, bills and reminders show up here when your assistant sends them. You can add your own too.') + '</span></div>';
    else h += '<ul class="ib-l">' + v.open.map(function(x){ return item(x, 'open'); }).join('') + '</ul>';
    if (v.snoozed.length) h += '<div class="ib-h"><span>Snoozed · ' + v.snoozed.length + '</span></div><ul class="ib-l">' + v.snoozed.map(function(x){ return item(x, 'snoozed'); }).join('') + '</ul>';
    if (v.done.length) h += '<div class="ib-h"><span>Done this week · ' + v.done.length + '</span><span><button data-ibshow>' + (showDone ? 'Hide' : 'Show') + '</button>' + (showDone ? ' <button data-ibclear>Clear</button>' : '') + '</span></div>'
      + (showDone ? '<ul class="ib-l">' + v.done.map(function(x){ return item(x, 'done'); }).join('') + '</ul>' : '');
    return h + '</div>';
  }

  // ---------- bills ----------
  function when(b){ return b.days < 0 ? 'Late' : b.days === 0 ? 'Today' : b.days === 1 ? 'Tomorrow' : b.days < 7 ? H.DAYS_LONG[H.dow(b.due)] : H.fmtDate(b.due).replace(/^\S+ /, ''); }
  function bills(){
    var m = o.money() || {}, rows = billRows(35), week = 0, subs = hidden() ? 0 : H.subsMonthly(m.budget && m.budget.bills), linked = !!(m.budget && m.budget.ok), h = '';
    rows.forEach(function(b){ if (!b.paid && b.days <= 7 && b.a != null) week += b.a; });
    if (hidden()) h += '<div class="ib-empty"><b>Hidden while you have company</b><span>Bills from Budget it come back tomorrow, or when you switch Company off.</span></div>';
    if (!hidden() && (rows.length || linked)) h += '<div class="bl-st"><div><small>Due in 7 days</small><b>' + H.cents(Math.round(week * 100) / 100) + '</b><span>' + rows.filter(function(b){ return !b.paid && b.days <= 7; }).length + ' bills</span></div>'
      + '<div><small>Subscriptions</small><b>' + (subs ? H.cents(Math.round(subs * 100) / 100) : '–') + '</b><span>' + (subs ? 'a month, ' + H.money(subs * 12) + ' a year' : linked ? 'none found' : 'link Budget it') + '</span></div></div>';
    rows.forEach(function(b){
      var pill = b.paid ? '<span class="pl good">Paid</span>' : b.src === 'inbox' ? '<button class="pl" data-ibdone="' + esc(b.id) + '">Paid?</button>'
        : '<span class="pl' + (b.days < 0 ? ' late' : b.days <= 2 ? ' soon' : '') + '">' + when(b) + '</span>';
      h += '<div class="bl-r' + (b.paid ? ' paid' : '') + '"><span><b>' + esc(b.n) + '</b><small>' + (b.paid ? 'Next ' + when(b).toLowerCase() : b.src === 'inbox' ? when(b) + ' · from your Inbox' : (b.sub ? 'Subscription' : b.every === 'year' ? 'Once a year' : 'Every month')) + (b.varies ? ' · about' : '') + '</small></span>'
        + '<span class="amt">' + (b.a != null ? H.cents(b.a) : '') + '</span>' + pill + '</div>';
    });
    if (!rows.length && !hidden()) h += '<div class="ib-empty"><b>No bills coming up</b><span>' + (linked ? 'Budget it hasn’t found bills due in the next five weeks.' : 'Link Budget it to see the bills and subscriptions it finds. Your assistant can also send bills here.') + '</span></div>';
    return h;
  }
  // For Home: how many things need you, and the next bill this week ("Rent $1,200 due Friday").
  function summary(){ var v = view(); return { open: v.open.length, late: v.late, hi: v.open.filter(function(x){ return x.hi; }).length, bill: H.billNext(billRows(7)) }; }

  // ---------- taps ----------
  function click(e){
    var b = e.target.closest('[data-ibdone],[data-ibopen],[data-ibsz],[data-ibtodo],[data-ibrm],[data-ibshow],[data-ibclear]'); if (!b) return false;
    var d = b.dataset, x;
    if (d.ibopen != null){ openId = openId === d.ibopen ? '' : d.ibopen; o.onChange(); return true; }
    if (d.ibshow != null){ showDone = !showDone; o.onChange(); return true; }
    if (d.ibclear != null){ o.op('inbox.clear', {}); return true; }
    if (d.ibdone){ x = find(d.ibdone); if (openId === d.ibdone) openId = ''; o.op('inbox.done', { id: d.ibdone }, !!(x && !x.done)).then(function(){ if (x && !x.done){ var y = find(x.id); if (y && y.done) o.toast(x.kind === 'bill' ? 'Marked paid' : 'Done', function(){ o.op('inbox.done', { id: x.id }, true); }); } }); return true; }
    if (d.ibsz){ openId = ''; o.op('inbox.snooze', { id: d.ibsz, until: d.v || '' }); return true; }
    if (d.ibtodo){ openId = ''; o.op('inbox.todo', { id: d.ibtodo, list: 'today' }); return true; }
    if (d.ibrm){ x = find(d.ibrm); openId = ''; o.op('inbox.del', { id: d.ibrm }, true).then(function(){ if (x) o.toast('Removed “' + x.t + '”', function(){ restore(x); }); }); return true; }
    return false;
  }
  function find(id){ return (S().inbox || []).filter(function(y){ return y.id === id; })[0]; }
  function restore(x){ o.op('inbox.add', { t: x.t, kind: x.kind, note: x.note, from: x.from, who: x.who, url: x.url, due: x.due, time: x.time, amt: x.amt, hi: x.hi, key: x.key }, true); }
  function submit(e){
    var f = e.target.closest('[data-ibadd]'); if (!f) return false;
    e.preventDefault();
    var inp = f.querySelector('input'), t = inp.value.trim(); if (!t){ inp.focus(); return true; }
    inp.value = ''; o.op('inbox.add', { t: t, kind: 'todo', from: '' }, true);
    return true;
  }
  // true while someone is typing in the add box, so the page isn't redrawn under them
  function typing(){ var a = document.activeElement; return !!(a && a.closest && a.closest('[data-ibadd]')); }

  window.InboxUI = { init: function(opts){ o = opts; }, needs: needs, bills: bills, summary: summary, click: click, submit: submit, typing: typing };
})();
