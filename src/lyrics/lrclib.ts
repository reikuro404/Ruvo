/**
 * Lyrics are fetched at runtime from LRCLIB (https://lrclib.net), a free public lyrics API.
 * Nothing is bundled with the app. Results are only kept in memory while the app runs.
 */
import * as FileSystem from 'expo-file-system/legacy';
import type { Track } from '../types';
import { parseLrc, LrcLine } from './lrc';
import { cleanYouTubeTitle } from '../utils/format';

export type Lyrics = { synced: LrcLine[] | null; plain: string | null; instrumental: boolean; source?: 'local' | 'online' };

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

  // 1. First check if a local .lrc file exists alongside the track (offline first)
  if (t.uri && t.uri.startsWith('file://')) {
    try {
      const lrcUri = t.uri.replace(/\.[^./\\]+$/, '.lrc');
      const info = await FileSystem.getInfoAsync(lrcUri);
      if (info.exists) {
        const text = await FileSystem.readAsStringAsync(lrcUri);
        if (text && text.trim().length > 0) {
          const synced = parseLrc(text);
          const localLyrics: Lyrics = {
            synced: synced.length > 0 ? synced : null,
            plain: synced.length > 0 ? null : text,
            instrumental: false,
            source: 'local',
          };
          mem.set(key, localLyrics);
          return localLyrics;
        }
      }
    } catch {}
  }

  // 2. Fall back to online search via lrclib.net
  const title = t.title.replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim() || t.title;
  const artist = t.artist === 'Unknown artist' ? '' : t.artist;
  let row: Row | null = null;
  if (artist) {
    try {
      const q = new URLSearchParams({ track_name: title, artist_name: artist });
      row = pick(await get(`${API}/search?${q}`), t.duration);
    } catch {}
  }
  if (!row) {
    try {
      const guess = cleanYouTubeTitle(t.title, artist);
      const q = new URLSearchParams({ q: `${guess.artist === 'Unknown artist' ? '' : guess.artist} ${guess.title}`.trim() });
      row = pick(await get(`${API}/search?${q}`), t.duration);
    } catch {}
  }
  const res: Lyrics | null = row ? { ...toLyrics(row), source: 'online' } : null;
  mem.set(key, res);
  return res;
}
