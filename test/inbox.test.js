// The Inbox (things an assistant sends that need the person) and the bills list. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../home.js');

const T = '2026-12-03';
const NOW = new Date(2026, 11, 3, 10, 0).getTime();   // Thursday 10 AM, local time
const ctx = (now = NOW) => ({ today: T, now, rid: p => p + Math.random().toString(36).slice(2, 10) });
const fresh = () => H.fix(H.blank());

test('adding: checks what comes in, and the same key updates instead of adding twice', () => {
  const s = fresh();
  assert.equal(H.apply(s, 'inbox.add', { t: '  Reply to   Maya ', kind: 'reply', who: 'Maya', key: 'gmail:1' }, ctx()), 'Added to your inbox');
  assert.equal(s.inbox[0].t, 'Reply to Maya'); assert.equal(s.inbox[0].kind, 'reply');
  assert.equal(H.apply(s, 'inbox.add', { t: 'Reply to Maya about Saturday', kind: 'reply', key: 'gmail:1', due: T }, ctx()), 'Updated in your inbox');
  assert.equal(s.inbox.length, 1); assert.equal(s.inbox[0].due, T);
  assert.throws(() => H.apply(s, 'inbox.add', { t: '' }, ctx()), /Say what/);
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'x', kind: 'spam' }, ctx()), /Kind is/);
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'x', url: 'javascript:alert(1)' }, ctx()), /https/);
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'x', due: 'Friday' }, ctx()), /due day/);
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'x', amt: -5 }, ctx()), /amount/);
  assert.equal(H.apply(s, 'inbox.add', { t: 'Plain' }, ctx()), 'Added to your inbox');
  assert.equal(s.inbox[0].kind, 'todo');
});

test('a finished item with the same key stays finished unless reopen is asked for', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Reply to Sam', key: 'k' }, ctx());
  H.apply(s, 'inbox.done', { id: s.inbox[0].id }, ctx());
  H.apply(s, 'inbox.add', { t: 'Reply to Sam', key: 'k' }, ctx());
  assert.ok(s.inbox[0].done);
  H.apply(s, 'inbox.add', { t: 'Reply to Sam again', key: 'k', reopen: true }, ctx());
  assert.equal(s.inbox[0].done, undefined);
});

test('done, snooze and order: urgent first, then by due day, then newest', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Old one' }, ctx(NOW - 5000));
  H.apply(s, 'inbox.add', { t: 'Due Friday', due: '2026-12-04' }, ctx(NOW - 4000));
  H.apply(s, 'inbox.add', { t: 'Late', due: '2026-12-01' }, ctx(NOW - 3000));
  H.apply(s, 'inbox.add', { t: 'Urgent', hi: true }, ctx(NOW - 2000));
  H.apply(s, 'inbox.add', { t: 'New one' }, ctx(NOW - 1000));
  let v = H.inboxView(s, NOW, T);
  assert.deepEqual(v.open.map(x => x.t), ['Urgent', 'Late', 'Due Friday', 'New one', 'Old one']);
  assert.equal(v.late, 1);
  const id = s.inbox.find(x => x.t === 'Late').id;
  assert.equal(H.apply(s, 'inbox.snooze', { id, until: 'tomorrow' }, ctx()), 'Back tomorrow at 8 AM');
  v = H.inboxView(s, NOW, T);
  assert.equal(v.open.length, 4); assert.equal(v.snoozed[0].t, 'Late');
  assert.equal(H.inboxView(s, new Date(2026, 11, 4, 8, 1).getTime(), '2026-12-04').open.length, 5, 'it comes back by itself');
  assert.equal(H.apply(s, 'inbox.snooze', { id }, ctx()), 'Back in your inbox');
  assert.equal(H.apply(s, 'inbox.done', { id }, ctx()), 'Done');
  assert.equal(H.inboxView(s, NOW, T).done.length, 1);
  assert.equal(H.apply(s, 'inbox.done', { id }, ctx()), 'Back in your inbox');
  H.apply(s, 'inbox.done', { id }, ctx());
  assert.equal(H.apply(s, 'inbox.clear', {}, ctx()), 'Cleared 1');
  assert.equal(s.inbox.length, 4);
});

