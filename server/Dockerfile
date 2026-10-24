FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ruvo_server.py ./
RUN pip install --no-cache-dir -U -r requirements.txt
ENV PORT=8787 CACHE_DIR=/data
VOLUME /data
EXPOSE 8787
# Update yt-dlp on every start: YouTube changes often and yt-dlp keeps up.
CMD ["sh", "-c", "pip install -q -U yt-dlp >/dev/null 2>&1; exec python -u ruvo_server.py"]
