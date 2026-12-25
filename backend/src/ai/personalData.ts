/**
 * Columns of an attached table that hold personal data, told by the values themselves: a number counts as a card or an
 * identity number only when its own check digits are right in nearly every row, so order numbers and codes do not.
 * A number inside a note counts only in a form nothing else is written in, or with right check digits.
 * Checked here, in the process that already holds the rows; nothing is sent anywhere and no value is written to a log.
 */
type Cell = string | number | null;
export interface PersonalColumn { column: number; name: string; what: string; /** Harmful in itself when others read it, so it is never put whole into an app. */ grave: boolean; /** Only parts of a longer text, such as a note, are private. */ inText?: boolean }

const digits = (value: string) => Array.from(value, Number);
const luhn = (value: string) => digits(value).reverse().reduce((sum, digit, i) => sum + (i % 2 ? (digit > 4 ? digit * 2 - 9 : digit * 2) : digit), 0) % 10 === 0;
const weighted = (value: string, weights: readonly number[]) => weights.reduce((sum, weight, i) => sum + weight * Number(value[i]), 0);
const realDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= 31;
const varied = (value: string) => new Set(value).size > 1;
/** The check used by India's Aadhaar numbers (Verhoeff's, over the symmetries of a pentagon). */
function verhoeff(value: string): boolean {
  const turn = (a: number, b: number) => (a < 5 ? (b < 5 ? (a + b) % 5 : 5 + (a + b) % 5) : b < 5 ? 5 + (a - b + 5) % 5 : (a - b + 5) % 5);
  const swap = (digit: number, times: number) => { for (let i = 0; i < times; i += 1) digit = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4][digit]!; return digit; };
  return digits(value).reverse().reduce((sum, digit, i) => turn(sum, swap(digit, i % 8)), 0) === 0;
}
function iban(value: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  let rest = 0;
  for (const letter of value.slice(4) + value.slice(0, 4)) rest = Number(`${rest}${Number.parseInt(letter, 36)}`) % 97;
  return rest === 1;
}
function cpf(value: string): boolean {
  const check = (length: number) => { const rest = (weighted(value, Array.from({ length }, (_, i) => length + 1 - i)) * 10) % 11; return (rest === 10 ? 0 : rest) === Number(value[length]); };
  return varied(value) && check(9) && check(10);
}

/** The German tax number's check (ISO 7064, 11 and 10). */
function elevenTen(value: string): boolean {
  let product = 10;
  for (const digit of digits(value.slice(0, -1))) product = (((digit + product) % 10 || 10) * 2) % 11;
  return (11 - product) % 10 === Number(value.at(-1));
}
/** The check digit of passports and identity cards that a machine reads (ICAO 9303). */
const machineRead = (value: string) => Array.from(value.slice(0, -1), (letter) => Number.parseInt(letter, 36)).reduce((sum, number, i) => sum + number * [7, 3, 1][i % 3]!, 0) % 10 === Number(value.at(-1));
/** The sum of the digits of each product, used by German insurance numbers. */
const crossed = (value: string, weights: readonly number[]) => weights.reduce((sum, weight, i) => { const product = weight * Number(value[i]); return sum + Math.floor(product / 10) + (product % 10); }, 0) % 10;
const letterNumber = (letter: string) => String(letter.charCodeAt(0) - 64).padStart(2, '0');
/** What the last digit of a number must be when 11 less the rest gives it; 10 is never given out. */
const eleven = (value: string, weights: readonly number[]) => (11 - (weighted(value, weights) % 11)) % 11 === Number(value[weights.length]);

