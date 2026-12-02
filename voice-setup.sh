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
echo "Voice commands are ready."
