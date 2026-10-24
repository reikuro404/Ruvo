/**
 * Minimal MP4/M4A box reader + iTunes-style tag writer (title, artist, album, cover).
 * Works for normal files (moov before or after mdat) and fragmented DASH audio
 * (what YouTube serves). Chunk offsets are fixed up when moov grows.
 */
import { utf8Decode, utf8Encode } from '../utils/text';

export type Box = { type: string; start: number; size: number; header: number };

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'moof', 'traf', 'mfra', 'edts', 'dinf']);

function u32(b: Uint8Array, o: number) {
  return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}
function setU32(b: Uint8Array, o: number, v: number) {
  b[o] = (v >>> 24) & 255;
  b[o + 1] = (v >>> 16) & 255;
  b[o + 2] = (v >>> 8) & 255;
  b[o + 3] = v & 255;
}
function u64(b: Uint8Array, o: number) {
  return u32(b, o) * 4294967296 + u32(b, o + 4);
}
function setU64(b: Uint8Array, o: number, v: number) {
  setU32(b, o, Math.floor(v / 4294967296));
  setU32(b, o + 4, v >>> 0);
}
function typeAt(b: Uint8Array, o: number) {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
}

/** List boxes in b[from, to). */
export function listBoxes(b: Uint8Array, from = 0, to = b.length): Box[] {
  const out: Box[] = [];
  let o = from;
  while (o + 8 <= to) {
    let size = u32(b, o);
    const type = typeAt(b, o + 4);
    let header = 8;
    if (size === 1) {
      size = u64(b, o + 8);
      header = 16;
    } else if (size === 0) size = to - o;
    if (size < header || o + size > to) break;
    out.push({ type, start: o, size, header });
    o += size;
  }
  return out;
}

function children(b: Uint8Array, box: Box, skip = 0): Box[] {
  return listBoxes(b, box.start + box.header + skip, box.start + box.size);
}

function find(b: Uint8Array, boxes: Box[], path: string[]): Box | null {
  let cur = boxes;
  let hit: Box | null = null;
  for (const p of path) {
    hit = cur.find((x) => x.type === p) ?? null;
    if (!hit) return null;
    cur = hit.type === 'meta' ? children(b, hit, 4) : children(b, hit);
  }
  return hit;
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const len = 8 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  setU32(out, 0, len);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 255;
  let o = 8;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function u32b(v: number) {
  const x = new Uint8Array(4);
  setU32(x, 0, v);
  return x;
}

function dataItem(name: string, type: number, payload: Uint8Array) {
  return box(name, box('data', u32b(type), u32b(0), payload));
}

export type Mp4Tags = { title?: string; artist?: string; album?: string; cover?: Uint8Array; coverMime?: 'image/jpeg' | 'image/png' };

export function isMp4(b: Uint8Array) {
  return b.length > 12 && typeAt(b, 4) === 'ftyp';
}

/** Read title/artist/album/cover + duration from an MP4 buffer (only needs the moov box). */
export function readMp4Tags(b: Uint8Array): Mp4Tags & { duration?: number } {
  const top = listBoxes(b);
  const out: Mp4Tags & { duration?: number } = {};
  const mvhd = find(b, top, ['moov', 'mvhd']);
  if (mvhd) {
    const o = mvhd.start + mvhd.header;
    const v = b[o];
    const scale = v === 1 ? u32(b, o + 20) : u32(b, o + 12);
    const dur = v === 1 ? u64(b, o + 24) : u32(b, o + 16);
    if (scale > 0 && dur > 0 && dur !== 0xffffffff) out.duration = dur / scale;
  }
  const ilst = find(b, top, ['moov', 'udta', 'meta', 'ilst']);
  if (ilst) {
    for (const item of children(b, ilst)) {
      const data = children(b, item).find((x) => x.type === 'data');
      if (!data) continue;
      const kind = u32(b, data.start + data.header) & 0xffffff;
      const payload = b.subarray(data.start + data.header + 8, data.start + data.size);
      const name = item.type;
      if (name === '\u00a9nam') out.title = utf8Decode(payload);
      else if (name === '\u00a9ART') out.artist = utf8Decode(payload);
      else if (name === '\u00a9alb') out.album = utf8Decode(payload);
      else if (name === 'covr') {
        out.cover = payload.slice();
        out.coverMime = kind === 14 ? 'image/png' : 'image/jpeg';
      }
    }
  }
  return out;
}

/** Return a new file with iTunes tags written into moov/udta/meta/ilst. */
export function writeMp4Tags(b: Uint8Array, tags: Mp4Tags): Uint8Array {
  const top = listBoxes(b);
  const moov = top.find((x) => x.type === 'moov');
  if (!moov) throw new Error('Not an MP4 file (no moov box)');

  const items: Uint8Array[] = [];
  if (tags.title) items.push(dataItem('\u00a9nam', 1, utf8Encode(tags.title)));
  if (tags.artist) {
    items.push(dataItem('\u00a9ART', 1, utf8Encode(tags.artist)));
    items.push(dataItem('aART', 1, utf8Encode(tags.artist)));
  }
  if (tags.album) items.push(dataItem('\u00a9alb', 1, utf8Encode(tags.album)));
  items.push(dataItem('\u00a9too', 1, utf8Encode('Ruvo')));
  if (tags.cover) items.push(dataItem('covr', tags.coverMime === 'image/png' ? 14 : 13, tags.cover));

  const hdlr = box('hdlr', new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]), utf8Encode('mdir'), utf8Encode('appl'), new Uint8Array(9));
  const meta = box('meta', new Uint8Array(4), hdlr, box('ilst', ...items));

  const kids = children(b, moov);
  const parts: Uint8Array[] = [];
  let udtaDone = false;
  for (const k of kids) {
    if (k.type === 'udta') {
      const keep = children(b, k).filter((x) => x.type !== 'meta').map((x) => b.subarray(x.start, x.start + x.size));
      parts.push(box('udta', ...keep, meta));
      udtaDone = true;
    } else {
      parts.push(b.subarray(k.start, k.start + k.size));
    }
  }
  if (!udtaDone) parts.push(box('udta', meta));
  const newMoov = box('moov', ...parts);
  const delta = newMoov.length - moov.size;

  // Will data after the moov move? Then absolute offsets pointing past moov must shift.
  const moovEnd = moov.start + moov.size;
  if (delta !== 0) {
    shiftOffsets(newMoov, 0, newMoov.length, moovEnd, delta);
  }
  const before = b.subarray(0, moov.start);
  const after = b.slice(moovEnd);
  if (delta !== 0) {
    // fragmented files: tfhd with explicit base_data_offset, and mfra/tfra tables
    for (const t of listBoxes(after)) {
      if (t.type === 'moof') fixTfhd(after, t, moovEnd, delta);
      if (t.type === 'mfra') fixTfra(after, t, moovEnd, delta);
    }
  }
  return concat([before, newMoov, after]);
}

