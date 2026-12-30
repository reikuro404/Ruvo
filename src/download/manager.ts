import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { create } from 'zustand';
import { RuvoNative } from '../../modules/ruvo-native';
import { lib } from '../store/library';
import { getSettings } from '../store/settings';
import { controller } from '../player/controller';
import { base64ToBytes, bytesToBase64 } from '../utils/base64';
import { cleanYouTubeTitle, normalize, safeFileName } from '../utils/format';
import { writeMp4Tags } from '../library/mp4';
import { IOS_MUSIC_DIR } from '../library/scanner';
import type { DownloadMeta, Track } from '../types';
import { AudioStream, CLIENT_LABEL, DEVICE_CLIENTS, getAudioStream, searchYouTube, searchArtistCatalog, getPlaylistVideos, SearchResult } from './youtube';
import { viaInvidious, viaPiped } from './mirrors';
import { ytdlpAvailable, ytdlpDownload } from './ytdlp';
import { serverBase, serverDownloadUrl, serverHeaders, serverSearch } from './server';

export type JobStatus = 'queued' | 'finding' | 'downloading' | 'converting' | 'tagging' | 'saving' | 'done' | 'error';
export type Job = {
  ytId: string;
  title: string;
  artist: string;
  thumb: string;
  status: JobStatus;
  progress: number;
  error?: string;
  via?: 'device' | 'server';
  trackId?: string;
  targetPlaylistId?: string;
};

type DState = { jobs: Job[] };
export const useDownloads = create<DState>(() => ({ jobs: [] }));

const ALBUM = 'Ruvo Downloads';
const ART_DIR = (FileSystem.documentDirectory ?? '') + 'ruvo-data/art/';
const TMP = (FileSystem.cacheDirectory ?? '') + 'ruvo-dl/';

function patch(ytId: string, p: Partial<Job>) {
  useDownloads.setState((s) => ({ jobs: s.jobs.map((j) => (j.ytId === ytId ? { ...j, ...p } : j)) }));
}

/** Search: on the phone first; the server is used when chosen or as a fallback. */
export async function search(q: string): Promise<{ results: SearchResult[]; via: 'device' | 'server' }> {
  const mode = getSettings().downloadMode;
  if (mode === 'server') return { results: await serverSearch(q), via: 'server' };
  try {
    return { results: await searchYouTube(q), via: 'device' };
  } catch (e) {
    if (mode === 'auto' && serverBase()) return { results: await serverSearch(q), via: 'server' };
    throw e;
  }
}

export async function searchArtist(artist: string): Promise<{ results: SearchResult[]; via: 'device' | 'server' }> {
  const mode = getSettings().downloadMode;
  if (mode === 'server') return { results: await serverSearch(`${artist} songs`), via: 'server' };
  try {
    return { results: await searchArtistCatalog(artist), via: 'device' };
  } catch (e) {
    if (mode === 'auto' && serverBase()) return { results: await serverSearch(`${artist} songs`), via: 'server' };
    throw e;
  }
}

export function findMatchingLibraryTrack(r: SearchResult, songs: Track[]): Track | undefined {
  const byYt = songs.find((s) => s.ytId === r.id);
  if (byYt) return byYt;
  const guess = cleanYouTubeTitle(r.title, r.channel);
  const nt = normalize(guess.title);
  const na = normalize(guess.artist);
  if (!nt) return undefined;
  return songs.find((s) => {
    const st = normalize(s.title);
    const sa = normalize(s.artist);
    return st === nt && (!na || na === 'unknown artist' || sa === na || sa.includes(na) || na.includes(sa));
  });
}

/** Resolve a direct streaming URL for live online preview without downloading the file. */
export async function resolvePreviewStream(ytId: string): Promise<{ url: string; headers?: Record<string, string> }> {
  const mode = getSettings().downloadMode;
  if (mode === 'server' && serverBase()) {
    return { url: serverDownloadUrl(ytId, 'Preview', 'Ruvo', ALBUM), headers: serverHeaders() };
  }
  for (const c of DEVICE_CLIENTS) {
    try {
      const s = await getAudioStream(ytId, c);
      return { url: s.url, headers: s.userAgent ? { 'User-Agent': s.userAgent } : undefined };
    } catch {}
  }
  if (serverBase()) {
    return { url: serverDownloadUrl(ytId, 'Preview', 'Ruvo', ALBUM), headers: serverHeaders() };
  }
  throw new Error('Could not load live preview stream.');
}

