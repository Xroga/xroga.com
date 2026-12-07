const prefixUnit = /^(?:rs\.?|pkr|inr|usd|aed|sar|eur|gbp|\$|€|£|₹)$/i;
const moneyUnit = /^(?:rs\.?|pkr|inr|usd|aed|sar|eur|gbp|cad|aud|try|jpy|\$|€|£|₹|dollars?|euros?|pounds?|rupees?|dirhams?)(?:\b|\/|$)/i;
const SUPER: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const RADIX: Record<string, [number, string]> = { hex: [16, '0x'], binary: [2, '0b'], octal: [8, '0o'] };

/** A number as a reader should see it: money to the cent, science to its real digits, never rounded away to zero. */
export function formatNumber(value: number, unit = '', locale?: string): string {
  if (Object.is(value, -0) || Math.abs(value) < 1e-300) value = 0;
  const size = Math.abs(value);
  if (value && (size < 1e-4 || size >= 1e15)) {
    const [digits = '', power = ''] = value.toExponential(6).split('e');
    return Number(digits) + ' × 10' + [...String(Number(power))].map(c => SUPER[c]).join('');
  }
  const options = moneyUnit.test(unit) ? { maximumFractionDigits: 2 } : size >= 1000 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: Number.isInteger(value) ? 15 : 7 };
  return new Intl.NumberFormat(locale, options).format(value);
}

export function shownResult(value: number, unit: string): string {
  const kind = unit.trim().toLowerCase();
  if (kind === 'date') return new Date(Math.round(value) * 86_400_000).toISOString().slice(0, 10);
  const radix = Object.hasOwn(RADIX, kind) ? RADIX[kind] : undefined;
  if (radix && Number.isSafeInteger(value)) return (value < 0 ? '-' : '') + radix[1] + Math.abs(value).toString(radix[0]).toUpperCase();
  const text = formatNumber(value, unit);
  if (!unit) return text;
  return prefixUnit.test(unit) ? unit + (/^[$€£₹]$/.test(unit) ? '' : ' ') + text : text + (unit === '%' ? '%' : ' ' + unit);
}