function shiftOffsets(b: Uint8Array, from: number, to: number, threshold: number, delta: number) {
  for (const x of listBoxes(b, from, to)) {
    if (CONTAINERS.has(x.type)) {
      shiftOffsets(b, x.start + x.header, x.start + x.size, threshold, delta);
    } else if (x.type === 'stco' || x.type === 'co64') {
      const o = x.start + x.header;
      const n = u32(b, o + 4);
      for (let i = 0; i < n; i++) {
        if (x.type === 'stco') {
          const p = o + 8 + i * 4;
          const v = u32(b, p);
          if (v >= threshold) setU32(b, p, v + delta);
        } else {
          const p = o + 8 + i * 8;
          const v = u64(b, p);
          if (v >= threshold) setU64(b, p, v + delta);
        }
      }
    }
  }
}

function fixTfhd(b: Uint8Array, moof: Box, threshold: number, delta: number) {
  for (const traf of children(b, moof).filter((x) => x.type === 'traf')) {
    for (const t of children(b, traf)) {
      if (t.type !== 'tfhd') continue;
      const o = t.start + t.header;
      const flags = (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
      if (flags & 1) {
        const p = o + 8; // after version/flags + track_ID
        const v = u64(b, p);
        if (v >= threshold) setU64(b, p, v + delta);
      }
    }
  }
}

function fixTfra(b: Uint8Array, mfra: Box, threshold: number, delta: number) {
  for (const t of children(b, mfra)) {
    if (t.type !== 'tfra') continue;
    const o = t.start + t.header;
    const version = b[o];
    const lens = u32(b, o + 8);
    const n = u32(b, o + 12);
    const sizes = [((lens >> 4) & 3) + 1, ((lens >> 2) & 3) + 1, (lens & 3) + 1];
    let p = o + 16;
    for (let i = 0; i < n; i++) {
      p += version === 1 ? 8 : 4; // time
      if (version === 1) {
        const v = u64(b, p);
        if (v >= threshold) setU64(b, p, v + delta);
        p += 8;
      } else {
        const v = u32(b, p);
        if (v >= threshold) setU32(b, p, v + delta);
        p += 4;
      }
      p += sizes[0] + sizes[1] + sizes[2];
    }
  }
}
