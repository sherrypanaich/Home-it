'use strict';
// The Wyoming client that asks Piper (Home Assistant Assist's offline voice) to say things.
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const WY = require('../wyoming');

test('messages survive being split into tiny pieces', () => {
  const got = [], r = WY.reader(e => got.push(e));
  const all = Buffer.concat([WY.encode('synthesize', { text: 'Lights off' }), WY.encode('audio-chunk', { rate: 16000, width: 2, channels: 1 }, Buffer.from([1, 2, 3, 4])), WY.encode('audio-stop')]);
  for (let i = 0; i < all.length; i += 3) r(all.subarray(i, i + 3));
  assert.deepEqual(got.map(e => e.type), ['synthesize', 'audio-chunk', 'audio-stop']);
  assert.equal(got[0].data.text, 'Lights off'); assert.deepEqual([...got[1].payload], [1, 2, 3, 4]);
});

test('synthesize collects the audio a Piper server sends back', async () => {
  let asked;
  const srv = net.createServer(c => c.on('data', WY.reader(e => {
    asked = e;
    const fmt = { rate: 22050, width: 2, channels: 1 };
    c.write(Buffer.concat([WY.encode('audio-start', fmt), WY.encode('audio-chunk', fmt, Buffer.alloc(100, 1)), WY.encode('audio-chunk', fmt, Buffer.alloc(50, 2)), WY.encode('audio-stop')]));
  })));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const a = await WY.synthesize('Good morning', { port: srv.address().port });
  srv.close();
  assert.equal(asked.type, 'synthesize'); assert.equal(asked.data.text, 'Good morning');
  assert.equal(a.rate, 22050); assert.equal(a.pcm.length, 150);
});

test('synthesize fails fast when Piper isn’t running', async () => {
  const srv = net.createServer(); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port; srv.close();
  await assert.rejects(WY.synthesize('Hi', { port, timeoutMs: 2000 }));
});
