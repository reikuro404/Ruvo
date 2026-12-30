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
const UA = 'Ruvo/1.0.2 (https://github.com/reikuro404/Ruvo)';
const mem = new Map<string, Lyrics>();

type Row = { trackName: string; artistName: string; albumName: string; duration: number; instrumental: boolean; plainLyrics: string | null; syncedLyrics: string | null };

async function get(url: string): Promise<any> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
  try {
    const r = await fetch(url, {
      headers: { 'Lrclib-Client': UA, 'User-Agent': UA, Accept: 'application/json' },
      signal: ctrl?.signal,
    });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Lyrics server answered ${r.status}`);
    return await r.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function hasText(r: Row | null | undefined): r is Row {
  return !!r && (!!r.syncedLyrics || !!r.plainLyrics || !!r.instrumental);
}

function pick(rows: Row[] | null | undefined, duration: number): Row | null {
  if (!Array.isArray(rows) || !rows.length) return null;
  const valid = rows.filter(hasText);
  if (!valid.length) return null;
  const scored = valid
    .map((r) => ({ r, d: duration > 0 && r.duration > 0 ? Math.abs(r.duration - duration) : 0, s: r.syncedLyrics ? 0 : 1 }))
    .sort((a, b) => a.s - b.s || a.d - b.d);
  // Prefer close duration matches, but don't discard lyrics if the audio has a longer intro/outro
  const close = scored.find((x) => !duration || x.d < 12);
  if (close) return close.r;
  const medium = scored.find((x) => x.d < 35);
  return (medium ?? scored[0])?.r ?? null;
}

function cleanArtist(raw: string): string {
  return (raw || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*(feat\.?|ft\.?|featuring)\s+.*/i, '')
    .split(/\s*[,&×x]\s*/i)[0]
    .trim();
}

function toLyrics(row: Row): Lyrics {
  return {
    synced: row.syncedLyrics ? parseLrc(row.syncedLyrics) : null,
    plain: row.plainLyrics ?? null,
    instrumental: !!row.instrumental,
  };
}

export async function fetchLyrics(t: Pick<Track, 'title' | 'artist' | 'duration' | 'uri'>): Promise<Lyrics | null> {
  const key = `${t.artist}|${t.title}|${Math.round(t.duration || 0)}`;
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
  const guess = cleanYouTubeTitle(t.title, t.artist === 'Unknown artist' ? '' : t.artist);
  const title = (guess.title || t.title)
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s*(feat\.?|ft\.?|featuring)\s+.*/i, '')
    .replace(/\s+/g, ' ')
    .trim() || t.title;
  const rawArtist = guess.artist === 'Unknown artist' ? '' : guess.artist;
  const artist = cleanArtist(rawArtist);

  let row: Row | null = null;
  let lastErr: Error | null = null;

  if (artist) {
    try {
      const exact = await get(`${API}/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`);
      if (hasText(exact)) row = exact;
    } catch (e: any) {
      lastErr = e;
    }
    if (!row) {
      try {
        row = pick(await get(`${API}/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`), t.duration);
      } catch (e: any) {
        lastErr = e;
      }
    }
  }

  if (!row) {
    try {
      const q = `${artist} ${title}`.trim();
      row = pick(await get(`${API}/search?q=${encodeURIComponent(q)}`), t.duration);
    } catch (e: any) {
      lastErr = e;
    }
  }

  if (!row && artist) {
    try {
      row = pick(await get(`${API}/search?q=${encodeURIComponent(title)}`), t.duration);
    } catch (e: any) {
      lastErr = e;
    }
  }

  if (!row && lastErr) throw lastErr;
  if (!row) return null;

  const res: Lyrics = { ...toLyrics(row), source: 'online' };
  mem.set(key, res);
  return res;
}
