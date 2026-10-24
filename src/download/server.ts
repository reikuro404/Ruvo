/** Client for the optional self-hosted Ruvo download server (server/ folder). */
import { getSettings } from '../store/settings';
import type { SearchResult } from './youtube';

export function serverBase(): string | null {
  const u = getSettings().serverUrl.trim().replace(/\/+$/, '');
  if (!u) return null;
  return /^https?:\/\//i.test(u) ? u : `http://${u}`;
}

export function serverHeaders(): Record<string, string> {
  const t = getSettings().serverToken.trim();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export async function serverHealth(): Promise<string> {
  const base = serverBase();
  if (!base) throw new Error('No server URL set');
  const r = await fetch(`${base}/health`, { headers: serverHeaders() });
  if (!r.ok) throw new Error(`Server answered ${r.status}`);
  const j = await r.json();
  return `OK · yt-dlp ${j.yt_dlp} · ffmpeg ${j.ffmpeg ? 'found' : 'missing'}`;
}

export async function serverSearch(q: string): Promise<SearchResult[]> {
  const base = serverBase();
  if (!base) throw new Error('No server URL set');
  const r = await fetch(`${base}/search?q=${encodeURIComponent(q)}`, { headers: serverHeaders() });
  if (!r.ok) throw new Error(`Server search failed (${r.status})`);
  const j = await r.json();
  return j.results as SearchResult[];
}

export function serverDownloadUrl(id: string, title: string, artist: string, album: string) {
  const base = serverBase();
  if (!base) throw new Error('No server URL set');
  const q = new URLSearchParams({ id, title, artist, album });
  return `${base}/download?${q}`;
}
