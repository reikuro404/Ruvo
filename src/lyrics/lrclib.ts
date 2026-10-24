/**
 * Lyrics are fetched at runtime from LRCLIB (https://lrclib.net), a free public lyrics API.
 * Nothing is bundled with the app. Results are only kept in memory while the app runs.
 */
import type { Track } from '../types';
import { parseLrc, LrcLine } from './lrc';
import { cleanYouTubeTitle } from '../utils/format';

export type Lyrics = { synced: LrcLine[] | null; plain: string | null; instrumental: boolean };

const API = 'https://lrclib.net/api';
const UA = 'Ruvo music player (personal use)';
const mem = new Map<string, Lyrics | null>();

type Row = { trackName: string; artistName: string; albumName: string; duration: number; instrumental: boolean; plainLyrics: string | null; syncedLyrics: string | null };

async function get(url: string): Promise<any> {
  const r = await fetch(url, { headers: { 'Lrclib-Client': UA, 'User-Agent': UA } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Lyrics server answered ${r.status}`);
  return r.json();
}

function pick(rows: Row[], duration: number): Row | null {
  if (!rows?.length) return null;
  const scored = rows
    .map((r) => ({ r, d: duration ? Math.abs((r.duration || 0) - duration) : 0, s: r.syncedLyrics ? 0 : 1 }))
    .filter((x) => !duration || x.d < 8)
    .sort((a, b) => a.s - b.s || a.d - b.d);
  return scored[0]?.r ?? null;
}

function toLyrics(row: Row): Lyrics {
  return {
    synced: row.syncedLyrics ? parseLrc(row.syncedLyrics) : null,
    plain: row.plainLyrics ?? null,
    instrumental: !!row.instrumental,
  };
}

export async function fetchLyrics(t: Track): Promise<Lyrics | null> {
  const key = `${t.artist}|${t.title}|${Math.round(t.duration)}`;
  if (mem.has(key)) return mem.get(key)!;
  const title = t.title.replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim() || t.title;
  const artist = t.artist === 'Unknown artist' ? '' : t.artist;
  let row: Row | null = null;
  if (artist) {
    const q = new URLSearchParams({ track_name: title, artist_name: artist });
    row = pick(await get(`${API}/search?${q}`), t.duration);
  }
  if (!row) {
    const guess = cleanYouTubeTitle(t.title, artist);
    const q = new URLSearchParams({ q: `${guess.artist === 'Unknown artist' ? '' : guess.artist} ${guess.title}`.trim() });
    row = pick(await get(`${API}/search?${q}`), t.duration);
  }
  const res = row ? toLyrics(row) : null;
  mem.set(key, res);
  return res;
}