export async function fetchPlaylistDetails(playlistId: string): Promise<{ title: string; videos: SearchResult[] }> {
  return getPlaylistVideos(playlistId);
}

export function enqueue(r: SearchResult, targetPlaylistId?: string) {
  const exists = useDownloads.getState().jobs.find((j) => j.ytId === r.id && j.status !== 'error');
  if (exists) {
    if (targetPlaylistId && exists.trackId) {
      lib().addToPlaylist(targetPlaylistId, [exists.trackId]);
    } else if (targetPlaylistId) {
      patch(r.id, { targetPlaylistId });
    }
    return;
  }
  const { title, artist } = cleanYouTubeTitle(r.title, r.channel);
  useDownloads.setState((s) => ({
    jobs: [
      { ytId: r.id, title, artist, thumb: r.thumbnail, status: 'queued' as const, progress: 0, targetPlaylistId },
      ...s.jobs.filter((j) => j.ytId !== r.id),
    ],
  }));
  pump();
}

export function enqueueMany(results: SearchResult[], targetPlaylistId?: string) {
  const songs = lib().songs;
  const alreadyInLib: string[] = [];
  const toQueue: SearchResult[] = [];
  for (const r of results) {
    if (targetPlaylistId) {
      const match = findMatchingLibraryTrack(r, songs);
      if (match) {
        alreadyInLib.push(match.id);
        continue;
      }
    }
    toQueue.push(r);
  }
  if (targetPlaylistId && alreadyInLib.length) {
    lib().addToPlaylist(targetPlaylistId, alreadyInLib);
  }

  const currentJobs = useDownloads.getState().jobs;
  const newJobs: Job[] = [];
  for (const r of toQueue) {
    const existing = currentJobs.find((j) => j.ytId === r.id && j.status !== 'error');
    if (existing) {
      if (targetPlaylistId && existing.trackId) lib().addToPlaylist(targetPlaylistId, [existing.trackId]);
      else if (targetPlaylistId) patch(r.id, { targetPlaylistId });
      continue;
    }
    const { title, artist } = cleanYouTubeTitle(r.title, r.channel);
    newJobs.push({
      ytId: r.id,
      title,
      artist,
      thumb: r.thumbnail,
      status: 'queued',
      progress: 0,
      targetPlaylistId,
    });
  }
  if (!newJobs.length) return;
  useDownloads.setState((s) => ({
    jobs: [...newJobs, ...s.jobs.filter((j) => !newJobs.some((n) => n.ytId === j.ytId))],
  }));
  pump();
}

export function updateJobText(ytId: string, title: string, artist: string) {
  patch(ytId, { title, artist });
}

export function clearFinished() {
  useDownloads.setState((s) => ({ jobs: s.jobs.filter((j) => j.status !== 'done' && j.status !== 'error') }));
}

const MAX_CONCURRENT = 4;
let activeWorkers = 0;
function pump() {
  while (activeWorkers < MAX_CONCURRENT) {
    const job = useDownloads.getState().jobs.find((j) => j.status === 'queued');
    if (!job) break;
    activeWorkers++;
    patch(job.ytId, { status: 'finding', progress: 0 });
    run(job)
      .catch((e: any) => {
        patch(job.ytId, { status: 'error', error: friendly(e) });
      })
      .finally(() => {
        activeWorkers--;
        pump();
      });
  }
}

/** Error that lists every download route that was tried and why each failed. */
export class RoutesError extends Error {
  routes: string[];
  constructor(routes: string[]) {
    super('Download failed. Tried: ' + routes.join(' · '));
    this.routes = routes;
  }
}

function friendly(e: any): string {
  if (e instanceof RoutesError || e?.routes) return String(e.message).slice(0, 600);
  const m = String(e?.message ?? e);
  if (/network|failed to connect|timed out|Unable to resolve/i.test(m)) return 'Network problem. Check your internet and try again.';
  return m.slice(0, 300);
}

function short(e: any): string {
  return String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 60);
}

const CHUNK = 2 * 1024 * 1024; // 2 MB byte ranges reduce HTTP request overhead
const PARALLEL = 4; // 4 concurrent connections maximize bandwidth

function clenFromUrl(url: string): number {
  const m = /[?&]clen=(\d+)/.exec(url);
  return m ? Number(m[1]) : 0;
}

