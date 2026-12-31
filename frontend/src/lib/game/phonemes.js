/**
 * Pronunciation for spoken lines in languages whose spelling follows their sound: spoken('नमस्ते', 'h') gives the
 * sounds (IPA) a voice reads. 'h' Hindi in Devanagari (spoken Urdu is written the same way here), 'e' Spanish,
 * 'i' Italian. Xroga's own rules.
 */
const HINDI_CONSONANTS = { क: 'k', ख: 'kʰ', ग: 'ɡ', घ: 'ɡʰ', ङ: 'ŋ', च: 'ʧ', छ: 'ʧʰ', ज: 'ʤ', झ: 'ʤʰ', ञ: 'ɲ', ट: 'ʈ', ठ: 'ʈʰ', ड: 'ɖ', ढ: 'ɖʰ', ण: 'ɳ', त: 't', थ: 'tʰ', द: 'd', ध: 'dʰ', न: 'n', प: 'p', फ: 'pʰ', ब: 'b', भ: 'bʰ', म: 'm', य: 'j', र: 'ɾ', ल: 'l', व: 'ʋ', श: 'ʃ', ष: 'ʂ', स: 's', ह: 'h', ळ: 'ɭ' };
/* The dot under a letter: the sounds Hindi took from Persian, Arabic and English. */
const HINDI_DOTTED = { क: 'q', ख: 'x', ग: 'ɣ', ज: 'z', ड: 'ɽ', ढ: 'ɽʰ', फ: 'f' };
const HINDI_VOWELS = { अ: 'ə', आ: 'aː', इ: 'ɪ', ई: 'iː', उ: 'ʊ', ऊ: 'uː', ऋ: 'ɾɪ', ए: 'eː', ऐ: 'ɛː', ओ: 'oː', औ: 'ɔː', ऑ: 'ɔ', ऍ: 'æ' };
const HINDI_SIGNS = { 'ा': 'aː', 'ि': 'ɪ', 'ी': 'iː', 'ु': 'ʊ', 'ू': 'uː', 'ृ': 'ɾɪ', 'े': 'eː', 'ै': 'ɛː', 'ो': 'oː', 'ौ': 'ɔː', 'ॉ': 'ɔ', 'ॅ': 'æ' };

function hindiWord(word) {
  // One entry per syllable: its consonant, its vowel, whether the vowel is nasal and whether it is only understood.
  const parts = [], letters = [...word.normalize('NFD')];
  for (let i = 0; i < letters.length; i += 1) {
    const letter = letters[i], last = parts[parts.length - 1];
    if (HINDI_CONSONANTS[letter]) {
      const dotted = letters[i + 1] === '़' && HINDI_DOTTED[letter];
      if (letters[i + 1] === '़') i += 1;
      parts.push({ c: dotted || HINDI_CONSONANTS[letter], v: 'ə', hidden: true });
    } else if (HINDI_SIGNS[letter] && last) { last.v = HINDI_SIGNS[letter]; last.hidden = false; }
    else if (letter === '्' && last) { last.v = ''; last.hidden = false; }
    else if (HINDI_VOWELS[letter]) parts.push({ c: '', v: HINDI_VOWELS[letter] });
    else if ((letter === 'ं' || letter === 'ँ') && last) { last.nasal = letter === 'ँ' ? 'vowel' : 'either'; }
    else if (letter === 'ः') parts.push({ c: 'h', v: '' });
  }
  // The unwritten vowel is not said at the end of a word, nor between two sounded syllables.
  const end = parts[parts.length - 1];
  if (parts.length > 1 && end.hidden && !end.nasal) end.v = '';
  for (let i = parts.length - 2; i > 0; i -= 1) {
    const here = parts[i];
    if (here.hidden && !here.nasal && here.v && parts[i - 1].v && !parts[i - 1].nasal && parts[i + 1].c && parts[i + 1].v) here.v = '';
  }
  return parts.map((part, i) => {
    let nasal = '';
    if (part.nasal) {
      const next = parts[i + 1]?.c?.[0] || '';
      const before = 'kɡqxɣ'.includes(next) && next ? 'ŋ' : 'pbm'.includes(next) && next ? 'm' : 'ʈɖ'.includes(next) && next ? 'ɳ' : 'ʧʤ'.includes(next) && next ? 'ɲ' : 'td'.includes(next) && next ? 'n' : '';
      return part.c + part.v + (part.nasal === 'vowel' || !before ? '̃' : before);
    }
    return part.c + part.v + nasal;
  }).join('');
}

