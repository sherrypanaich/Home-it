// v2.19.1: a light schedule doesn't switch lights on while Away mode says nobody is home, and every run is logged.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('light schedules: skipped when nobody is home, "off" still runs, each run logged', () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'home-it-morning-'));
  fs.writeFileSync(path.join(DIR, 'lights.json'), JSON.stringify({ u: { bulbs: [{ mac: 'a8bb50000001', ip: '10.0.0.5', name: 'Lamp', room: 'Bedroom' }],
    schedules: [{ id: 'on1', at: '06:30', days: [0, 1, 2, 3, 4, 5, 6], target: 'room:Bedroom', act: 'on' },
      { id: 'off1', at: '06:30', days: [0, 1, 2, 3, 4, 5, 6], target: 'all', act: 'off' }], sleep: null } }));
  const sent = [], lines = [];
  const wiz = { set: async () => ({}), get: async () => ({ on: false }), find: async () => [], SCENES: {} };
  const L = require('../lights')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, wiz, now: () => new Date(2026, 11, 14, 6, 30, 5), log: m => lines.push(m) });
  let away = true;
  L.skipWhen(uid => away);
  L.runSchedules();
  assert.ok(lines.some(l => /06:30 \(on, room:Bedroom\): skipped/.test(l)), lines.join('\n'));
  assert.ok(lines.some(l => /06:30 \(off, all\): ran/.test(l)), 'turning lights off always runs');
  L.stop();
  // at home: it runs
  lines.length = 0; away = false;
  const L2 = require('../lights')({ DATA_DIR: DIR, readBody: null, send: null, changed: () => {}, wiz, now: () => new Date(2026, 11, 15, 6, 30, 5), log: m => lines.push(m) });
  L2.skipWhen(uid => away);
  L2.runSchedules();
  assert.ok(lines.some(l => /06:30 \(on, room:Bedroom\): ran/.test(l)), lines.join('\n'));
  L2.stop();
});