test('snooze times are in the person’s own time', () => {
  const at = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi).getTime(), now = new Date(NOW);
  assert.equal(H.snoozeUntil('hour', now), NOW + 3600e3);
  assert.equal(H.snoozeUntil('evening', now), at(2026, 12, 3, 18, 0));
  assert.equal(H.snoozeUntil('evening', new Date(2026, 11, 3, 19, 0)), at(2026, 12, 4, 18, 0));
  assert.equal(H.snoozeUntil('tomorrow', now), at(2026, 12, 4, 8, 0));
  assert.equal(H.snoozeUntil('week', now), at(2026, 12, 7, 8, 0));
  assert.equal(H.snoozeUntil('2026-12-10', now), at(2026, 12, 10, 8, 0));
  assert.equal(H.snoozeUntil('2026-12-10T14:30', now), at(2026, 12, 10, 14, 30));
  assert.throws(() => H.snoozeUntil('2026-12-01', now), /passed/);
  assert.throws(() => H.snoozeUntil('2027-06-01', now), /three months/);
  assert.throws(() => H.snoozeUntil('soon', now), /until when/);
});

test('an item becomes a to-do, and finished ones are kept for a week', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Call the bank', due: T, time: '15:00' }, ctx());
  assert.equal(H.apply(s, 'inbox.todo', { id: s.inbox[0].id }, ctx()), 'Moved to To-do');
  assert.deepEqual([s.lists.today[0].t, s.lists.today[0].due], ['Call the bank', '15:00']);
  assert.ok(s.inbox[0].done);
  s.inbox[0].done = new Date('2026-11-20T12:00:00Z').getTime(); s.day = '';
  H.normalize(s, T);
  assert.equal(s.inbox.length, 0);
});

test('a full inbox makes room by dropping the oldest finished item', () => {
  const s = fresh();
  for (let i = 0; i < H.INBOX_MAX; i++) H.apply(s, 'inbox.add', { t: 'Item ' + i }, ctx());
  assert.throws(() => H.apply(s, 'inbox.add', { t: 'One more' }, ctx()), /full/);
  H.apply(s, 'inbox.done', { id: s.inbox[10].id }, ctx());
  H.apply(s, 'inbox.add', { t: 'One more' }, ctx());
  assert.equal(s.inbox.length, H.INBOX_MAX); assert.equal(s.inbox[0].t, 'One more');
});

test('bills: Budget it’s list and Inbox bills together, soonest first, without doubles', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Hydro bill', kind: 'bill', amt: 84.12, due: '2026-12-08' }, ctx());
  H.apply(s, 'inbox.add', { t: 'Car insurance', kind: 'bill', amt: 160, due: '2026-12-05' }, ctx());
  const budget = [{ name: 'Rent', amount: 1200, due: '2027-01-01', paid: true }, { name: 'Netflix', amount: 16.49, due: '2026-12-04', sub: true },
    { name: 'Hydro One', amount: 84, due: '2026-12-07' }, { name: 'Gym', amount: 50, due: '2027-03-01', sub: true, every: 'year' }, { name: 'Bad', amount: 'x', due: '2026-12-04' }];
  const rows = H.billList(s, budget, T);
  assert.deepEqual(rows.map(b => [b.n, b.days, b.src]), [['Netflix', 1, 'budget'], ['Car insurance', 2, 'inbox'], ['Hydro One', 4, 'budget'], ['Rent', 29, 'budget']]);
  assert.equal(H.billNext(rows).line, 'Netflix $16.49 due tomorrow');
  assert.equal(H.billNext(rows.filter(b => b.n !== 'Netflix')).line, 'Car insurance $160 due Saturday');
  assert.equal(H.billNext([{ n: 'Rent', a: 1200, due: '2026-12-20', days: 17 }]), null);
  assert.equal(Math.round(H.subsMonthly(budget) * 100), Math.round((16.49 + 50 / 12) * 100));
});

