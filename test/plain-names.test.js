// v2.12.1: bills read in plain words instead of the bank's raw text, long names never squash rows into each other,
// the dots between details never hang at the end of a line, and the Needs-you row for another app opens that app.
// The screen part draws the bedroom display in a real browser with bank-style bill names; without Playwright and
// Chromium (as on GitHub's test runners) that part is skipped.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const H = require('../home.js');

let pw = null, why = false;
try { pw = require('playwright'); if (!fs.existsSync(pw.chromium.executablePath())) why = 'Chromium for Playwright is not installed'; }
catch { why = 'Playwright is not installed'; }
const ROOT = path.join(__dirname, '..');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'screen.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'screen.css'), 'utf8');

test('bank text becomes a plain name, and a name someone typed is left alone', () => {
  for (const [raw, want] of [['NETFLIX.COM 866-579-7172 ON', 'Netflix'], ['FIDO MOBILE ****0093 PREAUTHORIZED', 'Fido Mobile'], ['JANE DOE -40213', 'Jane Doe'],
    ['PRE-AUTHORIZED DEBIT HYUNDAI CAPITAL CANADA', 'Hyundai Capital Canada'], ['REAL CDN SUPERSTORE #1520 BRAMPTON ON', 'Real Canadian Superstore'],
    ['Hydro bill', 'Hydro bill'], ['Rent', 'Rent'], ['Car insurance', 'Car insurance'], ['', '']]) {
    assert.strictEqual(H.nice(raw), want, raw);
    assert.strictEqual(H.nice(want), want, 'twice: ' + want);
  }
});

test('a bill from Budget it is cleaned before its name is capped at 40 characters', () => {
  const today = '2026-12-05';
  const list = H.billList(H.blank ? H.blank() : { inbox: [] }, [{ name: 'PRE-AUTHORIZED DEBIT HYUNDAI CAPITAL CANADA', amount: 232.66, due: '2026-12-07' }, { name: 'Hydro bill', amount: 84.12, due: '2026-12-10' }], today, 30);
  assert.deepStrictEqual(list.map(b => b.n), ['Hyundai Capital Canada', 'Hydro bill']);
});