/** Download one stream to `dest`. googlevideo URLs are fetched in byte-range chunks. Throws on failure. */
async function fetchStream(s: AudioStream, dest: string, onProgress: (f: number) => void): Promise<void> {
  await FileSystem.deleteAsync(dest, { idempotent: true });
  const headers: Record<string, string> = s.userAgent ? { 'User-Agent': s.userAgent } : {};
  if (!s.chunked) {
    const dl = FileSystem.createDownloadResumable(s.url, dest, { headers }, (p) => {
      const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : s.size;
      if (total > 0) onProgress(p.totalBytesWritten / total);
    });
    const res = await dl.downloadAsync();
    if (!res || res.status >= 400) throw new Error(`HTTP ${res?.status}`);
  } else {
    const total = s.size || clenFromUrl(s.url);
    if (!total) throw new Error('unknown size');
    const n = Math.ceil(total / CHUNK);
    const hasNativeMerge = typeof RuvoNative?.mergeFiles === 'function';
    const partPaths: string[] = new Array(n).fill('');
    const parts: (Uint8Array | null)[] = hasNativeMerge ? [] : new Array(n).fill(null);
    let done = 0;
    let next = 0;
    const sep = s.url.includes('?') ? '&' : '?';
    const worker = async () => {
      while (next < n) {
        const i = next++;
        const a = i * CHUNK;
        const b = Math.min(total - 1, a + CHUNK - 1);
        const p = `${dest}.part${i}`;
        let lastStatus = 0;
        for (let attempt = 0; attempt < 2; attempt++) {
          const r = await FileSystem.downloadAsync(`${s.url}${sep}range=${a}-${b}`, p, { headers });
          lastStatus = r.status;
          if (r.status < 400) break;
        }
        if (lastStatus >= 400) {
          FileSystem.deleteAsync(p, { idempotent: true });
          throw new Error(`HTTP ${lastStatus} at ${(a / 1048576).toFixed(0)} MB`);
        }
        if (hasNativeMerge) {
          const info = await FileSystem.getInfoAsync(p);
          if (!info.exists || (info as any).size !== b - a + 1) {
            throw new Error(`short chunk at ${(a / 1048576).toFixed(0)} MB`);
          }
          partPaths[i] = p;
        } else {
          const bytes = base64ToBytes(await FileSystem.readAsStringAsync(p, { encoding: FileSystem.EncodingType.Base64 }));
          FileSystem.deleteAsync(p, { idempotent: true });
          if (bytes.length !== b - a + 1) throw new Error(`short chunk at ${(a / 1048576).toFixed(0)} MB`);
          parts[i] = bytes;
        }
        done++;
        onProgress(done / n);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, n) }, worker));
    } catch (e) {
      next = n; // stop the other workers
      if (hasNativeMerge) {
        for (const p of partPaths) {
          if (p) FileSystem.deleteAsync(p, { idempotent: true }).catch(() => {});
        }
      }
      throw e;
    }
    if (hasNativeMerge) {
      await RuvoNative!.mergeFiles(partPaths, dest);
    } else {
      const all = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        all.set(p!, off);
        off += p!.length;
      }
      await FileSystem.writeAsStringAsync(dest, bytesToBase64(all), { encoding: FileSystem.EncodingType.Base64 });
    }
  }
  const info: any = await FileSystem.getInfoAsync(dest);
  if (!info.exists || info.size < 20000) throw new Error('came back empty');
  // a real MP4/M4A starts with an 'ftyp' box; WebM with 0x1A45DFA3
  const head = base64ToBytes(await FileSystem.readAsStringAsync(dest, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 12 }));
  const isMp4 = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
  const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  if (!isMp4 && !isWebm) throw new Error('not an audio file');
}

