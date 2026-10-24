import { Platform } from 'react-native';
import { RuvoNative } from '../../modules/ruvo-native';
import type { Track } from '../types';

const cache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();
const queue: (() => void)[] = [];
let running = 0;
const MAX = 3;

function runNext() {
  while (running < MAX && queue.length) {
    running++;
    queue.shift()!();
  }
}

function key(t: Track) {
  // Per song: songs that share an album name (e.g. "Unknown album") can still have different covers.
  return 't' + t.id.replace(/[^A-Za-z0-9]/g, '_');
}

export function cachedArtwork(t: Track | undefined | null): string | null | undefined {
  if (!t) return null;
  if (t.artwork) return t.artwork;
  return cache.get(key(t));
}

/** Resolve a cover image (file:// URI) for a track, or null if it has none. */
export function getArtwork(t: Track | undefined | null): Promise<string | null> {
  if (!t) return Promise.resolve(null);
  if (t.artwork) return Promise.resolve(t.artwork);
  if (Platform.OS !== 'android' || !RuvoNative) return Promise.resolve(null);
  const k = key(t);
  if (cache.has(k)) return Promise.resolve(cache.get(k)!);
  if (inflight.has(k)) return inflight.get(k)!;
  const p = new Promise<string | null>((resolve) => {
    queue.push(() => {
      RuvoNative!
        .getArtwork(t.uri, k, 512)
        .catch(() => null)
        .then((r) => {
          cache.set(k, r);
          inflight.delete(k);
          running--;
          runNext();
          resolve(r);
        });
    });
    runNext();
  });
  inflight.set(k, p);
  return p;
}
