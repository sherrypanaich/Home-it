// Feels like an app on a phone: nothing slides sideways, and iPhone date boxes fit their column. Run with: node --test
// (test/screens.test.js walks every phone page and sheet and checks nothing sits past the right edge.)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'screen.css'), 'utf8');

test('the phone page never slides sideways or bounces past its ends', () => {
  assert.match(css, /html\[data-mode="phone"\] \{ overflow-x: hidden; overflow-x: clip; overscroll-behavior: none; \}/);
});

test('a sheet only moves up and down, so anything too wide shows up as cut off instead of sliding', () => {
  assert.match(css, /\.hi-sheet \{ overflow-x: hidden; overscroll-behavior: contain; touch-action: pan-y pinch-zoom; \}/);
});

test('iPhone date and time boxes fit their column', () => {
  assert.match(css, /\.hi-field__input:is\(\[type=date\][^{]*\{ -webkit-appearance: none; appearance: none; display: block; max-width: 100%/);
});
