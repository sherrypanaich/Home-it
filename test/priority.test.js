// Priorities on to-dos and on Inbox ("Needs you") items: low, medium (nothing saved) and high.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../home.js');
const C = require('../commands.js');

let n = 0;
const NOW = new Date(2026, 11, 4, 10, 0).getTime(), T = '2026-12-04';
const ctx = (now = NOW) => ({ today: T, rid: p => p + 'x' + (++n), now });
const fresh = () => H.fix(H.blank());
const names = l => l.map(x => x.t);

test('a to-do is medium unless told otherwise, and the list shows high first, then medium, then low', () => {
  const s = fresh();
  H.apply(s, 'todo.add', { t: 'Laundry' }, ctx());
  H.apply(s, 'todo.add', { t: 'Return the hoodie', p: 'low' }, ctx());
  H.apply(s, 'todo.add', { t: 'Call the bank', p: 'High' }, ctx());
  H.apply(s, 'todo.add', { t: 'Book oil change', p: 'medium' }, ctx());
  H.apply(s, 'todo.add', { t: 'Pay rent', p: 'urgent' }, ctx());
  assert.deepEqual(s.lists.today.map(x => x.p), [undefined, 'low', 'high', undefined, 'high']);   // medium saves nothing
  assert.deepEqual(names(H.byPrio(s.lists.today)), ['Call the bank', 'Pay rent', 'Laundry', 'Book oil change', 'Return the hoodie']);
  assert.deepEqual(names(s.lists.today), ['Laundry', 'Return the hoodie', 'Call the bank', 'Book oil change', 'Pay rent']);   // the saved order is untouched
  assert.throws(() => H.apply(s, 'todo.add', { t: 'Nope', p: 'whenever' }, ctx()), /low, medium or high/);
  assert.equal(s.lists.today.length, 5);
});

test('a tap steps a to-do on (medium, high, low, medium); a named priority sets it; editing keeps or changes it', () => {
  const s = fresh();
  H.apply(s, 'todo.add', { t: 'Laundry' }, ctx());
  const x = s.lists.today[0], a = { list: 'today', id: x.id };
  assert.equal(H.apply(s, 'todo.prio', a, ctx()), 'High priority'); assert.equal(x.p, 'high');
  assert.equal(H.apply(s, 'todo.prio', a, ctx()), 'Low priority'); assert.equal(x.p, 'low');
  assert.equal(H.apply(s, 'todo.prio', a, ctx()), 'Medium priority'); assert.equal('p' in x, false);
  assert.equal(H.apply(s, 'todo.prio', { ...a, p: 'low' }, ctx()), 'Low priority');
  H.apply(s, 'todo.edit', { ...a, t: 'Laundry, darks' }, ctx()); assert.equal(x.p, 'low');   // not mentioned: kept
  H.apply(s, 'todo.edit', { ...a, t: 'Laundry, darks', p: 'high' }, ctx()); assert.equal(x.p, 'high');
  H.apply(s, 'todo.move', { ...a, to: 'shop' }, ctx()); assert.equal(s.lists.shop[0].p, 'high');   // it travels with the to-do
  assert.throws(() => H.apply(s, 'todo.prio', { list: 'shop', id: 'gone' }, ctx()), /gone/);
});

test('Needs you: high first, then medium, then low; inside each by due day, then newest', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Old one' }, ctx(NOW - 6000));
  H.apply(s, 'inbox.add', { t: 'Low but late', due: '2026-12-01', p: 'low' }, ctx(NOW - 5000));
  H.apply(s, 'inbox.add', { t: 'Due today', due: T }, ctx(NOW - 4000));
  H.apply(s, 'inbox.add', { t: 'High', p: 'high' }, ctx(NOW - 3000));
  H.apply(s, 'inbox.add', { t: 'Urgent the old way', hi: true }, ctx(NOW - 2000));
  H.apply(s, 'inbox.add', { t: 'New one' }, ctx(NOW - 1000));
  assert.deepEqual(names(H.inboxView(s, NOW, T).open), ['Urgent the old way', 'High', 'Due today', 'New one', 'Old one', 'Low but late']);
  const x = s.inbox.find(y => y.t === 'Old one');
  assert.equal(H.apply(s, 'inbox.prio', { id: x.id }, ctx()), 'High priority');
  assert.equal(H.inboxView(s, NOW, T).open[2].t, 'Old one');
  assert.equal(H.apply(s, 'inbox.prio', { id: x.id, p: 'medium' }, ctx()), 'Medium priority'); assert.equal('p' in x, false);
});

