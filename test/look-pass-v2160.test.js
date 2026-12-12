// v2.16.0 look pass: what the screen says while you are at work, the clock on every page, pop-ups that end the same way,
// and sign-in links in the app's own colours. These read the page's source, so they run anywhere.
// Run with: node --test test/look-pass-v2160.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const JS = pub('screen.js'), CSS = pub('screen.css');

test('a shift you are in the middle of says Now, not Next', () => {
  assert.match(JS, /r\.now \? pill\('glow', '', 'Now'\)/);
});

test('the at-work card shows how far through the shift you are, with when it started and when you are home', () => {
  assert.match(JS, /class="work__bar" role="img"/);
  assert.match(JS, /<dt>Started<\/dt>/);
  assert.match(JS, /<dt>Worked<\/dt>/);
  assert.match(CSS, /\.work__bar \{/);
});

test('every page of the bedside screen but Today carries the time in the rail', () => {
  assert.match(JS, /MODE === 'display' && \(ui\.page \|\| ui\.screen !== 'today'\)/);
  assert.match(JS, /class="hi-nav__clock" role="img"/);
  assert.match(CSS, /\.hi-nav__clock \{/);
});

test('Room and Money lead with their title, like Inbox and Week', () => {
  assert.match(JS, /<h1 class="money__title">Money<\/h1><p class="money__sub">/);
  assert.match(CSS, /\.room__title, \.money__title \{ margin: 0; \}/);
});

test('a row of choices is an even grid, so none is left alone on the last line', () => {
  assert.match(JS, /\[45, '45 min'\]\], mins, 'Minutes', 'hi-chips--even'\)/);
  assert.match(CSS, /\.hi-chips--even \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});

test('a day with nothing booked offers Add a shift on the card, but not while company is over', () => {
  assert.match(JS, /if \(!n && !company\(\)\) out \+= '<div class="' \+ cls \+ '__shift">' \+ btn\('secondary hi-btn--block', 'Add a shift', 'data-act="addshift"/);
});

test('sign-in and join links use the app\'s own colours, never the browser\'s blue', () => {
  for (const f of ['login.html', 'join.html']) {
    const page = pub(f);
    assert.match(page, /\.links a,a\.link\{color:var\(--glow-ink\)/, f);
    assert.match(page, /\np a\{color:var\(--ink\)/, f);
  }
});

test('the count on a tab is the red dot the other apps use, at the corner of its picture with a ring', () => {
  assert.match(CSS, /\.nav__badge \{ background: var\(--alert\); color: var\(--on-alert\); box-sizing: border-box; min-width: 20px; height: 20px; padding: 0 6px; font: 600 12px\/20px var\(--font-sans\); top: 4px; right: auto; left: calc\(50% \+ 6px\); box-shadow: 0 0 0 2px var\(--surface-100\); \}/);
  assert.match(CSS, /\.hi-nav__item\.is-current \.nav__badge \{ box-shadow: 0 0 0 2px var\(--surface-200\); \}/);
});

test('a week with no shifts says so, without a row of zeros', () => {
  assert.match(JS, /\(w\.mins \? H\.fmtHours\(w\.mins\) : 'No shifts'\), rate && !hide && w\.mins \? H\.money\(w\.pay\) : ''\)/);
});

test('Settings, General: both columns start on the same line', () => {
  assert.match(CSS, /\.pg__general > \.pg__inline, \.pg__general > \.hi-field \{ align-self: start; \}/);
});

test('Forget shares a line with Save, and lower Settings cards do not pin a button over their text', () => {
  assert.match(JS, /<div class="set__pair">' \+ btn\('quiet', 'Forget this phone', 'data-act="ptoff"/);
  assert.match(JS, /<div class="set__pair">' \+ btn\('quiet', 'Remove', 'data-act="cpassoff"/);
  assert.match(CSS, /\.set__pair \{ display: flex; align-items: center; justify-content: space-between;/);
  assert.match(CSS, /\.set__col > \.hi-card ~ \.hi-card \.hi-card__foot \{ position: static; \}/);
});

test('Car settings: short labels, one note, and the car named once', () => {
  assert.match(JS, /<span class="hi-field__label">Warmth<\/span>/);
  assert.match(JS, /The weather picks, these nudge it by 2° or a minute\./);
  assert.doesNotMatch(JS, /\[c\.year, c\.name, c\.model\]\.filter/);
});

test('Settings rows breathe, and a time box sits at the right edge like a switch', () => {
  assert.match(CSS, /\.hi-setting > \.pg__time \{ margin-left: auto; \}/);
  assert.match(CSS, /\.hi-page \.hi-card--list \.hi-setting \{ padding-block: var\(--space-2\); \}/);
});

test('a wake-up light row keeps its title to one line, and ten colours sit five and five', () => {
  assert.match(JS, /s\.act === 'wake' \? 'Over ' \+ \(s\.fade \|\| 15\) \+ ' min · ' : ''/);
  assert.match(CSS, /\.pg__swatches \{ display: grid; grid-template-columns: repeat\(5, 48px\); justify-content: space-between;/);
});

test('Add an event: the day choices sit in even rows', () => {
  assert.match(JS, /picked \? day : day, 'Day', 'hi-chips--even'\)/);
});

test('Hide amounts covers the lines of words too, and pay', () => {
  assert.match(JS, /bu\.ok \? dots\(String\(bu\.sub \|\| ''\)/);
  assert.match(JS, /moneyRow\('receipt', '', dots\(plainLine\(l\)\), '', ''\)/);
  assert.match(JS, /x\.amt != null \? dots\(H\.cents\(x\.amt\)\) : ''/);
  assert.match(JS, /hide = company\(\) \|\| ui\.priv, months = /);
  assert.match(JS, /rate && !hide \? 'At ' \+ H\.cents\(rate\) \+ ' an hour, before tax' : 'Hours from your shifts'/);
  assert.match(JS, /w\.pay != null && !company\(\) && !ui\.priv \? 'About '/);
});

test('a timer set by voice shows its countdown as a pill, read from the alarms the laptop keeps', () => {
  assert.match(JS, /function vTimer\(\)\{ var now = Date\.now\(\); return \(ALARMS \|\| \[\]\)\.filter\(function\(a\)\{ return a\.kind === 'timer' && \+a\.at > now; \}\)/);
  assert.equal((JS.match(/if \(vTimer\(\)\) pills\.unshift\(vtPill\(\)\);/g) || []).length, 2);
  assert.match(JS, /querySelectorAll\('\.pg__vpill'\)\.forEach\(function\(p\)\{ var left = /);
  // the tapped timer still lives in the page; the voice one must never start it, or it would ring twice
  assert.doesNotMatch(JS, /d\.timer\b/);
});

test('a long Safe to spend figure steps its size down so it stays inside its card', () => {
  assert.match(JS, /function fitBig\(t\)\{ var n = String\(t \|\| ''\)\.length; return n <= 7 \? '' : ' style="font-size:' \+ \(n === 8 \? 50 : n === 9 \? 44 : n === 10 \? 40 : 36\) \+ 'px"'; \}/);
  assert.match(JS, /'<span class="hi-amount hi-amount--left"' \+ fitBig\(bu\.big\) \+ '>'/);
});
