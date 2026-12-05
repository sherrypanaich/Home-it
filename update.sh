#!/usr/bin/env bash
# Keeps Home it up to date from GitHub. A timer runs this every 10 minutes (install.sh sets it up).
# It only moves to a version that has been released (a tag like v1.1.0 on the main branch), never to work in progress.
# The new version is checked twice: its own tests first, then, after the restart, that the app answers.
# If either check fails, the old version comes back and the bad one is not tried again, and a note goes in your Inbox.
# The tests run in a separate copy (a git worktree), so the running app never sees untested files, and a failed check
# is tried once more before the version is skipped (one flaky test shouldn't skip a release).
# Your data/ folder and home-it.env are never touched.
# To follow a branch instead (for trying things out): HOME_IT_BRANCH=main in home-it.env.
set -euo pipefail
DEST="$(cd "$(dirname "$0")" && pwd)"
cd "$DEST"
[ -d .git ] || { echo "Not a git copy, so there is nothing to update from."; exit 0; }
envval() { [ -f home-it.env ] && sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" home-it.env | tail -1 | tr -d "\"'\r" || true; }
BRANCH="${HOME_IT_BRANCH:-$(envval HOME_IT_BRANCH)}"
PORT="${PORT:-$(envval PORT)}"; PORT="${PORT:-8100}"

OLD="$(git rev-parse HEAD)"
if [ -n "$BRANCH" ]; then
  git fetch --quiet origin "$BRANCH"; NEW="$(git rev-parse FETCH_HEAD)"; NAME="$BRANCH"
else
  git fetch --quiet --tags origin
  # A release is a version tag on the main branch: the newest of those is the one to run. A tag put on anything
  # else (a draft, a branch someone pushed) is skipped, so only what landed on main can reach this computer.
  MAIN="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || echo origin/main)"
  git rev-parse --verify --quiet "$MAIN^{commit}" >/dev/null || MAIN=""
  NAME=""
  for t in $(git tag -l 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' || true); do
    if [ -z "$MAIN" ] || git merge-base --is-ancestor "$t^{commit}" "$MAIN"; then NAME="$t"; break; fi
    echo "Skipping $t: it is not on the main branch."
  done
  [ -n "$NAME" ] || exit 0                                   # nothing released yet
  NEW="$(git rev-parse "$NAME^{commit}")"
fi
[ "$OLD" = "$NEW" ] && exit 0
# never go backwards: this copy may already be ahead of the newest release
git merge-base --is-ancestor "$NEW" "$OLD" && exit 0
# a version that already failed here is not tried again
[ -f .git/home-it-skip ] && [ "$(cat .git/home-it-skip)" = "$NEW" ] && exit 0
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "This copy has changes of its own, so it can't update by itself. Run: git status"; exit 1
fi

note() { node server.js update-note "$1" >/dev/null 2>&1 || true; }   # a note in the owner's Inbox
goback() { git checkout --quiet --detach "$OLD"; echo "$NEW" > .git/home-it-skip; }
answers() {   # true once the app says it is up, waiting up to 30 seconds
  for _ in $(seq 1 30); do
    node -e "fetch('http://127.0.0.1:$PORT/api/health',{signal:AbortSignal.timeout(2000)}).then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

# The self-check, in a copy of the new version beside this one
WT="$(mktemp -d)"; trap 'git worktree remove --force "$WT/check" >/dev/null 2>&1 || true; rm -rf "$WT"' EXIT
git worktree add --quiet --detach "$WT/check" "$NEW"
selfcheck() { ( cd "$WT/check" && node --test test/*.test.js >/dev/null 2>&1 ); }
if ! selfcheck && ! selfcheck; then
  echo "$NEW" > .git/home-it-skip
  note "Home it $NAME wasn’t installed: it failed its self-check twice. You’re still on the version you had."
  echo "The new version ($NAME) failed its self-check. Staying on the old one."; exit 1
fi
# A copy of the data files as they were, in case the new version changes them in a way you want undone
mkdir -p data/before-update && cp -p data/*.json data/before-update/ 2>/dev/null || true
git checkout --quiet --detach "$NEW"
[ "${HOME_IT_NO_RESTART:-}" = 1 ] && { echo "Home it is now on $NAME (not restarted)"; exit 0; }
systemctl --user restart home-it
if ! answers; then
  goback; systemctl --user restart home-it
  answers && note "Home it $NAME didn’t start properly, so it went back to the version you had."
  echo "The new version ($NAME) didn't start properly. Went back to the old one."; exit 1
fi
echo "Home it updated to $NAME ($(git log -1 --format='%h %s'))"
# voice commands need a one-time download; try again after each update until it's there
{ [ -s "${DATA_DIR:-data}/voice/model.tar.gz" ] && [ -x "${DATA_DIR:-data}/voice/venv/bin/python" ] && [ -x "${DATA_DIR:-data}/voice/whisper/bin/python" ] && [ -x "${DATA_DIR:-data}/voice/piper/bin/python" ]; } || bash ./voice-setup.sh >/dev/null 2>&1 || true
# Always-on voice: listens for the wake word even with the screen dark (voice-listener.py)
if [ -x "$PWD/data/voice/venv/bin/python" ]; then
  mkdir -p "$HOME/.config/systemd/user"
  # whisper and Piper (Home Assistant Assist's offline parts) first, so the listener finds them when it starts
  for part in whisper piper; do
    if [ -x "$PWD/data/voice/$part/bin/python" ]; then
      cp "$PWD/home-it-$part.service" "$HOME/.config/systemd/user/"
      systemctl --user daemon-reload
      systemctl --user enable "home-it-$part" >/dev/null 2>&1 || true
      systemctl --user restart "home-it-$part" || true
    fi
  done
  cp "$PWD/home-it-voice.service" "$HOME/.config/systemd/user/"
  systemctl --user daemon-reload
  systemctl --user enable home-it-voice >/dev/null 2>&1 || true
  systemctl --user restart home-it-voice || true
fi

