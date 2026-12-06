#!/usr/bin/env python3
"""Home it's always-on ears: listens to the laptop's microphone all the time, offline, and passes every
sentence to the Home it app on this computer. The app acts only on sentences that start with the wake word
("Jar, lights off"), so this works with the screen dark, asleep, or the page closed.

Nothing you say leaves the laptop. Two ears, both offline and open source:

  * Vosk, limited to the words Home it knows, catches the wake word ("Jarvis, lights off").
  * The parts Home Assistant's Assist uses, when voice-setup.sh could install them:
    openWakeWord listens for "Hey Jarvis" in the sound itself, and what you say after the wake word goes to
    faster-whisper (the home-it-whisper service, over the Wyoming protocol at 127.0.0.1:10300), which hears
    whole sentences much better, song names included. If whisper isn't running, Vosk carries on alone.

While Home it is talking the microphone's sound is thrown away, so it never answers its own voice.

Sentences go to the app at 127.0.0.1 only. When no screen is open, the app answers out loud (with Piper).

Runs as the user service home-it-voice (install.sh and update.sh set it up). Needs:
  arecord (alsa-utils), the vosk Python package (voice-setup.sh puts it in data/voice/venv),
  and the speech model voice-setup.sh downloads to data/voice/model.tar.gz.
"""
import array, json, os, re, shutil, socket, subprocess, sys, tarfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.environ.get('DATA_DIR') or os.path.join(HERE, 'data'))
VOICE = os.path.join(DATA, 'voice')
RATE = 16000
WHISPER = ('127.0.0.1', int(os.environ.get('WHISPER_PORT') or 10300))
CHUNK = 2560          # 80 ms of 16-bit audio: what openWakeWord wants each time


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def lock():
    """Where the app listens and its secret for this computer (data/server.lock, readable by this user only)."""
    with open(os.path.join(DATA, 'server.lock')) as f:
        j = json.load(f)
    return 'http://127.0.0.1:%d' % int(j['port']), j['token']


ASSIST = {'on': False}   # openWakeWord and whisper are both working: the app shows “Hey Jarvis” in Settings


def call(path, body=None):
    base, token = lock()
    req = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-Local-Token': token, 'X-Assist': '1' if ASSIST['on'] else '0'}, method='GET' if body is None else 'POST')
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def model_dir():
    """Unpack the model once, next to the .tar.gz the browser used."""
    out = os.path.join(VOICE, 'model')
    if os.path.exists(os.path.join(out, 'am', 'final.mdl')):
        return out
    src = os.path.join(VOICE, 'model.tar.gz')
    if not os.path.exists(src):
        raise SystemExit('No speech model yet. Run: bash voice-setup.sh')
    tmp = out + '.tmp'
    shutil.rmtree(tmp, ignore_errors=True)
    with tarfile.open(src) as t:
        for m in t.getmembers():
            if m.name.startswith('/') or '..' in m.name or not (m.isfile() or m.isdir()):
                continue
            t.extract(m, tmp)
    top = [d for d in os.listdir(tmp)]
    inner = os.path.join(tmp, top[0]) if len(top) == 1 and os.path.isdir(os.path.join(tmp, top[0])) else tmp
    shutil.rmtree(out, ignore_errors=True)
    os.rename(inner, out)
    shutil.rmtree(tmp, ignore_errors=True)
    return out


# ---------- Wyoming, the way Home Assistant's Assist talks to its voice parts ----------
def wy_send(sock, kind, data=None, payload=b''):
    d = json.dumps(data).encode() if data is not None else b''
    head = {'type': kind, 'version': '1.5.0'}
    if d:
        head['data_length'] = len(d)
    if payload:
        head['payload_length'] = len(payload)
    sock.sendall(json.dumps(head).encode() + b'\n' + d + payload)


def wy_read(f):
    line = f.readline()
    if not line:
        raise EOFError('whisper hung up')
    head = json.loads(line)
    data = dict(head.get('data') or {})
    if head.get('data_length'):
        data.update(json.loads(f.read(head['data_length'])))
    payload = f.read(head['payload_length']) if head.get('payload_length') else b''
    return head['type'], data, payload


def transcribe(pcm, addr=WHISPER, timeout=30):
    """Send 16 kHz 16-bit mono audio to faster-whisper and get the sentence back."""
    with socket.create_connection(addr, timeout=timeout) as sock:
        f = sock.makefile('rb')
        fmt = {'rate': RATE, 'width': 2, 'channels': 1}
        wy_send(sock, 'transcribe', {'language': 'en'})
        wy_send(sock, 'audio-start', fmt)
        for i in range(0, len(pcm), 32000):
            wy_send(sock, 'audio-chunk', fmt, pcm[i:i + 32000])
        wy_send(sock, 'audio-stop', {})
        while True:
            kind, data, _ = wy_read(f)
            if kind == 'transcript':
                return (data.get('text') or '').strip()


