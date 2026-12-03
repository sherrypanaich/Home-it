#!/usr/bin/env python3
"""Home it's always-on ears: listens to the laptop's microphone all the time, offline, and passes every
sentence to the Home it app on this computer. The app acts only on sentences that start with the wake word
("Jar, lights off"), so this works with the screen dark, asleep, or the page closed.

Nothing you say leaves the laptop: Vosk recognises speech here, limited to the words Home it knows,
and the sentence goes to the app at 127.0.0.1 only.

Runs as the user service home-it-voice (install.sh and update.sh set it up). Needs:
  arecord (alsa-utils), the vosk Python package (voice-setup.sh puts it in data/voice/venv),
  and the speech model voice-setup.sh downloads to data/voice/model.tar.gz.
"""
import json, os, shutil, subprocess, sys, tarfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.environ.get('DATA_DIR') or os.path.join(HERE, 'data'))
VOICE = os.path.join(DATA, 'voice')
RATE = 16000


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def lock():
    """Where the app listens and its secret for this computer (data/server.lock, readable by this user only)."""
    with open(os.path.join(DATA, 'server.lock')) as f:
        j = json.load(f)
    return 'http://127.0.0.1:%d' % int(j['port']), j['token']


def call(path, body=None):
    base, token = lock()
    req = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-Local-Token': token}, method='GET' if body is None else 'POST')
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


def speak(text):
    """Say the answer out loud when no screen is open to do it."""
    for cmd in (['spd-say', '-w', text], ['espeak-ng', text], ['espeak', text]):
        if shutil.which(cmd[0]):
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return


def chime():
    if shutil.which('paplay') and os.path.exists('/usr/share/sounds/freedesktop/stereo/message.oga'):
        subprocess.Popen(['paplay', '/usr/share/sounds/freedesktop/stereo/message.oga'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    from vosk import Model, KaldiRecognizer, SetLogLevel
    SetLogLevel(-1)
    model = Model(model_dir())
    log('Speech model loaded.')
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
        mic = subprocess.Popen(['arecord', '-q', '-t', 'raw', '-f', 'S16_LE', '-r', str(RATE), '-c', '1'], stdout=subprocess.PIPE)
        log('Listening for “%s” (%d words).' % (info.get('wake', 'jar'), len(words)))
        refresh = time.time() + 300   # new lights, rooms or lists: pick up their names every 5 minutes
        try:
            while time.time() < refresh:
                chunk = mic.stdout.read(4000)
                if not chunk:
                    raise RuntimeError('the microphone stopped')
                free.AcceptWaveform(chunk)
                if not rec.AcceptWaveform(chunk):
                    continue
                text = (json.loads(rec.Result()).get('text') or '').replace('[unk]', '').strip()
                loose = (json.loads(free.FinalResult()).get('text') or '').strip()
                if not text:
                    continue
                try:
                    r = call('/api/local/voice', {'text': text, 'free': loose})
                except Exception as e:
                    log('Home it didn’t answer:', e)
                    continue
                if r.get('ignored'):
                    continue
                log('Heard:', text, '->', r.get('say') or r.get('do') or ('listening' if r.get('listening') else ''))
                if not r.get('screens'):
                    if r.get('listening'):
                        chime()
                    elif r.get('say'):
                        speak(r['say'])
        except Exception as e:
            log('Restarting:', e)
            time.sleep(3)
        finally:
            mic.kill()


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
