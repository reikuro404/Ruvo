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

/** Read title/artist/album/duration/cover from an MP3 or M4A file without loading all of it. */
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