test('the Needs-you row for another app carries which app to open', () => {
  assert.match(JS, /data-app="' \+ esc\(x\.app\) \+ '" aria-label="/);
  assert.doesNotMatch(JS, /data-app=""'/);
});

test('rows keep their height, long names stop at two lines, details wrap whole', () => {
  assert.match(CSS, /\.hi-card--list > \.hi-money, \.hi-card--list > \.hi-check, \.hi-card--list > \.hi-agenda \{ flex-shrink: 0; \}/);
  assert.match(CSS, /\.hi-money__name \{ display: -webkit-box; -webkit-line-clamp: 2;/);
  assert.match(CSS, /\.hi-dots \{ display: flex; flex-wrap: wrap;/);
  assert.match(JS, /function wholeDetails\(rootEl\)/);
});

const RAW = [["{ name: 'Netflix', amount: 16.49,", "{ name: 'NETFLIX.COM 866-579-7172 ON', amount: 16.49,"], ["{ name: 'Phone', amount: 55,", "{ name: 'FIDO MOBILE ****0093 PREAUTHORIZED', amount: 55,"],
  ["{ name: 'Rent', amount: 1200,", "{ name: 'JANE DOE -40213', amount: 1200,"]];

test('with bank-style bill names the display shows plain names, no row runs into the next, no dot hangs', { skip: why, timeout: 180000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const PV = path.join(ROOT, 'preview');
  let demo = fs.readFileSync(path.join(PV, 'preview-demo.js'), 'utf8');
  for (const [a, z] of RAW) { assert.ok(demo.includes(a), 'the sample still has ' + a); demo = demo.replace(a, z); }
  const mime = f => ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' })[path.extname(f)] || 'application/octet-stream';
  const browser = await pw.chromium.launch(), bad = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    await ctx.route('http://homeit.test/**', route => {
      const p = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '') || 'index.html', f = path.join(PV, p);
      if (p === 'preview-demo.js') return route.fulfill({ contentType: 'application/javascript', body: demo });
      if (!f.startsWith(PV) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: mime(f), body: fs.readFileSync(f) });
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => bad.push('the page threw: ' + e.message));
    await page.addInitScript(() => { const d = new Date(); d.setHours(13, 5, 0, 0); window.HI_FAKE_NOW = d.getTime(); });
    await page.goto('http://homeit.test/index.html');
    await page.waitForSelector('#stage > *'); await page.waitForTimeout(400);
    await page.evaluate(() => { const p = document.getElementById('pv'); if (p) p.remove(); });
    const leaks = () => page.evaluate(() => {
      const out = [], shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      for (const el of document.querySelectorAll('#stage .hi-money__name')) if (shown(el) && /[#*]{1,}\s?\d{3,}|\d{3}-\d{3}-\d{4}|\b[A-Z]{4,} [A-Z]{4,}\b/.test(el.textContent)) out.push('bank text: ' + el.textContent.slice(0, 40));
      // rows in one card never run into each other
      for (const card of document.querySelectorAll('#stage .hi-card')) { const rows = [...card.querySelectorAll(':scope > .hi-money')].filter(shown).map(r => [r, r.getBoundingClientRect()]);
        for (let i = 1; i < rows.length; i++) { const name = rows[i - 1][0].querySelector('.hi-money__name, .hi-money__note:last-of-type'), last = rows[i - 1][0].querySelector('div > p:last-child');
          if (last && last.getBoundingClientRect().bottom > rows[i][1].top + 1) out.push('a row runs into the next: ' + (name ? name.textContent.slice(0, 30) : '')); } }
      // a "·" is never the last or first thing on a line
      const w = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) { const t = n.textContent; let i = -1;
        while ((i = t.indexOf(' · ', i + 1)) >= 0) { const at = (a, z) => { const r = document.createRange(); r.setStart(n, a); r.setEnd(n, z); const q = r.getClientRects(); return q.length ? q[q.length - 1] : null; };
          const dot = at(i + 1, i + 2), before = i > 0 ? at(i - 1, i) : null, after = i + 3 < t.length ? at(i + 3, i + 4) : null;
          if (dot && ((before && before.top < dot.top - 4) || (after && after.top > dot.top + 4)) && n.parentElement.closest('.hi-money__note, .hi-notice__note, .hi-shift')) out.push('a dot hangs: ' + t.slice(0, 40)); } }
      return [...new Set(out)].slice(0, 6);
    });
    const go = async sel => { await page.evaluate(s => { const el = document.querySelector(s); if (el) el.click(); }, sel); await page.waitForTimeout(200); };
    for (const tab of ['money', 'inbox', 'week', 'today']) {
      await go('.hi-nav__item[data-go="' + tab + '"]');
      for (const x of await leaks()) bad.push(tab + ': ' + x);
      if (tab === 'money') {   // bills are on Money only since v2.18.0
        const names = await page.$$eval('#stage .hi-money__name', els => els.map(e => e.textContent));
        assert.ok(names.includes('Netflix') && names.includes('Fido Mobile') && names.includes('Jane Doe'), tab + ' shows plain bill names: ' + names.join(' | '));
      }
    }
    // Today still fits the 720px screen now that what needs you can take two lines
    const over = await page.evaluate(() => [...document.querySelectorAll('.door > *')].filter(el => el.scrollHeight > el.clientHeight + 1).map(el => el.className));
    assert.deepStrictEqual(over, [], 'Today’s columns fit');
    assert.deepStrictEqual(bad, []);
  } finally { await browser.close(); }
});

test('the notes have v2.12.1, and the version is the newest entry in the notes', () => {
  const notes = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert.match(notes, /^## v2\.12\.1 · /m);
  // not pinned to one number, so the next release doesn't fail here
  const top = /^## v(\d+\.\d+\.\d+) · /m.exec(notes)[1];
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), new RegExp("const VERSION = '" + top.replace(/\./g, '\\.') + "'"));
});
