// Every screen, drawn in a real browser at the bedroom display's size (1280 x 720) and on a phone (390 wide),
// with the preview's sample home: lights, a TV, a car, money, an inbox. It fails when the page throws,
// when something sticks out past the right edge, when the display's columns run off the bottom,
// or when the words in a row of choices run into each other. Those are the bugs the other tests can't see.
// Needs Playwright with Chromium. Without it (as on GitHub's test runners) the test is skipped.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let pw = null, why = false;
try { pw = require('playwright'); if (!fs.existsSync(pw.chromium.executablePath())) why = 'Chromium for Playwright is not installed'; }
catch { why = 'Playwright is not installed'; }
const ROOT = path.join(__dirname, '..');

// what is wrong with the screen as it is drawn right now ([] when nothing is)
const look = display => {
  const W = document.documentElement.clientWidth, out = [], say = el => (el.id ? '#' + el.id : '.' + String(el.className.baseVal != null ? el.className.baseVal : el.className).split(' ')[0]) + ' "' + (el.textContent || '').trim().slice(0, 30) + '"';
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  for (const el of document.querySelectorAll('#stage *, #sheet *')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    // a row you can swipe sideways may hold things past the edge
    let p = el.parentElement, swipe = false; for (; p && p.id !== 'stage' && p.id !== 'sheet'; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) { swipe = true; break; }
    if (!swipe && r.right > W + 1) out.push('past the right edge: ' + say(el));
  }
  for (const el of document.querySelectorAll('.hi-seg__item')) if (shown(el) && el.scrollWidth > el.clientWidth + 1) out.push('a choice’s words spill out of it: ' + say(el));
  for (const g of document.querySelectorAll('.hi-seg')) { const it = [...g.children].filter(shown).map(x => x.getBoundingClientRect()); for (let i = 1; i < it.length; i++) if (it[i].left < it[i - 1].right - 1) out.push('choices overlap: ' + say(g)); }
  // a row squeezed until its words are cut off, or a card that must show whole (the hour-by-hour weather strip)
  for (const el of document.querySelectorAll('.hi-notice, .pg__keep')) if (shown(el) && el.scrollHeight > el.clientHeight + 2) out.push('cut off at the bottom: ' + say(el));
  // a Done button that stays put while the sheet scrolls must cover what scrolls under it, down to the sheet's edge
  for (const k of document.querySelectorAll('.pg__lsheet .hi-sheet__keys')) { const sh = k.closest('.hi-sheet'); if (shown(k) && sh.scrollHeight > sh.clientHeight + 1 && k.getBoundingClientRect().bottom < sh.getBoundingClientRect().bottom - 3) out.push('the sheet shows through under ' + say(k)); }
  // on the display nothing scrolls, so a side column taller than the screen hides what is under it
  if (display) for (const el of document.querySelectorAll('.room__side, .money__side, .door__side, .pg__pick')) if (el.scrollHeight > el.clientHeight + 1) out.push('runs off the bottom: ' + say(el));
  return [...new Set(out)].slice(0, 6);
};

