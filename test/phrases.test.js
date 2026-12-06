'use strict';
// Everyday ways of saying things: each must reach the right kind of command, not "didn't get that".
const test = require('node:test');
const assert = require('node:assert');
const C = require('../commands');
const ctx = { lights: ['Light 1', 'Light 2'], rooms: ['Bedroom'], scenes: [], lists: [{ key: 'shop', name: 'Shopping' }, { key: 'today', name: 'Today' }] };
const want = {
  alarm: ['turn on alarm', 'set alarm', 'set an alarm', 'alarm for 7', 'set alarm 7 am', 'alarm at 6 30', 'set my alarm for 6', 'wake me at 7', 'wake me up at 7 tomorrow', 'i need to wake up at 6', 'get me up at 7', 'alarm 7 30', 'make an alarm for 8 am', 'put an alarm at 9', 'turn off alarm', 'turn off my alarm', 'cancel alarm', 'delete my alarm', 'stop the alarm', 'no alarm tomorrow', 'when is my alarm', 'what time is my alarm', 'is my alarm set', 'what alarms do i have'],
  timer: ['timer 10 minutes', 'set a timer', 'set timer for 5 minutes', '5 minute timer', 'start a timer for 20 minutes', 'countdown 10 minutes', 'timer for 1 hour', 'cancel the timer', 'stop timer', 'how much time is left', 'how long left on the timer', 'set a pasta timer for 9 minutes'],
  remind: ['remind me to call mom at 5', 'remind me in 10 minutes to check the oven', 'reminder at 6 pm take medicine', 'set a reminder for 8 pm to call dad', 'remind me tomorrow at 9 to pay rent', 'dont let me forget to take out trash at 7'],
  music: ['play music', 'play some music', 'play taylor swift', 'play my chill playlist', 'pause', 'pause the music', 'stop the music', 'resume', 'resume music', 'next', 'next song', 'skip', 'skip this song', 'previous song', 'go back', 'volume up', 'turn it up', 'louder', 'quieter', 'turn the music down', 'what song is this', 'whats playing', 'who sings this', 'shuffle', 'play music on the tv', 'play something relaxing', 'i like this song', 'put on some music'],
  tv: ['turn on tv', 'tv on', 'turn the tv off', 'switch off the tv', 'open netflix', 'put on youtube', 'netflix', 'open spotify on tv', 'tv volume up', 'mute the tv', 'turn on the television'],
  ps5: ['turn on playstation', 'ps5 on', 'turn off ps5', 'play station off', 'turn on the ps5'],
  lights: ['turn on light', 'lights on', 'light off', 'turn off lights', 'switch off the light', 'dim the lights', 'brighter', 'make it brighter', 'lights to 50', 'lights 50 percent', 'bedroom lights off', 'set lights to red', 'make the lights blue', 'warm light', 'lights warmer', 'turn off all the lights', 'kill the lights', 'its too bright', 'its too dark', 'lights half', 'night light', 'turn lights off in 10 minutes'],
  scene: ['movie mode', 'movie time', 'relax mode', 'party mode', 'reading light', 'goodnight', 'good night', 'im going to bed', 'bedtime', 'im leaving', 'im home', 'im back'],
  ask: ['what time is it', 'whats the time', 'time', 'what day is it', 'whats the date', 'whats the weather', 'weather', 'is it cold outside', 'will it rain today', 'do i need an umbrella', 'whats the temperature', 'weather tomorrow', 'what bills are due', 'any bills', 'when do i work', 'when is my next shift', 'what do i have today', 'whats on today', 'whats next', 'good morning', 'whats on my shopping list', 'add milk to shopping', 'add eggs to the shopping list', 'put bread on my list', 'how much money do i have'],
  fun: ['tell me a joke', 'joke', 'flip a coin', 'roll a dice', 'thank you', 'hello', 'how are you'],
};
const KINDS = { alarm: ['alarm', 'ask'], timer: ['timer', 'ask'], remind: ['remind'], music: ['music', 'tv'], tv: ['tv'], ps5: ['ps5'], lights: ['lights', 'sleep'], scene: ['lights', 'goodnight', 'away'], ask: ['ask', 'todo'], fun: ['fun'] };
for (const [g, list] of Object.entries(want)) test(g + ': ' + list.length + ' ways of saying it', () => {
  for (const t of list) assert.ok(KINDS[g].includes(C.parse(t, ctx).kind), t + ' -> ' + JSON.stringify(C.parse(t, ctx)));
});
test('missing details become questions', () => {
  assert.equal(C.parse('turn on alarm', ctx).need, 'time');
  assert.equal(C.parse('set a timer', ctx).need, 'time');
  assert.equal(C.parse('set a reminder', ctx).need, 'what');
  assert.equal(C.parse('reminder to call dad', ctx).need, 'time');
  assert.equal(C.parse('play station off', ctx).kind, 'ps5');
});

