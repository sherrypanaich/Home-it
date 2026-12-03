"""One-off check for Home it's "only my voice" (read-only, nothing installed system-wide, nothing played).

Run on the laptop in a throwaway venv:
  python3 -m venv /tmp/spk && /tmp/spk/bin/pip install -q onnxruntime numpy kaldi-native-fbank
  curl -fsSL -o /tmp/spk/model.onnx https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM/resolve/main/voxceleb_resnet34_LM.onnx
  /tmp/spk/bin/python tools/speaker-check.py /tmp/spk/model.onnx speaker.py
It makes clips with Piper's multi-speaker voice en_US-libritts_r-medium (several speakers) through the running
Piper service (127.0.0.1:10200), then prints how alike the voice prints are: same speaker vs different speakers,
plus seconds per clip. If Piper can't fetch that voice, pass clips instead: speaker-check.py model speaker.py a_1.wav a_2.wav b_1.wav ...
(file names: speaker_anything.wav, 16 kHz mono 16-bit).
"""
import importlib.util
import itertools
import json
import socket
import statistics
import sys
import time
import wave

import numpy as np

model_path, lib = sys.argv[1], sys.argv[2]
spec = importlib.util.spec_from_file_location('speaker', lib)
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)
M = S.load(model_path)
assert M is not None, 'model or kaldi-native-fbank missing'


def piper(text, speaker):
    s = socket.create_connection(('127.0.0.1', 10200), timeout=60)
    data = json.dumps({'text': text, 'voice': {'name': 'en_US-libritts_r-medium', 'speaker': str(speaker)}}).encode()
    s.sendall(json.dumps({'type': 'synthesize', 'version': '1.5.0', 'data_length': len(data)}).encode() + b'\n' + data)
    f, pcm, rate = s.makefile('rb'), bytearray(), 22050
    while True:
        head = json.loads(f.readline())
        d = json.loads(f.read(head['data_length'])) if head.get('data_length') else {}
        p = f.read(head['payload_length']) if head.get('payload_length') else b''
        if head['type'] == 'audio-start':
            rate = d.get('rate', rate)
        elif head['type'] == 'audio-chunk':
            pcm += p
        elif head['type'] in ('audio-stop', 'error'):
            break
    a = np.frombuffer(bytes(pcm), dtype=np.int16).astype(np.float32)
    x = np.linspace(0, len(a) - 1, int(len(a) * 16000 / rate))   # to 16 kHz
    return np.interp(x, np.arange(len(a)), a).astype(np.int16).tobytes()


clips = {}
if len(sys.argv) > 3:
    for path in sys.argv[3:]:
        with wave.open(path) as w:
            clips.setdefault(path.split('/')[-1].split('_')[0], []).append(w.readframes(w.getnframes()))
else:
    lines = ['Jar, turn off all the lights.', 'Jar, what is the weather tomorrow?', 'Jar, set an alarm for six thirty.', 'Jar, play some music on the TV.', 'Jar, what time is it?']
    for spk in [3, 92, 200, 487, 640, 811]:
        clips[spk] = [piper(t, spk) for t in lines]

prints, t0, n = {}, time.time(), 0
for k, cs in clips.items():
    prints[k] = [S.embed(c, M) for c in cs]
    n += len(cs)
print('seconds per clip: %.3f' % ((time.time() - t0) / n))
same = [S.similarity(a, b) for v in prints.values() for a, b in itertools.combinations(v, 2)]
diff = [S.similarity(a, b) for (k1, v1), (k2, v2) in itertools.combinations(prints.items(), 2) for a in v1 for b in v2]
print('same speaker:      min %.2f  mean %.2f' % (min(same), statistics.mean(same)))
print('different speaker: max %.2f  mean %.2f' % (max(diff), statistics.mean(diff)))
# the way Home it decides: average of 4 enrolled prints vs the 5th
for k, v in prints.items():
    mean = np.mean(v[:4], axis=0)
    others = [S.similarity(mean, b) for k2, v2 in prints.items() if k2 != k for b in v2]
    print('speaker %s: own new sentence %.2f, closest other voice %.2f' % (k, S.similarity(mean, v[4]), max(others)))
