// How long to run the car and how to set its heat, from the weather outside. Used by the server and both screens.
// Pure rules, no network: plan(weather, prefs) -> { minutes, temp, defrost, wheel, rear, seats, cool, why }.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.CarPlan = make(); })(this, function () {
  'use strict';
  const MIN = 2, MAX = 8;                 // minutes the car may run
  const LOW = 16, HIGH = 28;              // °C every Bluelink car accepts
  const SNOW = [56, 57, 66, 67, 71, 73, 75, 77, 85, 86];                 // snow, freezing drizzle or rain (WMO codes)
  const WET = [45, 48, 51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99];  // fog, rain, storms
  const SEAT = { off: 0, low: 6, medium: 7, high: 8, 'low cool': 3, 'medium cool': 4, 'high cool': 5 };   // Bluelink seat codes
  const DEFAULTS = { seats: true, wheel: true, vented: false, warmer: 0, extra: 0 };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const half = n => Math.round(n * 2) / 2;

  function prefsOf(p) {
    p = p || {};
    return { seats: p.seats !== false, wheel: p.wheel !== false, vented: !!p.vented,
      warmer: clamp(Math.round(+p.warmer || 0), -3, 3), extra: clamp(Math.round(+p.extra || 0), -2, 2) };
  }

  function plan(wx, prefs) {
    const p = prefsOf(prefs);
    if (!wx || !wx.ok || !Number.isFinite(+wx.temp)) {
      return finish({ minutes: 5, temp: 21, defrost: false, rear: false, wheel: false, seats: 'off', cool: false,
        why: 'No weather right now, so a normal start.' }, p);
    }
    const t = +wx.temp, f = Number.isFinite(+wx.feels) ? +wx.feels : t, code = +wx.code;
    const snow = SNOW.includes(code), wet = WET.includes(code);
    // How cold is the car itself? A car parked outside sinks to the night's low and then warms back up with the air,
    // over about six hours. nightLo is the lowest temperature of the last 10 hours, nightLoAgo how many hours ago it was.
    const lo = wx.nightLo == null ? NaN : +wx.nightLo;
    const ago = Number.isFinite(+wx.nightLoAgo) && wx.nightLoAgo !== null ? clamp(+wx.nightLoAgo, 0, 10) : 0;
    const soak = Number.isFinite(lo) && lo < t ? lo + (t - lo) * Math.min(1, ago / 6) : t;
    // The coldest of how it feels outside now and how cold the car got decides the warm-up.
    // Summer: a car parked in the sun gets far hotter than the air, about 15° more in full sun and 8° with some cloud.
    // Only in the day, and only when it is at least 15° out. The hotter of how it feels and the sun-baked car decides the cooling.
    const sunny = wx.day === true && t >= 15 ? (code <= 1 ? 15 : code === 2 ? 8 : 0) : 0;
    const heat = Math.max(f, t + sunny), baked = heat > f + 1;
    // Wind makes it feel colder to a person, but a parked car never gets colder than the air. Dec 4: a drizzly 7°
    // evening felt like 4.5° in the wind, which landed in the "Cold" plan with both defrosters. Wind now counts half:
    // the plan goes by halfway between the air and how it feels.
    const fw = f < t ? (t + f) / 2 : f, windy = fw > f + 0.5;
    const c = Math.min(fw, soak), night = heat <= 25 && Number.isFinite(lo) && soak < fw;
    // Dec 4: 22° felt only a bit warm on a cold morning, so the cabin aims higher the colder it is.
    // A higher set-point also keeps the heater on full for longer during a short run.
    let r;
    const COOL = (minutes, temp, seats, why) => ({ minutes, temp, defrost: false, rear: false, wheel: false, seats, cool: true, why });
    if (heat > 45) r = COOL(8, 17, 'high cool', 'Baking hot');
    else if (heat > 40) r = COOL(7, 18, 'high cool', 'Very hot');
    else if (heat > 35) r = COOL(6, 19, 'high cool', 'Hot');
    else if (heat > 30) r = COOL(5, 20, 'medium cool', 'Hot');
    else if (heat > 25) r = COOL(4, 21, 'medium cool', 'Warm, cooling');
    else if (c < -20) r = { minutes: 8, temp: 27, defrost: true, rear: true, wheel: true, seats: 'high', why: 'Bitter cold' };
    else if (c < -10) r = { minutes: 8, temp: 26, defrost: true, rear: true, wheel: true, seats: 'high', why: 'Very cold' };
    else if (c < -5) r = { minutes: 7, temp: 25, defrost: true, rear: true, wheel: true, seats: 'medium', why: 'Freezing' };
    else if (c < 0) r = { minutes: 6, temp: 24, defrost: true, rear: true, wheel: true, seats: 'medium', why: 'Below freezing' };
    else if (c < 5) r = { minutes: 5, temp: 23, defrost: t <= 3, rear: t <= 3, wheel: true, seats: 'low', why: t <= 3 ? 'Cold, frost likely' : 'Cold' };
    else if (c < 10) r = { minutes: 3, temp: 22, defrost: false, rear: false, wheel: false, seats: 'low', why: 'Chilly' };
    else if (c < 15) r = { minutes: 2, temp: 21, defrost: false, rear: false, wheel: false, seats: 'off', why: 'Cool' };
    else r = { minutes: 2, temp: 21, defrost: false, rear: false, wheel: false, seats: 'off', why: 'Mild, fan only' };
    const bits = [r.why + ' (feels ' + Math.round(f) + '°' + (windy ? ' in the wind, ' + Math.round(t) + '° air' : '') + (night ? ', car about ' + Math.round(soak) + '° after ' + Math.round(lo) + '° overnight' : r.cool && baked ? ', car about ' + Math.round(heat) + '° in the sun' : '') + ', so ' + r.temp + '°)'];
    if (snow) { r.minutes += 2; r.defrost = true; r.rear = true; bits.push('snow or ice, so extra time and defrost'); }
    // Fog clouds the windshield, so it gets the front defrost. Rain alone doesn't need defrost or extra time:
    // only rain near freezing (3° or less) can ice the glass, so only then do both defrosters come on.
    else if (wet && !r.cool && (code === 45 || code === 48)) { r.defrost = true; bits.push('foggy, so defrost'); }
    else if (wet && !r.cool && t <= 3) { r.defrost = true; r.rear = true; bits.push('rain near freezing, so defrost'); }
    // Frost on the glass after a night near freezing, until the morning has had a few hours to melt it.
    if (!r.cool && !snow && Number.isFinite(lo) && lo <= 2 && ago <= 5 && !r.defrost) {
      r.defrost = true; r.rear = true; bits.push('it was ' + Math.round(lo) + '° overnight, so defrost for frost');
    }
    r.why = bits.join(', ') + '.';
    return finish(r, p);
  }

  function finish(r, p) {
    r.cool = !!r.cool;
    r.minutes = clamp(r.minutes + p.extra, MIN, MAX);
    r.temp = clamp(half(r.temp + p.warmer), LOW, HIGH);
    if (!p.wheel) r.wheel = false;
    if (!p.seats || (/cool/.test(r.seats) && !p.vented)) r.seats = 'off';
    return r;
  }

  // what someone changed on the screen, checked and kept in range
  function tidy(o, base) {
    o = o || {}; base = base || plan(null);
    const seats = Object.prototype.hasOwnProperty.call(SEAT, o.seats) ? o.seats : base.seats;
    return { minutes: clamp(Math.round(+o.minutes || base.minutes), MIN, MAX), temp: clamp(half(+o.temp || base.temp), LOW, HIGH),
      defrost: o.defrost == null ? base.defrost : !!o.defrost, rear: o.rear == null ? base.rear : !!o.rear,
      wheel: o.wheel == null ? base.wheel : !!o.wheel, seats, cool: !!base.cool };
  }

  // one line a person can read: "6 min · 26° · defrost · heated wheel · your seat medium"
  function words(r) {
    const a = [r.minutes + ' min', r.temp + '°'];
    if (r.defrost) a.push('defrost');
    if (r.wheel) a.push('heated wheel');
    if (r.seats !== 'off') a.push((r.passenger ? 'both front seats ' : 'your seat ') + r.seats);
    return a.join(' · ');
  }

  return { plan, tidy, words, prefsOf, SEAT, MIN, MAX, LOW, HIGH, DEFAULTS };
});
