/**
 * Public Piped / Invidious instances as a fallback source. They fetch from YouTube on their own
 * servers and (usually) proxy the audio, so they work even when YouTube refuses this phone.
 * Status 2026-10-23: most public instances were themselves being bot-blocked by YouTube or had
 * their API turned off, so this is a best-effort fallback. Instances are tried in random order,
 * with a short timeout each, and the Invidious list is refreshed from api.invidious.io.
 */
import type { AudioStream } from './youtube';

const PIPED = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.private.coffee',
  'https://pipedapi.ducks.party',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.reallyaweso.me',
  'https://pipedapi.leptons.xyz',
  'https://pipedapi.nosebs.ru',
  'https://pipedapi-libre.kavin.rocks',
  'https://piped-api.privacy.com.de',
  'https://api.piped.yt',
  'https://pipedapi.drgns.space',
  'https://pipedapi.owo.si',
  'https://piped-api.codespace.cz',
  'https://pipedapi.darkness.services',
  'https://pipedapi.orangenet.cc',
];

const INVIDIOUS = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
  'https://invidious.materialio.us',
  'https://invidious.f5.si',
  'https://yt.chocolatemoo53.com',
  'https://invidious.tiekoetter.com',
  'https://invidious.privacyredirect.com',
  'https://iv.melmac.space',
  'https://inv.tux.pizza',
  'https://invidious.jing.rocks',
  'https://invidious.reallyaweso.me',
  'https://yt.artemislena.eu',
];

const MAX_TRIES = 6;

async function getJson(url: string, ms: number): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    const text = await r.text();
    let j: any = null;
    try {
      j = JSON.parse(text);
    } catch {}
    if (!r.ok) {
      const msg = String(j?.error ?? j?.message ?? text ?? '').replace(/\s+/g, ' ');
      throw new Error(/NotBot|bot|sign in/i.test(msg) ? 'blocked by YouTube' : `HTTP ${r.status}`);
    }
    if (j == null) throw new Error('not JSON');
    return j;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

function shuffled<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

let invList: string[] | null = null;
async function invidiousInstances(): Promise<string[]> {
  if (invList) return invList;
  const set = new Set<string>();
  try {
    const j = await getJson('https://api.invidious.io/instances.json?sort_by=health', 6000);
    for (const [, d] of j as [string, any][]) if (d?.type === 'https' && d?.uri && d?.api !== false) set.add(String(d.uri).replace(/\/+$/, ''));
  } catch {}
  INVIDIOUS.forEach((u) => set.add(u));
  invList = Array.from(set);
  return invList;
}

type Cand = { url: string; mime: string; bitrate: number; size: number };
function pickAudio(list: Cand[]): Cand | undefined {
  const m4a = list.filter((s) => /mp4|m4a/.test(s.mime)).sort((a, b) => b.bitrate - a.bitrate);
  if (m4a.length) return m4a[0];
  return list.slice().sort((a, b) => b.bitrate - a.bitrate)[0];
}

export type MirrorAttempt = { stream?: AudioStream; errors: string[] };

/** Try Piped instances. `tryStream` downloads; it throws if the URL does not deliver. */
export async function viaPiped(videoId: string, tryStream: (s: AudioStream) => Promise<void>): Promise<string[]> {
  const errors: string[] = [];
  for (const base of shuffled(PIPED).slice(0, MAX_TRIES)) {
    const host = base.replace(/^https?:\/\//, '');
    try {
      const j = await getJson(`${base}/streams/${videoId}`, 12000);
      const list: Cand[] = (j.audioStreams ?? [])
        .filter((s: any) => s?.url)
        .map((s: any) => ({ url: s.url as string, mime: String(s.mimeType ?? 'audio/mp4'), bitrate: Number(s.bitrate ?? 0), size: Number(s.contentLength ?? 0) }));
      const a = pickAudio(list);
      if (!a) throw new Error('no audio');
      await tryStream({ ...a, client: `Piped ${host}`, chunked: /googlevideo\.com/.test(a.url) });
      return [];
    } catch (e: any) {
      errors.push(`${host}: ${String(e?.message ?? e).slice(0, 40)}`);
    }
  }
  return errors;
}

/** Try Invidious instances (local=true makes the instance proxy the audio). */
export async function viaInvidious(videoId: string, tryStream: (s: AudioStream) => Promise<void>): Promise<string[]> {
  const errors: string[] = [];
  for (const base of shuffled(await invidiousInstances()).slice(0, MAX_TRIES)) {
    const host = base.replace(/^https?:\/\//, '');
    try {
      const j = await getJson(`${base}/api/v1/videos/${videoId}?local=true`, 12000);
      const list: Cand[] = (j.adaptiveFormats ?? [])
        .filter((f: any) => String(f?.type ?? '').startsWith('audio') && f.url)
        .map((f: any) => ({
          url: /^https?:/.test(f.url) ? f.url : base + f.url,
          mime: String(f.type).split(';')[0],
          bitrate: Number(f.bitrate ?? 0),
          size: Number(f.clen ?? 0),
        }));
      const a = pickAudio(list);
      if (!a) throw new Error('no audio');
      await tryStream({ ...a, client: `Invidious ${host}`, chunked: /googlevideo\.com/.test(a.url) });
      return [];
    } catch (e: any) {
      errors.push(`${host}: ${String(e?.message ?? e).slice(0, 40)}`);
    }
  }
  return errors;
}
