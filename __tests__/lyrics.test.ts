import { parseLrc, activeLine } from '../src/lyrics/lrc';
import { cleanYouTubeTitle } from '../src/utils/format';
import { hasNonLatinLyrics, transliterateToEnglish } from '../src/lyrics/transliterate';

test('LRC parsing (made-up lines, no real lyrics in the repo)', () => {
  const lines = parseLrc('[ar:x]\n[00:01.50]first line\n[00:10.00][00:30.25]repeated chorus\n[01:02.3]later\nno stamp');
  expect(lines.map((l) => l.time)).toEqual([1.5, 10, 30.25, 62.3]);
  expect(lines[1].text).toBe('repeated chorus');
  expect(activeLine(lines, 0)).toBe(-1);
  expect(activeLine(lines, 11)).toBe(1);
  expect(activeLine(lines, 100)).toBe(3);
});

test('YouTube title cleanup', () => {
  expect(cleanYouTubeTitle('Arijit Singh - Tum Hi Ho (Official Video)', 'T-Series')).toEqual({ artist: 'Arijit Singh', title: 'Tum Hi Ho' });
  expect(cleanYouTubeTitle('Kesariya | Brahmastra | Ranbir', 'Sony Music India')).toEqual({ title: 'Kesariya', artist: 'Sony Music India' });
  expect(cleanYouTubeTitle('Blinding Lights', 'The Weeknd - Topic')).toEqual({ title: 'Blinding Lights', artist: 'The Weeknd' });
  expect(cleanYouTubeTitle('Kesariya - Brahmāstra | Ranbir Kapoor, Alia Bhatt | Pritam | Arijit Singh', 'Sony Music India')).toEqual({ title: 'Kesariya', artist: 'Sony Music India' });
  expect(cleanYouTubeTitle('The Weeknd - Blinding Lights (Official Video)', 'TheWeekndVEVO')).toEqual({ artist: 'The Weeknd', title: 'Blinding Lights' });
  expect(cleanYouTubeTitle('Tum Hi Ho - Arijit Singh | Aashiqui 2', 'Arijit Singh')).toEqual({ artist: 'Arijit Singh', title: 'Tum Hi Ho' });
});


test('Hindi, Urdu, and Punjabi Romanization to English letters', () => {
  expect(hasNonLatinLyrics('Hello world')).toBe(false);
  expect(hasNonLatinLyrics('तुम ही हो')).toBe(true);
  expect(hasNonLatinLyrics('تم ہی ہو')).toBe(true);
  expect(hasNonLatinLyrics('ਤੁਮ ਹੀ ਹੋ')).toBe(true);

  expect(transliterateToEnglish('तुम ही हो')).toBe('tum hee ho');
  expect(transliterateToEnglish('दिल')).toBe('dil');
  expect(transliterateToEnglish('تم ہی ہو')).toBe('tm hi ho');
  expect(transliterateToEnglish('دل')).toBe('dl');
  expect(transliterateToEnglish('ਸਤਿ')).toBe('sati');
});
