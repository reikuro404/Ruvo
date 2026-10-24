/** Read basic ID3v2 tags (v2.2/2.3/2.4) + estimate MP3 duration. */
import { latin1Decode, utf16Decode, utf8Decode } from '../utils/text';

export type Id3Tags = { title?: string; artist?: string; album?: string; cover?: Uint8Array; coverMime?: string; duration?: number };

function syncsafe(b: Uint8Array, o: number) {
  return ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);
}
function u32(b: Uint8Array, o: number) {
  return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}

function decodeText(enc: number, b: Uint8Array): string {
  let s: string;
  if (enc === 1) s = utf16Decode(b, false);
  else if (enc === 2) s = utf16Decode(b, true);
  else if (enc === 3) s = utf8Decode(b);
  else s = latin1Decode(b);
  return s.replace(/\u0000+$/g, '').split('\u0000')[0].trim();
}

function findTerminator(b: Uint8Array, from: number, enc: number): number {
  if (enc === 1 || enc === 2) {
    for (let i = from; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i;
    return b.length;
  }
  for (let i = from; i < b.length; i++) if (b[i] === 0) return i;
  return b.length;
}

export function id3Size(b: Uint8Array): number {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  return 10 + syncsafe(b, 6) + (b[5] & 0x10 ? 10 : 0);
}

export function readId3(b: Uint8Array, fileSize?: number): Id3Tags {
  const out: Id3Tags = {};
  const total = id3Size(b);
  if (total) {
    const major = b[3];
    let o = 10;
    if (b[5] & 0x40) o += major === 4 ? syncsafe(b, 10) : u32(b, 10) + 4; // extended header
    const end = Math.min(total, b.length);
    const idLen = major === 2 ? 3 : 4;
    const hdr = major === 2 ? 6 : 10;
    while (o + hdr <= end) {
      const id = latin1Decode(b.subarray(o, o + idLen));
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const size = major === 2 ? (b[o + 3] << 16) | (b[o + 4] << 8) | b[o + 5] : major === 4 ? syncsafe(b, o + 4) : u32(b, o + 4);
      const body = b.subarray(o + hdr, Math.min(o + hdr + size, end));
      o += hdr + size;
      if (!body.length) continue;
      const enc = body[0];
      switch (id) {
        case 'TIT2':
        case 'TT2':
          out.title = decodeText(enc, body.subarray(1));
          break;
        case 'TPE1':
        case 'TP1':
          out.artist = decodeText(enc, body.subarray(1));
          break;
        case 'TALB':
        case 'TAL':
          out.album = decodeText(enc, body.subarray(1));
          break;
        case 'APIC': {
          if (out.cover) break;
          const mimeEnd = findTerminator(body, 1, 0);
          out.coverMime = latin1Decode(body.subarray(1, mimeEnd)) || 'image/jpeg';
          const descStart = mimeEnd + 2; // skip null + picture type
          const descEnd = findTerminator(body, descStart, enc);
          const dataStart = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
          out.cover = body.slice(dataStart);
          break;
        }
        case 'PIC': {
          if (out.cover) break;
          const fmt = latin1Decode(body.subarray(1, 4));
          out.coverMime = fmt.toUpperCase() === 'PNG' ? 'image/png' : 'image/jpeg';
          const descEnd = findTerminator(body, 5, enc);
          out.cover = body.slice(descEnd + (enc === 1 || enc === 2 ? 2 : 1));
          break;
        }
      }
    }
  }
  if (fileSize) {
    const d = mp3Duration(b, total, fileSize);
    if (d) out.duration = d;
  }
  return out;
}

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const RATES = [[11025, 12000, 8000], [0, 0, 0], [22050, 24000, 16000], [44100, 48000, 32000]];

/** Xing/Info frame count when present, else constant-bitrate estimate. */
export function mp3Duration(b: Uint8Array, start: number, fileSize: number): number | undefined {
  for (let o = start; o + 4 < Math.min(b.length, start + 65536); o++) {
    if (b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) continue;
    const ver = (b[o + 1] >> 3) & 3; // 3 = MPEG1
    const layer = (b[o + 1] >> 1) & 3; // 1 = Layer III
    if (ver === 1 || layer !== 1) continue;
    const bri = (b[o + 2] >> 4) & 15;
    const sri = (b[o + 2] >> 2) & 3;
    if (bri === 0 || bri === 15 || sri === 3) continue;
    const kbps = (ver === 3 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bri];
    const rate = RATES[ver][sri];
    const mono = ((b[o + 3] >> 6) & 3) === 3;
    const samplesPerFrame = ver === 3 ? 1152 : 576;
    const sideInfo = ver === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
    const x = o + 4 + sideInfo;
    const tag = latin1Decode(b.subarray(x, x + 4));
    if ((tag === 'Xing' || tag === 'Info') && b[x + 7] & 1) {
      const frames = u32(b, x + 8);
      if (frames > 0) return (frames * samplesPerFrame) / rate;
    }
    return ((fileSize - o) * 8) / (kbps * 1000);
  }
  return undefined;
}