/** Download a square cover from the YouTube thumbnail. Returns a permanent file:// path. */
async function fetchCover(ytId: string): Promise<{ path: string; bytes: Uint8Array } | null> {
  const dest = `${ART_DIR}yt-${ytId}.jpg`;
  try {
    const info = await FileSystem.getInfoAsync(dest);
    if (info.exists) {
      const b64 = await FileSystem.readAsStringAsync(dest, { encoding: FileSystem.EncodingType.Base64 });
      return { path: dest, bytes: base64ToBytes(b64) };
    }
  } catch {}
  await FileSystem.makeDirectoryAsync(ART_DIR, { intermediates: true }).catch(() => {});
  await FileSystem.makeDirectoryAsync(TMP, { intermediates: true }).catch(() => {});
  for (const name of ['maxresdefault', 'sddefault', 'hqdefault']) {
    try {
      const tmp = `${TMP}${ytId}-${name}.jpg`;
      const r = await FileSystem.downloadAsync(`https://i.ytimg.com/vi/${ytId}/${name}.jpg`, tmp);
      if (r.status !== 200) continue;
      const probe = await manipulateAsync(tmp, []);
      const w = probe.width;
      const h = probe.height;
      // YouTube thumbnails are 16:9 (hq/sd have black bars): crop the middle square of the picture area
      const picH = name === 'maxresdefault' ? h : Math.round((w * 9) / 16);
      const side = Math.min(w, picH);
      const crop = { originX: Math.round((w - side) / 2), originY: Math.round((h - side) / 2), width: side, height: side };
      const out = await manipulateAsync(tmp, [{ crop }, { resize: { width: Math.min(600, side) } }], { compress: 0.88, format: SaveFormat.JPEG, base64: true });
      await FileSystem.deleteAsync(dest, { idempotent: true });
      await FileSystem.moveAsync({ from: out.uri, to: dest });
      FileSystem.deleteAsync(tmp, { idempotent: true });
      return { path: dest, bytes: base64ToBytes(out.base64!) };
    } catch {}
  }
  return null;
}

