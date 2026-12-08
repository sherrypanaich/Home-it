// Home it's sentence templates: the way Home Assistant's Assist understands commands, offline and with no AI.
// Each command has a list of sentences written in hassil's template syntax, the same syntax Assist and the
// home-assistant-intents phrase library use:
//
//   (a|b)      one of these       [x]      optional        <rule>   a shared piece, like <the> or <lights>
//   {slot}     a value: a room, a light, a time, a length of time, a number, or free words (a song, a list item)
//
// A sentence must match the whole of what was heard. When several match, the most specific one wins: the one
// with the most words that are not free words. So "turn off all alarms" goes to alarms, never to lights.
// When two different commands match equally well, Home it asks which one you meant.
//
// Some phrasings are borrowed from home-assistant-intents (github.com/OHF-Voice/intents, Apache License 2.0).
//
//   INTENTS.match(text, ctx) -> [{ cmd, score, id }] best first     text is already normalised by commands.js
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.INTENTS = make(); })(this, function () {
  'use strict';

  // ---------- shared pieces (expansion rules) ----------
  const RULES = {
    the: '(the|my|our|this|that|these|those)',
    all: '(all [of] [(the|my|our)]|every [single]|each [and every]|both [(the|my)])',
    pls: '[(please|now|for me|right now|thanks|thank you)]',
    can: '[(can|could|would|will) you] [please] [go ahead and] [just]',
    i_want: '[(i want to|i wanna|i would like to|id like to|i need to|lets|let us)]',
    lights: '(light|lights|lighting|lamp|lamps|bulb|bulbs)',
    on: '(turn on|switch on|put on|power on|flip on)',
    off: '(turn off|switch off|shut off|power off|flip off|kill|cut|shut down|turn out|put out)',
    turn: '(turn|switch|flip|shut|put|power|set)',
    cancel: '(cancel|delete|remove|clear|stop|turn off|switch off|disable|get rid of|drop|erase|kill|dismiss|undo|deactivate|unset)',
    set: '(set|make|create|add|start|put|turn on|schedule|give me|new|setup|set up)',
    a: '[(a|an|the|my|another|one more|new|1)]',
    what_is: '(whats|what is|what are|tell me|show me|read me|read|give me|say)',
    list_verb: '(list|show|read|tell me|read me|read out|check|give me|go through|show me)',
    day: '(today|tomorrow|tonight|this morning|this afternoon|this evening|this week|this weekend|on the weekend|later|right now|now|outside)',
    tv: '(tv|television|telly|the tv|the television|smart tv|samsung)',
    ps5: '(ps5|ps 5|ps five|playstation|play station|playstation 5|the ps5|the playstation|my ps5|my playstation|console|the console)',
    music: '(music|song|songs|spotify|track|tunes|playlist|the music|the song|my music)',
    everything: '(everything|it all|all of it|the whole house|the house|all devices|all the devices|all the things|the lot)'
  };

  // ---------- the commands ----------
  // out(slots, s) -> the same plain action commands.js has always returned ({ kind, ... }).
  // w: a small nudge for ties (higher wins), used rarely.
  const I = [];
  const add = (id, sentences, out, w) => I.push({ id, sentences, out, w: w || 0 });
  const alarmTime = v => ({ at: v.time || null, inMin: v.time ? null : v.duration != null ? v.duration : null });
  const day = v => /\btomorrows?\b/.test(v._s);
  const withMusic = v => !!v.music;

  // ----- alarms -----
  add('alarm.off.all', [
    '<can> <cancel> <all> alarms <pls>', '<can> <cancel> [<the>] alarms <pls>', '<can> <cancel> [(all|both|any)] [<the>] alarms [(for|on)] [<day>] <pls>',
    '<can> <turn> [<all>] [<the>] alarms off <pls>', '<can> <turn> off [<all>] [<the>] alarms <pls>', '[<all>] [<the>] alarms off <pls>',
    '(no|none of the) [more] alarms <pls>', 'i dont (want|need) [any] [(more|the)] alarms [<day>]', '<cancel> (every|each) alarm', 'alarms (off|gone|cancelled)',
    '<cancel> [<all>] [<the>] alarms and reminders', 'clear [<all>] [<the>] alarms and timers'
  ], (v, s) => ({ kind: 'alarm', act: 'off', all: true, reminders: /reminder/.test(s) }));
  add('alarm.off.one', [
    '<can> <cancel> <a> alarm <pls>', '<can> <cancel> [<a>] (next|first|last|morning|tomorrows|tomorrow|todays|today|upcoming) alarm <pls>',
    '<can> <cancel> [<a>] {time} alarm <pls>', '<can> <cancel> [<a>] alarm (for|at|set for) {time} [<day>] <pls>', '<can> <cancel> [<a>] alarm [(for|on)] <day> <pls>',
    '<can> <turn> <a> alarm off <pls>', '<can> <turn> [<a>] {time} alarm off', 'alarm off', 'i dont need [<a>] alarm [<day>]', 'no alarm [<day>]', 'skip [<a>] [next] alarm'
  ], v => ({ kind: 'alarm', act: 'off', all: false, at: v.time || null, tomorrow: day(v) }));
  add('alarm.list', [
    '(what|which) alarms (do i have|have i (got|set)|are (set|on)|did i set) [<day>]', '(what|which) alarms are there', '<list_verb> [<all>] [<the>] alarms [<day>]',
    '(do i have|have i (got|set)|is there|are there|did i set) [(an|any|a)] alarm[s] [set] [(for|on)] [<day>]', 'when is [<the>] [next] alarm [set] [for]',
    'what time is [<the>] [next] alarm [set] [for]', '(what|when) [time] did i set [<the>] alarm [for]', 'whats [<the>] [next] alarm [set] [for]',
    '[<the>] alarms', 'is [<the>] alarm (set|on)', 'alarms [<day>]', 'how many alarms (do i have|are set)'
  ], () => ({ kind: 'ask', what: 'alarms' }));
  add('alarm.set', [
    '<can> <set> <a> alarm [(for|at|to)] {time} [<day>] [{music}] <pls>', '<can> <set> <a> alarm [(for|on)] <day> [(at|for)] {time} [{music}] <pls>',
    '<can> <set> <a> {time} alarm [<day>] [{music}]', '<can> <set> <a> alarm (in|for) {duration} [{music}]', '<can> <set> <a> alarm [{music}] [(for|at)] {time} [<day>]',
    'alarm [(for|at)] {time} [<day>] [{music}]', 'alarm in {duration}', '{time} alarm [<day>]',
    '<can> wake me [up] [(at|by|for)] {time} [<day>] [{music}] <pls>', '<can> wake me [up] <day> [(at|by)] {time} [{music}]', '<can> wake me [up] in {duration} [{music}]',
    '<can> get me up [(at|by)] {time} [<day>]', 'i (need|want|have) to (wake|get) up (at|by) {time} [<day>]', 'i (need|want|have) to (wake|get) up <day> (at|by) {time}',
    'i need an alarm [(for|at)] {time} [<day>]', 'make sure im up (at|by) {time} [<day>]'
  ], v => Object.assign({ kind: 'alarm', act: 'set', music: withMusic(v), tomorrow: day(v) }, alarmTime(v)));
  add('alarm.set.ask', [
    '<can> <set> <a> alarm [<day>] [{music}] <pls>', '<can> <set> [<a>] alarm[s] <pls>', '(i need|i want|give me) [(a|an)] alarm [<day>]', 'alarm [please]', 'new alarm',
    '<can> wake me [up] [<day>] [{music}] <pls>', 'turn [the] alarm on', 'alarm on', 'can you set alarms'
  ], v => ({ kind: 'alarm', act: 'set', need: 'time', music: withMusic(v), tomorrow: day(v) }));
  add('snooze', ['snooze [(it|the alarm|alarm|that)] [(for|another)] [{duration}]', '{n} more minutes', '(give me|just) {n} more minutes', 'not yet'],
    () => ({ kind: 'snooze' }));

  // ----- timers -----
  add('timer.set', [
    '<can> <set> <a> timer (for|of) {duration} <pls>', '<can> <set> <a> {duration} timer <pls>', '<can> <set> <a> timer {duration}', 'timer [(for|of)] {duration}',
    '{duration} timer', '<can> count down [(from|for)] {duration}', 'countdown [(from|for)] {duration}', '<can> time {duration}', 'start [(a|the)] {duration} countdown',
    '<can> <set> <a> timer for {duration} for [<the>] {what}', '<can> <set> <a> {duration} timer for [<the>] {what}', 'tell me (in|after) {duration}'
  ], v => v.duration > 1440 ? { kind: 'timer', cant: 'long' } : { kind: 'timer', min: Math.max(1, Math.round(v.duration)) });   // up to a day
  add('timer.set.ask', ['<can> <set> <a> timer <pls>', '<can> <set> <a> countdown', 'timer', 'new timer', 'i need a timer'], () => ({ kind: 'timer', need: 'time' }));
  add('timer.off', ['<can> <cancel> [<all>] [<a>] timer[s] <pls>', '<can> <turn> [<a>] timer off', 'timer off', 'no timer', 'never mind the timer', '<cancel> [the] countdown'],
    () => ({ kind: 'timer', min: 0 }));
  add('timer.ask', ['how (much time|long) [is] (left|remaining) [on [<the>] timer]', 'how long (left|to go) [on [<the>] timer]', '(whats|check) [<the>] timer',
    'how is [<the>] timer [doing]', 'time left', 'is [<the>] timer (done|still going|running)', 'how much longer [on [<the>] timer]', 'when is [<the>] timer (done|up)'],
    () => ({ kind: 'ask', what: 'timer' }));

  // ----- reminders (setting one with free words stays with commands.js, which reads times out of sentences) -----
  add('remind.list', ['(what|which) reminders (do i have|have i set|are there|are set)', '<list_verb> [<all>] [<the>] reminders [<day>]',
    '(do i have|are there|have i set) any reminders [<day>]', '[<the>] reminders', 'what did i ask you to remind me [about]', 'what am i (supposed|meant) to remember'],
    () => ({ kind: 'ask', what: 'reminders' }));
  add('remind.off.all', ['<can> <cancel> <all> reminders <pls>', '<can> <cancel> [<the>] reminders <pls>', 'no more reminders', '<turn> [<all>] [<the>] reminders off'],
    () => ({ kind: 'remind', act: 'off', all: true }));
  add('remind.off.one', ['<can> <cancel> <a> reminder <pls>', '<can> <cancel> <a> reminder (about|to|for|at) {what}', '<can> <cancel> <a> {what} reminder', 'never mind [<the>] reminder'],
    v => ({ kind: 'remind', act: 'off', all: false, t: v.what || '' }));
  add('remind.set.ask', ['<can> <set> <a> reminder <pls>', 'remind me', 'reminder', 'i need a reminder', '(can you|could you) remind me [of something]', 'remind me something'],
    () => ({ kind: 'remind', need: 'what' }));

  // ----- lights -----
  const where = v => v.where ? v.where.t : 'all';
  add('lights.off', [
    '<can> <off> [<all>] [<the>] [{where}] <lights> [in] [<the>] [{where}] <pls>', '<can> <off> [<all>] [<the>] <lights> (in|on|at) [<the>] {where} <pls>',
    '<can> <off> [<the>] {where} <pls>', '<can> <turn> [<all>] [<the>] [{where}] <lights> (off|out) [in] [<the>] [{where}] <pls>', '<can> <turn> [<the>] {where} [<lights>] (off|out) <pls>',
    '[<all>] [<the>] [{where}] <lights> (off|out) [in] [<the>] [{where}] <pls>', '{where} off', '<lights> out', 'no [more] lights', 'kill the lights', 'lights off everywhere',
    'make it dark [in] [<the>] [{where}]', 'darkness', 'i dont need [<the>] <lights> [on]'
  ], v => ({ kind: 'lights', target: where(v), want: { on: false } }));
  add('lights.on', [
    '<can> <on> [<all>] [<the>] [{where}] <lights> [in] [<the>] [{where}] <pls>', '<can> <on> [<all>] [<the>] <lights> (in|on|at) [<the>] {where} <pls>',
    '<can> <on> [<the>] {where} <pls>', '<can> <turn> [<all>] [<the>] [{where}] <lights> on [in] [<the>] [{where}] <pls>', '<can> <turn> [<the>] {where} [<lights>] on <pls>',
    '[<all>] [<the>] [{where}] <lights> on [in] [<the>] [{where}] <pls>', '{where} on', 'lights please', 'lights', 'light it up', 'let there be light',
    'i cant see', '(its|it is) [too] dark [in here]', 'i need [some] light [in] [<the>] [{where}]'
  ], v => ({ kind: 'lights', target: where(v), want: { on: true } }));
  add('lights.level', [
    '<can> (set|turn|make|put|dim|brighten|change|bring) [<all>] [<the>] [{where}] [<lights>] [(in|on)] [<the>] [{where}] (to|at) {percent} <pls>',
    '[<all>] [<the>] [{where}] <lights> [(to|at)] {percent}', '[{where}] brightness [(to|at)] {percent}', '<can> (set|turn|change) [<the>] brightness [(to|at)] {percent} [in] [<the>] [{where}]',
    '<can> dim [<the>] [{where}] [<lights>] to {percent}', '{percent} [brightness] [in] [<the>] [{where}]'
  ], v => ({ kind: 'lights', target: where(v), want: +v.percent === 0 ? { on: false } : { dimming: Math.max(10, Math.min(100, v.percent)) } }));   // 0 percent is off
  add('lights.dim', ['<can> (dim|lower|darken) [<all>] [<the>] [{where}] [<lights>] [(in|on)] [<the>] [{where}] [a (bit|little)] <pls>',
    '<can> (make|turn) [<the>] [{where}] [<lights>] (dimmer|darker|lower|down|less bright) [a (bit|little)] <pls>', '<can> turn down [<the>] [{where}] <lights> <pls>', '<lights> down',
    '(its|it is|the lights are) too bright [in here]', 'dimmer', 'darker', 'a bit darker'],
    v => ({ kind: 'lights', target: where(v), want: { step: -25 } }));
  add('lights.bright', ['<can> (brighten|raise) [<all>] [<the>] [{where}] [<lights>] [(in|on)] [<the>] [{where}] [a (bit|little)] <pls>',
    '<can> (make|turn) [<the>] [{where}] [<lights>] (brighter|lighter|up|more bright) [a (bit|little)] <pls>', '<can> turn up [<the>] [{where}] <lights> <pls>', '<lights> up',
    'brighter', 'more light', 'a bit brighter', '<lights> (full|all the way up|max|to max|to full)', 'full brightness'],
    v => /full|max|all the way/.test(v._s || '') ? { kind: 'lights', target: where(v), want: { dimming: 100 } } : { kind: 'lights', target: where(v), want: { step: 25 } });
  add('lights.color', ['<can> (make|turn|set|change|switch|put) [<all>] [<the>] [{where}] [<lights>] [(in|on)] [<the>] [{where}] [(to|into)] {color} <pls>',
    '[<the>] [{where}] <lights> [to] {color}', '{color} <lights> [in] [<the>] [{where}]', 'make it {color} [in] [<the>] [{where}]', '{color} [please]', 'go {color}'],
    v => ({ kind: 'lights', target: where(v), want: { color: v.color } }));
  add('lights.white', ['<can> (make|turn|set|change|switch|put) [<all>] [<the>] [{where}] [<lights>] [(to|into)] {white} [white] [light] <pls>',
    '[<the>] [{where}] <lights> [to] {white} [white]', '{white} white [<lights>]', 'make it {white} [white]', '{white} <lights>'],
    v => ({ kind: 'lights', target: where(v), want: { temp: v.white } }));
  add('lights.scene', ['[<can>] [(set|start|turn on|put on|switch to|go to|change to|activate|use)] [<the>] [{where}] [<lights>] [(to|into)] {scene} (mode|scene|vibe|lights|lighting|time|setting)',
    '<can> (set|start|turn on|put on|switch to|activate) [<the>] {scene} [(mode|scene|vibe|lights|lighting)] [in] [<the>] [{where}]', '{scene} (mode|time|scene|vibes)', '(its|it is) {scene} time',
    '[<the>] [{where}] <lights> (to|on) {scene} [(mode|scene)]', 'make it [feel] {scene}'],
    v => ({ kind: 'lights', target: where(v), want: { scene: v.scene } }));
  add('lights.sleep', ['<can> <off> [<all>] [<the>] [{where}] <lights> (in|after) {duration} <pls>', '<can> <turn> [<the>] [{where}] <lights> off (in|after) {duration}',
    '[<the>] [{where}] <lights> off (in|after) {duration}', 'sleep timer [(for|of)] {duration}', '<set> [a] sleep timer [(for|of)] {duration}', 'lights out in {duration}'],
    v => ({ kind: 'sleep', target: where(v), minutes: v.duration }));
  add('lights.ask', ['(are|is) [any of] [<the>] [{where}] <lights> [still] on [in] [<the>] [{where}]', '(which|what) <lights> are (on|still on)', 'did i leave [<the>] [{where}] <lights> on',
    'are [<the>] lights off'], v => ({ kind: 'ask', what: 'lights', target: where(v) }));

  // ----- everything, away, goodnight -----
  add('alloff', ['<can> <off> <everything> <pls>', '<can> <turn> <everything> off <pls>', '<everything> off', 'shut (it all|everything) (down|off)', 'all off', 'turn off all [the] devices'],
    () => ({ kind: 'alloff' }));
  add('goodnight', ['good night [jar]', 'goodnight [jar]', 'night night', 'im going to (bed|sleep)', 'time for bed', 'bed time [mode]', 'bedtime [mode]', 'nighty night'], () => ({ kind: 'goodnight' }));
  add('away', ['(im|i am) (leaving|heading out|going out|off to work|out|off)', 'away mode [on]', 'leaving (now|home)', 'bye [jar]', 'see you later', 'im going (out|to work)'], () => ({ kind: 'away', on: true }));
  add('home', ['(im|i am) (home|back)', 'home mode', 'away mode off', 'honey im home'], () => ({ kind: 'away', on: false }));

  // ----- TV -----
  add('tv.on', ['<can> <on> <tv> <pls>', '<can> <turn> <tv> on <pls>', '<tv> on', 'start [the] tv', 'wake [up] [the] tv'], () => ({ kind: 'tv', act: 'on' }));
  add('tv.off', ['<can> <off> <tv> <pls>', '<can> <turn> <tv> off <pls>', '<tv> off', 'no more tv', 'stop [the] tv'], () => ({ kind: 'tv', act: 'off' }));
  add('tv.mute', ['<can> (mute|unmute) [<the>] [(tv|television|sound|volume|it)] <pls>', 'sound (off|on)', '(tv|television) (mute|unmute)'], () => ({ kind: 'tv', act: 'mute' }));
  add('tv.up', ['<can> (turn|crank) [<the>] (tv|television|tv volume|volume) up [by {n}] <pls>', '<can> turn up [<the>] (tv|television|tv volume|volume) [by {n}]', '[tv] volume up [by] [{n}]',
    '[<the>] tv louder', 'make [<the>] tv louder', 'louder [please]', '(turn|crank) it up', 'i cant hear [(it|the tv)]'], v => ({ kind: 'tv', act: 'volup', arg: v.n || 3 }));
  add('tv.down', ['<can> turn [<the>] (tv|television|tv volume|volume) down [by {n}] <pls>', '<can> turn down [<the>] (tv|television|tv volume|volume) [by {n}]', '[tv] volume down [by] [{n}]',
    '[<the>] tv quieter', 'make [<the>] tv quieter', '(quieter|softer) [please]', 'turn it down', 'too loud'], v => ({ kind: 'tv', act: 'voldown', arg: v.n || 3 }));
  add('tv.app', ['<can> (open|launch|start|put on|go to|switch to|play) [<the>] {app} [(on|in) [<the>] (tv|television)] <pls>', '{app} [on [<the>] (tv|television)] [please]',
    'i want to watch {app}', 'lets watch {app}', 'watch {app}'], v => ({ kind: 'tv', act: 'app', arg: v.app }));
  add('tv.input', ['<can> (switch|change|set|put) [<the>] (tv|television|input) to hdmi {n}', 'hdmi {n}', '(tv|input) hdmi {n}'],
    v => v.n >= 1 && v.n <= 4 ? { kind: 'tv', act: 'input', arg: 'KEY_HDMI' + v.n } : null);

  // ----- PS5 -----
  add('ps5.on', ['<can> <on> <ps5> <pls>', '<can> <turn> <ps5> on <pls>', '<ps5> on', '(start|wake [up]|launch|boot [up]|fire up|open) <ps5>', 'i want to (play|game)', 'lets (play|game)', 'game time',
    'play (games|a game|video games) [on <ps5>]'], () => ({ kind: 'ps5', act: 'on' }));
  add('ps5.off', ['<can> <off> <ps5> <pls>', '<can> <turn> <ps5> off <pls>', '<ps5> (off|to sleep|rest mode)', '(put|send) <ps5> (to sleep|in rest mode|into rest mode)', '(stop|close) <ps5>'],
    () => ({ kind: 'ps5', act: 'off' }));
  add('tvps5.off', ['<can> <off> [<the>] <tv> and [<the>] <ps5> <pls>', '<can> <off> [<the>] <ps5> and [<the>] <tv> <pls>', '<can> <turn> [<the>] <tv> and [<the>] <ps5> off',
    '<can> <turn> [<the>] <ps5> and [<the>] <tv> off'], () => ({ kind: 'multi', parts: [{ kind: 'tv', act: 'off' }, { kind: 'ps5', act: 'off' }] }));

  // ----- music (playing a named song or playlist stays with commands.js, which knows Spotify's words) -----
  add('music.pause', ['<can> (pause|stop) [<the>] <music> <pls>', '<can> <off> [<the>] <music> <pls>', '<can> <turn> [<the>] <music> off', '<music> off', 'pause [(it|that)] [please]', 'no more music'],
    () => ({ kind: 'music', act: 'pause' }));
  add('music.resume', ['<can> (resume|continue|unpause|restart) [<the>] [<music>] <pls>', 'keep playing', '<music> on', '<can> <on> [<the>] <music>', '<can> <turn> [<the>] <music> on', 'play [some] music',
    'play [some] music on [<the>] {device}', 'play something'], v => ({ kind: 'music', act: 'resume', where: v.device || '' }));
  add('music.next', ['<can> (skip|next) [(this|that|the)] [(song|track|one)] <pls>', '<can> play [<the>] next (song|track|one)', 'next [(song|track|one)] [please]', 'skip [it]', 'i dont like this [song]'],
    () => ({ kind: 'music', act: 'next' }));
  add('music.prev', ['<can> (go back|play [the] previous (song|track)|play [the] last (song|track)) <pls>', 'previous [(song|track)]', 'last song', 'back one [song]', 'play that again'],
    () => ({ kind: 'music', act: 'prev' }));
  add('music.up', ['<can> turn [<the>] <music> up <pls>', '<can> turn up [<the>] <music>', '<can> make [<the>] <music> louder', '<music> louder', '<music> up'],
    () => ({ kind: 'music', act: 'volume', step: 10 }));
  add('music.down', ['<can> turn [<the>] <music> down <pls>', '<can> turn down [<the>] <music>', '<can> make [<the>] <music> (quieter|softer)', '<music> (quieter|softer|down)'],
    () => ({ kind: 'music', act: 'volume', step: -10 }));
  add('music.what', ['(whats|what is) (playing|this song|that song)', 'what song is (this|that|playing)', 'who (sings|is singing|is this) [this] [song]', 'name this song', 'whats playing'],
    () => ({ kind: 'music', act: 'what' }));

  // ----- questions -----
  add('weather', ['<what_is> [<the>] weather [like] [<day>] [outside]', '<what_is> [<the>] (forecast|weather forecast) [(for|<day>)] [<day>]', 'how is [<the>] weather [<day>]',
    'hows [<the>] weather [<day>]', '(will|is) it [(going to|gonna)] (rain|snow|be cold|be hot|be warm|be nice) [<day>]', '(is|will) it (raining|snowing|cold|hot|warm|nice) [<day>] [outside]',
    'do i need (a|an) (jacket|umbrella|coat|sweater|hat) [<day>]', 'how (cold|hot|warm) is it [<day>] [outside]', '<what_is> [<the>] temperature [<day>] [outside]', 'whats it like outside',
    'weather [<day>]', '[<the>] forecast', 'whats it going to be like [<day>]', 'should i (wear|bring|take) (a|an) (jacket|umbrella|coat)'],
    v => ({ kind: 'ask', what: 'weather', when: /tomorrow/.test(v._s) ? 'tomorrow' : /week/.test(v._s) ? 'week' : '' }));
  add('time', ['what time is it [<day>]', '<what_is> [<the>] [current] time', 'time [please]', 'do you know [what] [<the>] time [it is]', 'what time it is'], () => ({ kind: 'ask', what: 'time' }));
  add('date', ['<what_is> [<the>] date [today]', 'what day [of the week] is (it|today)', 'what (day|date) is it [today]', 'what is today', 'whats today', 'todays date', 'date'], () => ({ kind: 'ask', what: 'date' }));
  add('bills', ['(what|which) bills (are|r) [coming] [up] [due] [<day>]', '(any|do i have any|are there any) bills [(due|coming up)] [<day>]', '<list_verb> [<the>] bills',
    'what do i (have to pay|need to pay) [<day>]', 'when is [<the>] {what} [bill] due', 'whats due [<day>]', 'bills [<day>]', 'what bills do i have [<day>]', 'is anything due [<day>]',
    'what payments are (due|coming up)'], () => ({ kind: 'ask', what: 'bills' }));
  add('inbox', ['<what_is> [new] (in|on) [<the>] inbox', '(read|read me|read out|check|go through|tell me) [(whats in|about)] [<the>] inbox', '(any|do i have any|anything) new [(messages|updates|things|news)] [in [<the>] inbox]', 'whats new',
    '(any|do i have|do i have any|are there any) [new] (messages|updates|news)', 'inbox', 'check [<the>] (messages|updates)'], () => ({ kind: 'ask', what: 'inbox' }));
  add('money', ['how much do i owe', 'who owes (me|who)', '<what_is> [<the>] balance', 'how much (can i spend|is safe to spend|money do i have)', 'how am i doing (on|with) money'],
    () => ({ kind: 'ask', what: 'money' }));
  add('today', ['<what_is> [on] [<the>] (day|schedule|agenda|plan) [<day>]', 'what do i have [on] [<day>]', 'whats happening [<day>]', 'my day'], v => ({ kind: 'ask', what: /tomorrow/.test(v._s) ? 'tomorrow' : 'today' }));
  add('nextshift', ['when do i work [next]', 'when (is|s) [<the>] next shift', 'when am i working [next]', 'do i work [<day>]', 'am i working [<day>]'],
    v => /tomorrow/.test(v._s) ? { kind: 'ask', what: 'tomorrow' } : { kind: 'ask', what: 'nextshift' });

  // ----- only my voice -----
  add('voice.learn', ['<can> (learn|remember|get to know) my voice <pls>', '<can> only (listen|answer|respond) to (me|my voice) <pls>', '(set up|turn on) (voice match|voice print|my voice profile|only my voice)',
    'only my voice [please]', 'voice match [on]'], () => ({ kind: 'voiceprint', act: 'learn' }));
  add('voice.forget', ['<can> forget my voice <pls>', '<can> (listen|answer|respond) to (everyone|anyone|anybody|everybody) <pls>', '(turn off|stop|cancel) (voice match|voice print|only my voice)',
    'voice match off', 'anyone can talk [to you]'], () => ({ kind: 'voiceprint', act: 'forget' }));

  // ----- talk -----
  add('help', ['help', 'what can (you|i) (do|say)', '(show|tell) me [the] commands', 'commands', 'how does this work'], () => ({ kind: 'help' }));
  add('cancel', ['(cancel|stop|never ?mind|forget it|nothing|no thanks|shut up|quiet|be quiet)', 'never mind [jar]', 'thats all', 'nothing else'], () => ({ kind: 'cancel' }));
  add('vague', ['<can> <turn> (it|that|this|them|those|these|everything) (on|off) <pls>', '<can> <turn> (on|off) (it|that|this|them|those|these) <pls>', '<can> (turn|switch) (on|off) [all] <pls>',
    'turn it'], (v, s) => /\b(everything)\b/.test(s) && /\boff\b/.test(s) ? { kind: 'alloff' } : ({ kind: 'vague', act: /\bon\b/.test(s) ? 'on' : 'off' }));

  // ---------- slot values ----------
  const NUM = '\\d{1,3}';
  const DURATION = '\\d+(?:\\.\\d+)? ?(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)(?: (?:and )?\\d+ ?(?:minutes?|mins?|seconds?|secs?))?';
  const CLOCK = '(?:(?:half|quarter) (?:past|after|to) \\d{1,2}|\\d{1,2}(?:(?::| )\\d{2})?(?: ?(?:oclock|o clock|am|pm|a m|p m))?|noon|midday|midnight)(?: (?:in the morning|in the afternoon|in the evening|at night|tonight|this evening|this morning|tomorrow morning))?';
  const minutesOf = t => { let n = 0; const re = /(\d+(?:\.\d+)?) ?(hours?|hrs?|minutes?|mins?|seconds?|secs?)/g; let m; while ((m = re.exec(t))) n += m[2][0] === 'h' ? +m[1] * 60 : m[2][0] === 's' ? +m[1] / 60 : +m[1]; return Math.max(1, Math.round(n)); };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Build the slot lists for this home (its rooms, lights, lists) once per change.
  function slots(ctx, K) {
    const where = [];
    for (const l of ctx.lights || []) { const n = K.norm(l.name); if (n) where.push([n, { t: 'mac:' + l.mac, name: l.name }]); }
    for (const r of ctx.rooms || []) { const n = K.norm(r); if (n) where.push([n, { t: 'room:' + r, name: r }]); }
    const scene = Object.entries(K.SCENE_WORDS).filter(([k]) => !/^(tv|read|wake up|fire|spring|fall|plant)$/.test(k));   // words that mean something else on their own
    for (const [id, name] of Object.entries(ctx.scenes || {})) if (!(+id >= 11 && +id <= 13)) { const n = K.norm(name); if (n) scene.push([n, +id]); }
    const white = Object.entries(K.WHITES).filter(([, v]) => v).map(([k, v]) => [k, v]);
    return {
      where: { pairs: where }, scene: { pairs: scene }, white: { pairs: white },
      color: { pairs: K.COLORS.map(c => [c, c]) }, app: { pairs: Object.entries(K.TV_APPS) },
      device: { pairs: [['tv', 'tv'], ['television', 'tv'], ['laptop', 'computer'], ['computer', 'computer'], ['phone', 'phone'], ['speaker', 'speaker'], ['speakers', 'speaker']] },
      music: { pairs: [['with music', 1], ['with spotify', 1], ['with a song', 1], ['to music', 1], ['with my music', 1], ['and play music', 1]] },
      time: { re: CLOCK, val: t => K.clockIn(/^\d{1,2}$/.test(t) ? 'at ' + t : t) },
      duration: { re: DURATION, val: minutesOf },
      n: { re: NUM, val: Number }, percent: { re: NUM + '(?: ?percent)?', val: t => parseInt(t, 10) },
      what: { free: true }
    };
  }

  // ---------- compiling a template to a regular expression ----------
  function compile(tpl, lists) {
    const names = [];
    let i = 0;
    function seq(stop) {
      let out = '';
      while (i < tpl.length && !stop.includes(tpl[i])) {
        const c = tpl[i];
        if (c === '(') { i++; const alts = [seq('|)')]; while (tpl[i] === '|') { i++; alts.push(seq('|)')); } i++; out += '(?:' + alts.join('|') + ')'; }
        else if (c === '[') { i++; const alts = [seq('|]')]; while (tpl[i] === '|') { i++; alts.push(seq('|]')); } i++; out += '(?:' + alts.join('|') + ')?'; }
        else if (c === '<') { const j = tpl.indexOf('>', i); const name = tpl.slice(i + 1, j); i = j + 1;
          if (!RULES[name]) throw new Error('no rule ' + name);
          const sub = compile(RULES[name], lists); names.push(...sub.names); out += '(?:' + sub.src + ')'; }
        else if (c === '{') { const j = tpl.indexOf('}', i); const name = tpl.slice(i + 1, j); i = j + 1; const L = lists[name];
          if (!L) throw new Error('no slot ' + name);
          names.push(name);
          if (L.free) out += '\\b(\\S(?:.*?\\S)?)\\b';
          else if (L.re) out += '\\b(' + L.re + ')\\b';
          else { const ks = L.pairs.map(p => p[0]).filter(Boolean).sort((a, b) => b.length - a.length); out += '\\b(' + (ks.length ? ks.map(esc).join('|') : '(?!)') + ')\\b'; } }
        else if (c === ' ') { out += ' *'; i++; }
        else { out += esc(c); i++; }
      }
      return out;
    }
    const src = seq('');
    return { src, names };
  }

  let cache = { key: null, list: null };
  function compiled(ctx, K) {
    const key = JSON.stringify([ctx.lights, ctx.rooms, ctx.scenes]);
    if (cache.key === key) return cache;
    const lists = slots(ctx, K), list = [];
    for (const it of I) for (const t of it.sentences) { const c = compile(t, lists); list.push({ it, re: new RegExp('^ *' + c.src + ' *$'), names: c.names }); }
    cache = { key, list, lists };
    return cache;
  }

  const wc = s => s ? s.trim().split(/\s+/).length : 0;
  // Every command whose sentences match the whole of s, best first. score = words that were not free words.
  function match(s, ctx, K) {
    ctx = ctx || {};
    const C = compiled(ctx, K), total = wc(s), best = new Map();
    for (const { it, re, names } of C.list) {
      const m = re.exec(s); if (!m) continue;
      const v = { _s: s }; let free = 0;
      names.forEach((n, k) => {
        const t = m[k + 1]; if (t == null || v[n] != null) return;
        const L = C.lists[n];
        if (L.free) { v[n] = t; free += wc(t); }
        else if (L.pairs) { const p = L.pairs.find(x => x[0] === t); v[n] = p ? p[1] : t; }
        else v[n] = L.val(t);
      });
      if (names.includes('time') && v.time === null) continue;   // "at 75" isn't a time
      const cmd = it.out(v, s); if (!cmd) continue;
      const score = total - free + it.w;
      const prev = best.get(it.id);
      if (!prev || score > prev.score) best.set(it.id, { id: it.id, cmd, score });
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  // Every plain word the sentences use ("turn", "alarms", "brightness"): words Home it understands
  let known = null;
  function words() {
    if (known) return known;
    known = new Set();
    for (const t of Object.values(RULES).concat(...I.map(it => it.sentences))) for (const w of t.replace(/\{[^}]*\}|<[^>]*>/g, ' ').match(/[a-z0-9]+/g) || []) known.add(w);
    return known;
  }

  return { match, RULES, compile, words, count: () => I.reduce((n, it) => n + it.sentences.length, 0) };
});
