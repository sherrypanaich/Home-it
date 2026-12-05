#!/usr/bin/env bash
# Downloads what voice commands need, once, into data/voice/ (about 45 MB). After that they work with no internet.
#   vosk.js          the offline speech recogniser (vosk-browser 0.0.8, Apache-2.0), checked against a known fingerprint
#   model.tar.gz     a small English speech model from alphacephei.com (vosk-model-small-en-us-0.15, Apache-2.0)
# install.sh and update.sh run this; running it again does nothing when both are there.
set -eu
DEST="$(cd "$(dirname "$0")" && pwd)"
DIR="${DATA_DIR:-$DEST/data}/voice"
mkdir -p "$DIR"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

VOSK_URL="https://registry.npmjs.org/vosk-browser/-/vosk-browser-0.0.8.tgz"
VOSK_SHA="fd16fc7e64c935d7a79cf07c8f67d84232b6485376a59144af8a234979a9a4b4"
MODEL_URL="https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"
# The two model files are checked against these fingerprints when they are set (VOICE_MODEL_SHA, VOICE_SPEAKER_SHA in
# home-it.env, or here). Either way, the fingerprint of what was downloaded is written to data/voice/FINGERPRINTS,
# and a later download that differs from it is refused.
MODEL_SHA="${VOICE_MODEL_SHA:-}"
SPK_SHA="${VOICE_SPEAKER_SHA:-}"
# check FILE NAME WANT: the file matches WANT (when given) and what this laptop got last time (when it has a record)
check() {
  local got; got="$(sha256sum "$1" | cut -d' ' -f1)"
  if [ -n "$3" ] && [ "$got" != "$3" ]; then echo "The $2 download didn’t match its fingerprint. Nothing changed."; return 1; fi
  local was; was="$(grep -s "^$2 " "$DIR/FINGERPRINTS" | cut -d' ' -f2 || true)"
  if [ -n "$was" ] && [ "$got" != "$was" ]; then echo "The $2 download isn’t the one this laptop had before. Nothing changed."; return 1; fi
  [ -n "$was" ] || echo "$2 $got" >> "$DIR/FINGERPRINTS"
}

if [ ! -s "$DIR/vosk.js" ]; then
  echo "Getting the speech recogniser…"
  curl -fsSL --retry 3 -o "$TMP/vosk.tgz" "$VOSK_URL"
  echo "$VOSK_SHA  $TMP/vosk.tgz" | sha256sum -c --quiet - || { echo "The speech recogniser download didn’t match. Nothing changed."; exit 1; }
  tar -xzf "$TMP/vosk.tgz" -C "$TMP" package/dist/vosk.js
  mv "$TMP/package/dist/vosk.js" "$DIR/vosk.js"
fi

if [ ! -s "$DIR/model.tar.gz" ]; then
  echo "Getting the English speech model (about 40 MB)…"
  curl -fsSL --retry 3 -o "$TMP/model.zip" "$MODEL_URL"
  check "$TMP/model.zip" model "$MODEL_SHA" || exit 1
  # the browser side wants a .tar.gz with one folder inside
  python3 - "$TMP/model.zip" "$TMP/model.tar.gz" <<'PY'
import sys, zipfile, tarfile, io, os
z = zipfile.ZipFile(sys.argv[1])
names = [n for n in z.namelist() if not n.endswith('/')]
assert any(n.endswith('am/final.mdl') for n in names), 'not a speech model'
with tarfile.open(sys.argv[2], 'w:gz') as t:
    for n in names:
        if '..' in n or n.startswith('/'): continue
        data = z.read(n); info = tarfile.TarInfo(n); info.size = len(data); info.mode = 0o644
        t.addfile(info, io.BytesIO(data))
PY
  mv "$TMP/model.tar.gz" "$DIR/model.tar.gz"
fi
# The always-on listener (voice-listener.py) runs outside the browser, so it has its own Python with Vosk in it.
if [ ! -x "$DIR/venv/bin/python" ] || ! "$DIR/venv/bin/python" -c "import vosk" 2>/dev/null; then
  echo "Getting the always-on listener (Vosk for Python)…"
  rm -rf "$DIR/venv"
  if python3 -m venv "$DIR/venv" 2>/dev/null; then
    "$DIR/venv/bin/pip" install --quiet --disable-pip-version-check "vosk==0.3.45" || { rm -rf "$DIR/venv"; echo "Couldn’t get Vosk for Python. The screen still listens while Home it is open."; }
  else
    echo "Python can’t make its own space here (sudo apt install python3-venv fixes that). The screen still listens while Home it is open."
  fi