async function run(job: Job) {
  await FileSystem.makeDirectoryAsync(TMP, { intermediates: true }).catch(() => {});
  const mode = getSettings().downloadMode;
  // Start cover fetch immediately in parallel so audio downloading is not delayed
  const coverPromise = fetchCover(job.ytId);
  let coverResult: { path: string; bytes: Uint8Array } | null = null;
  const getCover = async () => {
    if (!coverResult) coverResult = await coverPromise;
    return coverResult;
  };
  const cur = () => useDownloads.getState().jobs.find((j) => j.ytId === job.ytId)!;

  let file: string | null = null;
  let mime = 'audio/mp4';
  let ext = 'm4a';
  let via: 'device' | 'server' = 'device';
  let deviceErr: any = null;

  if (mode !== 'server') {
    const routes: string[] = [];
    patch(job.ytId, { status: 'finding', via: 'device' });
    let tmp = '';
    const progress = (f: number) => patch(job.ytId, { status: 'downloading', progress: f });
    const tryStream = async (s: AudioStream) => {
      const isWebm = /webm/.test(s.mime);
      ext = isWebm ? 'webm' : 'm4a';
      mime = isWebm ? 'audio/webm' : 'audio/mp4';
      tmp = `${TMP}${job.ytId}.${ext}`;
      patch(job.ytId, { status: 'downloading', progress: 0 });
      try {
        await fetchStream(s, tmp, progress);
      } catch (e) {
        patch(job.ytId, { status: 'finding', progress: 0 });
        throw e;
      }
    };

    // 1. yt-dlp running on the phone (Android build with the bundled yt-dlp; it updates itself)
    if (ytdlpAvailable()) {
      try {
        const r = await ytdlpDownload(job.ytId, TMP.replace(/^file:\/\//, ''));
        const uri = r.path.startsWith('file://') ? r.path : 'file://' + r.path;
        ext = /webm|opus/.test(r.ext) ? 'webm' : 'm4a';
        mime = ext === 'webm' ? 'audio/webm' : 'audio/mp4';
        tmp = `${TMP}${job.ytId}.${ext}`;
        if (uri !== tmp) {
          await FileSystem.deleteAsync(tmp, { idempotent: true });
          await FileSystem.moveAsync({ from: uri, to: tmp });
        }
        file = tmp;
      } catch (e) {
        routes.push(`yt-dlp on phone: ${short(e)}`);
      }
    }

    // 2. YouTube directly from the phone (youtubei.js), clients that give plain URLs
    if (!file) {
      for (const c of DEVICE_CLIENTS) {
        try {
          await tryStream(await getAudioStream(job.ytId, c));
          file = tmp;
          break;
        } catch (e) {
          routes.push(`${CLIENT_LABEL[c] ?? c}: ${short(e)}`);
        }
      }
    }

    // 3. public Piped and Invidious instances
    if (!file) {
      const errs = await viaPiped(job.ytId, tryStream);
      if (!errs.length) file = tmp;
      else routes.push(`Piped (${errs.length} servers): ${errs.slice(0, 2).join(', ')}${errs.length > 2 ? '…' : ''}`);
    }
    if (!file) {
      const errs = await viaInvidious(job.ytId, tryStream);
      if (!errs.length) file = tmp;
      else routes.push(`Invidious (${errs.length} servers): ${errs.slice(0, 2).join(', ')}${errs.length > 2 ? '…' : ''}`);
    }

    const cover = await getCover();
    if (file && ext === 'm4a') {
      try {
        patch(job.ytId, { status: 'tagging' });
        const j = cur();
        const bytes = base64ToBytes(await FileSystem.readAsStringAsync(file, { encoding: FileSystem.EncodingType.Base64 }));
        const tagged = writeMp4Tags(bytes, { title: j.title, artist: j.artist, album: ALBUM, cover: cover?.bytes, coverMime: 'image/jpeg' });
        await FileSystem.writeAsStringAsync(file, bytesToBase64(tagged), { encoding: FileSystem.EncodingType.Base64 });
      } catch (e) {
        console.log('[ruvo] tagging failed, saving untagged', short(e));
      }
    }
    if (!file) {
      if (mode === 'device') throw new RoutesError(routes);
      if (!serverBase()) throw new RoutesError([...routes, 'Your server: not set up (Settings > Downloads)']);
      deviceErr = new RoutesError(routes);
    }
  }

  if (!file) {
    via = 'server';
    const j = cur();
    patch(job.ytId, { status: 'converting', via: 'server', progress: 0, error: undefined });
    const tmp = `${TMP}${job.ytId}.mp3`;
    const dl = FileSystem.createDownloadResumable(serverDownloadUrl(job.ytId, j.title, j.artist, ALBUM), tmp, { headers: serverHeaders() }, (p) => {
      if (p.totalBytesExpectedToWrite > 0) patch(job.ytId, { status: 'downloading', progress: p.totalBytesWritten / p.totalBytesExpectedToWrite });
    });
    const res = await dl.downloadAsync();
    if (!res || res.status !== 200) {
      let msg = `Server error ${res?.status}`;
      try {
        msg = JSON.parse(await FileSystem.readAsStringAsync(tmp)).error ?? msg;
      } catch {}
      throw deviceErr ? new RoutesError([...deviceErr.routes, `Your server: ${msg}`]) : new Error(msg);
    }
    file = tmp;
    mime = 'audio/mpeg';
    ext = 'mp3';
  }

  const cover = await getCover();
  patch(job.ytId, { status: 'saving', progress: 1 });
  const j = cur();
  const name = safeFileName(`${j.artist} - ${j.title}`) + '.' + ext;
  let track: Track;
  if (Platform.OS === 'android' && RuvoNative) {
    const saved = await RuvoNative.saveToMusic(file, name, mime, j.title, j.artist, ALBUM);
    track = {
      id: saved.mediaId ? 'ms:' + saved.mediaId : 'u:' + saved.uri,
      uri: saved.uri,
      title: j.title,
      artist: j.artist,
      album: ALBUM,
      duration: 0,
      folder: saved.path ? saved.path.split('/').slice(0, -1).join('/') : 'Music/Ruvo',
      dateAdded: Math.floor(Date.now() / 1000),
      artwork: cover?.path ?? null,
      source: 'download',
      ytId: j.ytId,
    };
  } else {
    await FileSystem.makeDirectoryAsync(IOS_MUSIC_DIR, { intermediates: true }).catch(() => {});
    let dest = IOS_MUSIC_DIR + name;
    if ((await FileSystem.getInfoAsync(dest)).exists) dest = IOS_MUSIC_DIR + `${Date.now()}-` + name;
    await FileSystem.moveAsync({ from: file, to: dest });
    const rel = decodeURI(dest.slice((FileSystem.documentDirectory ?? '').length));
    track = {
      id: 'f:' + rel,
      uri: dest,
      title: j.title,
      artist: j.artist,
      album: ALBUM,
      duration: 0,
      folder: 'Music',
      dateAdded: Math.floor(Date.now() / 1000),
      artwork: cover?.path ?? null,
      source: 'download',
      ytId: j.ytId,
    };
  }
  const meta: DownloadMeta = { ytId: j.ytId, title: j.title, artist: j.artist, album: ALBUM, artwork: cover?.path ?? null, duration: 0, at: Date.now() };
  lib().addTrack(track, meta);
  if (j.targetPlaylistId) {
    lib().addToPlaylist(j.targetPlaylistId, [track.id]);
  }
  patch(job.ytId, { status: 'done', trackId: track.id, via });
  controller.onLibraryAdded([track.id]);
}
