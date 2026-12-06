// v2.13.2: on the bedside laptop's touch screen every list scrolls with a finger, a drag scrolls too where the
// browser takes the finger for a mouse, the screen's own small keyboard comes up for every typing box, and the
// Money screen shows budgets as bars and bills by plain name. The screen parts draw the display in a real browser;
// without Playwright and Chromium (as on GitHub's test runners) those parts are skipped.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let pw = null, why = false;
try { pw = require('playwright'); if (!fs.existsSync(pw.chromium.executablePath())) why = 'Chromium for Playwright is not installed'; }
catch { why = 'Playwright is not installed'; }
const ROOT = path.join(__dirname, '..');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'screen.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'screen.css'), 'utf8');

test('a card inside a scrolling column is never a scroller of its own, and no list holds on to a swipe', () => {
  assert.ok(!/\.hi-card--list\s*\{[^}]*overscroll-behavior:\s*contain/.test(CSS), 'cards don\'t keep a swipe to themselves');
  assert.match(CSS, /\.set__col \.hi-card--list[^{]*\{ overflow: visible; \}/);
  assert.match(CSS, /::-webkit-scrollbar-button \{ display: none/, 'no arrow buttons on the bar');
});
test('the screen\'s keyboard is on unless it was turned off', () => {
  assert.match(JS, /osk: store\.get\('osk'\) !== '0'/);
});

const SETS = ['lights', 'devices', 'health', 'home', 'car', 'voice', 'music', 'alarms', 'routines', 'cals', 'who', 'assist', 'general'];
const PAGES = ['lists', 'week', 'pay', 'inbox', 'weather', 'car', 'money2', 'event'];
async function openDisplay(browser, opts) {
  const PV = path.join(ROOT, 'preview');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', ...opts });
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', e => bad.push('the page threw: ' + e.message));
  await page.addInitScript(() => { const d = new Date(); d.setHours(13, 5, 0, 0); window.HI_FAKE_NOW = d.getTime(); try { localStorage.clear(); } catch {} });
  await page.goto('file://' + path.join(PV, 'index.html'));
  await page.waitForSelector('#stage > *'); await page.waitForTimeout(400);
  await page.evaluate(() => { const p = document.getElementById('pv'); if (p) p.remove(); });
  const open = (k, v) => page.evaluate(([k, v]) => { const t = document.createElement('button'); if (k === 'set') { t.dataset.act = 'set'; t.dataset.v = v; } else if (k === 'page') t.dataset.page = v; else t.dataset.go = v; document.getElementById('stage').appendChild(t); t.click(); }, [k, v]);
  return { ctx, page, bad, open };
}
function build() { const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT }); assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr); }

test('a finger swipe scrolls every list on every page and in every part of Settings', { skip: why, timeout: 240000 }, async () => {
  build();
  const browser = await pw.chromium.launch(), stuck = [];
  try {
    const { ctx, page, bad, open } = await openDisplay(browser, { hasTouch: true });
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x, y, dx, dy) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 15; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 15, y: y + dy * i / 15 }] }); await page.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const jobs = [['go', 'today'], ['go', 'room'], ['go', 'money']].concat(PAGES.map(p => ['page', p]), SETS.map(s => ['set', s]));
    let seen = 0;
    for (const [k, v] of jobs) {
      await open(k, v); await page.waitForTimeout(450);
      const n = await page.evaluate(() => { window.__sc = [...document.querySelectorAll('#stage *')].filter(e => { const c = getComputedStyle(e); return (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/(auto|scroll)/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 1); }); return window.__sc.length; });
      for (let i = 0; i < n; i++) {
        const r = await page.evaluate(i => { const e = window.__sc[i]; e.scrollTop = 0; e.scrollLeft = 0; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + Math.min(r.height * 0.7, r.height - 20)), down: /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1, name: String(e.className) }; }, i);
        await swipe(r.x, r.y, r.down ? 0 : -150, r.down ? -150 : 0); await page.waitForTimeout(350);
        seen++;
        if (!await page.evaluate(i => window.__sc[i].scrollTop + window.__sc[i].scrollLeft, i)) stuck.push(k + ' ' + v + ': ' + r.name);
      }
    }
    assert.ok(seen >= 8, 'found the lists that scroll (' + seen + ')');
    assert.deepStrictEqual(stuck.concat(bad), []);
  } finally { await browser.close(); }
});

