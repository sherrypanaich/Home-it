// Voice commands: "Jar, lights off". Only on the Home it laptop's own screen; phones and other computers
// get no voice at all. Needs commands.js.
//
// Usually the laptop's always-on listener (voice-listener.py) has the mic and this page only shows and says
// what it heard. Without it, the listening is done right here in the page, offline, by Vosk (voice-setup.sh
// downloads it once). Either way nothing you say leaves the laptop, and only what follows the wake word counts.
//
// Voice.init({ api, toast, settings: () => S.settings, run: do => ..., say: (text) => ..., phone, demo, demoRun })
// Voice.mic(button) makes a button that listens once without the wake word.
(function(){
  'use strict';
  var o = null, mode = 'off', model = null, rec = null, actx = null, stream = null, waitingUntil = 0, confirm = null, quietUntil = 0, starting = false, lastErr = '', assist = false;
  var css = '#vbub{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:90;max-width:min(92vw,720px);display:flex;align-items:center;gap:12px;border:3px solid var(--edge);border-radius:18px;background:var(--surface);color:var(--ink);box-shadow:5px 5px 0 var(--pop);padding:10px 16px 10px 12px;font-weight:700}'
    + '#vbub[hidden]{display:none}#vbub .vi{flex:none;width:44px;height:44px;border-radius:50%;border:2.5px solid var(--edge);background:var(--hl);display:grid;place-items:center}'
    + '#vbub.on .vi{animation:vpulse 1s ease-in-out infinite}@keyframes vpulse{50%{transform:scale(1.12)}}'
    + '#vbub .vt{display:flex;flex-direction:column;gap:2px;min-width:0}#vbub small{color:var(--muted);font-weight:700;font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#vbub b{font-size:1.15rem;line-height:1.25}'
    + '#vbub form{display:flex;gap:8px}#vbub input{min-width:0;flex:1;font:inherit;padding:8px 10px;border:2px solid var(--edge);border-radius:10px;background:var(--surface2);color:var(--ink)}'
    + '.vmic.live:not(.hi-voice):not(.hi-nav__ear){background:var(--hl);color:var(--hl-ink)}.vmic.live:not(.hi-voice):not(.hi-nav__ear)::after{content:"";position:absolute;top:6px;right:6px;width:9px;height:9px;border-radius:50%;background:#E0243C}.vmic{position:relative}';
  var stEl = document.createElement('style'); stEl.textContent = css; document.head.appendChild(stEl);
  var MIC = '<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var bub, bubT;
  function bubble(top, main, live, keep){
    if (!bub){ bub = document.createElement('div'); bub.id = 'vbub'; bub.setAttribute('role', 'status'); bub.setAttribute('aria-live', 'polite'); document.body.appendChild(bub);
      bub.addEventListener('submit', function(e){ e.preventDefault(); var v = bub.querySelector('input').value.trim(); if (v) heard(v, true); });
      bub.addEventListener('click', function(e){ if (e.target.closest('[data-vx]')) hide(); }); }
    bub.innerHTML = '<span class="vi">' + MIC + '</span><span class="vt">' + (top ? '<small>' + o.esc(top) + '</small>' : '') + '<b>' + o.esc(main) + '</b></span>';
    bub.classList.toggle('on', !!live); bub.hidden = false; hearing(!!live);
    clearTimeout(bubT); if (!keep) bubT = setTimeout(hide, live ? 8000 : 5000);
  }
  function typeBox(why){
    bubble('', '', false, true);
    bub.querySelector('.vt').innerHTML = '<small>' + o.esc(why) + '</small><form><input class="kb" placeholder="Type a command, like lights off" aria-label="Type a command" autocomplete="off"><button class="btn sm primary">Go</button><button class="btn sm" type="button" data-vx>Close</button></form>';
    setTimeout(function(){ var i = bub.querySelector('input'); if (i) i.focus(); }, 50);
  }
  function hide(){ if (bub) bub.hidden = true; hearing(false); }
  // Voice training: the sentence to read, big, until the next one comes
  function training(t, said){
    bubble('', '', false, true);
    bub.querySelector('.vt').innerHTML = '<small>Voice training · ' + (t.i + 1) + ' of ' + t.of + (said ? ' · ' + o.esc(said) : '') + '</small><b>Read out: “' + o.esc(t.say) + '”</b>'
      + '<form><button class="btn sm" type="button" data-vtrain="stop">Stop training</button></form>';
  }
  document.addEventListener('click', function(e){ if (e.target.closest('[data-vtrain]')){ e.preventDefault(); fetch('api/voice/train', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ act: 'stop' }) }).catch(function(){}); } });
  // While it's taking in what you say: the screen's edge glows and the mic pills say so
  var hearT;
  function hearing(on){ document.documentElement.classList.toggle('hi-hearing', !!on); clearTimeout(hearT); if (on) hearT = setTimeout(function(){ hearing(false); }, 9000); paint(); }
  function chime(){
    try { var c = actx || new (window.AudioContext || window.webkitAudioContext)(), t = c.currentTime, g = c.createGain(); g.connect(c.destination);
      [660, 880].forEach(function(f, i){ var s = c.createOscillator(); s.frequency.value = f; s.connect(g); s.start(t + i * .09); s.stop(t + i * .09 + .08); });
      g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); } catch(e){}
  }
  // Spoken answers, when the computer has a voice for it (Linux needs speech-dispatcher; it's skipped quietly if not)
  function speak(text){
    if (!text || o.settings().talk === 'off') return;
    quietUntil = Date.now() + 1500 + text.length * 70;   // don't listen to ourselves
    // On the laptop, Piper (the natural voice) says it through the speakers; the browser's own voice only if Piper isn't there
    if (o.laptop() && !o.demo) return o.api('api/voice/say', { text: text }).then(function(j){ if (!j.spoken) browserSpeak(text); }, function(){ browserSpeak(text); });
    browserSpeak(text);
  }
  function browserSpeak(text){
    if (!window.speechSynthesis) return;
    try {
      var u = new SpeechSynthesisUtterance(text.replace(/\(preview\)/, '')), vs = speechSynthesis.getVoices().filter(function(v){ return /^en/i.test(v.lang); });
      if (vs.length) u.voice = vs.filter(function(v){ return /female|samantha|zira|en-gb|en-ca/i.test(v.name + v.lang); })[0] || vs[0];
      u.rate = 1.02; quietUntil = Date.now() + 1500 + text.length * 70;   // don't listen to ourselves
      u.onend = function(){ quietUntil = Date.now() + 400; };
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch(e){}
  }

  // ---------- what to do with words ----------
  function heard(text, direct){
    var t = String(text || '').trim(); if (!t) return;
    if (Date.now() < quietUntil) return;
    var C = window.CMD, set = o.settings(), w;
    if (confirm && Date.now() < confirm.until){   // waiting for "yes": no wake word needed
      var said = C.wake(t, set.wake).rest, k = C.parse(said).kind;
      // a clear yes only for the car: never "okay" or "go"
      if (k === 'yes' && /\b(yes|start it)\b/.test(said)){ var f = confirm.yes; confirm = null; bubble(t, 'Okay, tap Start on the screen'); speak('Okay, tap Start on the screen'); f(); return; }
      if (k === 'no' || k === 'cancel'){ confirm = null; bubble(t, 'Okay, the car stays off'); speak('Okay, the car stays off'); return; }
    }
    if (direct){ var w0 = C.wake(t, set.wake); if (w0.woke && w0.rest) t = w0.rest; }
    if (!direct){
      w = C.wake(t, set.wake);
      if (!w.woke && Date.now() > waitingUntil) return;   // not for us
      if (w.woke && !w.rest){ waitingUntil = Date.now() + 7000; chime(); bubble('', 'Listening…', true); return; }
      t = w.woke ? w.rest : t;
    }
    waitingUntil = 0;
    bubble('“' + t + '”', '…', true);
    var p = o.demo ? Promise.resolve(o.demoRun(t)) : o.api('api/voice', { text: t });
    p.then(function(r){
      var d = r.do || {};
      if (d.yes || d.no || d.cancel){ hide(); if (d.cancel) speak('Okay'); return; }
      if (r.say){ bubble('“' + (r.heard || t) + '”', r.say); speak(r.say); } else if (d.page) hide();
      if (d.car === 'confirm') confirm = { until: Date.now() + 12000, yes: function(){ o.run({ car: 'go' }); } };
      o.run(d, r);
    }, function(e){ bubble('“' + t + '”', e.message); });
  }

  // ---------- the offline recogniser (laptop) ----------
  function loadScript(src){ return new Promise(function(res, rej){ var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function(){ rej(new Error('no ' + src)); }; document.head.appendChild(s); }); }
  function startVosk(){
    if (starting || mode === 'vosk') return Promise.resolve(); starting = true;
    return o.api('api/voice/words').then(function(w){
      if (w.listener){ assist = !!w.assist; mode = 'listener'; starting = false; lastErr = ''; paint(); return; }   // the laptop's always-on listener has the mic
      if (!w.ready) throw new Error('Voice isn’t set up on this laptop yet (it downloads once with voice-setup.sh).');
      return (window.Vosk ? Promise.resolve() : loadScript('voice/vosk.js')).then(function(){ return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); })
        .then(function(s){ stream = s; return window.Vosk.createModel(new URL('voice/model.tar.gz', location.href).href); })
        .then(function(m){
          model = m; actx = new (window.AudioContext || window.webkitAudioContext)();
          rec = new model.KaldiRecognizer(actx.sampleRate);
          rec.on('result', function(m){ var t = m.result && m.result.text; if (t) heard(t); });
          rec.on('partialresult', function(m){ var t = m.result && m.result.partial; if (t && Date.now() > waitingUntil && window.CMD.wake(t, o.settings().wake).woke && (!bub || bub.hidden)) bubble('', 'Listening…', true); });
          var node = actx.createScriptProcessor(4096, 1, 1);
          node.onaudioprocess = function(e){ try { rec.acceptWaveform(e.inputBuffer); } catch(x){} };
          actx.createMediaStreamSource(stream).connect(node); node.connect(actx.destination);
          if (actx.state === 'suspended') actx.resume();
          mode = 'vosk'; starting = false; lastErr = ''; paint();
        });
    }).catch(function(e){ starting = false; lastErr = e && e.message || 'Voice couldn’t start'; mode = 'off'; paint(); throw e; });
  }
  function stopVosk(){
    try { if (stream) stream.getTracks().forEach(function(t){ t.stop(); }); if (actx) actx.close(); if (model) model.terminate(); } catch(e){}
    stream = actx = model = rec = null; mode = 'off'; paint();
  }

  // No cloud speech typing (it would send your voice away): when offline listening isn't ready, type instead.
  var srOn = false;
  function listenOnce(){ typeBox(lastErr || 'Voice isn’t listening yet. Type it instead'); }

  var buttons = [];
  function stateText(){
    if (document.documentElement.classList.contains('hi-hearing')) return 'Listening now…';
    if (mode === 'listener') return 'On · hears you even with the screen dark';
    if (mode === 'vosk') return 'On · listening while this page is open';
    return lastErr ? 'Not listening · tap to type' : 'Not listening yet';
  }
  function paint(){ buttons = buttons.filter(function(b){ return b.isConnected; });
    var on = mode === 'vosk' || mode === 'listener', st = stateText();
    document.querySelectorAll('[data-voicestate]').forEach(function(e){ e.textContent = st; });
    document.querySelectorAll('[data-voicestate-short]').forEach(function(e){ e.textContent = document.documentElement.classList.contains('hi-hearing') ? 'Hearing' : on ? 'On' : 'Off'; });
    buttons.forEach(function(b){ b.classList.toggle('live', mode === 'vosk' || mode === 'listener' || srOn); b.setAttribute('aria-label', mode === 'vosk' || mode === 'listener' ? 'Voice is listening for “' + wakeName() + '”. Tap to talk now' : 'Talk to Home it'); b.title = lastErr || ''; }); }
  function wakeName(){ var w = o.settings().wake || 'jarvis'; return w.charAt(0).toUpperCase() + w.slice(1); }
  function mic(btn){
    if (!o || !o.laptop()) { btn.hidden = true; return; }
    buttons.push(btn); btn.classList.add('vmic'); if (!btn.innerHTML.trim()) btn.innerHTML = MIC;
    btn.addEventListener('click', function(){
      if (mode === 'vosk'){ waitingUntil = Date.now() + 7000; chime(); bubble('', 'Listening…', true); return; }   // already listening: skip the wake word
      if (mode === 'listener'){ o.api('api/voice/wake', {}).catch(function(){ listenOnce(); }); return; }   // the laptop listener takes the next sentence
      if (mode === 'off' && !o.phone && !o.demo && o.settings().voice !== 'off') { startVosk().then(function(){ waitingUntil = Date.now() + 7000; chime(); bubble('', 'Listening…', true); }, function(){ listenOnce(); }); return; }
      listenOnce();
    });
    paint();
  }
  // The big screen listens all the time when voice is on in Settings.
  function sync(){
    if (!o || o.phone || o.demo || !o.laptop()) return;
    var want = o.settings().voice !== 'off' && (!o.kiosk || o.kiosk());   // only the bedroom screen listens all the time
    if (want && mode === 'off' && !starting && !lastErr) startVosk().catch(function(){});
    if (!want && mode === 'vosk') stopVosk();
    if (!want && mode === 'listener'){ mode = 'off'; paint(); }
  }
  // What the laptop's always-on listener heard, sent to every open screen. Only the big screen talks back.
  function remote(d){
    if (!o || !d || !o.laptop()) return;
    if (d.listening){ chime(); bubble('', 'Listening…', true); return; }
    var r = d.do || {};
    if (r.train){ training(r.train, d.say); if (d.say && !d.spoken) speak(d.say); o.run(r, d); return; }   // voice training: the sentence to read stays up
    if (d.say){ bubble(d.heard ? '“' + d.heard + '”' : '', d.say); if (!d.spoken) speak(d.say); } else if (r.page) hide();
    o.run(r, d);
  }

  window.Voice = { init: function(opts){ o = opts; }, mic: mic, sync: sync, heard: heard, speak: speak, say: function(top, main){ bubble(top, main); speak(main); },
    remote: remote,
    status: function(){ return mode === 'listener' ? 'Always listening for “' + wakeName() + '”' + (assist ? ', with whisper hearing the rest' : '') + ', even with the screen dark' : mode === 'vosk' ? 'Listening for “' + wakeName() + '”' : (o && !o.laptop() ? 'Voice works only on the Home it laptop' : lastErr || 'Off'); },
    retry: function(){ lastErr = ''; sync(); }, type: function(){ typeBox('Type what you would say'); } };
})();