/** `named` is what a column must be called when its values alone could be something else. */
const KINDS: ReadonlyArray<{ what: string; grave: boolean; shape: RegExp; valid?: (bare: string) => boolean; named?: RegExp }> = [
  { what: 'payment card numbers', grave: true, shape: /^[2-6]\d{12,18}$/, valid: (v) => (CARD_BRAND.test(v) || /^(?:5[06-8]|6)/.test(v)) && varied(v) && luhn(v) },
  { what: 'bank account numbers (IBAN)', grave: true, shape: /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/, valid: iban },
  { what: 'French social security numbers', grave: true, shape: /^[1-8]\d{4}(?:\d{2}|2[AB])\d{8}$/, valid: (v) => 97 - (Number(v.slice(0, 13).replace('A', '0').replace('B', '0')) - (v[6] === 'A' ? 1_000_000 : v[6] === 'B' ? 2_000_000 : 0)) % 97 === Number(v.slice(13)) },
  { what: 'Chinese identity numbers', grave: true, shape: /^[1-9]\d{5}(?:19|20)\d{9}[\dX]$/, valid: (v) => realDay(Number(v.slice(10, 12)), Number(v.slice(12, 14))) && '10X98765432'[weighted(v, [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]) % 11] === v[17] },
  { what: 'Mexican CURP numbers', grave: true, shape: /^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z0-9]\d$/, valid: (v) => realDay(Number(v.slice(6, 8)), Number(v.slice(8, 10))) },
  { what: 'German pension insurance numbers', grave: true, shape: /^\d{8}[A-Z]\d{3}$/, valid: (v) => crossed(v.slice(0, 8) + letterNumber(v[8]!) + v.slice(9, 11), [2, 1, 2, 5, 7, 1, 2, 1, 2, 1, 2, 1]) === Number(v[11]) },
  { what: 'German health insurance numbers', grave: true, shape: /^[A-Z]\d{9}$/, valid: (v) => crossed(letterNumber(v[0]!) + v.slice(1, 9), [1, 2, 1, 2, 1, 2, 1, 2, 1, 2]) === Number(v[9]) },
  { what: 'German tax numbers', grave: true, shape: /^[1-9]\d{10}$/, valid: (v) => new Set(v.slice(0, 10)).size < 10 && elevenTen(v) },
  { what: 'Turkish identity numbers', grave: true, shape: /^[1-9]\d{10}$/, valid: (v) => (((weighted(v, [7, 0, 7, 0, 7, 0, 7, 0, 7]) - weighted(v, [0, 1, 0, 1, 0, 1, 0, 1])) % 10) + 10) % 10 === Number(v[9]) && digits(v.slice(0, 10)).reduce((a, b) => a + b) % 10 === Number(v[10]) },
  { what: 'Thai identity numbers', grave: true, shape: /^[1-8]\d{12}$/, valid: (v) => varied(v) && (11 - (weighted(v, [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) % 11)) % 10 === Number(v[12]) },
  { what: 'Korean resident numbers', grave: true, shape: /^\d{6}[1-8]\d{6}$/, valid: (v) => realDay(Number(v.slice(2, 4)), Number(v.slice(4, 6))) && (11 - (weighted(v, [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5]) % 11)) % 10 === Number(v[12]) },
  // Numbers given out since October 2020 have no check digit, so there the name of the column decides.
  { what: 'Korean resident numbers', grave: true, shape: /^\d{6}[1-8]\d{6}$/, named: /\brrn\b|\bfrn\b|resident.?reg|주민등록|외국인등록/i, valid: (v) => realDay(Number(v.slice(2, 4)), Number(v.slice(4, 6))) },
  { what: 'Finnish identity codes', grave: true, shape: /^\d{6}[+A-FU-Y]?\d{3}[0-9A-FHJ-NPR-Y]$/, valid: (v) => realDay(Number(v.slice(2, 4)), Number(v.slice(0, 2))) && '0123456789ABCDEFHJKLMNPRSTUVWXY'[Number(v.slice(0, 6) + v.slice(-4, -1)) % 31] === v.at(-1) },
  { what: 'Swedish identity numbers', grave: true, shape: /^(?:19|20)?\d{6}\+?\d{4}$/, valid: (v) => { const ten = v.replace('+', '').slice(-10); return realDay(Number(ten.slice(2, 4)), Number(ten.slice(4, 6)) % 60) && luhn(ten); } },
  { what: 'UK NHS numbers', grave: true, shape: /^\d{10}$/, valid: (v) => varied(v) && eleven(v, [10, 9, 8, 7, 6, 5, 4, 3, 2]) },
  { what: 'UK driving licence numbers', grave: true, shape: /^[A-Z]{1,5}9{0,4}\d(?:0[1-9]|1[0-2]|5[1-9]|6[0-2])(?:0[1-9]|[12]\d|3[01])\d[A-Z9]{2}[A-Z0-9][A-Z]{2}$/, valid: (v) => v.length === 16 },
  { what: 'US Medicare numbers', grave: true, shape: /^[1-9][AC-HJKMNP-RT-Y][0-9AC-HJKMNP-RT-Y]\d[AC-HJKMNP-RT-Y][0-9AC-HJKMNP-RT-Y]\d[AC-HJKMNP-RT-Y]{2}\d{2}$/ },
  { what: 'US taxpayer numbers', grave: true, shape: /^9\d{2}(?:5\d|6[0-5]|7\d|8[0-8]|9[0-24-9])\d{4}$/, named: /itin|tax/i },
  { what: 'Canadian social insurance numbers', grave: true, shape: /^[1-79]\d{8}$/, valid: luhn, named: /\bsin\b|social.?ins|\bnas\b|assurance.?sociale/i },
  { what: 'Australian tax file numbers', grave: true, shape: /^\d{9}$/, valid: (v) => varied(v) && weighted(v, [1, 4, 3, 7, 5, 8, 6, 9, 10]) % 11 === 0, named: /\btfn\b|tax.?file/i },
  { what: 'Australian Medicare numbers', grave: true, shape: /^[2-6]\d{9,10}$/, valid: (v) => weighted(v, [1, 3, 7, 9, 1, 3, 7, 9]) % 10 === Number(v[8]), named: /medicare/i },
  { what: 'Dutch citizen numbers', grave: true, shape: /^\d{8,9}$/, valid: (v) => { const nine = v.padStart(9, '0'); return varied(nine) && (((weighted(nine, [9, 8, 7, 6, 5, 4, 3, 2]) - Number(nine[8])) % 11) + 11) % 11 === 0; }, named: /\bbsn\b|burgerservice/i },
  { what: 'Nigerian identity numbers', grave: true, shape: /^\d{11}$/, valid: (v) => varied(v) && verhoeff(v), named: /\bnin\b|national.?id/i },
  { what: 'Pakistani identity numbers', grave: true, shape: /^[1-7]\d{12}$/, named: /cnic|\bnic\b|nadra|national.?id/i },
  { what: 'Indonesian identity numbers', grave: true, shape: /^\d{16}$/, named: /\bnik\b|\bktp\b/i },
  { what: 'Philippine identity numbers', grave: true, shape: /^\d{9,12}$/, named: /umid|\bcrn\b|philhealth|pag.?ibig|\bsss\b/i },
  { what: 'Indian voter numbers', grave: true, shape: /^[A-Z]{3}\d{7}$/, named: /voter|epic/i },
  { what: 'German identity card or passport numbers', grave: true, shape: /^[CFGHJKLMNPRTVWXYZ][CFGHJKLMNPRTVWXYZ0-9]{7}\d$/, valid: (v) => /[A-Z].*\d/.test(v) && machineRead(v), named: /ausweis|reisepass|passport|pass.?(?:nr|nummer)/i },
  { what: 'bank account numbers', grave: true, shape: /^\d{6,18}$/, named: /bank.*(?:acc|konto)|(?:checking|savings).?acc|kontonummer|account.?number.*bank/i },
  { what: 'US social security numbers', grave: true, shape: /^(?!000|666|9)\d{3}(?!00)\d{2}(?!0000)\d{4}$/, named: /ssn|social.?sec/i },
  { what: 'Aadhaar numbers', grave: true, shape: /^[2-9]\d{11}$/, valid: verhoeff },
  { what: 'Indian PAN numbers', grave: true, shape: /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/ },
  { what: 'Brazilian CPF numbers', grave: true, shape: /^\d{11}$/, valid: cpf },
  { what: 'Polish PESEL numbers', grave: true, shape: /^\d{11}$/, valid: (v) => realDay(Number(v.slice(2, 4)) % 20, Number(v.slice(4, 6))) && weighted(v, [1, 3, 7, 9, 1, 3, 7, 9, 1, 3, 1]) % 10 === 0 },
  { what: 'South African identity numbers', grave: true, shape: /^\d{10}[01]\d{2}$/, valid: (v) => realDay(Number(v.slice(2, 4)), Number(v.slice(4, 6))) && luhn(v) },
  { what: 'Spanish DNI or NIE numbers', grave: true, shape: /^[XYZ\d]\d{7}[A-Z]$/, valid: (v) => 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(v.slice(0, -1).replace(/^[XYZ]/, (letter) => String('XYZ'.indexOf(letter)))) % 23] === v.at(-1) },
  { what: 'Italian tax codes', grave: true, shape: /^[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]$/ },
  { what: 'UK National Insurance numbers', grave: true, shape: /^(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/ },
  { what: 'Singapore NRIC numbers', grave: true, shape: /^[STFG]\d{7}[A-Z]$/, valid: (v) => (/[ST]/.test(v[0]!) ? 'JZIHGFEDCBA' : 'XWUTRQPNMLK')[(weighted(v.slice(1), [2, 7, 6, 5, 4, 3, 2]) + (/[TG]/.test(v[0]!) ? 4 : 0)) % 11] === v.at(-1) },
  { what: 'passport or identity numbers', grave: true, shape: /^[A-Z0-9]{6,20}$/, named: /passport|pasaporte|passaporto|reisepass|national.?id|identity.?(?:no|num|card)|carta.?d.?identit|tax.?id|driv(?:er|ing).?s?.?licen[cs]e|f[uü]hrerschein|patente|(?:member|subscriber|insurance|policy).?(?:id|no|num)|kimlik|dni\b/i },
  { what: 'passwords', grave: true, shape: /^\S{4,200}$/, named: /^(?:user.?)?pass(?:word|wd|code)$/i },
];
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]{2,}$/, PHONE = /^\+?[\d\s().-]{7,20}$/;
const BY_NAME: ReadonlyArray<[RegExp, string]> = [[/^(?:date.?of.?birth|dob|birth.?(?:date|day))$/i, 'dates of birth'], [/^(?:home|street|postal|billing|shipping|delivery)?.?address(?:.?(?:line)?.?1)?$/i, 'addresses'],
  [/^(?:first|last|full|sur|family|given|customer|client|patient|employee|student|contact).?name$/i, 'names of people'], [/diagnos|medical|blood.?(?:type|group)|disabilit/i, 'health details'], [/^(?:latitude|longitude|lat|lon|lng|geo.?location|gps)$/i, 'exact places'], [/licen[cs]e.?plate|number.?plate|vehicle.?reg|kennzeichen|^plaka$|^targa$/i, 'vehicle plates'], [/religio|ethnic|\brace\b|sexual|gender|political|union.?member/i, 'protected details'], [/^salary$|^(?:annual|monthly|base).?(?:salary|pay)$/i, 'pay']];