fi
# The offline voice parts Home Assistant's Assist uses (all free and open source, all on this laptop only):
#   openWakeWord   hears "Hey Jarvis" (in the listener's own Python, models from its GitHub releases)
#   faster-whisper understands whole sentences, song names too (service home-it-whisper, 127.0.0.1:10300)
#   Piper          a natural voice for answers, alarms and reminders (service home-it-piper, 127.0.0.1:10200)
# Whisper's and Piper's models download the first time each service starts (about 150 MB together).
# If any of this can't be installed, voice keeps working with Vosk and the system voice.
if [ -x "$DIR/venv/bin/python" ] && ! "$DIR/venv/bin/python" -c "import openwakeword, onnxruntime" 2>/dev/null; then
  echo "Getting openWakeWord (Hey Jarvis)…"
  # openWakeWord 0.6.0 without its tflite extra, which has no build for new Pythons; it runs on ONNX instead
  { "$DIR/venv/bin/pip" install --quiet --disable-pip-version-check "onnxruntime==1.20.1" "numpy==2.1.3" "scipy==1.14.1" "scikit-learn==1.5.2" "tqdm==4.67.1" "requests==2.32.3" &&
    "$DIR/venv/bin/pip" install --quiet --disable-pip-version-check --no-deps "openwakeword==0.6.0" &&
    "$DIR/venv/bin/python" -c "import openwakeword.utils as u; u.download_models(['hey_jarvis'])" >/dev/null; } ||
    echo "Couldn’t get openWakeWord. “Jar” still works."
fi
# "Only my voice": a small voice print model (WeSpeaker ResNet34, ONNX, about 26 MB) and the sound features it reads.
# Off until you say "Jar, learn my voice". Without it voice simply answers anyone.
SPK_URL="https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM/resolve/main/voxceleb_resnet34_LM.onnx"
if [ -x "$DIR/venv/bin/python" ] && "$DIR/venv/bin/python" -c "import onnxruntime" 2>/dev/null; then
  "$DIR/venv/bin/python" -c "import kaldi_native_fbank" 2>/dev/null ||
    "$DIR/venv/bin/pip" install --quiet --disable-pip-version-check "kaldi-native-fbank==1.23.3" || echo "Couldn’t get the voice print helper. Voice answers anyone."
  if [ ! -s "$DIR/speaker.onnx" ]; then
    echo "Getting the voice print model (about 26 MB)…"
    curl -fsSL --retry 3 -o "$DIR/speaker.onnx.part" "$SPK_URL" && check "$DIR/speaker.onnx.part" speaker "$SPK_SHA" && mv "$DIR/speaker.onnx.part" "$DIR/speaker.onnx" || { rm -f "$DIR/speaker.onnx.part"; echo "Couldn’t get the voice print model. Voice answers anyone."; }
  fi
fi
for part in whisper piper; do
  [ "$part" = whisper ] && pkg="wyoming-faster-whisper==3.9.1" mod=wyoming_faster_whisper || pkg="wyoming-piper==2.5.4" mod=wyoming_piper
  # after a failed try, wait a day before trying again (updates run every 10 minutes)
  if { [ ! -x "$DIR/$part/bin/python" ] || ! "$DIR/$part/bin/python" -c "import $mod" 2>/dev/null; } && [ -z "$(find "$DIR/$part.tried" -mmin -1440 2>/dev/null)" ]; then
    echo "Getting $part…"
    rm -rf "$DIR/$part"
    if ! python3 -m venv "$DIR/$part" 2>/dev/null; then
      rm -rf "$DIR/$part"; echo "Python can’t make its own space here (sudo apt install python3-venv fixes that). Skipping $part for now."
    else
      # only a failed download counts as a try; a missing python3-venv is retried on the next update
      touch "$DIR/$part.tried"
      { "$DIR/$part/bin/pip" install --quiet --disable-pip-version-check "$pkg" && rm -f "$DIR/$part.tried"; } ||
        { rm -rf "$DIR/$part"; echo "Couldn’t get $part. Voice still works without it."; }
    fi
  fi
  mkdir -p "$DIR/$part-data"
done
command -v arecord >/dev/null || echo "arecord is missing (sudo apt install alsa-utils). The always-on listener needs it."
command -v aplay >/dev/null || echo "aplay is missing (sudo apt install alsa-utils). Piper needs it to talk."
echo "Voice commands are ready."
