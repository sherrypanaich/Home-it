// v2.18.0 look pass: Warmth and Run time save on a tap, and the Inbox is messages from assistants beside her lists.
// These read the page's source, so they run anywhere. Run with: node --test test/look-pass-v2180.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const JS = pub('screen.js'), CSS = pub('screen.css');
const between = (a, b) => { const i = JS.indexOf(a); assert.ok(i >= 0, 'not found: ' + a); return JS.slice(i, JS.indexOf(b, i + a.length)); };

test('Warmth and Run time on Settings, Car are saved the moment one is tapped', () => {
  const f = between('    f: function(t, d){', '    step: function');
  assert.match(f, /d\.k === 'cwarm' \|\| d\.k === 'cextra'/);
  assert.match(f, /post\('api\/car\/prefs', cb\)\.then\(refreshCar/);
  // the choice shown comes from the saved prefs, and the note says what a start does right now
  assert.match(JS, /segHtml\('cwarm', \[\['-2', 'Cooler'\], \['0', 'Normal'\], \['2', 'Warmer'\]\], String\(p\.warmer \|\| 0\)/);
  assert.match(JS, /'Right now: ' \+ CAR\.plan\.minutes \+ ' min to ' \+ CAR\.plan\.temp/);
});

test('the Inbox is messages from assistants, then her lists behind a switch; bills stay on Money', () => {
  const p = between('  function pInbox(){', '\n  // Weather:');
  assert.match(p, /From your assistants/);
  assert.match(p, /data-act="iblist"/);
  assert.match(p, /listCard\(cur, /);
  assert.doesNotMatch(p, /billRow|Bills coming up|data-act-form="ibadd"/);
  assert.match(JS, /iblist: function\(t, d\)\{ ui\.iblist = d\.v; store\.set\('iblist', d\.v\); render\(\); \}/);
  assert.match(CSS, /\.ib__lists \{ display: grid; grid-template-rows: auto minmax\(0, 1fr\)/);
});

test('the Lists page and the Inbox draw a list with the same rows', () => {
  assert.match(between('  function pLists(){', '\n  function todoRow'), /return listCard\(k, H\.listName\(S, k\), right\);/);
});

test('Add an event shows the day you picked: shifts, what is on, bills due, and a note when the time lands in a shift', () => {
  const d = between('  function dayCard(day, at, skipId){', '\n  // Add or change an event');
  assert.match(d, /H\.week\(S, day\)/);
  assert.match(d, /bills\(\)\.filter\(function\(b\)\{ return b\.due === day; \}\)/);
  assert.match(d, /You are at work at /);
  assert.match(JS, /dayCard\(day, fv\('time', e \? e\.time \|\| '' : ''\), id\)/);
  assert.match(JS, /f === 'time' && ui\.page === 'event' && ui\.evDay/);
});

test('a line from Split it becomes a row with its amount, not raw text', () => {
  const src = between('  function splitLine(l){', '\n  // Money details');
  assert.match(src, /paid by \(\.\+\?\), your share/);
  assert.match(JS, /lately\.map\(splitLine\)/);
});