function spanishWord(word) {
  let out = '';
  const w = word.toLowerCase();
  const soft = (c) => c !== undefined && 'eiéí'.includes(c);
  for (let i = 0; i < w.length; i += 1) {
    const c = w[i], next = w[i + 1];
    if (c === 'c' && next === 'h') { out += 'ʧ'; i += 1; }
    else if (c === 'l' && next === 'l') { out += 'ʝ'; i += 1; }
    else if (c === 'r' && next === 'r') { out += 'r'; i += 1; }
    else if (c === 'q' && next === 'u') { out += 'k'; i += 1; }
    else if (c === 'g' && next === 'u' && soft(w[i + 2])) { out += 'ɡ'; i += 1; }
    else if (c === 'c') out += soft(next) ? 's' : 'k';
    else if (c === 'g') out += soft(next) ? 'x' : 'ɡ';
    else if (c === 'j') out += 'x';
    else if (c === 'h') continue;
    else if (c === 'ñ') out += 'ɲ';
    else if (c === 'z') out += 's';
    else if (c === 'v') out += 'b';
    else if (c === 'y') out += next && 'aeiouáéíóú'.includes(next) ? 'ʝ' : 'i';
    else if (c === 'x') out += 'ks';
    else if (c === 'r') out += i === 0 ? 'r' : 'ɾ';
    else if ('áéíóú'.includes(c)) out += 'ˈ' + 'aeiou'['áéíóú'.indexOf(c)];
    else out += c === 'ü' ? 'w' : c;
  }
  return out;
}

function italianWord(word) {
  let out = '';
  const w = word.toLowerCase();
  const soft = (c) => c !== undefined && 'eièéì'.includes(c);
  const vowel = (c) => c !== undefined && 'aeiouàèéìòù'.includes(c);
  for (let i = 0; i < w.length; i += 1) {
    const c = w[i], next = w[i + 1];
    if (c === 'g' && next === 'l' && w[i + 2] === 'i') { out += 'ʎ'; i += vowel(w[i + 3]) ? 2 : 1; }
    else if (c === 'g' && next === 'n') { out += 'ɲ'; i += 1; }
    else if (c === 's' && next === 'c' && soft(w[i + 2])) { out += 'ʃ'; i += w[i + 2] === 'i' && vowel(w[i + 3]) ? 2 : 1; }
    else if ((c === 'c' || c === 'g') && next === 'h') { out += c === 'c' ? 'k' : 'ɡ'; i += 1; }
    else if ((c === 'c' || c === 'g') && soft(next)) { out += c === 'c' ? 'ʧ' : 'ʤ'; if (next === 'i' && vowel(w[i + 2])) i += 1; }
    else if (c === 'c' || c === 'q') out += 'k';
    else if (c === 'g') out += 'ɡ';
    else if (c === 'z') out += 'ts';
    else if (c === 'r') out += 'ɾ';
    else if (c === 'h') continue;
    else if ('àèéìòù'.includes(c)) out += 'ˈ' + 'aɛeiɔu'['àèéìòù'.indexOf(c)];
    else out += c;
  }
  return out;
}

const SPOKEN = { h: hindiWord, e: spanishWord, i: italianWord };

function spoken(words, language) {
  const say = SPOKEN[language];
  if (!say) throw new Error('No pronunciation rules for ' + language);
  return String(words).replace(/[।॥]/g, '.').replace(/[¿¡]/g, '')
    .replace(language === 'h' ? /[\u0900-\u097f]+/g : /\p{Letter}+/gu, (word) => say(word));
}

export { spoken };
