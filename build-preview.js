// Makes preview/: the new screens with sample data and no server behind it, to try in any browser.
//   node build-preview.js      then open preview/index.html (the bedside display) or preview/phone.html
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'preview'), pub = path.join(__dirname, 'public');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'ds', 'fonts'), { recursive: true });
// a small bar for the preview only: try the screen at different times of day, or open the phone view
const bar = `<div id="pv" style="position:fixed;z-index:70;right:12px;bottom:12px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:calc(100vw - 24px)">
<select id="pvt" aria-label="Pretend time" class="hi-btn hi-btn--quiet" style="min-height:40px;padding:0 12px;font-size:14px"><option value="">Real time</option><option value="07:40">Morning</option><option value="13:05">Before work</option><option value="19:30">Evening</option><option value="02:15">Night</option></select>
<select id="pvw" aria-label="Who is home" class="hi-btn hi-btn--quiet" style="min-height:40px;padding:0 12px;font-size:14px"><option value="me">I’m home</option><option value="partner">Only my partner is home</option><option value="nobody">Nobody is home</option></select>
<a class="hi-btn hi-btn--quiet" style="min-height:40px;padding:0 12px;font-size:14px" href="__OTHER__">__OTHERNAME__</a></div>
<script>document.getElementById('pvt').addEventListener('change', function(e){ var v = e.target.value; if (!v) { delete window.HI_FAKE_NOW; } else { var d = new Date(), p = v.split(':'); d.setHours(+p[0], +p[1], 0, 0); window.HI_FAKE_NOW = d.getTime(); } });
document.getElementById('pvw').addEventListener('change', function(e){ if (window.HI_DEMO_WHO) window.HI_DEMO_WHO(e.target.value); });</script>`;
for (const [src, dst, other, name, where] of [['screen.html', 'index.html', 'phone.html', 'Phone view', 'bottom'], ['remote.html', 'phone.html', 'index.html', 'Bedside view', 'top']]) {
  let html = fs.readFileSync(path.join(pub, src), 'utf8');
  html = html.replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
    .replace('<script src="home.js"></script>', '<script>window.HOMEIT_DEMO = true;</script>\n<script src="home.js"></script>\n<script src="preview-demo.js"></script>')
    .replace('<script src="apps.js" defer></script>\n', '')
    .replace('</body>', bar.replace('bottom:12px', where + ':12px').replace('__OTHER__', other).replace('__OTHERNAME__', name) + '\n</body>');
  fs.writeFileSync(path.join(out, dst), html);
}
fs.copyFileSync(path.join(__dirname, 'home.js'), path.join(out, 'home.js'));
for (const f of ['intents.js', 'mywords.js', 'commands.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
fs.copyFileSync(path.join(__dirname, 'preview-demo.js'), path.join(out, 'preview-demo.js'));
for (const f of ['screen.js', 'screen.css', 'voice.js']) fs.copyFileSync(path.join(pub, f), path.join(out, f));
for (const f of ['tokens.css', 'bundle.css', 'bundle.js']) fs.copyFileSync(path.join(pub, 'ds', f), path.join(out, 'ds', f));
for (const f of fs.readdirSync(path.join(pub, 'ds', 'fonts')).filter(f => f.endsWith('.woff2'))) fs.copyFileSync(path.join(pub, 'ds', 'fonts', f), path.join(out, 'ds', 'fonts', f));
console.log('Preview written to ' + out);
