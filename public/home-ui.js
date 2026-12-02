// The Lights page and the Devices page (TV, PS5, Away), shared by the big screen and the phone.
// HomeUI.init({ api, toast, esc, demo, phone, onChange }), then HomeUI.load(), HomeUI.lights(), HomeUI.devices(), HomeUI.click(e), HomeUI.submit(e).
(function(){
  'use strict';
  var o = null, L = null, D = null, macOpen = false, sel = 'all', view = 'main', allScenes = false, sched = null, busy = false, stale = 0;
  var WHITES = [['candle','Candle',2200],['warm','Warm',2700],['soft','Soft',3000],['neutral','Neutral',4000],['cool','Cool',5000],['daylight','Day',6500]];
  var SWATCH = { red:'#FF2B2B', orange:'#FF7A1A', yellow:'#FFD21A', green:'#2BD45A', teal:'#18C4A6', cyan:'#2AD6FF', blue:'#2F5BFF', purple:'#8C2BFF', violet:'#A86BFF', pink:'#FF4FA8', magenta:'#FF2BD2' };
  var TOP_SCENES = [6, 16, 15, 18, 14, 10, 9, 3, 5, 4, 1, 2];
  var DAYS = [[1,'M'],[2,'T'],[3,'W'],[4,'T'],[5,'F'],[6,'S'],[0,'S']];

  var css = '.hu{display:flex;flex-direction:column;gap:10px;min-width:0}'
    + '.hu-two{display:flex;gap:10px;flex-wrap:wrap}.hu-two .btn{flex:1 1 120px;min-height:58px;font-size:1.1rem}'
    + '.hu-room{border-top:1.5px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:6px}.hu-room:first-of-type{border-top:0;padding-top:0}'
    + '.hu-rh{display:flex;align-items:center;gap:10px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;font-size:.84rem;color:var(--muted)}.hu-rh span{flex:1}'
    + '.hu-b{display:flex;align-items:center;gap:10px;min-height:52px;border:2.5px solid var(--edge);border-radius:12px;padding:4px 8px 4px 6px;background:var(--surface)}'
    + '.hu-b.sel{box-shadow:3px 3px 0 var(--pop);background:var(--soft)}'
    + '.hu-b .pick{flex:1;min-width:0;display:flex;align-items:center;gap:10px;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:2px;min-height:44px}'
    + '.hu-b .pick b{display:block;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hu-b .pick small{display:block;font-weight:600;color:var(--muted);font-size:.85rem}'
    + '.hu-dot{flex:none;width:30px;height:30px;border-radius:50%;border:2.5px solid var(--edge);background:var(--surface2)}'
    + '.hu-lbl{font-weight:800;font-size:.84rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-top:4px}'
    + '.hu-range{width:100%;height:44px;accent-color:#FFB800;border:0!important;background:none!important;box-shadow:none!important;padding:0!important;-webkit-appearance:auto;appearance:auto}.hu-sep{border-top:2.5px dashed var(--line);margin:8px 0}'
    + '.hu-sw{display:flex;flex-wrap:wrap;gap:8px}.hu-sw button{width:46px;height:46px;border-radius:50%;border:2.5px solid var(--edge);box-shadow:2px 2px 0 var(--pop);padding:0}'
    + '.hu-chips{display:flex;flex-wrap:wrap;gap:6px}.hu-chips button{border:2px solid var(--edge);border-radius:999px;padding:6px 14px;min-height:44px;font-weight:800;background:var(--surface2);color:var(--ink)}'
    + '.hu-chips button[aria-pressed="true"]{background:var(--hl);color:var(--hl-ink)}'
    + '.hu-row{display:flex;align-items:center;justify-content:space-between;gap:8px 10px;flex-wrap:wrap;border-top:1.5px solid var(--line);padding-top:8px;min-height:52px}'
    + '.hu-row .nm{flex:1 1 140px;min-width:0;font-weight:700}.hu-row .nm small{display:block;font-weight:600;color:var(--muted);font-size:.85rem}'
    + '.hu-big{border:3px solid var(--edge);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;font-weight:700;background:var(--surface2)}'
    + '.hu-big b{font-family:var(--display,inherit);font-weight:400;font-size:1.7rem;line-height:1.1}.hu-big.on{background:var(--hl);color:var(--hl-ink);border-color:#14112A;box-shadow:4px 4px 0 var(--pop)}'
    + '.hu-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.hu-pad .btn{min-height:54px;font-size:1.05rem}'
    + '.hu-apps{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}.hu-apps .btn{min-height:50px}'
    + '.hu-form{display:flex;flex-direction:column;gap:8px}.hu-form label{display:flex;flex-direction:column;gap:3px;font-weight:800}.hu-form input,.hu-form select{width:100%}'
    + '.hu-days{display:flex;gap:4px}.hu-days button{flex:1;min-height:44px;border:2px solid var(--edge);border-radius:10px;font-weight:800;background:var(--surface2);color:var(--ink)}.hu-days button[aria-pressed="true"]{background:var(--hl);color:var(--hl-ink)}'
    + '.hu-note{color:var(--muted);font-size:.9rem;font-weight:600;line-height:1.35}'
    + '.hu-nav{display:grid;grid-template-columns:1fr auto;align-items:center;text-align:left;border:2.5px solid var(--edge);border-radius:12px;box-shadow:3px 3px 0 var(--pop);background:var(--surface);color:inherit;padding:8px 12px 8px 14px;min-height:60px;font:inherit}'
    + '.hu-nav b{font-size:1.05rem}.hu-nav span{grid-column:1;font-size:.9rem;color:var(--muted);font-weight:600}.hu-nav i{grid-column:2;grid-row:1/3;font-style:normal;font-size:1.6rem;font-weight:800}'
    + '.hu-log{font-size:.88rem;color:var(--muted);font-weight:600;display:flex;flex-direction:column;gap:2px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function esc(s){ return o.esc(s); }
  function clock(ms){ return new Date(ms).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' }); }
  function sw(act, on, label, extra){ return '<button class="sw" data-hu="' + act + '"' + (extra || '') + ' aria-pressed="' + !!on + '" aria-label="' + esc(label) + '"></button>'; }
  function send(path, body){
    if (o.demo) return demoSend(path, body);
    busy = true; o.onChange();
    return o.api(path, body || {}).then(function(j){ busy = false; take(path, j); if (j.msg) o.toast(j.msg); return j; }, function(e){ busy = false; o.toast(e.message); o.onChange(); });
  }
  function take(path, j){ if (/lights/.test(path)) L = j; else D = j; o.onChange(); }
  function load(){
    if (o.demo){ if (!L) demoInit(); o.onChange(); return Promise.resolve(); }
    stale = Date.now();
    return Promise.all([o.api('api/lights').then(function(j){ L = j; }, function(){}), o.api('api/devices').then(function(j){ D = j; }, function(){})]).then(o.onChange);
  }

  // ---------- Lights ----------
  function color(n){
    if (!n || !n.on) return 'var(--surface2)';
    if (n.r != null && (n.r || n.g || n.b)) return 'rgb(' + n.r + ',' + n.g + ',' + n.b + ')';
    if (n.scene) return 'conic-gradient(#FFB347,#FF6FA8,#8C6BFF,#3FD0FF,#FFB347)';
    var t = n.temp || 2700, k = Math.max(0, Math.min(1, (t - 2200) / 4300));
    return 'rgb(255,' + Math.round(180 + 60 * k) + ',' + Math.round(90 + 160 * k) + ')';
  }
  function state(b){ if (b.gone) return 'Not answering'; var n = b.now; if (!n || !n.on) return 'Off'; return (n.dimming ? n.dimming + '%' : 'On') + (n.scene ? ' · ' + (L.scenes[n.scene] || 'scene') : n.r != null && (n.r || n.g || n.b) ? ' · colour' : ''); }
  function inTarget(b){ return sel === 'all' || sel === 'mac:' + b.mac || sel === 'room:' + b.room; }
  function selName(){ if (sel === 'all') return 'All lights'; if (sel.indexOf('room:') === 0) return sel.slice(5); var b = L.bulbs.filter(function(x){ return 'mac:' + x.mac === sel; })[0]; return b ? b.name : 'All lights'; }
  function lights(split){
    if (!L) return '<div class="hu"><div class="hu-note">Looking for your lights…</div></div>';
    if (view === 'setup') return setup(split);
    if (view === 'sched') return schedules(split);
    if (!L.bulbs.length) return '<div class="hu"><div class="hu-big"><b>No lights yet</b><span>Your WiZ bulbs need to be switched on and on the same Wi-Fi as this laptop.</span></div>'
      + '<button class="btn primary" style="min-height:60px;font-size:1.1rem" data-hu="find"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Looking…' : 'Find my lights') + '</button>'
      + '<div class="hu-note">Home it talks to the bulbs straight over your Wi-Fi, so the WiZ app and its account aren’t needed. They keep working in the WiZ app too.</div></div>';
    var anyOn = L.bulbs.some(function(b){ return b.now && b.now.on; });
    var rooms = L.rooms.concat(L.bulbs.some(function(b){ return !b.room; }) ? [''] : []);
    var a = '<div class="hu"><div class="hu-two"><button class="btn' + (anyOn ? '' : ' primary') + '" data-hu="set" data-t="all" data-on="1">All on</button><button class="btn' + (anyOn ? ' primary' : '') + '" data-hu="set" data-t="all" data-on="0">All off</button></div>'
      + (L.sleep ? '<div class="hu-row"><span class="nm">Turning off at ' + clock(L.sleep.at) + '</span><button class="btn sm" data-hu="nosleep">Cancel</button></div>' : '')
      + rooms.map(function(r){
        var list = L.bulbs.filter(function(b){ return (b.room || '') === r; }), on = list.some(function(b){ return b.now && b.now.on; });
        return '<div class="hu-room">' + (r || rooms.length > 1 ? '<div class="hu-rh"><span>' + esc(r || 'No room') + '</span>' + (r ? sw('set', on, r + ' on or off', ' data-t="room:' + esc(r) + '" data-on="' + (on ? 0 : 1) + '"') : '') + '</div>' : '')
          + list.map(function(b){ var on1 = b.now && b.now.on;
            return '<div class="hu-b' + (sel === 'mac:' + b.mac ? ' sel' : '') + '"><button class="pick" data-hu="sel" data-t="mac:' + b.mac + '"><i class="hu-dot" style="background:' + color(b.now) + '"></i><span><b>' + esc(b.name) + '</b><small>' + state(b) + '</small></span></button>'
              + sw('set', on1, b.name + ' on or off', ' data-t="mac:' + b.mac + '" data-on="' + (on1 ? 0 : 1) + '"') + '</div>'; }).join('') + '</div>';
      }).join('') + '</div>';
    var cur = L.bulbs.filter(inTarget).filter(function(b){ return b.now && b.now.on; })[0], dim = cur && cur.now.dimming || 70;
    var b = '<div class="hu">'
      + '<div class="hu-chips" role="group" aria-label="Which lights">' + ['all'].concat(L.rooms.map(function(r){ return 'room:' + r; })).map(function(t){ return '<button data-hu="sel" data-t="' + esc(t) + '" aria-pressed="' + (sel === t) + '">' + esc(t === 'all' ? 'All' : t.slice(5)) + '</button>'; }).join('')
      + (sel.indexOf('mac:') === 0 ? '<button aria-pressed="true" data-hu="sel" data-t="' + sel + '">' + esc(selName()) + '</button>' : '') + '</div>'
      + '<div class="hu-lbl">Brightness <span data-dimv>' + dim + '%</span></div><input class="hu-range" type="range" min="10" max="100" step="5" value="' + dim + '" data-hu="dim" aria-label="Brightness">'
      + '<div class="hu-lbl">White</div><div class="hu-chips">' + WHITES.map(function(w){ return '<button data-hu="want" data-k="temp" data-v="' + w[2] + '">' + w[1] + '</button>'; }).join('') + '</div>'
      + '<div class="hu-lbl">Colour</div><div class="hu-sw">' + Object.keys(SWATCH).map(function(c){ return '<button data-hu="want" data-k="color" data-v="' + c + '" style="background:' + SWATCH[c] + '" aria-label="' + c + '"></button>'; }).join('') + '</div>'
      + '<div class="hu-lbl">Scenes</div><div class="hu-chips">' + (allScenes ? Object.keys(L.scenes).map(Number) : TOP_SCENES).map(function(id){ return '<button data-hu="want" data-k="scene" data-v="' + id + '">' + esc(L.scenes[id]) + '</button>'; }).join('')
      + '<button data-hu="more">' + (allScenes ? 'Fewer' : 'More…') + '</button></div>'
      + '<div class="hu-lbl">Turn off later</div><div class="hu-chips">' + [15, 30, 60].map(function(m){ return '<button data-hu="sleep" data-v="' + m + '">In ' + m + ' min</button>'; }).join('') + '</div>'
      + '<button class="hu-nav" data-hu="view" data-v="sched"><b>Schedules</b><span>' + (L.schedules.length ? L.schedules.length + ' set · wake-up light, on and off times' : 'Wake-up light, on and off at set times') + '</span><i>›</i></button>'
      + '<button class="hu-nav" data-hu="view" data-v="setup"><b>Names and rooms</b><span>Find new bulbs, name them, put them in rooms</span><i>›</i></button></div>';
    return split ? a + '<!--cut:more-->' + b : a + '<div class="hu-sep"></div>' + b;
  }
  function setup(split){
    var a = '<div class="hu"><button class="btn primary" style="min-height:56px" data-hu="find"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Looking…' : 'Find new lights') + '</button>'
      + '<div class="hu-note">Tap Blink to see which bulb is which, then give it a name and a room. Rooms let you say “Oye, bedroom lights off”.</div>'
      + L.bulbs.map(function(b){ return '<form class="hu-form hu-row" data-mac="' + b.mac + '"><label class="nm">Name<input class="kb" name="name" maxlength="24" value="' + esc(b.name) + '"></label><label class="nm">Room<input class="kb" name="room" maxlength="24" list="hu-rooms" value="' + esc(b.room || '') + '" placeholder="Bedroom"></label>'
        + '<div class="hu-two"><button class="btn sm" type="button" data-hu="blink" data-mac="' + b.mac + '">Blink</button><button class="btn sm primary">Save</button><button class="btn sm" type="button" data-hu="forget" data-mac="' + b.mac + '">Remove</button></div></form>'; }).join('')
      + '<datalist id="hu-rooms">' + L.rooms.concat(['Bedroom', 'Living room', 'Kitchen', 'Bathroom', 'Hallway']).filter(function(r, i, x){ return x.indexOf(r) === i; }).map(function(r){ return '<option value="' + esc(r) + '">'; }).join('') + '</datalist></div>';
    return (split ? '<!--cut:more-->' : '') + a;
  }
  function schedLine(s){
    var what = s.act === 'wake' ? 'Wake-up light, ' + (s.fade || 15) + ' min' : s.act === 'on' ? 'On' : s.act === 'off' ? 'Off' : 'Set';
    var days = s.days.length === 7 ? 'Every day' : s.days.join() === '1,2,3,4,5' ? 'Weekdays' : s.days.join() === '0,6' ? 'Weekends' : DAYS.filter(function(d){ return s.days.indexOf(d[0]) >= 0; }).map(function(d){ return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d[0]]; }).join(' ');
    var t = s.target === 'all' ? 'All lights' : s.target.indexOf('room:') === 0 ? s.target.slice(5) : (L.bulbs.filter(function(b){ return 'mac:' + b.mac === s.target; })[0] || {}).name || 'A light';
    return { t: o.tm ? o.tm(s.at) : s.at, sub: what + ' · ' + t + ' · ' + days };
  }
  function schedules(split){
    var s = sched || { at:'07:00', days:[1,2,3,4,5], target:'all', act:'wake', fade:15 };
    sched = s;
    var a = '<div class="hu">' + (L.schedules.length ? L.schedules.map(function(x){ var l = schedLine(x);
        return '<div class="hu-row"><span class="nm">' + esc(l.t) + '<small>' + esc(l.sub) + (x.off ? ' · paused' : '') + '</small></span>' + sw('stog', !x.off, 'On or paused', ' data-id="' + x.id + '"') + '<button class="btn sm" data-hu="sdel" data-id="' + x.id + '">Remove</button></div>'; }).join('')
      : '<div class="hu-note">No schedules yet. A wake-up light starts dim and warm and slowly gets bright, like a sunrise.</div>') + '</div>';
    var b = '<form class="hu hu-form" id="husched"><div class="hu-lbl">New schedule</div>'
      + '<div class="hu-chips">' + [['wake','Wake-up light'],['on','On'],['off','Off']].map(function(x){ return '<button type="button" data-hu="sf" data-k="act" data-v="' + x[0] + '" aria-pressed="' + (s.act === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'
      + '<label>Time<input id="husat" type="time" value="' + s.at + '" required></label>'
      + '<div class="hu-days">' + DAYS.map(function(d){ return '<button type="button" data-hu="sday" data-v="' + d[0] + '" aria-pressed="' + (s.days.indexOf(d[0]) >= 0) + '">' + d[1] + '</button>'; }).join('') + '</div>'
      + '<div class="hu-chips">' + ['all'].concat(L.rooms.map(function(r){ return 'room:' + r; })).map(function(t){ return '<button type="button" data-hu="sf" data-k="target" data-v="' + esc(t) + '" aria-pressed="' + (s.target === t) + '">' + esc(t === 'all' ? 'All lights' : t.slice(5)) + '</button>'; }).join('') + '</div>'
      + (s.act === 'wake' ? '<div class="hu-chips">' + [10, 15, 30].map(function(m){ return '<button type="button" data-hu="sf" data-k="fade" data-v="' + m + '" aria-pressed="' + (s.fade === m) + '">Over ' + m + ' min</button>'; }).join('') + '</div>' : '')
      + '<button class="btn primary" style="min-height:54px">Save schedule</button></form>';
    return '<button class="btn sm" data-hu="view" data-v="main" style="align-self:flex-start">‹ Back</button>' + a + (split ? '<!--cut:more-->' : '') + b;
  }

  // ---------- Devices: TV, PS5, Away ----------
  function devices(split){
    if (!D) return '<div class="hu"><div class="hu-note">Checking the TV…</div></div>';
    var tv = D.tv, ps = D.ps5, a = '<div class="hu">';
    if (!tv) a += '<div class="hu-big"><b>Add your TV</b><span>Turn the Samsung TV on, then tap below. The TV asks once if it may let Home it in: press Allow with the TV remote.</span></div>'
      + '<button class="btn primary" style="min-height:60px;font-size:1.1rem" data-hu="dfind"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Looking…' : 'Find my TV and PS5') + '</button>';
    else {
      var on = tv.power === 'on';
      a += '<div class="hu-big' + (on ? ' on' : '') + '"><b>TV ' + (on ? 'on' : tv.power === 'standby' ? 'off' : 'off') + '</b><span>' + esc(tv.name) + (tv.allowed ? '' : ' · press Allow on the TV the first time') + '</span></div>'
        + '<div class="hu-two"><button class="btn' + (on ? '' : ' primary') + '" data-hu="tv" data-v="on">Turn on</button><button class="btn' + (on ? ' primary' : '') + '" data-hu="tv" data-v="off">Turn off</button></div>'
        + '<div class="hu-pad"><button class="btn" data-hu="tv" data-v="voldown">Vol −</button><button class="btn" data-hu="tv" data-v="mute">Mute</button><button class="btn" data-hu="tv" data-v="volup">Vol +</button></div>'
        + '<div class="hu-lbl">Open</div><div class="hu-apps">' + D.apps.slice(0, 6).map(function(x){ return '<button class="btn" data-hu="tv" data-v="app" data-a="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') + '</div>'
        + '<div class="hu-lbl">Input</div><div class="hu-chips">' + [1, 2, 3, 4].map(function(n){ return '<button data-hu="tv" data-v="input" data-a="KEY_HDMI' + n + '">HDMI ' + n + '</button>'; }).join('') + '</div>';
      a += '<div class="hu-row"><span class="nm">PS5<small>' + (ps ? (ps.state === 'on' ? 'On' : ps.state === 'rest' ? 'Resting' : 'Off or unplugged') : 'Not found yet. It shows up when it’s on or resting') + '</small></span>'
        + '<button class="btn sm" data-hu="ps5" data-v="on">Wake</button><button class="btn sm" data-hu="ps5" data-v="off">Rest</button></div>'
        + '<div class="hu-row"><span class="nm">PS5 is plugged into<small>Waking switches the TV here</small></span><div class="hu-chips">' + [1, 2, 3, 4].map(function(n){ return '<button data-hu="psin" data-v="KEY_HDMI' + n + '" aria-pressed="' + (tv.ps5Input === 'KEY_HDMI' + n) + '">' + n + '</button>'; }).join('') + '</div></div>'
        + '<div class="hu-note">The PS5 wakes and rests with the TV through HDMI. On the PS5: Settings › System › HDMI › turn on Enable HDMI Device Link, Power on link and Power off link.</div>'
        + '<button class="btn sm" data-hu="dfind" style="align-self:flex-start">Look again</button>';
    }
    a += '</div>';
    var w = D.away, away = w.state === 'away';
    var b = '<div class="hu"><div class="hu-big' + (away ? '' : ' on') + '"><b>' + (away ? 'Away' : 'Home') + '</b><span>' + (away ? 'Since ' + clock(w.since) + '. Lights and TV were turned off' : w.auto && w.hasPhone ? 'Watching for ' + esc(w.phone) + ' on the Wi-Fi' : 'Away mode is manual') + '</span></div>'
      + '<div class="hu-two"><button class="btn' + (away ? '' : ' primary') + '" data-hu="away" data-v="1">I’m leaving</button><button class="btn' + (away ? ' primary' : '') + '" data-hu="away" data-v="0">I’m home</button></div>'
      + '<div class="hu-row"><span class="nm">Turn everything off when I leave<small>' + (w.hasPhone ? 'When ' + esc(w.phone) + ' is off the Wi-Fi for ' + w.after + ' min' : 'Add your phone below first') + '</small></span>' + sw('aset', w.auto, 'Automatic away', ' data-k="auto" data-v="' + (w.auto ? 0 : 1) + '"' + (w.hasPhone ? '' : ' disabled')) + '</div>'
      + '<div class="hu-row"><span class="nm">Wait before</span><div class="hu-chips">' + [10, 15, 30, 60].map(function(m){ return '<button data-hu="aset" data-k="after" data-v="' + m + '" aria-pressed="' + (w.after === m) + '">' + m + ' min</button>'; }).join('') + '</div></div>'
      + '<div class="hu-row"><span class="nm">Lights on when I get home after dark</span>' + sw('aset', w.welcome, 'Welcome home light', ' data-k="welcome" data-v="' + (w.welcome ? 0 : 1) + '"') + '</div>'
      + (o.phone ? '<button class="btn" data-hu="thisphone" style="min-height:52px">' + (w.hasPhone ? 'Use this phone instead' : 'Use this phone') + '</button>' : '')
      + (w.hasPhone && !macOpen ? '<button class="btn sm" data-hu="macopen" style="align-self:flex-start">Change phone</button>'
        : '<form class="hu-form" id="humac"><label>Your phone’s Wi-Fi address<input class="kb" id="humacv" maxlength="17" placeholder="3a:1f:9c:22:7b:e0" autocomplete="off"></label><button class="btn sm primary">Save</button></form>'
        + '<div class="hu-note">iPhone: Settings › Wi-Fi › tap ⓘ next to your home Wi-Fi › Wi-Fi Address. Android: Settings › About phone › Wi-Fi MAC address. Home it only sees whether the phone is on the home Wi-Fi, never where you are.</div>')
      + (w.log && w.log.length ? '<div class="hu-lbl">Lately</div><div class="hu-log">' + w.log.map(function(x){ return '<span>' + clock(x.at) + ' · ' + esc(x.t) + '</span>'; }).join('') + '</div>' : '') + '</div>';
    return split ? a + '<!--cut:more-->' + b : a + '<div class="hu-sep"></div>' + b;
  }

  // ---------- taps ----------
  function click(e){
    var b = e.target.closest('[data-hu]'); if (!b || b.disabled) return false;
    var a = b.dataset.hu;
    if (a === 'dim') return true;   // handled on change
    if (a === 'sel'){ sel = b.dataset.t; o.onChange(); }
    else if (a === 'set') send('api/lights/set', { target: b.dataset.t, on: b.dataset.on === '1' });
    else if (a === 'want'){ var w = { target: sel }; w[b.dataset.k] = b.dataset.k === 'color' ? b.dataset.v : +b.dataset.v; send('api/lights/set', w); }
    else if (a === 'more'){ allScenes = !allScenes; o.onChange(); }
    else if (a === 'sleep') send('api/lights/sleep', { target: sel, minutes: +b.dataset.v });
    else if (a === 'nosleep') send('api/lights/sleep-cancel');
    else if (a === 'view'){ view = b.dataset.v; o.onChange(); if (o.top) o.top(); }
    else if (a === 'find') send('api/lights/find');
    else if (a === 'blink') send('api/lights/blink', { mac: b.dataset.mac });
    else if (a === 'forget'){ if (b.dataset.sure) send('api/lights/forget', { mac: b.dataset.mac }); else { b.dataset.sure = '1'; b.textContent = 'Sure?'; } }
    else if (a === 'stog') send('api/lights/schedule-toggle', { id: b.dataset.id });
    else if (a === 'sdel') send('api/lights/schedule-del', { id: b.dataset.id });
    else if (a === 'sf'){ var at = document.getElementById('husat'); if (at) sched.at = at.value; sched[b.dataset.k] = b.dataset.k === 'fade' ? +b.dataset.v : b.dataset.v; o.onChange(); }
    else if (a === 'sday'){ var at2 = document.getElementById('husat'); if (at2) sched.at = at2.value; var d = +b.dataset.v, i = sched.days.indexOf(d); if (i >= 0) sched.days.splice(i, 1); else sched.days.push(d); o.onChange(); }
    else if (a === 'dfind') send('api/devices/find');
    else if (a === 'tv') send('api/tv', { act: b.dataset.v, arg: b.dataset.a });
    else if (a === 'ps5') send('api/ps5', { act: b.dataset.v });
    else if (a === 'psin') send('api/devices/tv-set', { ps5Input: b.dataset.v });
    else if (a === 'away') send('api/away', { on: b.dataset.v === '1' });
    else if (a === 'aset'){ var q = {}; q[b.dataset.k] = b.dataset.k === 'after' ? +b.dataset.v : b.dataset.v === '1'; send('api/away/settings', q); }
    else if (a === 'macopen'){ macOpen = true; o.onChange(); }
    else if (a === 'thisphone') send('api/away/this-phone', { phone: 'your phone' });
    return true;
  }
  function change(e){
    var r = e.target.closest('[data-hu="dim"]'); if (!r) return false;
    var lbl = r.parentNode.querySelector('[data-dimv]'); if (lbl) lbl.textContent = r.value + '%';
    if (e.type === 'change') send('api/lights/set', { target: sel, dimming: +r.value });
    return true;
  }
  function submit(e){
    var f = e.target;
    if (f.dataset && f.dataset.mac){ e.preventDefault(); send('api/lights/edit', { mac: f.dataset.mac, name: f.elements.name.value, room: f.elements.room.value }); return true; }
    if (f.id === 'husched'){ e.preventDefault(); sched.at = document.getElementById('husat').value; send('api/lights/schedule', sched).then(function(j){ if (j && j.ok) sched = null; }); return true; }
    if (f.id === 'humac'){ e.preventDefault(); send('api/away/settings', { mac: document.getElementById('humacv').value, phone: 'your phone' }).then(function(j){ if (j && j.ok) macOpen = false; }); return true; }
    return false;
  }
  function bind(el){ el.addEventListener('input', change); el.addEventListener('change', change); }

  // ---------- the preview page: pretend lights and TV ----------
  var demo = null;
  function demoInit(){
    var b = function(mac, name, room, on, dim, temp){ return { mac: mac, name: name, room: room, gone: false, now: { on: on, dimming: dim, temp: temp } }; };
    L = { bulbs: [b('a1', 'Bed lamp', 'Bedroom', true, 40, 2700), b('a2', 'Ceiling', 'Bedroom', false, 80, 4000), b('a3', 'Desk', 'Bedroom', true, 70, 5000), b('a4', 'Hallway', 'Hallway', false, 60, 2700)],
      rooms: ['Bedroom', 'Hallway'], schedules: [{ id:'s1', at:'07:00', days:[1,2,3,4,5], target:'room:Bedroom', act:'wake', fade:15 }], sleep: null,
      scenes: { 1:'Ocean',2:'Romance',3:'Sunset',4:'Party',5:'Fireplace',6:'Cozy',7:'Forest',8:'Pastel colors',9:'Wake up',10:'Bedtime',11:'Warm white',12:'Daylight',13:'Cool white',14:'Night light',15:'Focus',16:'Relax',17:'True colors',18:'TV time',19:'Plant growth',20:'Spring',21:'Summer',22:'Fall',23:'Deep dive',24:'Jungle',25:'Mojito',26:'Club',27:'Christmas',28:'Halloween',29:'Candlelight',30:'Golden white',31:'Pulse',32:'Steampunk' } };
    D = { tv: { name:'Samsung TV', power:'standby', allowed:true, ps5Input:'KEY_HDMI2' }, ps5: { name:'PS5', state:'rest' },
      away: { auto:true, after:15, phone:'your phone', hasPhone:true, welcome:true, state:'home', since: Date.now() - 3 * 3600e3, log:[{ at: Date.now() - 3 * 3600e3, t:'Home. Lights on' }, { at: Date.now() - 9 * 3600e3, t:'You left. lights off, TV off' }] },
      apps: [['netflix','Netflix'],['youtube','YouTube'],['prime','Prime Video'],['disney','Disney+'],['spotify','Spotify'],['appletv','Apple TV']].map(function(x){ return { id:x[0], name:x[1] }; }) };
  }
  var COL = { red:[255,43,43], orange:[255,122,26], yellow:[255,210,26], green:[43,212,90], teal:[24,196,166], cyan:[42,214,255], blue:[47,91,255], purple:[140,43,255], violet:[168,107,255], pink:[255,79,168], magenta:[255,43,210] };
  function demoApply(t, w){
    var list = L.bulbs.filter(function(b){ return t === 'all' || t === 'mac:' + b.mac || t === 'room:' + b.room; });
    list.forEach(function(b){ var n = b.now;
      if (w.on === false){ n.on = false; return; } n.on = true;
      if (w.dimming) n.dimming = w.dimming; if (w.step) n.dimming = Math.max(10, Math.min(100, (n.dimming || 50) + w.step));
      if (w.scene){ n.scene = w.scene; delete n.r; } else if (w.color){ var c = COL[w.color]; n.r = c[0]; n.g = c[1]; n.b = c[2]; delete n.scene; } else if (w.temp){ n.temp = w.temp; delete n.r; delete n.scene; } });
    var nm = t === 'all' ? 'All lights' : t.indexOf('room:') === 0 ? t.slice(5) + ' lights' : (list[0] || {}).name;
    return nm + (w.on === false ? ' off' : w.scene ? ': ' + L.scenes[w.scene] : w.color ? ' ' + w.color : w.dimming ? ' at ' + w.dimming + '%' : w.step ? (w.step > 0 ? ' brighter' : ' dimmer') : ' on') + ' (preview)';
  }
  function demoSend(path, b){
    var msg = '';
    if (path === 'api/lights/set') msg = demoApply(b.target || 'all', b);
    else if (path === 'api/lights/sleep'){ L.sleep = { at: Date.now() + b.minutes * 60e3, target: b.target }; msg = 'Off in ' + b.minutes + ' min (preview)'; }
    else if (path === 'api/lights/sleep-cancel'){ L.sleep = null; msg = 'Sleep timer off'; }
    else if (path === 'api/lights/schedule'){ L.schedules.push(Object.assign({ id: 's' + Date.now() }, b)); msg = 'Schedule saved (preview)'; }
    else if (path === 'api/lights/schedule-del'){ L.schedules = L.schedules.filter(function(x){ return x.id !== b.id; }); msg = 'Schedule removed'; }
    else if (path === 'api/lights/schedule-toggle'){ L.schedules.forEach(function(x){ if (x.id === b.id) x.off = !x.off; }); }
    else if (path === 'api/lights/edit'){ L.bulbs.forEach(function(x){ if (x.mac === b.mac){ x.name = b.name; x.room = b.room; } }); L.rooms = L.bulbs.map(function(x){ return x.room; }).filter(function(r, i, a){ return r && a.indexOf(r) === i; }); msg = 'Saved'; }
    else if (path === 'api/tv'){ if (b.act === 'on' || b.act === 'app' || b.act === 'input') D.tv.power = 'on'; if (b.act === 'off') D.tv.power = 'standby'; msg = { on:'TV on', off:'TV off', volup:'Louder', voldown:'Quieter', mute:'Mute pressed', app:'Opening ' + b.arg, input:'TV on ' + String(b.arg).replace('KEY_', '') }[b.act] + ' (preview)'; }
    else if (path === 'api/ps5'){ D.ps5.state = b.act === 'on' ? 'on' : 'rest'; D.tv.power = b.act === 'on' ? 'on' : 'standby'; msg = (b.act === 'on' ? 'PS5 waking up through the TV' : 'TV off. The PS5 rests with it') + ' (preview)'; }
    else if (path === 'api/devices/tv-set'){ D.tv.ps5Input = b.ps5Input; msg = 'Saved'; }
    else if (path === 'api/away'){ D.away.state = b.on ? 'away' : 'home'; D.away.since = Date.now(); if (b.on){ L.bulbs.forEach(function(x){ x.now.on = false; }); D.tv.power = 'standby'; } msg = (b.on ? 'Away: lights off, TV off' : 'Welcome home') + ' (preview)'; }
    else if (path === 'api/away/settings'){ Object.keys(b).forEach(function(k){ if (k !== 'mac' && k !== 'phone') D.away[k] = b[k]; }); msg = 'Saved'; }
    else msg = 'That works on the real laptop';
    o.onChange(); if (msg) o.toast(msg); return Promise.resolve({ ok: true });
  }

  window.HomeUI = { init: function(opts){ o = opts; }, load: load, lights: lights, devices: devices, click: click, submit: submit, bind: bind, reset: function(){ view = 'main'; },
    heads: function(page){ return page === 'devices' ? { a:'TV and PS5', b:'Away' } : view === 'setup' ? { a:'Names and rooms' } : view === 'sched' ? { a:'Schedules', b:'Add one' } : { a:'Lights', b: selName() }; },
    data: function(){ return { lights: L, devices: D }; }, typing: function(){ var ae = document.activeElement; return !!(ae && ae.closest && ae.closest('.hu-form,#husched,#humac')); },
    demoApply: function(t, w){ if (!L) demoInit(); var m = demoApply(t, w); o.onChange(); return m; }, demoAway: function(on){ if (!L) demoInit(); return demoSend('api/away', { on: on }); }, stale: function(){ return Date.now() - stale > 20e3; } };
})();
