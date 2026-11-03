import { create } from 'zustand';
import { readJSON, writeJSON } from './persist';
import type { DownloadMeta, Playlist, Track } from '../types';
import { normalize, uid } from '../utils/format';

type UserData = {
  playlists: Playlist[];
  favorites: string[];
  recent: { id: string; at: number }[];
  playCounts: Record<string, number>;
  /** extra metadata for files Ruvo downloaded, keyed by track id */
  downloads: Record<string, DownloadMeta>;
};

const emptyUser: UserData = { playlists: [], favorites: [], recent: [], playCounts: {}, downloads: {} };

export type Album = { key: string; name: string; artist: string; trackIds: string[]; artTrackId: string };
export type Artist = { key: string; name: string; trackIds: string[]; albumCount: number };
export type Folder = { key: string; name: string; path: string; trackIds: string[] };

type Derived = {
  byId: Record<string, Track>;
  songs: Track[]; // A–Z
  albums: Album[];
  artists: Artist[];
  folders: Folder[];
  searchIndex: { id: string; text: string }[];
};

type LibState = UserData &
  Derived & {
    tracks: Track[];
    loaded: boolean;
    scanning: boolean;
    lastScan: number;
    load: () => Promise<void>;
    setTracks: (tracks: Track[]) => void;
    setScanning: (v: boolean) => void;
    addTrack: (t: Track, meta?: DownloadMeta) => void;
    removeTrack: (id: string) => void;
    removeTracks: (ids: string[]) => void;
    toggleFavorite: (id: string) => void;
    updateTrackInfo: (id: string, title: string, artist: string, album?: string) => void;
    markPlayed: (id: string) => void;
    createPlaylist: (name: string, trackIds?: string[]) => Playlist;
    renamePlaylist: (id: string, name: string) => void;
    deletePlaylist: (id: string) => void;
    addToPlaylist: (id: string, trackIds: string[]) => void;
    removeFromPlaylist: (id: string, index: number) => void;
    movePlaylistItem: (id: string, from: number, to: number) => void;
  };

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function derive(tracks: Track[]): Derived {
  const byId: Record<string, Track> = {};
  for (const t of tracks) byId[t.id] = t;
  const songs = tracks.slice().sort((a, b) => collator.compare(a.title, b.title));
  const albumMap = new Map<string, Album>();
  const artistMap = new Map<string, Artist & { albums: Set<string> }>();
  const folderMap = new Map<string, Folder>();
  for (const t of songs) {
    const aKey = (t.albumId || t.album) + '|' + t.album;
    let al = albumMap.get(aKey);
    if (!al) albumMap.set(aKey, (al = { key: aKey, name: t.album, artist: t.artist, trackIds: [], artTrackId: t.id }));
    al.trackIds.push(t.id);
    for (const name of splitArtists(t.artist)) {
      const k = normalize(name);
      let ar = artistMap.get(k);
      if (!ar) artistMap.set(k, (ar = { key: k, name, trackIds: [], albumCount: 0, albums: new Set() }));
      ar.trackIds.push(t.id);
      ar.albums.add(aKey);
    }
    let f = folderMap.get(t.folder);
    if (!f) folderMap.set(t.folder, (f = { key: t.folder, name: t.folder.split('/').filter(Boolean).pop() || 'Music', path: t.folder, trackIds: [] }));
    f.trackIds.push(t.id);
  }
  const albums = [...albumMap.values()].sort((a, b) => collator.compare(a.name, b.name));
  const artists = [...artistMap.values()]
    .map(({ albums: al, ...a }) => ({ ...a, albumCount: al.size }))
    .sort((a, b) => collator.compare(a.name, b.name));
  const folders = [...folderMap.values()].sort((a, b) => collator.compare(a.name, b.name));
  const searchIndex = songs.map((t) => ({ id: t.id, text: normalize(`${t.title} ${t.artist} ${t.album}`) }));
  return { byId, songs, albums, artists, folders, searchIndex };
}