test('every screen fits: the bedroom display and the phone', { skip: why, timeout: 240000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const browser = await pw.chromium.launch(), bad = [], seen = { d: new Set(), pa: new Set(), pb: new Set() };
  try {
    // the phone twice: its one-screen layout (a) and its two-tab layout (b)
    for (const [m, viewport, file] of [['d', { width: 1280, height: 720 }, 'index.html'], ['pa', { width: 390, height: 844 }, 'phone.html'], ['pb', { width: 390, height: 844 }, 'phone.html']]) {
      for (const at of [[13, 5], [2, 15]]) {   // an afternoon, and the middle of the night
        const page = await (await browser.newContext({ viewport })).newPage();
        page.on('pageerror', e => bad.push(`${m}: the page threw: ${e.message}`));
        await page.addInitScript(([h, mi, lay]) => { const d = new Date(); d.setHours(h, mi, 0, 0); window.HI_FAKE_NOW = d.getTime(); if (lay) localStorage.setItem('homeit2.playout', lay); }, [...at, m === 'pb' ? 'b' : m === 'pa' ? 'a' : '']);
        await page.goto(pathToFileURL(path.join(ROOT, 'preview', file)).href);
        await page.waitForSelector('#stage > *'); await page.waitForTimeout(400);
        await page.evaluate(() => { const p = document.getElementById('pv'); if (p) p.remove(); });   // the preview's own little bar
        const click = async sel => { const ok = await page.evaluate(s => { const el = document.querySelector(s); if (el) el.click(); return !!el; }, sel); await page.waitForTimeout(120); return ok; };
        const check = async name => { seen[m].add(name); for (const x of await page.evaluate(look, m === 'd')) bad.push(`${m} ${at[0]}h ${name}: ${x}`); };
        // the night screen is a clock: wake it first
        if (at[0] < 6) { await check('night clock'); await click('[data-wake]'); }
        const tabs = await page.evaluate(() => [...document.querySelectorAll('.hi-nav__item[data-go]')].map(e => e.dataset.go));
        if (m === 'pa') assert.strictEqual(tabs.length, 0, 'the one-screen phone has no tabs');
        else assert.ok(tabs.length >= 2, `${m}: the tabs are there (${tabs})`);
        const visit = async (back, depth) => {   // every page and sheet that can be opened from what is showing
          const sheets = await page.evaluate(() => [...new Set([...document.querySelectorAll('#stage [data-act="sheet"]')].map(e => e.dataset.v))]);
          for (const v of sheets) { if (seen[m].has(at[0] + 'sheet ' + v)) continue; seen[m].add(at[0] + 'sheet ' + v);
            if (await click(`#stage [data-act="sheet"][data-v="${v}"]`)) { await check('sheet ' + v); if (!await click('#sheet [data-close]')) await page.keyboard.press('Escape'); await back(); } }
          const pages = await page.evaluate(() => [...new Set([...document.querySelectorAll('#stage [data-page]')].map(e => e.dataset.page))]);
          for (const p of pages) { if (seen[m].has(at[0] + 'page ' + p)) continue; seen[m].add(at[0] + 'page ' + p);
            if (!await click(`#stage [data-page="${p}"]`)) continue;
            await check('page ' + p);
            if (depth < 2) await visit(async () => { await back(); await click(`#stage [data-page="${p}"]`); }, depth + 1);
            await back(); }
        };
        if (m === 'pa') { const home = async () => { if (await page.evaluate(() => !!document.querySelector('[data-back]'))) await click('[data-back]'); }; await check('home'); await visit(home, 0); await page.context().close(); continue; }
        for (const t of tabs) { const go = () => click(`.hi-nav__item[data-go="${t}"]`); await go(); await check('tab ' + t); await visit(go, 0); }
        if (m === 'pb') { await page.context().close(); continue; }   // Settings stay on the bedroom screen
        // Settings opens from More, a sheet on the display
        assert.ok(await click('[data-sheet="more"]'), 'More opens'); await check('sheet more');
        assert.ok(await click('[data-act="set"]'), `${m}: Settings opens`);
        const sets = await page.evaluate(() => [...document.querySelectorAll('.hi-pick[data-act="set"]')].map(e => e.dataset.v));
        for (const s of sets) { await click(`.hi-pick[data-act="set"][data-v="${s}"]`); await check('settings ' + s); }
        await page.context().close();
      }
    }
  } finally { await browser.close(); }
  const must = { d: ['tab today', 'tab room', 'tab money', 'page week', 'page weather', 'page car', 'settings lights', 'settings health'], pa: ['home', 'page phone'], pb: ['tab today', 'tab house', 'page phone'] };
  for (const m in must) for (const x of must[m])
    assert.ok(seen[m].has(x), `${m}: the walk reached "${x}" (it reached: ${[...seen[m]].filter(y => !/^\d/.test(y)).join(', ')})`);
  assert.deepStrictEqual(bad, [], 'something on a screen is cut off, overlapping or broken');
});

