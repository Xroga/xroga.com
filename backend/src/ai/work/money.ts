/** Money as whole cents (or fils, or yen): amounts are added as whole numbers, so nothing is lost and parts always add up to their total. */
const digits = new Map<string, number>();
/** How many decimals a currency has: 2 for most, 0 for JPY, 3 for KWD. */
export function currencyDigits(currency = 'USD'): number {
  const code = currency.toUpperCase();
  let found = digits.get(code);
  if (found === undefined) {
    try { found = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2; }
    catch { throw new Error(`“${currency}” is not a currency code. Use one such as USD, EUR or PKR.`); }
    digits.set(code, found);
  }
  return found;
}
/** Half goes away from zero, and 1.005 counts as written and not as the computer stores it. */
export const roundWhole = (value: number): number => { const near = Number(Math.abs(value).toPrecision(15)); return Math.round(near) * (value < 0 ? -1 : 1) || 0; };
export function toMinor(amount: number | string, currency?: string): number {
  if (amount === undefined || amount === null) throw new Error('An amount is missing.');
  const text = typeof amount === 'number' ? amount : String(amount).trim().replace(/[\s,_]/g, '');
  const value = Number(text);
  if (text === '' || !Number.isFinite(value)) throw new Error(`“${amount}” is not an amount.`);
  const minor = roundWhole(value * 10 ** currencyDigits(currency));
  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);
  return minor;
}
export const fromMinor = (minor: number, currency?: string): number => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));
/** Shares a whole amount by weight; what is left over goes to the largest remainders, so the shares add up exactly. */
export function shareOut(total: number, weights: readonly number[]): number[] {
  if (!weights.length) return [];
  if (weights.some((weight) => !(weight >= 0))) throw new Error('A share cannot be negative.');
  const sum = weights.reduce((a, b) => a + b, 0), sign = total < 0 ? -1 : 1, whole = Math.abs(total);
  const exact = weights.map((weight) => (sum ? whole * (weight / sum) : whole / weights.length)), parts = exact.map((part) => Math.floor(Number(part.toPrecision(15))));
  let left = whole - parts.reduce((a, b) => a + b, 0);
  const order = exact.map((part, index) => [part - parts[index]!, index] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let at = 0; left > 0; at = (at + 1) % order.length, left -= 1) parts[order[at]![1]]! += 1;
  return parts.map((part) => part * sign || 0);
}
