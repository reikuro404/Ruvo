export function formatTime(sec: number | undefined | null): string {
  if (!sec || !isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Lower-case, strip accents/diacritics, collapse spaces – used for fast search. */
export function normalize(s: string): string {
  return (s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const JUNK = [
  /\((official|lyric|lyrics|audio|video|hd|hq|4k|full|visuali[sz]er|music)[^)]*\)/gi,
  /\[(official|lyric|lyrics|audio|video|hd|hq|4k|full|visuali[sz]er|music)[^\]]*\]/gi,
  /\b(official (music )?video|official audio|lyric video|lyrics video|full video song|full audio song|full song)\b/gi,
];

/**
 * Turn a YouTube title + channel into a clean title/artist pair.
 * "Arijit Singh - Tum Hi Ho (Official Video)" -> { artist: "Arijit Singh", title: "Tum Hi Ho" }
 */
export function cleanYouTubeTitle(rawTitle: string, channel: string): { title: string; artist: string } {
  let t = (rawTitle || '').trim();
  for (const re of JUNK) t = t.replace(re, ' ');
  const segments = t.split(/\s*[|｜]\s*/);
  const hadPipe = segments.length > 1;
  t = segments[0].replace(/\s{2,}/g, ' ').trim(); // drop "| Movie | Actors" style tails
  const ch = (channel || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').replace(/VEVO$/i, '').trim();
  const dash = t.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (dash) {
    const L = dash[1].trim();
    const R = dash[2].replace(/^["'“]|["'”]$/g, '').trim();
    if (sharesWord(L, ch)) return { artist: L, title: R };
    if (sharesWord(R, ch)) return { artist: R, title: L };
    // "Song - Movie | Actors | Composer" (common on Indian label channels): the song is on the left
    if (hadPipe) return { title: L, artist: ch || 'Unknown artist' };
    return { artist: L, title: R }; // "Artist - Song"
  }
  return { title: t || rawTitle, artist: ch || 'Unknown artist' };
}

function sharesWord(a: string, b: string): boolean {
  const words = normalize(b).split(' ').filter((w) => w.length >= 3);
  const na = normalize(a).replace(/\s+/g, '');
  return words.some((w) => na.includes(w));
}

export function safeFileName(s: string): string {
  return (s || 'track').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'track';
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