export function splitArtists(artist: string): string[] {
  const raw = (artist || '').trim();
  if (!raw || raw === '<unknown>') return ['Unknown artist'];
  // Split on multi-artist delimiters like ';', 'feat.', 'ft.', 'featuring', 'with', 'vs.'
  // Do NOT split on '&' or '/' because band names like AC/DC, Simon & Garfunkel, Earth, Wind & Fire get broken up.
  const parts = raw
    .split(/\s*(?:;\s*|\s+(?:feat\.?|ft\.?|featuring|with|vs\.?)\s+)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [raw];
}

let loading: Promise<void> | null = null;

function saveUser(s: UserData) {
  const { playlists, favorites, recent, playCounts, downloads } = s;
  writeJSON('userdata.json', { playlists, favorites, recent, playCounts, downloads });
}

export const useLibrary = create<LibState>((set, get) => ({
  ...emptyUser,
  ...derive([]),
  tracks: [],
  loaded: false,
  scanning: false,
  lastScan: 0,

  load: () => {
    if (!loading) {
      loading = (async () => {
        const [user, lib] = await Promise.all([
          readJSON<UserData>('userdata.json', emptyUser),
          readJSON<{ tracks: Track[]; lastScan: number }>('library.json', { tracks: [], lastScan: 0 }),
        ]);
        set({ ...emptyUser, ...user, tracks: lib.tracks, lastScan: lib.lastScan, ...derive(lib.tracks), loaded: true });
      })();
    }
    return loading;
  },

  setTracks: (tracks) => {
    const downloads = get().downloads;
    const merged = tracks.map((t) => {
      const d = downloads[t.id];
      return d ? { ...t, title: d.title, artist: d.artist, album: d.album, artwork: d.artwork ?? t.artwork, source: 'download' as const, ytId: d.ytId } : t;
    });
    const lastScan = Date.now();
    set({ tracks: merged, lastScan, ...derive(merged) });
    writeJSON('library.json', { tracks: merged, lastScan }, 50);
  },
  setScanning: (scanning) => set({ scanning }),

  addTrack: (t, meta) => {
    const tracks = get().tracks.filter((x) => x.id !== t.id).concat(t);
    const downloads = meta ? { ...get().downloads, [t.id]: meta } : get().downloads;
    set({ tracks, downloads, ...derive(tracks) });
    writeJSON('library.json', { tracks, lastScan: get().lastScan }, 50);
    saveUser(get());
  },

  removeTrack: (id) => {
    get().removeTracks([id]);
  },

  removeTracks: (ids) => {
    const setIds = new Set(ids);
    const tracks = get().tracks.filter((x) => !setIds.has(x.id));
    const downloads = { ...get().downloads };
    for (const id of ids) delete downloads[id];
    const favorites = get().favorites.filter((id) => !setIds.has(id));
    const recent = get().recent.filter((r) => !setIds.has(r.id));
    const playlists = get().playlists.map((p) => ({
      ...p,
      trackIds: p.trackIds.filter((id) => !setIds.has(id)),
    }));
    set({ tracks, downloads, favorites, recent, playlists, ...derive(tracks) });
    writeJSON('library.json', { tracks, lastScan: get().lastScan }, 50);
    saveUser(get());
  },

  updateTrackInfo: (id, title, artist, album) => {
    const tracks = get().tracks.map((t) =>
      t.id === id
        ? {
            ...t,
            title: title.trim() || t.title,
            artist: artist.trim() || t.artist,
            album: album?.trim() || t.album,
          }
        : t
    );
    const t = tracks.find((x) => x.id === id);
    const d = get().downloads[id];
    const downloads =
      d && t
        ? { ...get().downloads, [id]: { ...d, title: t.title, artist: t.artist, album: t.album } }
        : get().downloads;
    set({ tracks, downloads, ...derive(tracks) });
    writeJSON('library.json', { tracks, lastScan: get().lastScan }, 50);
    saveUser(get());
  },

  toggleFavorite: (id) => {
    const f = get().favorites;
    set({ favorites: f.includes(id) ? f.filter((x) => x !== id) : [id, ...f] });
    saveUser(get());
  },

  markPlayed: (id) => {
    const recent = [{ id, at: Date.now() }, ...get().recent.filter((r) => r.id !== id)].slice(0, 100);
    const playCounts = { ...get().playCounts, [id]: (get().playCounts[id] ?? 0) + 1 };
    set({ recent, playCounts });
    saveUser(get());
  },

  createPlaylist: (name, trackIds = []) => {
    const p: Playlist = { id: uid(), name: name.trim() || 'New playlist', trackIds, createdAt: Date.now() };
    set({ playlists: [...get().playlists, p] });
    saveUser(get());
    return p;
  },
  renamePlaylist: (id, name) => {
    set({ playlists: get().playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)) });
    saveUser(get());
  },
  deletePlaylist: (id) => {
    set({ playlists: get().playlists.filter((p) => p.id !== id) });
    saveUser(get());
  },
  addToPlaylist: (id, trackIds) => {
    set({
      playlists: get().playlists.map((p) =>
        p.id === id ? { ...p, trackIds: [...p.trackIds, ...trackIds.filter((t) => !p.trackIds.includes(t))] } : p
      ),
    });
    saveUser(get());
  },
  removeFromPlaylist: (id, index) => {
    set({
      playlists: get().playlists.map((p) => (p.id === id ? { ...p, trackIds: p.trackIds.filter((_, i) => i !== index) } : p)),
    });
    saveUser(get());
  },
  movePlaylistItem: (id, from, to) => {
    set({
      playlists: get().playlists.map((p) => {
        if (p.id !== id || to < 0 || to >= p.trackIds.length) return p;
        const ids = p.trackIds.slice();
        const [x] = ids.splice(from, 1);
        ids.splice(to, 0, x);
        return { ...p, trackIds: ids };
      }),
    });
    saveUser(get());
  },
}));

export const lib = () => useLibrary.getState();

/** Fast in-memory search across title/artist/album. All words must match. */
export function searchTracks(query: string, limit = 200): Track[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(' ');
  const { searchIndex, byId } = lib();
  const out: Track[] = [];
  for (const row of searchIndex) {
    if (words.every((w) => row.text.includes(w))) {
      out.push(byId[row.id]);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function mostPlayed(limit = 50): Track[] {
  const { playCounts, byId } = lib();
  return Object.entries(playCounts)
    .filter(([id]) => byId[id])
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => byId[id]);
}
