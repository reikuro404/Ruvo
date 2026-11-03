import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import { RuvoNative } from '../../modules/ruvo-native';
import { lib } from '../store/library';
import { getSettings } from '../store/settings';
import type { Track } from '../types';
import { readTagsFromFile } from './tagfile';

const AUDIO_EXT = /\.(mp3|m4a|aac|mp4|wav|flac|aif|aiff|caf|alac|opus|ogg)$/i;
export const IOS_MUSIC_DIR = (FileSystem.documentDirectory ?? '') + 'Music/';

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const cur = await MediaLibrary.getPermissionsAsync(false, ['audio']);
  if (cur.granted) return true;
  const req = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
  return req.granted;
}

let scanning: Promise<number> | null = null;

/** Scan the device and replace the library. Returns the number of songs found. */
export function scanLibrary(): Promise<number> {
  if (!scanning) {
    scanning = (async () => {
      lib().setScanning(true);
      try {
        const tracks = Platform.OS === 'android' ? await scanAndroid() : await scanIOS();
        lib().setTracks(tracks);
        return tracks.length;
      } finally {
        lib().setScanning(false);
        scanning = null;
      }
    })();
  }
  return scanning;
}

async function scanAndroid(): Promise<Track[]> {
  if (!RuvoNative) throw new Error('Native module missing');
  if (!(await ensurePermission())) throw new Error('Permission to read music was denied');
  const rows = await RuvoNative.scanAudio(Math.max(0, getSettings().minDurationSec) * 1000);
  const excluded = (getSettings().excludedFolders ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean);
  const isExcluded = (target: string) => {
    if (!target || !excluded.length) return false;
    const lower = target.toLowerCase();
    return excluded.some((ex) => lower.includes(ex));
  };
  return rows
    .filter((r) => !isExcluded(r.folder || '') && !isExcluded(r.path || ''))
    .map((r) => ({
      id: 'ms:' + r.mediaId,
      uri: r.uri,
      title: r.title || (r.path ? r.path.split('/').pop()!.replace(/\.[^.]+$/, '') : 'Unknown'),
      artist: !r.artist || r.artist === '<unknown>' ? 'Unknown artist' : r.artist,
      album: r.album || 'Unknown album',
      albumId: r.albumId,
      duration: r.duration,
      folder: r.folder || 'Music',
      dateAdded: r.dateAdded,
      source: 'device' as const,
    }));
}

async function walk(dir: string, out: string[], depth = 0) {
  if (depth > 6) return;
  let names: string[] = [];
  try {
    names = await FileSystem.readDirectoryAsync(dir);
  } catch {
    return;
  }
  const excluded = (getSettings().excludedFolders ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean);
  for (const n of names) {
    if (n.startsWith('.') || n === 'ruvo-data') continue;
    if (excluded.some((ex) => n.toLowerCase().includes(ex))) continue;
    const p = dir + n;
    if (AUDIO_EXT.test(n)) out.push(p);
    else {
      const info = await FileSystem.getInfoAsync(p);
      if (info.exists && info.isDirectory) await walk(p + '/', out, depth + 1);
    }
  }
}

/**
 * iPhone: Apple does not let apps play your Apple Music library files directly, so Ruvo's
 * library is its own Documents folder: downloaded songs, songs imported with the Files picker,
 * and anything you drop into "On My iPhone > Ruvo" with the Files app or Finder.
 */
async function scanIOS(): Promise<Track[]> {
  await FileSystem.makeDirectoryAsync(IOS_MUSIC_DIR, { intermediates: true }).catch(() => { });
  const root = FileSystem.documentDirectory!;
  const files: string[] = [];
  await walk(root, files);
  const prev = lib().byId;
  const out: Track[] = [];
  for (const uri of files) {
    const rel = decodeURI(uri.slice(root.length));
    const id = 'f:' + rel;
    if (prev[id]) {
      out.push(prev[id]);
      continue;
    }
    const tags = await readTagsFromFile(uri).catch(() => ({} as any));
    const parts = rel.split('/');
    const file = parts.pop()!;
    out.push({
      id,
      uri,
      title: tags.title || file.replace(/\.[^.]+$/, ''),
      artist: tags.artist || 'Unknown artist',
      album: tags.album || 'Unknown album',
      duration: tags.duration || 0,
      folder: parts.join('/') || 'Ruvo',
      dateAdded: Math.floor(Date.now() / 1000),
      artwork: tags.artwork ?? null,
      source: 'device',
    });
  }
  return out;
}
