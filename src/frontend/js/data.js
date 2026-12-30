/* ==========================================================================
   Transify — Static Dictionaries & Metadata (Braille UEB / Bharati & Gestures)
   ========================================================================== */

window.TransifyData = {
  // UEB Grade 1 character-to-Braille mapping
  charToBraille: {
    'a': { dots: [1], unicode: '⠁', bn: 'অ', name: 'Letter A' },
    'b': { dots: [1, 2], unicode: '⠃', bn: 'ব', name: 'Letter B' },
    'c': { dots: [1, 4], unicode: '⠉', bn: 'চ', name: 'Letter C' },
    'd': { dots: [1, 4, 5], unicode: '⠙', bn: 'দ', name: 'Letter D' },
    'e': { dots: [1, 5], unicode: '⠑', bn: 'এ', name: 'Letter E' },
    'f': { dots: [1, 2, 4], unicode: '⠋', bn: '–', name: 'Letter F' },
    'g': { dots: [1, 2, 4, 5], unicode: '⠛', bn: 'গ', name: 'Letter G' },
    'h': { dots: [1, 2, 5], unicode: '⠓', bn: 'হ', name: 'Letter H' },
    'i': { dots: [2, 4], unicode: '⠊', bn: 'ই', name: 'Letter I' },
    'j': { dots: [2, 4, 5], unicode: '⠚', bn: 'জ', name: 'Letter J' },
    'k': { dots: [1, 3], unicode: '⠅', bn: 'ক', name: 'Letter K' },
    'l': { dots: [1, 2, 3], unicode: '⠇', bn: 'ল', name: 'Letter L' },
    'm': { dots: [1, 3, 4], unicode: '⠍', bn: 'ম', name: 'Letter M' },
    'n': { dots: [1, 3, 4, 5], unicode: '⠝', bn: 'ন', name: 'Letter N' },
    'o': { dots: [1, 3, 5], unicode: '⠕', bn: 'ও', name: 'Letter O' },
    'p': { dots: [1, 2, 3, 4], unicode: '⠏', bn: 'প', name: 'Letter P' },
    'q': { dots: [1, 2, 3, 4, 5], unicode: '⠟', bn: '–', name: 'Letter Q' },
    'r': { dots: [1, 2, 3, 5], unicode: '⠗', bn: 'র', name: 'Letter R' },
    's': { dots: [2, 3, 4], unicode: '⠎', bn: 'স', name: 'Letter S' },
    't': { dots: [2, 3, 4, 5], unicode: '⠞', bn: 'ত', name: 'Letter T' },
    'u': { dots: [1, 3, 6], unicode: '⠥', bn: 'উ', name: 'Letter U' },
    'v': { dots: [1, 2, 3, 6], unicode: '⠧', bn: '–', name: 'Letter V' },
    'w': { dots: [2, 4, 5, 6], unicode: '⠺', bn: 'ঠ', name: 'Letter W' },
    'x': { dots: [1, 3, 4, 6], unicode: '⠭', bn: '–', name: 'Letter X' },
    'y': { dots: [1, 3, 4, 5, 6], unicode: '⠽', bn: 'য', name: 'Letter Y' },
    'z': { dots: [1, 3, 5, 6], unicode: '⠵', bn: '–', name: 'Letter Z' },
    '1': { dots: [1], unicode: '⠁', isDigit: true, name: 'Digit 1' },
    '2': { dots: [1, 2], unicode: '⠃', isDigit: true, name: 'Digit 2' },
    '3': { dots: [1, 4], unicode: '⠉', isDigit: true, name: 'Digit 3' },
    '4': { dots: [1, 4, 5], unicode: '⠙', isDigit: true, name: 'Digit 4' },
    '5': { dots: [1, 5], unicode: '⠑', isDigit: true, name: 'Digit 5' },
    '6': { dots: [1, 2, 4], unicode: '⠋', isDigit: true, name: 'Digit 6' },
    '7': { dots: [1, 2, 4, 5], unicode: '⠛', isDigit: true, name: 'Digit 7' },
    '8': { dots: [1, 2, 5], unicode: '⠓', isDigit: true, name: 'Digit 8' },
    '9': { dots: [2, 4], unicode: '⠊', isDigit: true, name: 'Digit 9' },
    '0': { dots: [2, 4, 5], unicode: '⠚', isDigit: true, name: 'Digit 0' },
    '.': { dots: [2, 5, 6], unicode: '⠲', bn: '।', name: 'Period' },
    ',': { dots: [2], unicode: '⠂', bn: ',', name: 'Comma' },
    ';': { dots: [2, 3], unicode: '⠆', name: 'Semicolon' },
    ':': { dots: [2, 5], unicode: '⠒', name: 'Colon' },
    '?': { dots: [2, 3, 6], unicode: '⠦', name: 'Question Mark' },
    '!': { dots: [2, 3, 5], unicode: '⠖', bn: 'ফ', name: 'Exclamation' },
    '-': { dots: [3, 6], unicode: '⠤', name: 'Hyphen' },
    "'": { dots: [3], unicode: '⠄', name: 'Apostrophe' },
    '"': { dots: [3, 5, 6], unicode: '⠴', name: 'Quote' }
  },

  // Bengali Bharati Braille Map (42 characters)
  bengaliBraille: {
    'অ': { dots: [1], unicode: '⠁', roman: 'o / a' },
    'আ': { dots: [3, 4, 5], unicode: '⠜', roman: 'aa' },
    'ই': { dots: [2, 4], unicode: '⠊', roman: 'i' },
    'ঈ': { dots: [3, 5], unicode: '⠔', roman: 'ee' },
    'উ': { dots: [1, 3, 6], unicode: '⠥', roman: 'u' },
    'ঊ': { dots: [1, 2, 5, 6], unicode: '⠳', roman: 'oo' },
    'এ': { dots: [1, 5], unicode: '⠑', roman: 'e' },
    'ঐ': { dots: [3, 4], unicode: '⠌', roman: 'oi' },
    'ও': { dots: [1, 3, 5], unicode: '⠕', roman: 'o' },
    'ঔ': { dots: [2, 4, 6], unicode: '⠪', roman: 'ou' },
    'ক': { dots: [1, 3], unicode: '⠅', roman: 'k' },
    'খ': { dots: [4, 6], unicode: '⠨', roman: 'kh' },
    'গ': { dots: [1, 2, 4, 5], unicode: '⠛', roman: 'g' },
    'ঘ': { dots: [1, 2, 6], unicode: '⠣', roman: 'gh' },
    'ঙ': { dots: [3, 4, 6], unicode: '⠬', roman: 'ng' },
    'চ': { dots: [1, 4], unicode: '⠉', roman: 'ch' },
    'ছ': { dots: [1, 6], unicode: '⠡', roman: 'chh' },
    'জ': { dots: [2, 4, 5], unicode: '⠚', roman: 'j' },
    'ঝ': { dots: [3, 5, 6], unicode: '⠴', roman: 'jh' },
    'ঞ': { dots: [2, 5], unicode: '⠒', roman: 'ny' },
    'ট': { dots: [2, 3, 4, 5, 6], unicode: '⠾', roman: 'T' },
    'ঠ': { dots: [2, 4, 5, 6], unicode: '⠺', roman: 'Th' },
    'ড': { dots: [1, 2, 4, 6], unicode: '⠫', roman: 'D' },
    'ঢ': { dots: [1, 2, 3, 4, 5, 6], unicode: '⠿', roman: 'Dh' },
    'ণ': { dots: [3, 4, 5, 6], unicode: '⠼', roman: 'N' },
    'ত': { dots: [2, 3, 4, 5], unicode: '⠞', roman: 't' },
    'থ': { dots: [1, 4, 5, 6], unicode: '⠹', roman: 'th' },
    'দ': { dots: [1, 4, 5], unicode: '⠙', roman: 'd' },
    'ধ': { dots: [2, 3, 4, 6], unicode: '⠮', roman: 'dh' },
    'ন': { dots: [1, 3, 4, 5], unicode: '⠝', roman: 'n' },
    'প': { dots: [1, 2, 3, 4], unicode: '⠏', roman: 'p' },
    'ফ': { dots: [2, 3, 5], unicode: '⠖', roman: 'ph / f' },
    'ব': { dots: [1, 2], unicode: '⠃', roman: 'b' },
    'ভ': { dots: [4, 5], unicode: '⠘', roman: 'bh / v' },
    'ম': { dots: [1, 3, 4], unicode: '⠍', roman: 'm' },
    'য': { dots: [1, 3, 4, 5, 6], unicode: '⠽', roman: 'y / z' },
    'র': { dots: [1, 2, 3, 5], unicode: '⠗', roman: 'r' },
    'ল': { dots: [1, 2, 3], unicode: '⠇', roman: 'l' },
    'শ': { dots: [1, 4, 6], unicode: '⠩', roman: 'sh' },
    'ষ': { dots: [1, 2, 3, 4, 6], unicode: '⠯', roman: 'shh' },
    'স': { dots: [2, 3, 4], unicode: '⠎', roman: 's' },
    'হ': { dots: [1, 2, 5], unicode: '⠓', roman: 'h' }
  },

  // 13 UEB Grade 2 Contractions
  contractions: [
    { word: 'and', dots: [1, 2, 3, 4, 6], unicode: '⠯' },
    { word: 'for', dots: [1, 2, 3, 4, 5, 6], unicode: '⠿' },
    { word: 'of', dots: [1, 2, 3, 5, 6], unicode: '⠷' },
    { word: 'the', dots: [2, 3, 4, 6], unicode: '⠮' },
    { word: 'with', dots: [2, 3, 4, 5, 6], unicode: '⠾' },
    { word: 'ch', dots: [1, 6], unicode: '⠡' },
    { word: 'sh', dots: [1, 4, 6], unicode: '⠩' },
    { word: 'th', dots: [1, 4, 5, 6], unicode: '⠹' },
    { word: 'wh', dots: [1, 5, 6], unicode: '⠱' },
    { word: 'ed', dots: [1, 2, 4, 6], unicode: '⠫' },
    { word: 'er', dots: [1, 2, 4, 5, 6], unicode: '⠻' },
    { word: 'ou', dots: [1, 2, 5, 6], unicode: '⠳' },
    { word: 'ow', dots: [2, 4, 6], unicode: '⠪' }
  ],

  // 4 Preloaded Embossed Test Samples
  brailleSamples: [
    {
      id: 'DOC001_L1',
      filename: 'DOC001_L1.png',
      title: 'L1 Embossed',
      meta: 'Raking Light · UEB G1',
      apiUrl: '/api/samples/braille/DOC001_L1.png',
      localUrl: './assets/samples/DOC001_L1.png',
      thumbUrl: './assets/samples/thumb_DOC001_L1.jpg',
      groundTruth: 'Hello, world.\nThe quick brown fox jumps over the lazy dog.',
      cells: 56,
      lines: 2,
      confidence: 0.986,
      coverage: 100
    },
    {
      id: 'DOC001_L2',
      filename: 'DOC001_L2.png',
      title: 'L2 Overhead',
      meta: 'Diffuse Light · UEB G1',
      apiUrl: '/api/samples/braille/DOC001_L2.png',
      localUrl: './assets/samples/DOC001_L2.png',
      thumbUrl: './assets/samples/thumb_DOC001_L2.jpg',
      groundTruth: 'Hello, world.\nThe quick brown fox jumps over the lazy dog.',
      cells: 56,
      lines: 2,
      confidence: 0.962,
      coverage: 96.4
    },
    {
      id: 'DOC001_P1',
      filename: 'DOC001_P1.png',
      title: 'P1 Tilt',
      meta: 'Perspective · UEB G1',
      apiUrl: '/api/samples/braille/DOC001_P1.png',
      localUrl: './assets/samples/DOC001_P1.png',
      thumbUrl: './assets/samples/thumb_DOC001_P1.jpg',
      groundTruth: 'Hello, world.\nThe quick brown fox jumps over the lazy dog.',
      cells: 56,
      lines: 2,
      confidence: 0.941,
      coverage: 92.9
    },
    {
      id: 'DOC001_R1',
      filename: 'DOC001_R1.png',
      title: 'R1 Skew',
      meta: '3.5° Skew · UEB G1',
      apiUrl: '/api/samples/braille/DOC001_R1.png',
      localUrl: './assets/samples/DOC001_R1.png',
      thumbUrl: './assets/samples/thumb_DOC001_R1.jpg',
      groundTruth: 'Hello, world.\nThe quick brown fox jumps over the lazy dog.',
      cells: 56,
      lines: 2,
      confidence: 0.955,
      coverage: 94.6
    }
  ],

  // 6 Text-to-Braille Preset Chips
  braillePresets: [
    { label: 'Hello Transify', text: 'Hello Transify' },
    { label: 'Emergency 999', text: 'Emergency 999' },
    { label: 'Room 402 · Exit', text: 'Room 402 Exit' },
    { label: 'Caution: Wet Floor', text: 'Caution: Wet Floor' },
    { label: 'স্বাগতম (Welcome)', text: 'স্বাগতম', bn: true },
    { label: 'Thank you very much', text: 'Thank you very much' }
  ],

  // Quick Preview Gestures for Hand Gesture View (No camera required)
  quickGestures: [
    { label: 'HELLO', display: 'Hello', bn: 'নমস্কার', gloss: 'Open hand salute wave', conf: 0.987 },
    { label: 'THANK_YOU', display: 'Thank you', bn: 'ধন্যবাদ', gloss: 'Flat hand chin forward', conf: 0.984 },
    { label: 'I_NEED_HELP', display: 'I need help', bn: 'আমার সাহায্য দরকার', gloss: 'Urgent assistance phrase', conf: 0.968 },
    { label: 'YES', display: 'Yes', bn: 'হ্যাঁ', gloss: 'Closed fist nod', conf: 0.979 },
    { label: 'NO', display: 'No', bn: 'না', gloss: 'Index oscillating wag', conf: 0.972 },
    { label: 'HELP', display: 'Help', bn: 'সাহায্য', gloss: 'Closed fist lifting on palm', conf: 0.986 },
    { label: 'WATER', display: 'Water', bn: 'পানি', gloss: 'W handshape tapping chin', conf: 0.981 },
    { label: 'STOP', display: 'Stop', bn: 'থামুন', gloss: 'Open palm forward halt', conf: 0.988 },
    { label: 'OK', display: 'Okay', bn: 'ঠিক আছে', gloss: 'Thumb & index O ring', conf: 0.991 }
  ],

  // 24 HaGRID & ASL Gesture Registry
  hagridClasses: [
    'CALL', 'DISLIKE', 'FIST', 'FOUR', 'HELLO', 'HELP', 'I_LOVE_YOU', 'LIKE',
    'MUTE', 'NO', 'OK', 'ONE', 'PALM', 'PEACE', 'PEACE_INVERTED', 'ROCK',
    'STOP', 'STOP_INVERTED', 'THANK_YOU', 'THREE', 'THREE2', 'TWO_UP',
    'TWO_UP_INVERTED', 'YES'
  ],

  // Helper: dots array -> Unicode Braille character
  dotsToUnicode(dots) {
    let mask = 0;
    for (const d of dots) {
      if (d >= 1 && d <= 6) mask |= (1 << (d - 1));
    }
    return String.fromCharCode(0x2800 + mask);
  },

  // Helper: build reverse lookup ('125' -> { char, meta }), prioritizing letters & punctuation over digits
  buildDotsLookup() {
    const map = {};
    // 1. Letters a-z first (Object.entries iterates numeric string keys '0'-'9' before letters!)
    for (let i = 97; i <= 122; i++) {
      const ch = String.fromCharCode(i);
      const meta = this.charToBraille[ch];
      if (!meta) continue;
      const key = meta.dots.slice().sort((a, b) => a - b).join('');
      if (!map[key]) map[key] = { char: ch, meta };
    }
    // 2. Punctuation next
    for (const [ch, meta] of Object.entries(this.charToBraille)) {
      if (ch >= '0' && ch <= '9') continue;
      const key = meta.dots.slice().sort((a, b) => a - b).join('');
      if (!map[key]) map[key] = { char: ch, meta };
    }
    // 3. Digits fallback
    for (let d = 0; d <= 9; d++) {
      const ch = String(d);
      const meta = this.charToBraille[ch];
      if (!meta) continue;
      const key = meta.dots.slice().sort((a, b) => a - b).join('');
      if (!map[key]) map[key] = { char: ch, meta };
    }
    return map;
  },

  // Helper: convert English/Bengali text into Braille cells, Unicode string, and dot formulas
  convertTextToBraille(text) {
    let unicodeStr = '';
    const cells = [];
    const formulas = [];
    let inNumber = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n') {
        inNumber = false;
        unicodeStr += '\n';
        continue;
      }
      if (ch === ' ') {
        inNumber = false;
        unicodeStr += '⠀';
        cells.push({ isSpace: true, char: ' ', dots: [], bn: '' });
        continue;
      }

      // Skip Bengali combining marks gracefully while preserving base characters
      if (this.bengaliBraille[ch]) {
        inNumber = false;
        const b = this.bengaliBraille[ch];
        unicodeStr += b.unicode;
        cells.push({ isSpace: false, char: ch, dots: b.dots, bn: ch });
        formulas.push(`[${b.dots.join('-')}]`);
        continue;
      }

      // Bengali vowel signs (matra) & diacritics -> standard Bharati Braille
      const matraMap = {
        'া': 'আ', 'ি': 'ই', 'ী': 'ঈ', 'ু': 'উ', 'ূ': 'ঊ',
        'ে': 'এ', 'ৈ': 'ঐ', 'ো': 'ও', 'ৌ': 'ঔ'
      };
      const diacriticMap = {
        '্': { dots: [4], unicode: '⠈', bn: '্' },       // Virama / Halant (conjunct)
        'ং': { dots: [5, 6], unicode: '⠰', bn: 'ং' },    // Anusvara
        'ঃ': { dots: [6], unicode: '⠠', bn: 'ঃ' },       // Visarga
        'ঁ': { dots: [3], unicode: '⠄', bn: 'ঁ' }        // Chandrabindu
      };
      if (diacriticMap[ch]) {
        inNumber = false;
        const d = diacriticMap[ch];
        unicodeStr += d.unicode;
        cells.push({ isSpace: false, char: ch, dots: d.dots, bn: d.bn });
        formulas.push(`[${d.dots.join('-')}]`);
        continue;
      }
      if (matraMap[ch] && this.bengaliBraille[matraMap[ch]]) {
        inNumber = false;
        const b = this.bengaliBraille[matraMap[ch]];
        unicodeStr += b.unicode;
        cells.push({ isSpace: false, char: ch, dots: b.dots, bn: matraMap[ch] });
        formulas.push(`[${b.dots.join('-')}]`);
        continue;
      }

      if (ch >= '0' && ch <= '9') {
        if (!inNumber) {
          inNumber = true;
          unicodeStr += '⠼';
          cells.push({ isSpace: false, char: '⠼', dots: [3, 4, 5, 6], bn: 'সংখ্যা' });
          formulas.push('[3-4-5-6]');
        }
        const meta = this.charToBraille[ch];
        unicodeStr += meta.unicode;
        cells.push({ isSpace: false, char: ch, dots: meta.dots, bn: ch });
        formulas.push(`[${meta.dots.join('-')}]`);
        continue;
      }

      inNumber = false;

      if (ch >= 'A' && ch <= 'Z') {
        unicodeStr += '⠠';
        cells.push({ isSpace: false, char: '⠠', dots: [6], bn: 'বড় হাত' });
        formulas.push('[6]');
      }

      const lower = ch.toLowerCase();
      const meta = this.charToBraille[lower];
      if (meta) {
        unicodeStr += meta.unicode;
        cells.push({ isSpace: false, char: ch, dots: meta.dots, bn: meta.bn || '' });
        formulas.push(`[${meta.dots.join('-')}]`);
      } else {
        unicodeStr += '⠿';
        cells.push({ isSpace: false, char: ch, dots: [1, 2, 3, 4, 5, 6], bn: '–' });
        formulas.push('[?]');
      }
    }

    return { unicodeStr, cells, formulas };
  }
};
