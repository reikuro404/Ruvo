import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { readMp4Tags, writeMp4Tags } from '../src/library/mp4';
import { readId3 } from '../src/library/id3';

const fx = (f: string) => path.join(__dirname, 'fixtures', f);
const hasFfmpeg = (() => {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const itFf = hasFfmpeg ? test : test.skip;

function probeTags(file: string) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream=codec_type,codec_name', '-of', 'json', file]);
  return JSON.parse(out.toString());
}
function audioMd5(file: string) {
  return execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-f', 'md5', '-']).toString().trim();
}

describe('M4A tag writer (used for on-device downloads)', () => {
  const cover = new Uint8Array(fs.readFileSync(fx('cover.jpg')));
  for (const name of ['tone.m4a', 'tone-faststart.m4a', 'tone-frag.m4a', 'tone-frag-explicit.m4a']) {
    itFf(`${name}: tags + cover written, audio untouched`, () => {
      const src = new Uint8Array(fs.readFileSync(fx(name)));
      const out = writeMp4Tags(src, { title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2', cover, coverMime: 'image/jpeg' });
      const tmp = path.join(os.tmpdir(), `ruvo-${name}`);
      fs.writeFileSync(tmp, out);
      const p = probeTags(tmp);
      expect(p.format.tags.title).toBe('Tum Hi Ho');
      expect(p.format.tags.artist).toBe('Arijit Singh');
      expect(p.format.tags.album).toBe('Aashiqui 2');
      expect(p.streams.some((s: any) => s.codec_type === 'video' && s.codec_name === 'mjpeg')).toBe(true); // cover art
      expect(audioMd5(tmp)).toBe(audioMd5(fx(name))); // every audio sample identical
      // our own reader sees the same tags (used on iOS)
      const back = readMp4Tags(out);
      expect(back.title).toBe('Tum Hi Ho');
      expect(back.artist).toBe('Arijit Singh');
      expect(back.cover?.length).toBe(cover.length);
      // writing twice replaces, does not duplicate
      const again = writeMp4Tags(out, { title: 'Second', artist: 'A' });
      fs.writeFileSync(tmp, again);
      expect(probeTags(tmp).format.tags.title).toBe('Second');
      expect(audioMd5(tmp)).toBe(audioMd5(fx(name)));
    });
  }

  test('duration is read from mvhd', () => {
    const t = readMp4Tags(new Uint8Array(fs.readFileSync(fx('tone.m4a'))));
    expect(t.duration).toBeGreaterThan(2.9);
    expect(t.duration).toBeLessThan(3.2);
  });
});

describe('ID3 reader (used for files imported on iPhone)', () => {
  test('ID3v2.3 with unicode text and cover', () => {
    const b = new Uint8Array(fs.readFileSync(fx('tone-v23.mp3')));
    const t = readId3(b, b.length);
    expect(t.title).toBe('Tést Song');
    expect(t.artist).toBe('Zain ✓');
    expect(t.album).toBe('Ruvo Album');
    expect(t.cover?.length).toBe(fs.statSync(fx('cover.jpg')).size);
    expect(t.duration).toBeGreaterThan(3.8);
    expect(t.duration).toBeLessThan(4.3);
  });
  test('ID3v2.4', () => {
    const b = new Uint8Array(fs.readFileSync(fx('tone-v24.mp3')));
    const t = readId3(b, b.length);
    expect(t.title).toBe('Four');
    expect(t.artist).toBe('Artist Four');
  });
});
