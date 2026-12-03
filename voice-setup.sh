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
command -v arecord >/dev/null || echo "arecord is missing (sudo apt install alsa-utils). The always-on listener needs it."
echo "Voice commands are ready."