def whisper_up(addr=WHISPER):
    try:
        socket.create_connection(addr, timeout=1).close()
        return True
    except OSError:
        return False


class Gain:
    """Laptop microphones are quiet: turn speech up to a steady level (up to 3 times) so it doesn't have to be loud.
    Follows how loud speech has been lately, never boosts plain room noise much, and never clips.
    (It was up to 8 times, on top of a microphone already set to 150%: words arrived distorted, and the TV with them.)"""
    def __init__(self, target=4000, most=3.0):
        self.target, self.most, self.speech, self.noise = target, most, 1500.0, 150.0

    def __call__(self, chunk):
        a = array.array('h', chunk[:len(chunk) // 2 * 2])
        if not a:
            return chunk
        rms = (sum(x * x for x in a) / len(a)) ** 0.5
        if rms > self.noise * 3:
            self.speech = self.speech * 0.9 + rms * 0.1
        else:
            self.noise = self.noise * 0.98 + rms * 0.02
        g = max(1.0, min(self.most, self.target / max(self.speech, 1.0)))
        if g <= 1.05:
            return chunk
        return array.array('h', (max(-32768, min(32767, int(x * g))) for x in a)).tobytes()


def loudness(chunk):
    a = array.array('h', chunk[:len(chunk) // 2 * 2])
    return (sum(x * x for x in a) / max(1, len(a))) ** 0.5 if a else 0


class Sentence:
    """Collects what's said after the wake word: stops after 1 s of quiet once talking started,
    3 s of nothing at all after the wake word, or 8 s whatever happens."""
    def __init__(self, floor, before=b'', wait=3000):
        self.buf, self.quiet, self.talked, self.floor, self.n, self.wait = bytearray(before), 0, bool(before), max(300, floor * 2.5), 0, wait

    def add(self, chunk):
        self.buf += chunk
        self.n += 1
        if loudness(chunk) > self.floor:
            self.talked, self.quiet = True, 0
        else:
            self.quiet += 1
        ms = self.n * 80
        return ms >= 8000 or (self.talked and self.quiet * 80 >= 1000) or (not self.talked and ms >= self.wait)


class Ear:
    """Vosk with Home it's word list, hearing the same sentence whisper gets; keeps every piece it finishes."""
    def __init__(self, rec):
        self.rec, self.parts = rec, []

    def AcceptWaveform(self, pcm):
        if pcm and self.rec.AcceptWaveform(pcm):
            self.parts.append(json.loads(self.rec.Result()).get('text') or '')

    def text(self):
        self.parts.append(json.loads(self.rec.FinalResult()).get('text') or '')
        return ' '.join(' '.join(self.parts).replace('[unk]', ' ').split())


def hey_jarvis():
    """openWakeWord's "Hey Jarvis" model, or None when it isn't installed."""
    try:
        import numpy as np
        from openwakeword.model import Model as Wake
        return np, Wake(wakeword_models=['hey_jarvis'], inference_framework='onnx')
    except Exception as e:
        log('Only Vosk this time (no openWakeWord):', e)
        return None


def mic_level():
    """Set the microphone to a plain 100% once. Above that the sound system amplifies in software, which distorts
    speech before it gets here. VOICE_MIC_VOLUME=keep leaves it alone; a number picks another level."""
    want = (os.environ.get('VOICE_MIC_VOLUME') or '100').strip().rstrip('%')
    if want == 'keep' or not want.isdigit() or not shutil.which('pactl'):
        return
    try:
        now = subprocess.run(['pactl', 'get-source-volume', '@DEFAULT_SOURCE@'], capture_output=True, text=True, timeout=5).stdout
        seen = [int(x) for x in re.findall(r'(\d+)%', now)]
        if seen and max(seen) != int(want):
            subprocess.run(['pactl', 'set-source-volume', '@DEFAULT_SOURCE@', want + '%'], timeout=5, check=False)
            log('Microphone level set to %s%% (it was %d%%).' % (want, max(seen)))
    except Exception as e:
        log('Left the microphone level alone:', e)


def chime():
    if shutil.which('paplay') and os.path.exists('/usr/share/sounds/freedesktop/stereo/message.oga'):
        subprocess.Popen(['paplay', '/usr/share/sounds/freedesktop/stereo/message.oga'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    from vosk import Model, KaldiRecognizer, SetLogLevel
    SetLogLevel(-1)
    model = Model(model_dir())
    log('Speech model loaded.')
    oww = hey_jarvis()
    mic_level()
    wake_level = float(os.environ.get('VOICE_WAKE_LEVEL') or 0.5)   # how sure the "Hey Jarvis" listener must be, 0 to 1
    gain_most = float(os.environ.get('VOICE_GAIN_MOST') or 3)
    while True:
        try:
            info = call('/api/local/voice/words')
        except Exception as e:
            log('Waiting for Home it:', e)
            time.sleep(10)
            continue
        if not info.get('on'):
            time.sleep(30)   # voice is off in Settings: check again later
            continue
        words = sorted(set(info.get('words') or []))
        grammar = json.dumps(words + ['[unk]'])
        rec = KaldiRecognizer(model, RATE, grammar)
        # A second ear without the word list, for song, artist and playlist names ("Jar, play Bohemian Rhapsody").
        # Its words only count after "play" or "queue"; everything else goes by the word list above.
        free = KaldiRecognizer(model, RATE)
        # With whisper running, Vosk only has to catch the wake word ("Jar"); whisper hears the rest of the sentence.
        use_whisper = ASSIST['on'] = whisper_up()
        use_oww = bool(use_whisper and oww is not None and info.get('heyJarvis'))
        wakes = sorted(info.get('wakeWords') or ['jar'], key=len, reverse=True)
        mic = subprocess.Popen(['arecord', '-q', '-t', 'raw', '-f', 'S16_LE', '-r', str(RATE), '-c', '1'], stdout=subprocess.PIPE)
        log('Listening for “%s”%s%s (%d words).' % (info.get('name') or info.get('wake', 'jarvis'), ' and “Hey Jarvis”' if use_oww else '', ' (whisper hears the rest)' if use_whisper else '', len(words)))
        refresh = time.time() + 300   # new lights, rooms or lists: pick up their names every 5 minutes
        via = ''
        floor, sentence, recent, gain = 200.0, None, [], Gain(float(os.environ.get('VOICE_LEVEL') or 4000), gain_most)
        try:
            while time.time() < refresh or sentence:
                chunk = mic.stdout.read(CHUNK)
                if not chunk:
                    raise RuntimeError('the microphone stopped')
                chunk = gain(chunk)
                if sentence:   # after the wake word: keep the audio for whisper, and let Vosk hear it with Home it's words too
                    said.AcceptWaveform(chunk)
                    if sentence.add(chunk):
                        pcm, talked, sentence = bytes(sentence.buf), sentence.talked, None
                        gtext = said.text()
                        if oww:
                            oww[1].reset()
                        rec, free = KaldiRecognizer(model, RATE, grammar), KaldiRecognizer(model, RATE)
                        if not talked:
                            # Nobody said anything. Whisper makes words up out of silence ("5.48.8.5.45.N" once
                            # became a 5:48 alarm), so quiet never reaches it.
                            send('', '', woke=True, via='quiet')
                            continue
                        try:
                            text = transcribe(pcm)
                        except Exception as e:
                            log('Whisper didn’t answer:', e)
                            continue
                        if re.sub(r'[^a-z ]', '', text.lower()).strip() in wakes:
                            if hearing():   # just the wake word, then a pause: listen a few seconds more for what comes next
                                sentence, via = Sentence(floor), 'after-wake'
                                said = Ear(KaldiRecognizer(model, RATE, grammar))
                        elif text:
                            # The app answers only when it has finished speaking, so everything the microphone
                            # caught meanwhile (its own voice) is thrown away here before listening again.
                            r = send(text, text, woke=True, grammar=gtext, via=via, vp=voice_print(pcm))
                            drain(mic)
                            if oww:
                                oww[1].reset()
                            if r.get('listen') and use_whisper:   # it asked a question ("What time?"): hear the answer, no wake word
                                sentence, said, via = Sentence(floor, wait=6000), Ear(KaldiRecognizer(model, RATE, grammar)), 'answer'
                    continue
                floor = floor * 0.98 + loudness(chunk) * 0.02   # the room's normal noise
                recent = (recent + [chunk])[-15:]                # the last 1.2 seconds, so whisper gets the words said with "Jar"
                if use_oww:
                    np, wake = oww
                    if max(wake.predict(np.frombuffer(chunk, dtype=np.int16)).values()) > wake_level:
                        wake.reset()
                        if hearing():
                            # It answers a moment after "Jarvis" ends, so the last 0.16 s goes along: the start of
                            # a command said without a pause. The app trusts this wake word without whisper's say-so.
                            sentence, via = Sentence(floor, b''.join(recent[-2:])), 'oww'
                            sentence.talked = False
                            said = Ear(KaldiRecognizer(model, RATE, grammar))
                        else:
                            drain(mic)
                        rec, free, recent = KaldiRecognizer(model, RATE, grammar), KaldiRecognizer(model, RATE), []
                        continue
                free.AcceptWaveform(chunk)
                final = rec.AcceptWaveform(chunk)
                if use_whisper:
                    # Vosk shows what it's hearing as it goes: the moment it starts with "Jar", whisper takes over.
                    heard = (json.loads(rec.Result() if final else rec.PartialResult()).get('text' if final else 'partial') or '').replace('[unk]', '').strip()
                    if starts_with_wake(heard, wakes):
                        if hearing():
                            sentence, via = Sentence(floor, b''.join(recent)), 'vosk'
                            said = Ear(KaldiRecognizer(model, RATE, grammar))
                            said.AcceptWaveform(b''.join(recent))
                        else:
                            drain(mic)
                        rec, free, recent = KaldiRecognizer(model, RATE, grammar), KaldiRecognizer(model, RATE), []
                        continue
                    if final and heard:
                        r = send(heard, (json.loads(free.FinalResult()).get('text') or '').strip())   # "yes" to start the car needs no wake word
                        if r.get('say'):
                            drain(mic)
                        if r.get('listen'):
                            sentence, said, via = Sentence(floor, wait=6000), Ear(KaldiRecognizer(model, RATE, grammar)), 'answer'
                    continue
                if not final:
                    continue
                text = (json.loads(rec.Result()).get('text') or '').replace('[unk]', '').strip()
                loose = (json.loads(free.FinalResult()).get('text') or '').strip()
                if text:
                    send(text, loose)
        except Exception as e:
            log('Restarting:', e)
            time.sleep(3)
        finally:
            mic.kill()


SPEAKER = None


def voice_print(pcm):
    """The sentence's voice print (speaker.py), or None when the model isn't installed."""
    global SPEAKER
    try:
        if SPEAKER is None:
            sys.path.insert(0, HERE)
            import speaker
            SPEAKER = (speaker, speaker.load(os.path.join(VOICE, 'speaker.onnx')))
        mod, model = SPEAKER
        return mod.embed(pcm, model) if model is not None else None
    except Exception as e:
        log('No voice print:', e)
        SPEAKER = (None, None)
        return None


def drain(mic):
    """Throw away the sound that piled up while Home it was answering out loud, so the next sentence doesn't
    start with its own voice ("What time should I set the alarm for?") heard back through the speaker."""
    time.sleep(0.3)
    fd = mic.stdout.fileno()
    try:
        os.set_blocking(fd, False)
        while True:
            try:
                if not os.read(fd, 65536):
                    break
            except BlockingIOError:
                break
    finally:
        os.set_blocking(fd, True)


def hearing():
    """Tell the app it's taking in a sentence: the screens glow and chime (with none open, chime here) and the TV
    is muted. False when Home it is talking right now: what woke the listener was its own voice, so don't listen."""
    try:
        r = call('/api/local/voice', {'hearing': True})
        if r.get('speaking'):
            log('Not listening: Home it is talking.')
            return False
        if not r.get('screens'):
            chime()
    except Exception:
        chime()
    return True


def starts_with_wake(heard, wakes):
    """"Jar …", or the wake word as the second word ("hey jar", "ok jar"), since a quick sound before it is common."""
    words = heard.split()
    for start in (0, 1):
        rest = ' '.join(words[start:])
        if rest and any(rest == w or rest.startswith(w + ' ') for w in wakes):
            return True
    return False


def send(text, loose, woke=False, grammar='', via='', vp=None):
    try:
        body = {'text': text, 'free': loose, 'woke': woke, 'grammar': grammar, 'via': via}
        if vp:
            body['print'] = vp   # the voice print of this sentence, for "only my voice" (numbers only, no sound)
        r = call('/api/local/voice', body)
    except Exception as e:
        log('Home it didn’t answer:', e)
        return {}
    if r.get('ignored'):
        if r.get('why'):
            log('Ignored (%s):' % {'wake': 'no “Jar” at the start', 'tv': 'TV on, not a clear command', 'voice': 'not your voice'}.get(r['why'], r['why']), text)
        return r
    log('Heard:', text, ('(Vosk: %s)' % grammar) if grammar else '', '->', r.get('say') or r.get('do') or ('listening' if r.get('listening') else ''))
    if r.get('listening') and not r.get('screens'):
        chime()   # the app answers out loud itself (Piper, or the system voice)
    return r


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
