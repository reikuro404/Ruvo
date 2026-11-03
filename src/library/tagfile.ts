import * as FileSystem from 'expo-file-system/legacy';
import { base64ToBytes, bytesToBase64 } from '../utils/base64';
import { readId3, id3Size } from './id3';
import { listBoxes, readMp4Tags } from './mp4';

const ART_DIR = (FileSystem.documentDirectory ?? '') + 'ruvo-data/art/';

async function readRange(uri: string, position: number, length: number): Promise<Uint8Array> {
  const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position, length });
  return base64ToBytes(b64);
}

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export async function saveArtwork(key: string, bytes: Uint8Array, mime = 'image/jpeg'): Promise<string> {
  await FileSystem.makeDirectoryAsync(ART_DIR, { intermediates: true }).catch(() => {});
  const path = ART_DIR + hash(key) + (mime.includes('png') ? '.png' : '.jpg');
  await FileSystem.writeAsStringAsync(path, bytesToBase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
  return path;
}

function parseFlac(bytes: Uint8Array): { title?: string; artist?: string; album?: string; duration?: number; cover?: Uint8Array; coverMime?: string } {
  if (bytes.length < 8 || bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) {
    return {};
  }
  let pos = 4;
  let duration = 0;
  let title = '';
  let artist = '';
  let album = '';
  let cover: Uint8Array | undefined;
  let coverMime = 'image/jpeg';

  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const len = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;
    if (pos + len > bytes.length) break;

    if (type === 0 && len >= 34) {
      const sr = ((bytes[pos + 10] << 12) | (bytes[pos + 11] << 4) | (bytes[pos + 12] >> 4)) >>> 0;
      const totalSamples =
        ((bytes[pos + 13] & 0x0f) * 4294967296) +
        ((bytes[pos + 14] << 24) >>> 0) +
        (bytes[pos + 15] << 16) +
        (bytes[pos + 16] << 8) +
        bytes[pos + 17];
      if (sr > 0 && totalSamples > 0) {
        duration = totalSamples / sr;
      }
    } else if (type === 4) {
      let p = pos;
      const vendorLen = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
      p += 4 + vendorLen;
      if (p + 4 <= pos + len) {
        const commentCount = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
        p += 4;
        const decoder = new TextDecoder('utf-8');
        for (let i = 0; i < commentCount && p + 4 <= pos + len; i++) {
          const cLen = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
          p += 4;
          if (p + cLen <= pos + len) {
            const comment = decoder.decode(bytes.subarray(p, p + cLen));
            p += cLen;
            const eq = comment.indexOf('=');
            if (eq > 0) {
              const k = comment.slice(0, eq).toUpperCase();
              const v = comment.slice(eq + 1).trim();
              if (k === 'TITLE' && !title) title = v;
              else if (k === 'ARTIST' && !artist) artist = v;
              else if (k === 'ALBUM' && !album) album = v;
            }
          }
        }
      }
    } else if (type === 6) {
      let p = pos;
      p += 4;
      const mimeLen = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
      p += 4;
      if (p + mimeLen <= pos + len) {
        coverMime = new TextDecoder('ascii').decode(bytes.subarray(p, p + mimeLen)) || 'image/jpeg';
        p += mimeLen;
        const descLen = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
        p += 4 + descLen + 16;
        if (p + 4 <= pos + len) {
          const dataLen = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
          p += 4;
          if (p + dataLen <= pos + len && dataLen > 0) {
            cover = bytes.slice(p, p + dataLen);
          }
        }
      }
    }
    if (isLast) break;
  }
  return { title, artist, album, duration, cover, coverMime };
}

/** Read title/artist/album/duration/cover from an audio file without loading all of it. */
export async function readTagsFromFile(uri: string): Promise<{ title?: string; artist?: string; album?: string; duration?: number; artwork?: string | null }> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return {};
  const size = (info as any).size as number;
  const head = await readRange(uri, 0, Math.min(size, 64 * 1024));
  let tags: { title?: string; artist?: string; album?: string; duration?: number; cover?: Uint8Array; coverMime?: string } = {};
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    const need = Math.min(size, id3Size(head) + 8192);
    const buf = need > head.length ? await readRange(uri, 0, need) : head;
    tags = readId3(buf, size);
  } else if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) {
    const need = Math.min(size, 256 * 1024);
    const buf = need > head.length ? await readRange(uri, 0, need) : head;
    tags = parseFlac(buf);
  } else if (String.fromCharCode(head[4], head[5], head[6], head[7]) === 'ftyp') {
    // find the moov box, which may be at the end of the file
    let off = 0;
    while (off + 16 <= size) {
      const h = await readRange(uri, off, 16);
      let boxSize = ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3];
      const type = String.fromCharCode(h[4], h[5], h[6], h[7]);
      if (boxSize === 1) boxSize = (((h[8] << 24) >>> 0) + (h[9] << 16) + (h[10] << 8) + h[11]) * 4294967296 + (((h[12] << 24) >>> 0) + (h[13] << 16) + (h[14] << 8) + h[15]);
      if (boxSize === 0) boxSize = size - off;
      if (boxSize < 8) break;
      if (type === 'moov') {
        const moov = await readRange(uri, off, Math.min(boxSize, 20 * 1024 * 1024));
        tags = readMp4Tags(moov);
        break;
      }
      off += boxSize;
    }
  }
  let artwork: string | null = null;
  if (tags.cover && tags.cover.length > 100) artwork = await saveArtwork(uri, tags.cover, tags.coverMime);
  return { title: tags.title, artist: tags.artist, album: tags.album, duration: tags.duration, artwork };
}

export { listBoxes };