test('a sentence that only mentions the car, the TV or an alarm goes where it was meant to', () => {
  const P = t => C.parse(C.norm(t), ctx);
  for (const t of ['add car wash to shopping list', 'put car wash on my list', 'remind me to wash the car', 'add tv remote batteries to the shopping list', 'add alarm clock to shopping list', 'remind me to buy light bulbs'])
    assert.equal(P(t).kind, 'todo', t + ' -> ' + JSON.stringify(P(t)));
  assert.deepEqual([P('add car wash to shopping list').t, P('add car wash to shopping list').list], ['car wash', 'shop']);
  // none of these may ask to start the car
  for (const t of ['dont start the car', 'do not start the car', 'don’t warm up the car', 'cancel car start', 'never mind the car', 'is the car on', 'is the car running', 'how much gas is in the car', 'set a timer for 5 minutes for the car'])
    assert.ok(!(P(t).kind === 'car' && P(t).act === 'start'), t + ' -> ' + JSON.stringify(P(t)));
  assert.equal(P('dont start the car').kind, 'no'); assert.equal(P('cancel car start').kind, 'cancel'); assert.equal(P('is the car on').page, 'car');
  assert.equal(P('set a timer for 5 minutes for the car').min, 5);
  // and the real commands still are what they were
  assert.equal(P('start the car').act, 'start'); assert.equal(P('warm up the car').act, 'start'); assert.equal(P('can you start the car').act, 'start');
  assert.equal(P('lock the car').act, 'lock'); assert.equal(P('dont forget to lock the car').act, 'lock');
  assert.equal(P('turn the car off').act, 'stop'); assert.equal(P('unlock the car').act, 'unlock');
  assert.equal(P('put the lights on').kind, 'lights'); assert.equal(P('put the tv on').kind, 'tv'); assert.equal(P('add bohemian rhapsody to the queue').kind, 'music');
});

test('"don’t" never does the thing, and "later" is never done right now', () => {
  const P = t => C.parse(C.norm(t), ctx);
  // any "don't" about the car is a no, whatever it is about ("don't unlock the car" used to unlock it)
  for (const t of ['don’t unlock the car', 'please don’t ever unlock the car', 'do not lock the car', 'never stop the car', 'do not turn the car off', 'you shouldn’t start the car', 'no need to warm up the car'])
    assert.equal(P(t).kind, 'no', t + ' -> ' + JSON.stringify(P(t)));
  assert.equal(P('don’t forget to lock the car').act, 'lock');
  for (const [t, act] of [['unlock the car', 'unlock'], ['lock the car', 'lock'], ['stop the car', 'stop'], ['start the car', 'start']]) assert.deepEqual([P(t).kind, P(t).act], ['car', act], t);
  // the same for the lights, the TV, an alarm, a timer and "everything off": a sentence that starts by saying no is a no
  for (const t of ['don’t turn off the lights', 'do not turn on the lights', 'don’t turn on the tv', 'don’t turn off the tv', 'don’t wake me up at 7', 'never mind the lights', 'I don’t want the lights on', 'please don’t turn everything off', 'don’t start a timer'])
    assert.equal(P(t).kind, 'no', t + ' -> ' + JSON.stringify(P(t)));
  // and in the middle of a sentence, when the "not" sits right before the doing word
  for (const t of ['can you not turn off the lights', 'you don’t have to turn off the lights', 'let’s not turn on the tv', 'I said don’t turn off the tv', 'it’s not time to turn off the lights',
    'stop, don’t turn off the lights', 'turn on the lights and don’t turn off the tv'])
    assert.equal(P(t).kind, 'no', t + ' -> ' + JSON.stringify(P(t)));
  assert.ok(['no', 'unknown'].includes(P('I am not going to bed').kind), 'not Goodnight, and not a bedroom lamp either');
  // a "not" with no doing word after it is not a no
  assert.deepEqual(P('lights not too bright').want, { step: -25 }); assert.equal(P('wake me at 7 not 8').kind, 'alarm'); assert.equal(P('tv off not the lights').act, 'off');
  assert.equal(P('remind me to not turn off the stove at 5').kind, 'remind'); assert.equal(P('add do not turn off the heater to my list').kind, 'todo');
  // "don't forget to" means do it, and the words of a to-do or a reminder are left alone
  assert.deepEqual(P('don’t forget to turn off the lights').want, { on: false });
  assert.equal(P('add don’t forget passport to my list').kind, 'todo');
  assert.equal(P('remind me not to forget my keys at 5').kind, 'remind');
  assert.equal(P('never mind').kind, 'cancel');
  assert.equal(P('wake me up at 7').kind, 'alarm');
  // "not a good night" is not goodnight
  assert.equal(P('good night').kind, 'goodnight'); assert.equal(P('going to bed').kind, 'goodnight');
  assert.notEqual(P('not a good night').kind, 'goodnight'); assert.notEqual(P('it wasn’t a good night').kind, 'goodnight');
  // said for later, where only "now" exists: not done now (they used to switch off at once)
  for (const t of ['turn off the tv in 5 minutes', 'tv off at noon', 'turn off the playstation in 20 minutes', 'lights off at 11', 'lights off at 11 pm', 'lights off at 10 30', 'everything off in an hour', 'turn everything off after 10 minutes'])
    assert.equal(P(t).kind, 'later', t + ' -> ' + JSON.stringify(P(t)));   // v2.15.1: its own answer, not "didn't catch that"
  // the ones that are for now, and the lights' own timer, are what they were
  assert.deepEqual([P('turn off the tv').kind, P('turn off the tv').act], ['tv', 'off']);
  assert.deepEqual(P('turn the lights off').want, { on: false });
  assert.deepEqual([P('lights off in 10 minutes').kind, P('lights off in 10 minutes').minutes], ['sleep', 10]);
  assert.equal(P('turn on the lights at 50 percent').want.dimming, 50);
  assert.equal(P('everything off').kind, 'alloff');
});
