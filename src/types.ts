export type Track = {
  /** Stable id: "ms:<mediaStoreId>" on Android, "f:<path inside Documents>" on iOS */
  id: string;
  uri: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string | null;
  /** seconds */
  duration: number;
  folder: string;
  /** epoch seconds */
  dateAdded: number;
  /** file:// cover image if we already know one (downloads, iOS tags) */
  artwork?: string | null;
  source: 'device' | 'download';
  ytId?: string;
};

export type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
};

export type RepeatMode = 'off' | 'all' | 'one';

export type DownloadMeta = {
  ytId: string;
  title: string;
  artist: string;
  album: string;
  artwork: string | null;
  duration: number;
  at: number;
};
