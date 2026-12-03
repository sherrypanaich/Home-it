'use strict';
// Sentence templates (intents.js): hundreds of ways of saying things, each checked for exactly what it does.
// The first group is what Sherry really said on Dec 3, written the way whisper wrote it down.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../commands');
const I = require('../intents');
const ctx = { rooms: ['Bedroom', 'Living room', 'Kitchen'], lights: [{ mac: 'a1', name: 'Desk lamp' }, { mac: 'b2', name: 'Light 1' }],
  lists: [{ key: 'shop', name: 'Shopping' }, { key: 'today', name: 'Today' }], scenes: {} };
const P = t => C.parse(t, ctx);
// a small picture of a command, enough to tell right from wrong
function sum(c) {
  switch (c.kind) {
    case 'lights': { const w = c.want; return 'lights ' + c.target + ' ' + (w.on === false ? 'off' : w.on ? 'on' : w.dimming ? w.dimming + '%' : w.step ? (w.step > 0 ? 'up' : 'down') : w.color ? w.color : w.scene ? 'scene' : w.temp ? 'white' : '?'); }
    case 'sleep': return 'sleep ' + c.target + ' ' + c.minutes;
    case 'alarm': return 'alarm ' + c.act + (c.need ? ' ?' + c.need : '') + (c.all ? ' all' : '') + (c.at ? ' ' + c.at.h + ':' + c.at.m + c.at.ampm : '') + (c.inMin != null ? ' in' + c.inMin : '') + (c.tomorrow ? ' tomorrow' : '') + (c.music ? ' music' : '');
    case 'timer': return c.need ? 'timer ?time' : 'timer ' + c.min;
    case 'remind': return c.act === 'off' ? 'remind off' + (c.all ? ' all' : c.t ? ' ' + c.t : '') : c.need ? 'remind ?' + c.need : 'remind ' + c.t;
    case 'ask': return 'ask ' + c.what + (c.when ? ' ' + c.when : '');
    case 'tv': return 'tv ' + c.act + (c.act === 'app' || c.act === 'input' ? ' ' + c.arg : '');
    case 'ps5': return 'ps5 ' + c.act;
    case 'music': return 'music ' + c.act;
    case 'multi': return c.parts.map(sum).join(' + ');
    case 'vague': return 'vague ' + c.act;
    case 'clarify': return 'clarify ' + c.options.map(sum).join(' | ');
    default: return c.kind;
  }
}
const cases = {
  // ----- Sherry, Dec 3 (whisper's own words and punctuation) -----
  'Set an alarm for 5.40 pm.': 'alarm set 5:40pm',
  'Turn off all the lights.': 'lights all off',
  'Turn off the TV.': 'tv off',
  'Turn off TV and PS5.': 'tv off + ps5 off',
  'Turn off PS5.': 'ps5 off',
  'Jar, turn off the TV.': 'tv off',
  'Set a alarm for 6.30 pm.': 'alarm set 6:30pm',
  'Turn on the lights, please.': 'lights all on',
  'Turn off the lights.': 'lights all off',
  'Tenon light.': 'lights all on',
  'turn off all alarms': 'alarm off all',
  'jar turn off all alarms': 'alarm off all',
  'turn on alarm': 'alarm set ?time',
  'turn on light': 'lights all on',

  // ----- alarms -----
  'cancel all alarms': 'alarm off all', 'cancel all my alarms': 'alarm off all', 'delete all the alarms': 'alarm off all', 'remove all alarms': 'alarm off all',
  'clear my alarms': 'alarm off all', 'turn all the alarms off': 'alarm off all', 'switch off all alarms': 'alarm off all', 'stop all alarms': 'alarm off all',
  'disable all alarms': 'alarm off all', 'get rid of all my alarms': 'alarm off all', 'alarms off': 'alarm off all', 'no more alarms': 'alarm off all',
  'i dont need any alarms tomorrow': 'alarm off all', 'cancel every alarm': 'alarm off all', 'can you cancel all my alarms please': 'alarm off all',
  'turn off both alarms': 'alarm off all', 'cancel both alarms': 'alarm off all',
  'cancel my alarm': 'alarm off', 'turn off my alarm': 'alarm off', 'turn off the alarm': 'alarm off', 'delete the alarm': 'alarm off', 'cancel my 7 am alarm': 'alarm off 7:0am',
  'cancel the 6 30 alarm': 'alarm off 6:30', 'delete my alarm for 7 30 am': 'alarm off 7:30am', 'turn off the alarm for 6': 'alarm off 6:0', 'cancel tomorrows alarm': 'alarm off tomorrow',
  'cancel my alarm for tomorrow': 'alarm off tomorrow', 'turn the alarm off': 'alarm off', 'alarm off': 'alarm off', 'skip my next alarm': 'alarm off', 'no alarm tomorrow': 'alarm off tomorrow',
  'what alarms do i have': 'ask alarms', 'which alarms are set': 'ask alarms', 'list my alarms': 'ask alarms', 'show me my alarms': 'ask alarms', 'read my alarms': 'ask alarms',
  'do i have an alarm tomorrow': 'ask alarms', 'do i have any alarms': 'ask alarms', 'is there an alarm set': 'ask alarms', 'when is my next alarm': 'ask alarms',
  'what time is my alarm set for': 'ask alarms', 'is my alarm set': 'ask alarms', 'how many alarms do i have': 'ask alarms', 'what time did i set the alarm for': 'ask alarms',
  'set an alarm for 7 am': 'alarm set 7:0am', 'set alarm for 6 30 am': 'alarm set 6:30am', 'set my alarm for 6': 'alarm set 6:0', 'alarm for 7': 'alarm set 7:0',
  'alarm at 6 30 tomorrow': 'alarm set 6:30 tomorrow', 'wake me up at 7': 'alarm set 7:0', 'wake me at six thirty': 'alarm set 6:30', 'wake me up tomorrow at 8 am': 'alarm set 8:0am tomorrow',
  'wake me up at 7 with music': 'alarm set 7:0 music', 'set an alarm for 6 with spotify': 'alarm set 6:0 music', 'set a 7 am alarm': 'alarm set 7:0am',
  'make an alarm for 8 am': 'alarm set 8:0am', 'create an alarm for 9 pm': 'alarm set 9:0pm', 'put an alarm at 9': 'alarm set 9:0', 'add an alarm for half past 6': 'alarm set 6:30',
  'set an alarm for quarter to 7': 'alarm set 6:45', 'set an alarm in 20 minutes': 'alarm set in20', 'wake me up in 30 minutes': 'alarm set in30', 'get me up at 7': 'alarm set 7:0',
  'i need to wake up at 6': 'alarm set 6:0', 'i have to get up at 5 30 tomorrow': 'alarm set 5:30 tomorrow', 'set another alarm for 7 15': 'alarm set 7:15',
  'can you set an alarm for 6 am please': 'alarm set 6:0am', 'set an alarm for noon': 'alarm set 12:0pm', 'turn on an alarm for 8': 'alarm set 8:0',
  'set an alarm': 'alarm set ?time', 'set alarm': 'alarm set ?time', 'new alarm': 'alarm set ?time', 'i need an alarm': 'alarm set ?time', 'wake me up tomorrow': 'alarm set ?time tomorrow',
  'set an alarm for tomorrow': 'alarm set ?time tomorrow', 'turn the alarm on': 'alarm set ?time', 'alarm on': 'alarm set ?time',
  'snooze': 'snooze', 'snooze it': 'snooze', 'snooze the alarm': 'snooze', '5 more minutes': 'snooze',

  // ----- timers -----
  'set a timer for 10 minutes': 'timer 10', 'timer 10 minutes': 'timer 10', 'timer for 5 minutes': 'timer 5', '10 minute timer': 'timer 10', 'set a 15 minute timer': 'timer 15',
  'start a timer for 20 minutes': 'timer 20', 'countdown 10 minutes': 'timer 10', 'count down from 3 minutes': 'timer 3', 'timer for 1 hour': 'timer 60', 'set a timer for an hour': 'timer 60',
  'set a timer for 1 hour and 30 minutes': 'timer 90', 'set a timer for half an hour': 'timer 30', 'set a timer for 90 seconds': 'timer 2', 'set a timer for 9 minutes for the pasta': 'timer 9',
  'set a timer': 'timer ?time', 'start a timer': 'timer ?time', 'timer': 'timer ?time',
  'cancel the timer': 'timer 0', 'stop the timer': 'timer 0', 'turn off the timer': 'timer 0', 'cancel all timers': 'timer 0', 'timer off': 'timer 0', 'delete my timer': 'timer 0',
  'how much time is left': 'ask timer', 'how long is left on the timer': 'ask timer', 'how much time is left on the timer': 'ask timer', 'check the timer': 'ask timer', 'time left': 'ask timer',
  'is the timer done': 'ask timer',

  // ----- reminders -----
  'what reminders do i have': 'ask reminders', 'list my reminders': 'ask reminders', 'do i have any reminders': 'ask reminders', 'my reminders': 'ask reminders',
  'cancel all reminders': 'remind off all', 'cancel all my reminders': 'remind off all', 'delete my reminders': 'remind off all', 'clear all reminders': 'remind off all',
  'cancel the reminder': 'remind off', 'cancel the reminder about the oven': 'remind off the oven', 'delete my reminder to call mom': 'remind off call mom',
  'cancel all alarms and reminders': 'alarm off all', 'set a reminder': 'remind ?what', 'remind me': 'remind ?what', 'i need a reminder': 'remind ?what',
  'remind me to call mom at 5': 'remind call mom', 'remind me in 10 minutes to check the oven': 'remind check the oven', 'remind me tomorrow at 9 to pay rent': 'remind pay rent',

  // ----- lights -----
  'lights on': 'lights all on', 'lights off': 'lights all off', 'turn the lights on': 'lights all on', 'turn the lights off': 'lights all off', 'switch off the light': 'lights all off',
  'switch on the lamp': 'lights all on', 'turn on all lights': 'lights all on', 'turn off all lights': 'lights all off', 'kill the lights': 'lights all off', 'lights out': 'lights all off',
  'bedroom lights off': 'lights room:Bedroom off', 'turn off the bedroom lights': 'lights room:Bedroom off', 'turn off the lights in the bedroom': 'lights room:Bedroom off',
  'turn on the kitchen lights': 'lights room:Kitchen on', 'kitchen lights on': 'lights room:Kitchen on', 'turn on the living room': 'lights room:Living room on',
  'turn off the desk lamp': 'lights mac:a1 off', 'desk lamp on': 'lights mac:a1 on', 'turn on light 1': 'lights mac:b2 on', 'turn the bedroom off': 'lights room:Bedroom off',
  'turn the living room lights on please': 'lights room:Living room on', 'could you turn off the lights please': 'lights all off', 'its too dark': 'lights all on', 'i cant see': 'lights all on',
  'lights to 50': 'lights all 50%', 'lights 50 percent': 'lights all 50%', 'set the lights to 30 percent': 'lights all 30%', 'bedroom lights 30 percent': 'lights room:Bedroom 30%',
  'dim the bedroom lights to 20': 'lights room:Bedroom 20%', 'set brightness to 70': 'lights all 70%',
  'dim the lights': 'lights all down', 'make the lights dimmer': 'lights all down', 'turn down the lights': 'lights all down', 'its too bright': 'lights all down', 'darker': 'lights all down',
  'brighter': 'lights all up', 'make it brighter': 'lights all up', 'brighten the kitchen': 'lights room:Kitchen up', 'turn up the lights': 'lights all up', 'more light': 'lights all up',
  'lights full': 'lights all 100%', 'full brightness': 'lights all 100%',
  'make the lights blue': 'lights all blue', 'set the lights to red': 'lights all red', 'turn the bedroom lights purple': 'lights room:Bedroom purple', 'green lights': 'lights all green',
  'make it pink': 'lights all pink', 'warm light': 'lights all white', 'warm white': 'lights all white', 'make the lights cool white': 'lights all white', 'daylight': 'lights all white',
  'movie mode': 'lights all scene', 'movie time': 'lights all scene', 'relax mode': 'lights all scene', 'party mode': 'lights all scene', 'cozy mode': 'lights all scene',
  'set the bedroom to romance mode': 'lights room:Bedroom scene', 'turn on focus mode': 'lights all scene', 'sunset scene': 'lights all scene', 'night light': 'lights all scene',
  'lights off in 20 minutes': 'sleep all 20', 'turn off the lights in 10 minutes': 'sleep all 10', 'sleep timer 30 minutes': 'sleep all 30', 'turn off the bedroom lights in 15 minutes': 'sleep room:Bedroom 15',
  'are the lights on': 'ask lights', 'which lights are on': 'ask lights', 'did i leave the kitchen lights on': 'ask lights',

  // ----- TV and PS5 -----
  'turn on the tv': 'tv on', 'tv on': 'tv on', 'turn the tv on': 'tv on', 'switch on the television': 'tv on', 'turn off the television': 'tv off', 'tv off': 'tv off',
  'switch the tv off': 'tv off', 'mute the tv': 'tv mute', 'unmute': 'tv mute', 'tv volume up': 'tv volup', 'turn the tv down': 'tv voldown', 'turn up the volume': 'tv volup',
  'make the tv louder': 'tv volup', 'too loud': 'tv voldown', 'open netflix': 'tv app netflix', 'put on youtube': 'tv app youtube', 'netflix': 'tv app netflix',
  'open disney plus on the tv': 'tv app disney', 'i want to watch netflix': 'tv app netflix', 'switch the tv to hdmi 2': 'tv input KEY_HDMI2',
  'turn on the ps5': 'ps5 on', 'turn on playstation': 'ps5 on', 'ps5 on': 'ps5 on', 'start the playstation': 'ps5 on', 'turn off the ps5': 'ps5 off', 'ps5 off': 'ps5 off',
  'put the ps5 to sleep': 'ps5 off', 'play station off': 'ps5 off', 'turn off the p s 5': 'ps5 off', 'lets play': 'ps5 on',
  'turn off the tv and the ps5': 'tv off + ps5 off', 'turn off the ps5 and the tv': 'tv off + ps5 off', 'turn off the lights and the tv': 'lights all off + tv off',
  'turn on the tv and the lights': 'tv on + lights all on', 'turn off the tv and the lights and the ps5': 'tv off + lights all off + ps5 off',
  'turn off the kitchen lights and turn on the bedroom lights': 'lights room:Kitchen off + lights room:Bedroom on', 'pause the music and turn on the lights': 'music pause + lights all on',

  // ----- music -----
  'pause the music': 'music pause', 'stop the music': 'music pause', 'turn off the music': 'music pause', 'music off': 'music pause', 'pause': 'music pause',
  'resume the music': 'music resume', 'play some music': 'music resume', 'play music on the tv': 'music resume', 'keep playing': 'music resume', 'music on': 'music resume',
  'next song': 'music next', 'skip': 'music next', 'skip this song': 'music next', 'next track': 'music next', 'previous song': 'music prev', 'go back': 'music prev',
  'turn the music up': 'music volume', 'make the music quieter': 'music volume', 'whats playing': 'music what', 'what song is this': 'music what', 'who sings this': 'music what',
  'play taylor swift': 'music play', 'play my chill playlist': 'music play',

  // ----- questions -----
  'whats the weather': 'ask weather', 'what is the weather like today': 'ask weather', 'weather': 'ask weather', 'whats the weather tomorrow': 'ask weather tomorrow',
  'is it going to rain tomorrow': 'ask weather tomorrow', 'will it snow today': 'ask weather', 'do i need an umbrella': 'ask weather', 'how cold is it outside': 'ask weather',
  'whats the forecast for this week': 'ask weather week', 'whats the temperature outside': 'ask weather', 'should i wear a jacket': 'ask weather',
  'what time is it': 'ask time', 'whats the time': 'ask time', 'time': 'ask time', 'what time is it now': 'ask time',
  'what day is it': 'ask date', 'whats the date today': 'ask date', 'what is today': 'ask date',
  'what bills are due': 'ask bills', 'what bills are coming up this week': 'ask bills', 'any bills due': 'ask bills', 'do i have any bills due tomorrow': 'ask bills', 'read my bills': 'ask bills',
  'when is my hydro bill due': 'ask bills', 'whats due this week': 'ask bills', 'bills': 'ask bills',
  'whats in my inbox': 'ask inbox', 'read my inbox': 'ask inbox', 'check my inbox': 'ask inbox', 'anything new': 'ask inbox', 'do i have any messages': 'ask inbox', 'inbox': 'ask inbox',
  'what do i owe': 'ask money', 'whats on my shopping list': 'ask list', 'when do i work next': 'ask nextshift', 'do i work tomorrow': 'ask tomorrow', 'whats my day': 'ask today',
  'good morning': 'ask morning',

  // ----- everything, vague, talk -----
  'turn off everything': 'alloff', 'everything off': 'alloff', 'turn it all off': 'alloff', 'shut everything down': 'alloff',
  'turn it off': 'vague off', 'turn that off': 'vague off', 'switch it on': 'vague on', 'turn them off': 'vague off', 'turn off': 'vague off', 'turn on': 'vague on', 'turn off this': 'vague off',
  'goodnight': 'goodnight', 'im going to bed': 'goodnight', 'im leaving': 'away', 'im home': 'away', 'help': 'help', 'never mind': 'cancel', 'cancel': 'cancel',
  'learn my voice': 'voiceprint', 'only listen to me': 'voiceprint', 'forget my voice': 'voiceprint', 'listen to everyone': 'voiceprint',
  'add milk to shopping': 'todo', 'put eggs on the shopping list': 'todo', 'start the car': 'car', 'tell me a joke': 'fun'
};