const ADDRESS = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$|^(?=.*:.*:)[0-9a-f:]{6,39}$/i;

/** A person's name in a note, told by the words that lead to one. A sign that names stand there, not a list of them. */
const PERSON = /(?:[Mm]y name is|[Mm]e llamo|[Mm]i nombre es|[Mm]eu nome é|[Mm]i chiamo|[Jj]e m['’]appelle|[Mm]ein Name ist|[Ii]ch hei(?:ß|ss)e)\s+\p{Lu}\p{L}+|(?<![\p{L}.])(?:Mr|Mrs|Ms|Mx|Dr|Herrn?|Frau|Sra?|Mme|Mlle|Shri|Smt)\.?\s+\p{Lu}\p{Ll}+(?![\p{L}])|(?<!\p{L})(?:[Ss]poke (?:to|with)|[Cc]alled by|[Rr]egards,?|[Ss]incerely,?|[Dd]ear|[Ss]igned(?: by)?|[Pp]atient|[Cc]ontact)\s+(?!Sir|Madam|Customer|Team|Support|All|Service|Hiring|Valued)\p{Lu}\p{Ll}+\s+(?!Team|Support|Service|Department|Customer|Office)\p{Lu}\p{Ll}+/u;
/** A street with its number, as it is written in several languages. */
const STREET = /(?<![\p{L}\d])\d{1,5}[A-Za-z]?\s+(?:\p{Lu}[\p{L}'’.-]*\s+){1,4}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Court|Ct|Crescent|Terrace|Parkway|Pkwy|Highway|Hwy|Marg|Nagar)(?![\p{L}])|(?<!\p{L})\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|platz|gasse|allee|straat|gatan)\s+\d{1,4}(?!\d)|(?<!\d)\d{1,4}(?:\s?(?:bis|ter))?,?\s+(?:rue|avenue|boulevard|chemin|impasse)\s+(?:d[eu]s?\s+(?:la\s+|l['’])?)?\p{Lu}|(?<!\p{L})(?:Calle|Avenida|Carrera|Rua|Via|Viale|Piazza|Corso)\s+(?:d[aeio]s?\s+)?\p{Lu}\p{L}+(?:\s+\p{L}+){0,3},?\s+(?:n[.ºo°]*\s*)?\d{1,4}(?!\d)/u;

/** A real card starts and ends where its brand says; ten in a hundred long numbers pass the check digit alone. */
const CARD_BRAND = /^(?:4\d{12}(?:\d{3}){0,2}|5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)\d{12}|3[47]\d{13}|3(?:0[0-5]|[68]\d)\d{11}|6(?:011|5\d\d|4[4-9]\d)\d{12}|35\d{14}|62\d{14,17})$/;
/** Private numbers inside a note or a comment: only forms that nothing else is written in, or whose check digits are right. */
const IN_TEXT: ReadonlyArray<{ what: string; find: RegExp; valid?: (bare: string) => boolean }> = [
  { what: 'payment card numbers', find: /(?<![\d.,-])\d(?:[ -]?\d){12,18}(?![\d-]|[.,]\d)/g, valid: (v) => CARD_BRAND.test(v) && varied(v) && luhn(v) },
  { what: 'bank account numbers (IBAN)', find: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, valid: iban },
  { what: 'US social security numbers', find: /(?<![\d-])(?!000|666|9)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\d-])/g },
  { what: 'Aadhaar numbers', find: /(?<![\d-])[2-9]\d{3}([ -])\d{4}\1\d{4}(?![ -]?\d)/g, valid: verhoeff },
  { what: 'Brazilian CPF numbers', find: /(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/g, valid: cpf },
  { what: 'Korean resident numbers', find: /(?<![\d-])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-[1-8]\d{6}(?![\d-])/g },
  { what: 'Pakistani identity numbers', find: /(?<![\d-])[1-7]\d{4}-\d{7}-\d(?![\d-])/g },
  { what: 'passwords', find: /(?<=\b(?:password|passwd|passcode|pwd)\s{0,2}(?:is|:|=)\s{0,2})[^\s"',;]{4,80}/gi },
];
/** Words before a long number that say it is something else. */
const OTHER_NUMBER = /(?<!card.{0,3})\b(?:order|invoice|ref|reference|tracking|parcel|ticket|shipment|serial|id|n[o°º]|number)\W{0,3}$|#$/i;
const MAY_HOLD = /\d(?:[ .-]?\d){8}|\b[A-Z]{2}\d\d ?[A-Z0-9]{4}|[Pp](?:ass|wd|ASS|WD)/;
const spare = (value: string) => value.replace(/[\s.-]/g, '');

/** A text with its private numbers covered but for their last four characters, and what they were. */
function coverText(text: string, kinds?: Set<string>): string {
  if (text.length < 11 || !MAY_HOLD.test(text)) return text;
  let out = text;
  for (const { what, find, valid } of IN_TEXT) out = out.replace(find, (whole: string, ...rest: unknown[]) => {
    let match = whole, bare = spare(whole);
    // The next word can look like the end of an account number, so shorter readings are tried too.
    while (valid && !valid(bare)) { const cut = what.includes('IBAN') ? match.lastIndexOf(' ') : -1; if (cut < 12) return whole; match = match.slice(0, cut); bare = spare(match); }
    // A cell that is only a number may be an order number; the column as a whole decides about those.
    if (what === 'payment card numbers' && (match === text.trim() || (!/[ -]/.test(match) && OTHER_NUMBER.test(out.slice(0, rest.find((item) => typeof item === 'number') as number).slice(-24))))) return whole;
    kinds?.add(what);
    return (what === 'passwords' ? '••••' : `•••• ${bare.slice(-4)}`) + whole.slice(match.length);
  });
  return out;
}

/** The share of the rows that must fit, so one odd value neither makes a column private nor hides that it is. */
const MOST = 0.8;

export function personalColumns(columns: readonly string[], rows: ReadonlyArray<readonly Cell[]>): PersonalColumn[] {
  const step = Math.max(1, Math.floor(rows.length / 1_000)), found: PersonalColumn[] = [];
  columns.forEach((name, column) => {
    const values: string[] = [];
    for (let i = 0; i < rows.length; i += step) { const value = rows[i]![column]; if (value !== null && value !== undefined && value !== '') values.push(String(value).trim()); }
    if (!values.length) return;
    const bares = values.map((value) => value.toUpperCase().replace(/[\s.-]/g, ''));
    const share = (fits: (value: string) => boolean) => values.filter(fits).length / values.length;
    const kind = KINDS.find(({ shape, valid, named }) => {
      const label = named?.test(name.replace(/_/g, ' ')) || named?.test(name);
      if (named && !label && !(shape.source.includes('(?!000') && share((value) => /^\d{3}-\d{2}-\d{4}$/.test(value)) >= MOST)) return false;
      // A handful of numbers can pass a check digit by chance.
      if (!named && values.length < 4 && !/card|iban|account|aadhaar|aadhar|pan|cpf|pesel|dni|nie|nric|national|identity|insurance|fiscal|tax/i.test(name)) return false;
      const read = shape.source.includes('\\S{4') ? values : bares;
      let fit = 0;
      // Stops as soon as too many rows do not fit, which for most kinds is at once.
      for (let i = 0; i < read.length; i += 1) { if (shape.test(read[i]!) && (!valid || valid(read[i]!))) fit += 1; else if (i + 1 - fit > read.length * (1 - MOST)) return false; }
      return fit / read.length >= MOST;
    });
    if (kind) { found.push({ column, name, what: kind.what, grave: true }); return; }
    // One private number in one note of thousands is still one too many, so here every row is read.
    const inside = new Set<string>();
    let mails = false, people = false, streets = false;
    for (const row of rows) { const value = row[column]; if (typeof value !== 'string' || value.length < 11) continue; coverText(value, inside); if (!mails && value.includes('@') && /\s/.test(value.trim())) mails = /(?:^|[\s<(:;,])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i.test(value); if (!people) people = PERSON.test(value.slice(0, 4_000)); if (!streets) streets = STREET.test(value.slice(0, 4_000)); }
    if (inside.size) { found.push({ column, name, what: `${[...inside].join(', ')} inside the text`, grave: true, inText: true }); return; }
    if (share((value) => EMAIL.test(value)) >= MOST) { found.push({ column, name, what: 'email addresses', grave: false }); return; }
    if (/phone|mobile|cell|whatsapp|\btel\b|contact.?(?:no|num)/i.test(name.replace(/_/g, ' ')) && share((value) => PHONE.test(value)) >= MOST) { found.push({ column, name, what: 'phone numbers', grave: false }); return; }
    const named = BY_NAME.find(([pattern]) => pattern.test(name.replace(/_/g, ' ')));
    if (named) { found.push({ column, name, what: named[1], grave: false }); return; }
    if (share((value) => ADDRESS.test(value)) >= MOST) { found.push({ column, name, what: 'internet addresses of people’s devices', grave: false }); return; }
    const told = [mails && 'email addresses', people && 'names of people', streets && 'street addresses'].filter(Boolean);
    if (told.length) found.push({ column, name, what: `${told.join(', ')} inside the text`, grave: false });
  });
  return found;
}

/** The rows with the grave columns covered but for their last characters, which is how a person knows one from another. */
export function coverPersonal<T extends Cell[]>(rows: readonly T[], found: readonly PersonalColumn[]): Cell[][] {
  const grave = found.filter((item) => item.grave);
  if (!grave.length) return rows as unknown as Cell[][];
  return rows.map((row) => {
    const out: Cell[] = [...row];
    for (const { column, what, inText } of grave) { const value = out[column]; if (inText) { if (typeof value === 'string') out[column] = coverText(value); } else if (value !== null && value !== undefined && value !== '') out[column] = what === 'passwords' ? '••••' : `•••• ${String(value).replace(/[\s.-]/g, '').slice(-4)}`; }
    return out;
  });
}