test('Budget it’s bills are read from data, or from its sentences when it is older', () => {
  const data = H.parseBills('', { bills: [{ name: 'Rent', amount: 1200, due: '2026-12-01', paid: false }, { name: '', amount: 1, due: '2026-12-01' }] });
  assert.deepEqual(data.map(b => b.name), ['Rent']);
  const txt = H.parseBills('"Rent": $1,200.00 a month, due 2026-12-01\n"Phone": about $55.20 a month, paid this month, next 2027-01-04\n"Netflix": $16.49 a month, due 2026-12-10 (subscription)\n\nSubscriptions cost $197.88 a year.');
  assert.deepEqual(txt.map(b => [b.name, b.amount, b.due, b.paid, b.sub, b.varies]), [['Rent', 1200, '2026-12-01', false, false, false], ['Phone', 55.2, '2027-01-04', true, false, true], ['Netflix', 16.49, '2026-12-10', false, true, false]]);
  // bills every 2 weeks (biweekly) or every week keep how often they come, and count 26 or 52 times a year
  const two = H.parseBills('', { bills: [{ name: 'Car loan', amount: 210, due: '2026-12-11', every: '2weeks', sub: true }, { name: 'Daycare', amount: 100, due: '2026-12-08', every: 'week' }, { name: 'Odd', amount: 1, due: '2026-12-08', every: 'daily' }] });
  assert.deepEqual(two.map(b => b.every), ['2weeks', 'week', 'month']);
  assert.equal(Math.round(H.subsMonthly(two)), Math.round(210 * 26 / 12));
  const said = H.parseBills('"Car loan": $210.00 every 2 weeks, just paid, next 2026-12-11\n"Daycare": $100.00 a week, late, was due 2026-12-01');
  assert.deepEqual(said.map(b => [b.name, b.every, b.paid, b.due]), [['Car loan', '2weeks', true, '2026-12-11'], ['Daycare', 'week', false, '2026-12-01']]);
});

test('a bill every 2 weeks that was just paid still shows its next payment (car loan paid Dec 7, next Dec 21)', () => {
  const s = fresh(), t = '2026-12-10';
  const budget = H.parseBills('', { bills: [{ name: 'Car loan', amount: 232.66, due: '2026-12-21', paid: true, every: '2weeks' }, { name: 'Daycare', amount: 100, due: '2026-12-14', paid: true, every: 'week' },
    { name: 'Rent', amount: 1200, due: '2027-01-01', paid: true }, { name: 'Fido', amount: 53.11, due: '2026-12-20' }] });
  const rows = H.billList(s, budget, t, 30).filter(b => !b.paid);
  // rent paid this month is due again Jan 1, which isn't paid yet (it used to stay hidden until the 1st)
  assert.deepEqual(rows.map(b => [b.n, b.due, b.lastPaid]), [['Daycare', '2026-12-14', true], ['Fido', '2026-12-20', false], ['Car loan', '2026-12-21', true], ['Rent', '2027-01-01', true]]);
  // the same from the older sentence answer
  const said = H.billList(s, H.parseBills('"Car loan": $232.66 every 2 weeks, just paid, next 2026-12-21'), t, 14).filter(b => !b.paid);
  assert.deepEqual(said.map(b => [b.n, b.a, b.days]), [['Car loan', 232.66, 11]]);
});

test('due labels', () => {
  assert.equal(H.dueLabel('2026-12-01', T), 'late');
  assert.equal(H.dueLabel(T, T), 'today');
  assert.equal(H.dueLabel('2026-12-04', T), 'tomorrow');
  assert.equal(H.dueLabel('2026-12-07', T), 'Monday');
  assert.equal(H.dueLabel('2026-12-20', T), 'Dec 20');
});