// v2.12.0: on the busiest afternoon (a leave card, a weather warning, a light still on) Today ran past the bottom of the
// 720px display, cutting off the voice hint and Heading out. Every column now ends at 688px or higher, at any time of day.
test('Today on the display ends above the bottom edge in the morning, afternoon and evening', { skip: why, timeout: 120000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const browser = await pw.chromium.launch(), bad = [];
  try {
    for (const [h, mi] of [[7, 5], [13, 5], [19, 5], [21, 5]]) {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
      page.on('pageerror', e => bad.push(`${h}:${String(mi).padStart(2, "0")}: the page threw: ${e.message}`));
      await page.addInitScript(([hh, mm]) => { const d = new Date(); d.setHours(hh, mm, 0, 0); window.HI_FAKE_NOW = d.getTime(); }, [h, mi]);
      await page.goto(pathToFileURL(path.join(ROOT, 'preview', 'index.html')).href);
      await page.waitForSelector('#stage > *'); await page.waitForTimeout(400);
      await page.evaluate(() => { const p = document.getElementById('pv'); if (p) p.remove(); });
      await page.evaluate(() => { const t = document.querySelector('.hi-nav__item[data-go="today"]'); if (t) t.click(); }); await page.waitForTimeout(150);
      const cols = await page.evaluate(() => ['.door__now', '.door__day', '.door__go'].map(sel => {
        const col = document.querySelector(sel); if (!col) return { sel, missing: true };
        const kids = [...col.children].filter(k => k.getBoundingClientRect().height > 0);
        return { sel, bottom: Math.round(Math.max(...kids.map(k => k.getBoundingClientRect().bottom))), last: (kids[kids.length - 1] || {}).className };
      }));
      for (const c of cols) {
        if (c.missing) bad.push(`${h}:${String(mi).padStart(2, "0")}: ${c.sel} is missing`);
        else if (c.bottom > 688) bad.push(`${h}:${String(mi).padStart(2, "0")}: ${c.sel} ends at ${c.bottom}px (its last part: ${c.last})`);
      }
      await page.context().close();
    }
  } finally { await browser.close(); }
  assert.deepStrictEqual(bad, [], 'a Today column runs into the bottom of the display');
});

test('Money’s Safe to spend is the one glowing card, soft red when you’re over', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'screen.js'), 'utf8'), css = fs.readFileSync(path.join(ROOT, 'public', 'screen.css'), 'utf8');
  assert.match(js, /'<div class="money__safe' \+ \(!bu\.ok \? ' money__safe--quiet' : bu\.owe \? ' money__safe--over' : ''\)/);
  assert.match(css, /\.money__safe \{ background: var\(--glow\)/);
  assert.match(css, /\.money__safe--over \{ background: var\(--alert-soft\)/);
});

// By the afternoon, the morning's gym and dentist used to fill Today and push the 2:00 shift under "2 more later".
// What's still ahead comes first now, and a to-do whose time has passed shows late.
test('Today on the display shows what is still ahead, and a to-do whose time has passed is late', { skip: why, timeout: 60000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const browser = await pw.chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.addInitScript(() => { const d = new Date(); d.setHours(13, 5, 0, 0); window.HI_FAKE_NOW = d.getTime(); });
    await page.goto(pathToFileURL(path.join(ROOT, 'preview', 'index.html')).href);
    await page.waitForSelector('.door__day'); await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ titles: [...document.querySelectorAll('.door__day .hi-agenda__title')].map(e => e.textContent),
      more: document.querySelector('.door__day .door__more')?.textContent || '',
      late: [...document.querySelectorAll('.door__day .hi-check.is-late .hi-check__text')].map(e => e.textContent) }));
    assert.strictEqual(r.titles[0], 'Work shift', 'the next thing is first: ' + r.titles.join(', '));
    assert.ok(!r.titles.includes('Gym') && !r.titles.includes('Call the dentist'), 'the morning is done: ' + r.titles.join(', '));
    assert.match(r.more, /2 earlier today/);
    assert.deepStrictEqual(r.late, ['Email the landlord'], 'its 12:00 PM has passed');
  } finally { await browser.close(); }
});

