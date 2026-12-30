/**
 * Offline Romanization (transliteration to English/Latin letters) for lyrics
 * written in Hindi (Devanagari), Urdu/Persian/Arabic, and Punjabi (Gurmukhi).
 */

const NON_LATIN_RE = /[\u0600-\u06FF\u0900-\u097F\u0A00-\u0A7F]/;

export function hasNonLatinLyrics(text: string): boolean {
  return NON_LATIN_RE.test(text || '');
}

// ---------- Devanagari (Hindi / Sanskrit / Marathi) ----------
const DEV_INDEP_VOWELS: Record<string, string> = {
  '\u0905': 'a', '\u0906': 'aa', '\u0907': 'i', '\u0908': 'ee',
  '\u0909': 'u', '\u090A': 'oo', '\u090B': 'ri', '\u090F': 'e',
  '\u0910': 'ai', '\u0913': 'o', '\u0914': 'au',
  '\u090D': 'e', '\u0911': 'o',
};

const DEV_MATRAS: Record<string, string> = {
  '\u093E': 'aa', '\u093F': 'i', '\u0940': 'ee',
  '\u0941': 'u', '\u0942': 'oo', '\u0943': 'ri',
  '\u0947': 'e', '\u0948': 'ai', '\u094B': 'o', '\u094C': 'au',
  '\u0945': 'e', '\u0949': 'o',
};

const DEV_CONSONANTS: Record<string, string> = {
  '\u0915': 'k', '\u0916': 'kh', '\u0917': 'g', '\u0918': 'gh', '\u0919': 'ng',
  '\u091A': 'ch', '\u091B': 'chh', '\u091C': 'j', '\u091D': 'jh', '\u091E': 'ny',
  '\u091F': 't', '\u0920': 'th', '\u0921': 'd', '\u0922': 'dh', '\u0923': 'n',
  '\u0924': 't', '\u0925': 'th', '\u0926': 'd', '\u0927': 'dh', '\u0928': 'n',
  '\u092A': 'p', '\u092B': 'ph', '\u092C': 'b', '\u092D': 'bh', '\u092E': 'm',
  '\u092F': 'y', '\u0930': 'r', '\u0932': 'l', '\u0935': 'v',
  '\u0936': 'sh', '\u0937': 'sh', '\u0938': 's', '\u0939': 'h',
  '\u0958': 'q', '\u0959': 'kh', '\u095A': 'gh', '\u095B': 'z',
  '\u095C': 'd', '\u095D': 'dh', '\u095E': 'f', '\u095F': 'y',
};

const DEV_NUKTA_MAP: Record<string, string> = {
  '\u0915': 'q', '\u0916': 'kh', '\u0917': 'gh', '\u091C': 'z',
  '\u0921': 'r', '\u0922': 'rh', '\u092B': 'f', '\u092F': 'y',
};

const DEV_HALANT = '\u094D';
const DEV_NUKTA = '\u093C';

// ---------- Gurmukhi (Punjabi) ----------
const GUR_INDEP_VOWELS: Record<string, string> = {
  '\u0A05': 'a', '\u0A06': 'aa', '\u0A07': 'i', '\u0A08': 'ee',
  '\u0A09': 'u', '\u0A0A': 'oo', '\u0A0F': 'e', '\u0A10': 'ai',
  '\u0A13': 'o', '\u0A14': 'au',
};

const GUR_MATRAS: Record<string, string> = {
  '\u0A3E': 'aa', '\u0A3F': 'i', '\u0A40': 'ee',
  '\u0A41': 'u', '\u0A42': 'oo', '\u0A47': 'e',
  '\u0A48': 'ai', '\u0A4B': 'o', '\u0A4C': 'au',
};

const GUR_CONSONANTS: Record<string, string> = {
  '\u0A15': 'k', '\u0A16': 'kh', '\u0A17': 'g', '\u0A18': 'gh', '\u0A19': 'ng',
  '\u0A1A': 'ch', '\u0A1B': 'chh', '\u0A1C': 'j', '\u0A1D': 'jh', '\u0A1E': 'ny',
  '\u0A1F': 't', '\u0A20': 'th', '\u0A21': 'd', '\u0A22': 'dh', '\u0A23': 'n',
  '\u0A24': 't', '\u0A25': 'th', '\u0A26': 'd', '\u0A27': 'dh', '\u0A28': 'n',
  '\u0A2A': 'p', '\u0A2B': 'ph', '\u0A2C': 'b', '\u0A2D': 'bh', '\u0A2E': 'm',
  '\u0A2F': 'y', '\u0A30': 'r', '\u0A32': 'l', '\u0A35': 'v',
  '\u0A36': 'sh', '\u0A38': 's', '\u0A39': 'h',
  '\u0A59': 'kh', '\u0A5A': 'gh', '\u0A5B': 'z', '\u0A5C': 'r', '\u0A5E': 'f',
};

