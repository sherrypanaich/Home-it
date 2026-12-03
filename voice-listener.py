#!/usr/bin/env python3
"""Home it's always-on ears: listens to the laptop's microphone all the time, offline, and passes every
sentence to the Home it app on this computer. The app acts only on sentences that start with the wake word
("Jar, lights off"), so this works with the screen dark, asleep, or the page closed.

Nothing you say leaves the laptop. Two ears, both offline and open source:

  * Vosk, limited to the words Home it knows, for "Jar, lights off".
  * The parts Home Assistant's Assist uses, when voice-setup.sh could install them:
    openWakeWord listens for "Hey Jarvis", then what you say next goes to faster-whisper
    (the home-it-whisper service, over the Wyoming protocol at 127.0.0.1:10300), which hears whole
    sentences much better, song names included. If whisper isn't running, Vosk carries on alone.

Sentences go to the app at 127.0.0.1 only. When no screen is open, the app answers out loud (with Piper).

Runs as the user service home-it-voice (install.sh and update.sh set it up). Needs:
  arecord (alsa-utils), the vosk Python package (voice-setup.sh puts it in data/voice/venv),
  and the speech model voice-setup.sh downloads to data/voice/model.tar.gz.
"""
import array, json, os, shutil, socket, subprocess, sys, tarfile, time, urllib.request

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


def loudness(chunk):
    a = array.array('h', chunk[:len(chunk) // 2 * 2])
    return (sum(x * x for x in a) / max(1, len(a))) ** 0.5 if a else 0


class Sentence:
    """Collects what's said after the wake word: stops after 0.8 s of quiet once talking started,
    1.5 s of nothing at all after the wake word, or 8 s whatever happens."""
    def __init__(self, floor):
        self.buf, self.quiet, self.talked, self.floor, self.n = bytearray(), 0, False, max(300, floor * 2.5), 0

    def add(self, chunk):
        self.buf += chunk
        self.n += 1
        if loudness(chunk) > self.floor:
            self.talked, self.quiet = True, 0
        else:
            self.quiet += 1
        ms = self.n * 80
        return ms >= 8000 or (self.talked and self.quiet * 80 >= 800) or (not self.talked and ms >= 1500)


def hey_jarvis():
    """openWakeWord's "Hey Jarvis" model, or None when it isn't installed."""
    try:
        import numpy as np
        from openwakeword.model import Model as Wake
        return np, Wake(wakeword_models=['hey_jarvis'], inference_framework='onnx')
    except Exception as e:
        log('Only Vosk this time (no openWakeWord):', e)
        return None


def chime():
    if shutil.which('paplay') and os.path.exists('/usr/share/sounds/freedesktop/stereo/message.oga'):
        subprocess.Popen(['paplay', '/usr/share/sounds/freedesktop/stereo/message.oga'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    from vosk import Model, KaldiRecognizer, SetLogLevel
    SetLogLevel(-1)
    model = Model(model_dir())
    log('Speech model loaded.')
    oww = hey_jarvis()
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
        use_oww = ASSIST['on'] = bool(oww is not None and info.get('heyJarvis') and whisper_up())
        mic = subprocess.Popen(['arecord', '-q', '-t', 'raw', '-f', 'S16_LE', '-r', str(RATE), '-c', '1'], stdout=subprocess.PIPE)
        log('Listening for “%s”%s (%d words).' % (info.get('wake', 'jar'), ' and “Hey Jarvis” (whisper)' if use_oww else '', len(words)))
        refresh = time.time() + 300   # new lights, rooms or lists: pick up their names every 5 minutes
        floor, sentence = 200.0, None
        try:
            while time.time() < refresh or sentence:
                chunk = mic.stdout.read(CHUNK)
                if not chunk:
                    raise RuntimeError('the microphone stopped')
                if sentence:   # after "Hey Jarvis": keep the audio for whisper
                    if sentence.add(chunk):
                        pcm, sentence = bytes(sentence.buf), None
                        oww[1].reset()
                        rec, free = KaldiRecognizer(model, RATE, grammar), KaldiRecognizer(model, RATE)
                        try:
                            text = transcribe(pcm)
                        except Exception as e:
                            log('Whisper didn’t answer:', e)
                            continue
                        if text:
                            send(text, text, woke=True)
                    continue
                if use_oww:
                    np, wake = oww
                    floor = floor * 0.98 + loudness(chunk) * 0.02   # the room's normal noise
                    if max(wake.predict(np.frombuffer(chunk, dtype=np.int16)).values()) > 0.5:
                        chime()
                        sentence = Sentence(floor)
                        continue
                free.AcceptWaveform(chunk)
                if not rec.AcceptWaveform(chunk):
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


def send(text, loose, woke=False):
    try:
        r = call('/api/local/voice', {'text': text, 'free': loose, 'woke': woke})
    except Exception as e:
        log('Home it didn’t answer:', e)
        return
    if r.get('ignored'):
        return
    log('Heard:', text, '->', r.get('say') or r.get('do') or ('listening' if r.get('listening') else ''))
    if r.get('listening') and not r.get('screens'):
        chime()   # the app answers out loud itself (Piper, or the system voice)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
