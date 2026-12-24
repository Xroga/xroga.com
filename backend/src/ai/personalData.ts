/**
 * Columns of an attached table that hold personal data, told by the values themselves: a number counts as a card or an
 * identity number only when its own check digits are right in nearly every row, so order numbers and codes do not.
 * Checked here, in the process that already holds the rows; nothing is sent anywhere and no value is written to a log.
 */
type Cell = string | number | null;
export interface PersonalColumn { column: number; name: string; what: string; /** Harmful in itself when others read it, so it is never put whole into an app. */ grave: boolean }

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

/** `named` is what a column must be called when its values alone could be something else. */
const KINDS: ReadonlyArray<{ what: string; grave: boolean; shape: RegExp; valid?: (bare: string) => boolean; named?: RegExp }> = [
  { what: 'payment card numbers', grave: true, shape: /^[2-6]\d{12,18}$/, valid: (v) => varied(v) && luhn(v) },
  { what: 'bank account numbers (IBAN)', grave: true, shape: /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/, valid: iban },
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
  { what: 'passport or identity numbers', grave: true, shape: /^[A-Z0-9]{6,20}$/, named: /passport|national.?id|identity.?(?:no|num)|tax.?id|driver.?s?.?licen[cs]e/i },
  { what: 'passwords', grave: true, shape: /^\S{4,200}$/, named: /^(?:user.?)?pass(?:word|wd|code)$/i },
];
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]{2,}$/, PHONE = /^\+?[\d\s().-]{7,20}$/;
const BY_NAME: ReadonlyArray<[RegExp, string]> = [[/^(?:date.?of.?birth|dob|birth.?(?:date|day))$/i, 'dates of birth'], [/^(?:home|street|postal|billing|shipping|delivery)?.?address(?:.?(?:line)?.?1)?$/i, 'addresses'],
  [/^(?:first|last|full|sur|family|given|customer|client|patient|employee|student|contact).?name$/i, 'names of people'], [/diagnos|medical|blood.?(?:type|group)|disabilit/i, 'health details'], [/^salary$|^(?:annual|monthly|base).?(?:salary|pay)$/i, 'pay']];

/** The share of the rows that must fit, so one odd value neither makes a column private nor hides that it is. */
const MOST = 0.8;

export function personalColumns(columns: readonly string[], rows: ReadonlyArray<readonly Cell[]>): PersonalColumn[] {
  const step = Math.max(1, Math.floor(rows.length / 1_000)), found: PersonalColumn[] = [];
  columns.forEach((name, column) => {
    const values: string[] = [];
    for (let i = 0; i < rows.length; i += step) { const value = rows[i]![column]; if (value !== null && value !== undefined && value !== '') values.push(String(value).trim()); }
    if (!values.length) return;
    const share = (fits: (value: string) => boolean) => values.filter(fits).length / values.length;
    const kind = KINDS.find(({ shape, valid, named }) => {
      const label = named?.test(name.replace(/_/g, ' ')) || named?.test(name);
      if (named && !label && !(shape.source.includes('(?!000') && share((value) => /^\d{3}-\d{2}-\d{4}$/.test(value)) >= MOST)) return false;
      // A handful of numbers can pass a check digit by chance.
      if (!named && values.length < 4 && !/card|iban|account|aadhaar|aadhar|pan|cpf|pesel|dni|nie|nric|national|identity|insurance|fiscal|tax/i.test(name)) return false;
      return share((value) => { const bare = shape.source.includes('\\S{4') ? value : value.toUpperCase().replace(/[\s.-]/g, ''); return shape.test(bare) && (!valid || valid(bare)); }) >= MOST;
    });
    if (kind) { found.push({ column, name, what: kind.what, grave: true }); return; }
    if (share((value) => EMAIL.test(value)) >= MOST) { found.push({ column, name, what: 'email addresses', grave: false }); return; }
    if (/phone|mobile|cell|whatsapp|\btel\b|contact.?(?:no|num)/i.test(name.replace(/_/g, ' ')) && share((value) => PHONE.test(value)) >= MOST) { found.push({ column, name, what: 'phone numbers', grave: false }); return; }
    const named = BY_NAME.find(([pattern]) => pattern.test(name.replace(/_/g, ' ')));
    if (named) found.push({ column, name, what: named[1], grave: false });
  });
  return found;
}

/** The rows with the grave columns covered but for their last characters, which is how a person knows one from another. */
export function coverPersonal<T extends Cell[]>(rows: readonly T[], found: readonly PersonalColumn[]): Cell[][] {
  const grave = found.filter((item) => item.grave);
  if (!grave.length) return rows as unknown as Cell[][];
  return rows.map((row) => {
    const out: Cell[] = [...row];
    for (const { column, what } of grave) { const value = out[column]; if (value !== null && value !== undefined && value !== '') out[column] = what === 'passwords' ? '••••' : `•••• ${String(value).replace(/[\s.-]/g, '').slice(-4)}`; }
    return out;
  });
}