// ---------- Urdu / Perso-Arabic ----------
const URDU_MAP: Record<string, string> = {
  '\u0627': 'a', '\u0622': 'aa', '\u0623': 'a', '\u0625': 'i', '\u0671': 'a',
  '\u0628': 'b', '\u067E': 'p', '\u062A': 't', '\u0679': 't', '\u062B': 's',
  '\u062C': 'j', '\u0686': 'ch', '\u062D': 'h', '\u062E': 'kh',
  '\u062F': 'd', '\u0688': 'd', '\u0630': 'z',
  '\u0631': 'r', '\u0691': 'r', '\u0632': 'z', '\u0698': 'zh',
  '\u0633': 's', '\u0634': 'sh', '\u0635': 's', '\u0636': 'z',
  '\u0637': 't', '\u0638': 'z', '\u0639': 'a', '\u063A': 'gh',
  '\u0641': 'f', '\u0642': 'q', '\u06A9': 'k', '\u0643': 'k', '\u06AF': 'g',
  '\u0644': 'l', '\u0645': 'm', '\u0646': 'n', '\u06BA': 'n',
  '\u0648': 'o', '\u0624': 'o',
  '\u06C1': 'h', '\u0647': 'h', '\u06C3': 'h', '\u0629': 't', '\u06BE': 'h',
  '\u0621': '', '\u06CC': 'y', '\u064A': 'y', '\u06D2': 'e', '\u0626': 'e',
  // Diacritics
  '\u064E': 'a', '\u0650': 'i', '\u064F': 'u', '\u0652': '',
  // Punctuation & digits
  '\u060C': ',', '\u061B': ';', '\u061F': '?', '\u06D4': '.',
};

function isDevWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 0x0900 && code <= 0x097F;
}

function isGurWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 0x0A00 && code <= 0x0A7F;
}

function transliterateDevanagari(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (DEV_INDEP_VOWELS[ch]) {
      out += DEV_INDEP_VOWELS[ch];
      continue;
    }
    if (DEV_CONSONANTS[ch]) {
      let base = DEV_CONSONANTS[ch];
      if (text[i + 1] === DEV_NUKTA) {
        base = DEV_NUKTA_MAP[ch] ?? base;
        i++;
      }
      const next = text[i + 1];
      if (next === DEV_HALANT) {
        out += base;
        i++;
      } else if (next && DEV_MATRAS[next]) {
        out += base + DEV_MATRAS[next];
        i++;
      } else {
        // Implicit schwa 'a', dropped at word end for natural Hinglish
        const afterWordEnd = !isDevWordChar(next);
        out += afterWordEnd ? base : base + 'a';
      }
      continue;
    }
    if (ch === '\u0902' || ch === '\u0901') {
      out += 'n';
      continue;
    }
    if (ch === '\u0903') {
      out += 'h';
      continue;
    }
    if (ch === '\u0964' || ch === '\u0965') {
      out += '.';
      continue;
    }
    out += ch;
  }
  return out;
}

function transliterateGurmukhi(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (GUR_INDEP_VOWELS[ch]) {
      out += GUR_INDEP_VOWELS[ch];
      continue;
    }
    if (GUR_CONSONANTS[ch]) {
      let base = GUR_CONSONANTS[ch];
      if (text[i + 1] === '\u0A3C') i++;
      const next = text[i + 1];
      if (next === '\u0A4D') {
        out += base;
        i++;
      } else if (next && GUR_MATRAS[next]) {
        out += base + GUR_MATRAS[next];
        i++;
      } else {
        const afterWordEnd = !isGurWordChar(next);
        out += afterWordEnd ? base : base + 'a';
      }
      continue;
    }
    if (ch === '\u0A02' || ch === '\u0A70') {
      out += 'n';
      continue;
    }
    out += ch;
  }
  return out;
}

function transliterateUrdu(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    // Handle do-chashmi he (ھ) aspiration: بھ -> bh, پھ -> ph, کھ -> kh, etc.
    if (URDU_MAP[ch] !== undefined && next === '\u06BE') {
      out += URDU_MAP[ch] + 'h';
      i++;
      continue;
    }
    // Medial/final ی often sounds like 'i'/'ee' in Urdu, initial like 'y'
    if (ch === '\u06CC' || ch === '\u064A') {
      const prev = text[i - 1];
      const prevIsUrdu = prev !== undefined && URDU_MAP[prev] !== undefined;
      out += prevIsUrdu ? 'i' : 'y';
      continue;
    }
    // Initial ا followed by و or ی
    if (ch === '\u0627' && i > 0 && URDU_MAP[text[i - 1]] !== undefined) {
      out += 'a';
      continue;
    }
    if (URDU_MAP[ch] !== undefined) {
      out += URDU_MAP[ch];
      continue;
    }
    out += ch;
  }
  return out;
}

/** Transliterate Hindi, Urdu, and Punjabi scripts into readable English/Latin letters. */
export function transliterateToEnglish(text: string): string {
  if (!text || !hasNonLatinLyrics(text)) return text;
  let out = text;
  if (/[\u0900-\u097F]/.test(out)) out = transliterateDevanagari(out);
  if (/[\u0A00-\u0A7F]/.test(out)) out = transliterateGurmukhi(out);
  if (/[\u0600-\u06FF]/.test(out)) out = transliterateUrdu(out);
  return out.replace(/\s{2,}/g, ' ');
}