test('what needs you in Split it and Budget it: read from their data, or from an older Split it’s sentences', () => {
  // Split it 2.5 and later send the list as data
  const data = { payments: [{ from: 'Ben', amount: 12.5, date: T, group: 'Maple St' }, { from: '', amount: 'x', date: 'soon' }], bills: [{ title: 'Hydro', date: '2026-12-01', group: 'Maple St' }],
    chores: [{ title: 'Bins out', due: '2026-12-04', group: 'Maple St' }, { title: 'Dishes', due: '2026-12-01', group: 'Maple St' }, null, 'x'] };
  assert.deepEqual(H.appNeeds('split', 'ignored when there is data', data, T), [
    { app: 'split', kind: 'pay', t: 'Confirm $12.50 from Ben', note: 'They say they paid you today · Maple St' },
    { app: 'split', kind: 'pay', t: 'Confirm money from someone', note: 'They say they paid you' },
    { app: 'split', kind: 'bill', t: 'Type in the Hydro amount', note: 'The bill for Tue Dec 1 · Maple St' },
    { app: 'split', kind: 'chore', t: 'Bins out', note: 'Your turn, due tomorrow · Maple St' },
    { app: 'split', kind: 'chore', t: 'Dishes', note: 'Your turn, was due Tue Dec 1 · Maple St' }]);
  // Split it before 2.5: the same three kinds of line, with names in quotes
  const said = ['Confirm: Ben says they paid you $1,250.00 on 2026-12-03 ["Maple St"]. Use confirm_payment once the money is in.',
    'Confirm: Maya says they paid you $5.00 on 2026-12-02. Use confirm_payment once the money is in.',
    'Bill amount needed: "Hydro \\"main\\" bill" for 2026-12-01 ["Maple St"], you pay. Use fill_bill_amount with the amount on the bill.',
    'Chore: "Bins out" is your turn, due 2026-12-04 ["Maple, \\"St\\""]. Use chore_done when it’s done.', 'Something new that this Home it doesn’t know'].join('\n');
  assert.deepEqual(H.appNeeds('split', said, null, T).map(x => [x.kind, x.t, x.note]), [
    ['pay', 'Confirm $1,250.00 from Ben', 'They say they paid you today · Maple St'], ['pay', 'Confirm $5.00 from Maya', 'They say they paid you Wed Dec 2'],
    ['bill', 'Type in the Hydro "main" bill amount', 'The bill for Tue Dec 1 · Maple St'], ['chore', 'Bins out', 'Your turn, due tomorrow · Maple, "St"']]);
  assert.deepEqual(H.appNeeds('split', 'Nothing needs you right now.', null, T), []);
  assert.deepEqual(H.appNeeds('split', '', { count: 0, payments: [], bills: [], chores: [] }, T), []);
  // charges moved over from Budget it to divide later come as one row
  const moved = [{ id: 'a', title: 'Costco', amount: 84.6, date: T }, { id: 'b', title: 'Pizza', amount: 30, date: T }];
  assert.deepEqual(H.appNeeds('split', '', { toSplit: moved.slice(0, 1), payments: [], bills: [], chores: [] }, T), [{ app: 'split', kind: 'tosplit', t: 'Split Costco', note: '$84.60 · Waiting in To split' }]);
  assert.deepEqual(H.appNeeds('split', '', { toSplit: moved, payments: [], bills: [], chores: [] }, T).map(x => [x.t, x.note]), [['Split 2 charges', 'Waiting in To split']]);
  // Budget it: new charges and its alerts. A budget that is over isn't a thing to do (the overspend carries over), so it isn't shown. Bills stay in the bills list.
  const b = { newCharges: 4, budgets: [{ name: 'Fun', state: 'over', left: -15.5 }, { name: 'Groceries', state: 'near', left: 20 }], alerts: [{ kind: 'big', title: '$412.00 at Costco' }, { kind: 'low', title: 'Chequing is running low' }],
    billsSoon: [{ name: 'Rent', amount: 1200, due: T }] };
  assert.deepEqual(H.appNeeds('budget', '', b, T).map(x => [x.app, x.kind, x.t, x.note]), [['budget', 'charges', 'Check 4 new charges', 'From your bank'],
    ['budget', 'alert', 'Big charge: $412.00 at Costco', ''], ['budget', 'alert', 'Chequing is running low', '']]);
  assert.deepEqual(H.appNeeds('budget', '', { newCharges: 1, budgets: [], alerts: [] }, T).map(x => x.t), ['Check 1 new charge']);
  // anything odd is left out, never shown raw, and the list stays short
  assert.deepEqual(H.appNeeds('budget', 'Nothing needs the person right now.', null, T), []);
  assert.deepEqual(H.appNeeds('budget', '', { newCharges: 'lots', budgets: 'x', alerts: [{ title: '' }, 7] }, T), []);
  assert.deepEqual(H.appNeeds('other', said, data, T), []);
  assert.equal(H.appNeeds('split', '', { payments: Array.from({ length: 40 }, (x, i) => ({ from: 'P' + i, amount: 1, date: T })) }, T).length, 12);
  assert.ok(H.appNeeds('split', '', { chores: [{ title: 'x'.repeat(500), due: T, group: 'g'.repeat(500) }] }, T).every(x => x.t.length <= 80 && x.note.length <= 130));
});