test('the phone has its own look: Auto, Day or Night, kept on that phone; the display is untouched', { skip: why, timeout: 60000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const browser = await pw.chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    // a normal http origin (file:// pages can lose their storage between loads when the machine is busy)
    const snap = {}; (function read(dir, rel) { for (const f of fs.readdirSync(dir)) { const full = path.join(dir, f); if (fs.statSync(full).isDirectory()) read(full, rel + f + '/'); else snap[rel + f] = fs.readFileSync(full); } })(path.join(ROOT, 'preview'), '');
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
    await ctx.route('http://homeit.test/**', route => { const f = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)); const body = snap[f];
      return body ? route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body }) : route.fulfill({ status: 404, body: '' }); });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(() => { const d = new Date(); d.setHours(21, 30, 0, 0); window.HI_FAKE_NOW = d.getTime(); localStorage.setItem('homeit2.playout', 'a'); });
    await page.goto('http://homeit.test/phone.html');
    await page.waitForSelector('#stage > *'); await page.waitForTimeout(300);
    const theme = () => page.evaluate(() => document.querySelector('[data-theme]').getAttribute('data-theme'));
    const themeIs = (want, why) => page.waitForFunction(w => document.querySelector('[data-theme]').getAttribute('data-theme') === w, want, { timeout: 5000 }).catch(async () => assert.fail(why + ': ' + await theme()));
    const auto = await theme();
    await page.evaluate(() => { const g = document.querySelector('[data-page="phone"]'); if (g) g.click(); }); await page.waitForTimeout(200);
    const seg = await page.$$eval('[data-act="plook"]', bs => bs.map(x => x.textContent));
    assert.deepStrictEqual(seg, ['Auto', 'Day', 'Night'], 'worded like every other app');
    await page.click('[data-act="plook"][data-v="day"]'); await page.waitForTimeout(200);
    await themeIs('day', 'a light phone screen at night when you pick Day');
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('homeit2.plook')), 'day');
    await page.goto('http://homeit.test/phone.html'); await page.waitForSelector('#stage > *');
    await themeIs('day', 'kept on this phone');
    await page.evaluate(() => { const g = document.querySelector('[data-page="phone"]'); if (g) g.click(); }); await page.waitForTimeout(200);
    await page.click('[data-act="plook"][data-v="auto"]'); await page.waitForTimeout(200);
    await themeIs(auto, 'Auto goes back to what it was');
    assert.deepStrictEqual(errs, []);
    // the bedroom display ignores the phone's choice
    const d = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await d.addInitScript(() => { const x = new Date(); x.setHours(13, 5, 0, 0); window.HI_FAKE_NOW = x.getTime(); localStorage.setItem('homeit2.plook', 'night'); });
    await d.goto(pathToFileURL(path.join(ROOT, 'preview', 'index.html')).href); await d.waitForSelector('#stage > *');
    await d.waitForFunction(() => document.querySelector('[data-theme]').getAttribute('data-theme') === 'day', null, { timeout: 5000 }).catch(() => {});
    assert.notStrictEqual(await d.evaluate(() => document.querySelector('[data-theme]').getAttribute('data-theme')), 'sleep');
    assert.strictEqual(await d.evaluate(() => document.querySelector('[data-theme]').getAttribute('data-theme')), 'day', 'the display follows its own setting in the afternoon');
  } finally { await browser.close(); }
});

test('in the evening, once today is over, Today looks ahead to tomorrow’s shift and when to leave', { skip: why, timeout: 60000 }, async () => {
  const b = spawnSync(process.execPath, [path.join(ROOT, 'build-preview.js')], { cwd: ROOT });
  assert.strictEqual(b.status, 0, 'the preview builds: ' + b.stderr);
  const browser = await pw.chromium.launch();
  try {
    // the sample week has shifts on Monday, Tuesday, Thursday and Friday: the evening before one, and the evening before none
    const day = async (dow, h) => {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
      await page.addInitScript(([dow, h]) => { const d = new Date(), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); mon.setDate(mon.getDate() + dow); mon.setHours(h, 45, 0, 0); window.HI_FAKE_NOW = mon.getTime(); }, [dow, h]);
      await page.goto(pathToFileURL(path.join(ROOT, 'preview', 'index.html')).href);
      await page.waitForSelector('.door__day'); await page.waitForTimeout(300);
      // row by row: a row without a where line shifted the two lists apart
      return page.evaluate(() => ({ head: document.querySelector('.door__day .door__head .hi-caption').textContent,
        rows: [...document.querySelectorAll('.door__day .hi-agenda')].map(r => ({ t: (r.querySelector('.hi-agenda__title') || {}).textContent, where: (r.querySelector('.hi-agenda__where') || {}).textContent || '' })), bottom: Math.max(...[...document.querySelectorAll('.door > section')].map(s => s.getBoundingClientRect().bottom)) }));
    };
    // Wednesday night, Thursday's shift at 2:00. The sample's Gym and dentist sit on the real today, so on a real Thursday
    // they fill tomorrow's two rows ahead of the shift: then it's Monday night and Tuesday's shift (the test failed every Thursday).
    const wed = await day(new Date().getDay() === 4 ? 0 : 2, 22);
    assert.strictEqual(wed.head, 'Tomorrow');
    const work = wed.rows.find(r => r.t === 'Work shift');
    assert.ok(work, 'tomorrow’s shift is there: ' + JSON.stringify(wed.rows));
    assert.match(work.where, /^Leave \d{1,2}:\d\d PM · until 10:00 PM$/);
    assert.ok(wed.bottom <= 688, 'still fits the screen: ' + wed.bottom);
    const wedNoon = await day(2, 12);   // the same day at noon is still about today
    assert.strictEqual(wedNoon.head, 'Today');
  } finally { await browser.close(); }
});
