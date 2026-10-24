#!/usr/bin/env python3
"""
Ruvo download server: a tiny self-hosted helper for the Ruvo music app.

  GET /health                     -> {"ok": true, "yt_dlp": "...", "ffmpeg": true}
  GET /search?q=song name         -> {"results": [{id, title, channel, duration, durationText, thumbnail}]}
  GET /download?id=VIDEO_ID&title=..&artist=..&album=..   -> the MP3 file (192 kbps, ID3 tags + square cover)
  GET /download?url=ANY_URL_YT_DLP_SUPPORTS&title=..      -> same, for any other site/direct link

Optional environment variables:
  PORT=8787              port to listen on
  RUVO_TOKEN=secret      require "Authorization: Bearer secret" (set the same token in the app)
  YTDLP_COOKIES=/path    a cookies.txt exported from your browser, helps when YouTube asks "are you a bot"
  CACHE_DIR=/data        where finished MP3s are kept (default ./cache), files older than 1 day are removed
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

import yt_dlp

PORT = int(os.environ.get("PORT", "8787"))
TOKEN = os.environ.get("RUVO_TOKEN", "").strip()
COOKIES = os.environ.get("YTDLP_COOKIES", "").strip()
CACHE_DIR = os.path.abspath(os.environ.get("CACHE_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")))
os.makedirs(CACHE_DIR, exist_ok=True)
FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")
_locks = {}
_locks_guard = threading.Lock()


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def ydl_opts(extra=None):
    o = {"quiet": True, "no_warnings": True, "noplaylist": True}
    if COOKIES and os.path.exists(COOKIES):
        o["cookiefile"] = COOKIES
    if extra:
        o.update(extra)
    return o


def fmt_dur(sec):
    sec = int(sec or 0)
    h, m, s = sec // 3600, (sec % 3600) // 60, sec % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def search(q, n=15):
    with yt_dlp.YoutubeDL(ydl_opts({"extract_flat": True})) as ydl:
        info = ydl.extract_info(f"ytsearch{n}:{q}", download=False)
    out = []
    for e in info.get("entries") or []:
        vid = e.get("id")
        if not vid:
            continue
        out.append({
            "id": vid,
            "title": e.get("title") or "",
            "channel": e.get("channel") or e.get("uploader") or "",
            "duration": int(e.get("duration") or 0),
            "durationText": fmt_dur(e.get("duration")),
            "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        })
    return out


def safe_name(s):
    s = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "", s or "").strip()
    return (s or "track")[:120]


def fetch_cover(urls, dest):
    """Download the first thumbnail that works and crop it to a centred square JPEG."""
    for u in urls:
        if not u:
            continue
        try:
            raw = dest + ".src"
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as r, open(raw, "wb") as f:
                if r.status != 200:
                    continue
                f.write(r.read())
            w, h = map(int, subprocess.check_output([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", raw]).decode().strip().split("x"))
            # hq/sd thumbnails are 4:3 with black bars around a 16:9 picture
            pic_h = h if abs(w / h - 16 / 9) < 0.05 else int(w * 9 / 16)
            side = min(w, pic_h)
            subprocess.run([FFMPEG, "-v", "error", "-y", "-i", raw, "-vf", f"crop={side}:{side}:{(w - side) // 2}:{(h - side) // 2},scale='min(600,iw)':-1", "-q:v", "3", dest], check=True)
            os.remove(raw)
            return dest
        except Exception as e:  # try the next size
            log("cover failed", u, e)
    return None


def download(vid=None, url=None, title="", artist="", album="Ruvo Downloads"):
    if not FFMPEG:
        raise RuntimeError("ffmpeg is not installed on the server")
    key = vid or re.sub(r"[^A-Za-z0-9]", "_", url)[-80:]
    final = os.path.join(CACHE_DIR, f"{key}.mp3")
    with _locks_guard:
        lock = _locks.setdefault(key, threading.Lock())
    with lock:
        if os.path.exists(final) and os.path.getsize(final) > 10000:
            return final
        work = tempfile.mkdtemp(prefix="ruvo-")
        try:
            target = f"https://www.youtube.com/watch?v={vid}" if vid else url
            opts = ydl_opts({
                "format": "bestaudio/best",
                "outtmpl": os.path.join(work, "audio.%(ext)s"),
                "concurrent_fragment_downloads": 8,
                "buffersize": 16 * 1024 * 1024,
            })
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(target, download=True)
            files = [f for f in os.listdir(work) if f.startswith("audio.")]
            if not files:
                raise RuntimeError("download produced no file")
            src = os.path.join(work, files[0])
            title = title or info.get("track") or info.get("title") or "Unknown"
            artist = artist or info.get("artist") or info.get("uploader") or "Unknown artist"
            thumbs = []
            if vid:
                thumbs = [f"https://i.ytimg.com/vi/{vid}/{n}.jpg" for n in ("maxresdefault", "sddefault", "hqdefault")]
            elif info.get("thumbnail"):
                thumbs = [info["thumbnail"]]
            cover = fetch_cover(thumbs, os.path.join(work, "cover.jpg"))
            out = os.path.join(work, "out.mp3")
            cmd = [FFMPEG, "-v", "error", "-y", "-i", src]
            if cover:
                cmd += ["-i", cover, "-map", "0:a", "-map", "1:0", "-c:v", "mjpeg", "-disposition:v", "attached_pic", "-metadata:s:v", "title=Album cover", "-metadata:s:v", "comment=Cover (front)"]
            else:
                cmd += ["-map", "0:a"]
            cmd += ["-c:a", "libmp3lame", "-b:a", "192k", "-id3v2_version", "3",
                    "-metadata", f"title={title}", "-metadata", f"artist={artist}", "-metadata", f"album={album}",
                    "-metadata", "encoded_by=Ruvo server", out]
            subprocess.run(cmd, check=True)
            shutil.move(out, final)
            return final
        finally:
            shutil.rmtree(work, ignore_errors=True)


def cleanup_loop():
    while True:
        cutoff = time.time() - 86400
        for f in os.listdir(CACHE_DIR):
            p = os.path.join(CACHE_DIR, f)
            try:
                if os.path.getmtime(p) < cutoff:
                    os.remove(p)
            except OSError:
                pass
        time.sleep(3600)


def friendly(e):
    m = str(e)
    if re.search(r"Sign in to confirm|not a bot|LOGIN_REQUIRED", m):
        return "YouTube is asking this server to prove it is not a bot. Run the server on a home connection, or set YTDLP_COOKIES (see README)."
    if "Video unavailable" in m:
        return "That video is unavailable."
    return re.sub(r"\x1b\[[0-9;]*m", "", m)[-400:]


class Handler(BaseHTTPRequestHandler):
    server_version = "RuvoServer/1.0"

    def log_message(self, fmt, *args):
        log(self.address_string(), fmt % args)

    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        if not TOKEN:
            return True
        return self.headers.get("Authorization", "") == f"Bearer {TOKEN}"

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/health":
            return self.send_json(200, {"ok": True, "yt_dlp": yt_dlp.version.__version__, "ffmpeg": bool(FFMPEG), "auth": bool(TOKEN)})
        if not self.authorized():
            return self.send_json(401, {"error": "Wrong or missing token"})
        try:
            if u.path == "/search":
                if not q.get("q"):
                    return self.send_json(400, {"error": "q is required"})
                return self.send_json(200, {"results": search(q["q"])})
            if u.path == "/download":
                vid, url = q.get("id"), q.get("url")
                if vid and not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
                    return self.send_json(400, {"error": "bad id"})
                if not vid and not url:
                    return self.send_json(400, {"error": "id or url is required"})
                log("download", vid or url)
                path = download(vid, url, q.get("title", ""), q.get("artist", ""), q.get("album", "Ruvo Downloads"))
                size = os.path.getsize(path)
                name = safe_name(f"{q.get('artist', '')} - {q.get('title', '')}".strip(" -")) + ".mp3"
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Content-Length", str(size))
                self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(name)}")
                self.end_headers()
                with open(path, "rb") as f:
                    shutil.copyfileobj(f, self.wfile, 256 * 1024)
                return
            return self.send_json(404, {"error": "not found"})
        except Exception as e:
            log("error", e)
            return self.send_json(502, {"error": friendly(e)})


def main():
    threading.Thread(target=cleanup_loop, daemon=True).start()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    log(f"Ruvo server on http://0.0.0.0:{PORT}  (yt-dlp {yt_dlp.version.__version__}, ffmpeg {'ok' if FFMPEG else 'MISSING'}, token {'on' if TOKEN else 'off'})")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