test('an assistant sending an item again keeps the priority you set, unless it sends one', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Reply to Maya', key: 'mail-1' }, ctx());
  H.apply(s, 'inbox.prio', { id: s.inbox[0].id, p: 'low' }, ctx());
  H.apply(s, 'inbox.add', { t: 'Reply to Maya about Saturday', key: 'mail-1' }, ctx());
  assert.equal(s.inbox[0].p, 'low');
  H.apply(s, 'inbox.add', { t: 'Reply to Maya about Saturday', key: 'mail-1', p: 'high' }, ctx());
  assert.equal(s.inbox[0].p, 'high');
});

test('an inbox item made into a to-do keeps its priority; older "urgent" items become high', () => {
  const s = fresh();
  H.apply(s, 'inbox.add', { t: 'Renew the plates', p: 'high' }, ctx());
  H.apply(s, 'inbox.todo', { id: s.inbox[0].id }, ctx());
  assert.equal(s.lists.today[0].p, 'high');
  const old = H.blank(); old.inbox = [{ id: 'i1', t: 'From before', at: 1, kind: 'todo', hi: true }, { id: 'i2', t: 'Odd', at: 2, kind: 'todo', p: 'purple' }];
  old.lists.today = [{ id: 't1', t: 'Odd to-do', d: false, p: 7 }];
  H.fix(old);
  assert.deepEqual(old.inbox.map(x => [x.p, x.hi]), [['high', undefined], [undefined, undefined]]);
  assert.equal('p' in old.lists.today[0], false);
});

test('voice: a priority said with a new to-do, and set on one that is there', () => {
  const lists = { lists: [{ key: 'today', name: 'To-do' }, { key: 'shop', name: 'Shopping' }] }, P = t => C.parse(C.norm(t), lists);
  for (const [t, what, p, list] of [
    ['add call the bank, high priority', 'call the bank', 'high', 'today'], ['add call the bank high priority', 'call the bank', 'high', 'today'],
    ['add milk to the shopping list low priority', 'milk', 'low', 'shop'], ['add milk to shopping as high priority', 'milk', 'high', 'shop'],
    ['remind me to call mom, it’s urgent', 'call mom', 'high', 'today'], ['add urgent call the landlord', 'call the landlord', 'high', 'today'],
    ['add a high priority to do call the bank', 'call the bank', 'high', 'today'], ['add laundry with medium priority', 'laundry', 'med', 'today']]) {
    const c = P(t); assert.deepEqual([c.kind, c.t, c.p, c.list], ['todo', what, p, list], t + ' -> ' + JSON.stringify(c));
  }
  // nothing said about priority: nothing set, and a word like "important" inside the to-do stays in it
  assert.equal('p' in P('remind me to call mom'), false);
  assert.deepEqual([P('add buy something important').t, P('add buy something important').p], ['buy something important', undefined]);
  for (const [t, what, p] of [['make laundry low priority', 'laundry', 'low'], ['set call the bank to high priority', 'call the bank', 'high'],
    ['mark return the hoodie as urgent', 'return the hoodie', 'high'], ['laundry is medium priority', 'laundry', 'med']]) {
    const c = P(t); assert.deepEqual([c.kind, c.t, c.p], ['prio', what, p], t + ' -> ' + JSON.stringify(c));
  }
  // the lights still hear their own sentences
  for (const t of ['make it brighter', 'set the lights to low', 'make the lights blue']) assert.equal(P(t).kind, 'lights', t);
});
