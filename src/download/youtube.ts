/**
 * On-device YouTube search + audio stream lookup with youtubei.js (no server needed).
 * YouTube changes often; if this stops working, update youtubei.js or switch the
 * download source to your own server in Settings.
 */
import { Innertube, Platform as YT } from 'youtubei.js';
import * as FileSystem from 'expo-file-system/legacy';
import { base64ToBytes, bytesToBase64 } from '../utils/base64';

/** youtubei.js cache on disk, so the expensive player-script analysis runs once per YouTube player version. */
class FileCache {
  private dir = (FileSystem.cacheDirectory ?? '') + 'ruvo-yt/';
  get cache_dir() {
    return this.dir;
  }
  private path(key: string) {
    return this.dir + key.replace(/[^A-Za-z0-9_.-]/g, '_');
  }
  async get(key: string): Promise<ArrayBuffer | undefined> {
    try {
      const p = this.path(key);
      if (!(await FileSystem.getInfoAsync(p)).exists) return undefined;
      const b = base64ToBytes(await FileSystem.readAsStringAsync(p, { encoding: FileSystem.EncodingType.Base64 }));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    } catch {
      return undefined;
    }
  }
  async set(key: string, value: ArrayBuffer) {
    await FileSystem.makeDirectoryAsync(this.dir, { intermediates: true }).catch(() => {});
    await FileSystem.writeAsStringAsync(this.path(key), bytesToBase64(new Uint8Array(value)), { encoding: FileSystem.EncodingType.Base64 });
  }
  async remove(key: string) {
    await FileSystem.deleteAsync(this.path(key), { idempotent: true });
  }
}

export type SearchResult = {
  id: string;
  title: string;
  channel: string;
  duration: number; // seconds
  durationText: string;
  thumbnail: string;
};

// youtubei.js needs a JavaScript evaluator to decode stream URLs. Hermes can run new Function().
(YT as any).shim.eval = async (data: { output: string }, env: Record<string, string>) => {
  const props: string[] = [];
  if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
  if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
  // eslint-disable-next-line no-new-func
  return new Function(`${data.output}\nreturn { ${props.join(', ')} }`)();
};

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

// Search does not need YouTube's player script; downloads do (to decode stream URLs).
let searchYt: Promise<Innertube> | null = null;
let playerYt: Promise<Innertube> | null = null;
function searchClient(): Promise<Innertube> {
  if (!searchYt) {
    searchYt = withTimeout(Innertube.create({ retrieve_player: false }), 30000, 'Connecting to YouTube').catch((e) => {
      searchYt = null;
      throw e;
    });
  }
  return searchYt;
}
function client(): Promise<Innertube> {
  if (!playerYt) {
    playerYt = withTimeout(Innertube.create({ retrieve_player: true, cache: new FileCache() as any }), 180000, 'Loading YouTube player').catch((e) => {
      playerYt = null;
      throw e;
    });
  }
  return playerYt;
}

export function resetYouTube() {
  searchYt = null;
  playerYt = null;
}

export async function searchYouTube(query: string, limit = 20): Promise<SearchResult[]> {
  const t0 = Date.now();
  const y = await searchClient();
  console.log('[ruvo] yt session ready in', Date.now() - t0, 'ms');
  const res: any = await withTimeout(y.search(query, { type: 'video' }), 30000, 'YouTube search');
  console.log('[ruvo] yt search done in', Date.now() - t0, 'ms');
  const vids: any[] = (res.videos ?? res.results ?? []).filter((v: any) => v?.type === 'Video' && v.id);
  return vids.slice(0, limit).map((v) => ({
    id: v.id,
    title: v.title?.toString?.() ?? String(v.title ?? ''),
    channel: v.author?.name ?? '',
    duration: v.duration?.seconds ?? 0,
    durationText: v.duration?.text ?? '',
    thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
  }));
}

/** Fetch a broad catalog of songs for an artist by combining topic/audio/songs queries and deduplicating. */
export async function searchArtistCatalog(artistName: string): Promise<SearchResult[]> {
  const clean = artistName.trim();
  if (!clean) return [];
  const [a, b] = await Promise.all([
    searchYouTube(`${clean} songs official audio`, 25).catch(() => [] as SearchResult[]),
    searchYouTube(`${clean} topic`, 25).catch(() => [] as SearchResult[]),
  ]);
  const seen = new Set<string>();
  const merged: SearchResult[] = [];
  for (const item of [...a, ...b]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export async function getPlaylistVideos(playlistId: string): Promise<{ title: string; videos: SearchResult[] }> {
  const y = await searchClient();
  const pl: any = await withTimeout(y.getPlaylist(playlistId), 30000, 'Playlist lookup');
  const title = pl.info?.title?.toString?.() ?? 'YouTube Playlist';
  const vids: any[] = (pl.videos ?? []).filter((v: any) => v && v.id);
  const videos: SearchResult[] = vids.map((v) => ({
    id: v.id,
    title: v.title?.toString?.() ?? String(v.title ?? ''),
    channel: v.author?.name ?? pl.info?.author?.name ?? '',
    duration: v.duration?.seconds ?? 0,
    durationText: v.duration?.text ?? '',
    thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
  }));
  return { title, videos };
}

export type AudioStream = {
  url: string;
  mime: string;
  bitrate: number;
  size: number;
  client: string;
  userAgent?: string;
  /** googlevideo URLs must be fetched in byte ranges (&range=a-b); a plain whole-file GET answers 403 since Oct 2026. */
  chunked: boolean;
};

const UA: Record<string, string> = {
  VISIONOS: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  IOS: 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
  ANDROID_VR: 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
};

/**
 * Clients that hand out plain stream URLs without YouTube's player script.
 * Tested 2026-10-23 from a Karachi home connection:
 *  - VISIONOS: full file downloads fine in byte ranges, no PO token needed (yt-dlp's own no-JS default).
 *  - ANDROID_VR / IOS: URL is given, but everything after the first ~1 MB answers 403 without a PO token.
 *    Kept as later tries in case YouTube relaxes that again.
 */
export const DEVICE_CLIENTS = ['VISIONOS', 'ANDROID_VR', 'IOS'] as const;
export const CLIENT_LABEL: Record<string, string> = { VISIONOS: 'YouTube visionOS', ANDROID_VR: 'YouTube Android VR', IOS: 'YouTube iOS' };

/** Look up a direct audio-only stream (m4a/AAC preferred) with one YouTube client. */
export async function getAudioStream(videoId: string, c: string): Promise<AudioStream> {
  const y = await searchClient();
  const info: any = await withTimeout(y.getBasicInfo(videoId, { client: c as any }), 30000, `${c} lookup`);
  const ps = info.playability_status;
  if (ps && ps.status && ps.status !== 'OK') throw new Error(`${ps.status}${ps.reason ? ': ' + ps.reason : ''}`);
  let fmt: any;
  try {
    fmt = info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' });
  } catch {
    fmt = info.chooseFormat({ type: 'audio', quality: 'best' });
  }
  if (!fmt?.url) throw new Error('no plain URL');
  console.log('[ruvo] stream via', c, fmt.itag, fmt.mime_type);
  return {
    url: fmt.url,
    mime: String(fmt.mime_type || 'audio/mp4'),
    bitrate: fmt.bitrate ?? 0,
    size: Number(fmt.content_length ?? 0),
    client: c,
    userAgent: UA[c],
    chunked: true,
  };
}