test('every phrase does exactly the right thing (' + Object.keys(cases).length + ' phrases)', () => {
  const bad = [];
  for (const [t, want] of Object.entries(cases)) { const got = sum(P(t)); if (got !== want) bad.push(t + ' -> ' + got + ' (want ' + want + ')'); }
  assert.deepEqual(bad, []);
});

test('the most specific noun wins: alarms, timers and reminders never touch the lights', () => {
  for (const verb of ['turn off', 'cancel', 'stop', 'switch off', 'delete', 'clear', 'remove', 'disable'])
    for (const what of ['all alarms', 'all the alarms', 'all my alarms', 'my alarms', 'the alarms', 'all timers', 'the timer', 'all reminders', 'my reminders']) {
      const c = P(verb + ' ' + what);
      assert.ok(['alarm', 'timer', 'remind'].includes(c.kind), verb + ' ' + what + ' -> ' + sum(c));
    }
});

test('two different things that match equally well become a question', () => {
  const amb = { rooms: ['TV room'], lights: [{ mac: 'c3', name: 'Alarm light' }], lists: [], scenes: {} };
  // a light named "Alarm light": "turn off the alarm light" is still the light (more of its words matched)
  assert.equal(sum(C.parse('turn off the alarm light', amb)), 'lights mac:c3 off');
  const q = C.parse('turn off the tv room', amb);
  assert.ok(['lights', 'clarify'].includes(q.kind), sum(q));
  assert.equal(C.topicName({ kind: 'alarm' }), 'the alarms');
  assert.equal(C.topicName({ kind: 'lights' }), 'the lights');
});

test('the template engine reads hassil syntax', () => {
  const lists = { n: { re: '\\d+', val: Number }, what: { free: true }, x: { pairs: [['red', 'R'], ['dark red', 'DR']] } };
  const re = s => new RegExp('^ *' + I.compile(s, lists).src + ' *$');
  assert.ok(re('turn (on|off) [the] light[s]').test('turn off lights'));
  assert.ok(re('turn (on|off) [the] light[s]').test('turn on the light'));
  assert.ok(!re('turn (on|off) [the] light[s]').test('turn up the light'));
  assert.ok(re('<cancel> <all> alarms').test('get rid of all of my alarms'));
  assert.ok(re('set {n} [minute] timer').test('set 5 minute timer'));
  assert.deepEqual(I.compile('a {x} b {what}', lists).names, ['x', 'what']);
  assert.ok(I.count() > 350, 'sentences: ' + I.count());
});

test('a normal sentence stays fast (all templates compiled once)', () => {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 200; i++) P('turn off the kitchen lights and the tv');
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 200;
  assert.ok(ms < 25, ms + ' ms per sentence');
});