test('a drag with a mouse (or a finger the browser takes for one) scrolls the list and taps nothing', { skip: why, timeout: 60000 }, async () => {
  build();
  const browser = await pw.chromium.launch();
  try {
    const { page, bad, open } = await openDisplay(browser, {});
    await open('set', 'alarms'); await page.waitForTimeout(450);
    const box = await page.evaluate(() => { const r = document.querySelector('.set__col').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.6 }; });
    const before = await page.evaluate(() => document.querySelector('.set__col').innerHTML.length);
    await page.mouse.move(box.x, box.y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x, box.y - i * 20); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(1200);
    assert.ok(await page.evaluate(() => document.querySelector('.set__col').scrollTop) > 150, 'the column moved with the drag');
    // and the place is kept when the screen redraws
    const y = await page.evaluate(() => document.querySelector('.set__col').scrollTop);
    await page.evaluate(() => { const t = document.createElement('button'); t.dataset.private = ''; document.getElementById('stage').appendChild(t); t.click(); }); await page.waitForTimeout(900);
    assert.strictEqual(await page.evaluate(() => document.querySelector('.set__col').scrollTop), y);
    assert.ok(Math.abs(await page.evaluate(() => document.querySelector('.set__col').innerHTML.length) - before) < 50, 'nothing was tapped on the way');
    assert.deepStrictEqual(bad, []);
  } finally { await browser.close(); }
});

test('tapping a typing box brings up a small keyboard, and a real keyboard puts it away', { skip: why, timeout: 60000 }, async () => {
  build();
  const browser = await pw.chromium.launch();
  try {
    const { page, bad } = await openDisplay(browser, {});
    await page.evaluate(() => { const t = document.createElement('button'); t.dataset.sheet = 'todo'; document.getElementById('stage').appendChild(t); t.click(); }); await page.waitForTimeout(400);
    await page.click('#sheet input'); await page.waitForTimeout(300);
    const k = await page.evaluate(() => { const k = document.getElementById('osk'); if (!k || k.hidden) return null; const r = k.getBoundingClientRect(); return { w: r.width, h: r.height }; });
    assert.ok(k, 'the keyboard is up');
    assert.ok(k.w <= 600 && k.h <= 260, 'the keyboard is small: ' + JSON.stringify(k));
    await page.click('#osk [data-key="h"]'); await page.click('#osk [data-key="i"]');
    assert.strictEqual(await page.inputValue('#sheet input'), 'hi');
    await page.keyboard.type('x'); await page.waitForTimeout(150);
    assert.ok(await page.evaluate(() => document.getElementById('osk').hidden), 'typing on a real keyboard hides it');
    assert.deepStrictEqual(bad, []);
  } finally { await browser.close(); }
});

test('the Money screen shows the month by name, each budget as a bar, and bills by plain name', { skip: why, timeout: 60000 }, async () => {
  build();
  const browser = await pw.chromium.launch();
  try {
    const { page, bad, open } = await openDisplay(browser, {});
    await open('go', 'money'); await page.waitForTimeout(450);
    const got = await page.evaluate(() => ({
      text: document.querySelector('.money__budgets').innerText,
      bars: document.querySelectorAll('.money__budgets .hi-meter__bar').length,
      over: document.querySelectorAll('.money__budgets .bud--over').length,
      bills: [...document.querySelectorAll('.hi-money__name')].map(e => e.textContent),
      notes: [...document.querySelectorAll('.hi-money__note')].map(e => e.textContent)
    }));
    assert.ok(!/\d{4}-\d\d/.test(got.text), 'no "2026-12" for the month');
    assert.match(got.text, /January|February|March|April|May|June|July|August|September|October|November|December/);
    assert.ok(got.bars >= 4, 'budgets are bars');
    assert.strictEqual(got.over, 1, 'the budget that is over is marked');
    assert.ok(got.bills.includes('Internet'), 'the bill is just "Internet": ' + got.bills.join(' | '));
    assert.ok(!got.bills.some(b => /\$|auto-pays/i.test(b)), 'no amount or date in a bill name');
    assert.ok(got.notes.some(n => /auto-pays/.test(n)), 'auto-pay shows beside the date');
    assert.deepStrictEqual(bad, []);
  } finally { await browser.close(); }
});
