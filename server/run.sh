#!/usr/bin/env sh
# One-command start without Docker (Linux/macOS). Needs Python 3.9+ and ffmpeg.
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
. .venv/bin/activate
pip install -q -U -r requirements.txt
command -v ffmpeg >/dev/null || echo "WARNING: ffmpeg not found. Install it (apt install ffmpeg / brew install ffmpeg)."
exec python -u ruvo_server.py
