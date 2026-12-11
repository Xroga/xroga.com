/**
 * The project's own colours and fonts, changed everywhere at once without asking the model (the theme panel of visual
 * builders such as Onlook; the code is Xroga's own). A colour is changed in the stylesheets and pages that hold it.
 */
const STYLED = /\.(css|html)$/i;
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z_-])/gi;
const full = (hex: string) => {
  const value = hex.slice(1).toLowerCase();
  return '#' + (value.length < 5 ? value.replace(/./g, '$&$&') : value).slice(0, 6);
};
/** Only the colour part of a style rule or attribute is read, so a link such as href="#add" is never taken for a colour. */
const VALUE = /((?:^|[;{"'])\s*(?:--[\w-]+|color|background(?:-color|-image)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow)\s*:\s*)([^;{}"']+)/gim;

export function themeColors(files: Record<string, string>, limit = 8): string[] {
  const seen = new Map<string, number>();
  for (const [name, body] of Object.entries(files)) {
    if (!STYLED.test(name)) continue;
    for (const [, , value] of body.matchAll(VALUE)) for (const [hex] of value!.matchAll(HEX)) seen.set(full(hex), (seen.get(full(hex)) ?? 0) + 1);
  }
  return [...seen].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([hex]) => hex);
}

export function recolor(files: Record<string, string>, from: string, to: string): Record<string, string> | undefined {
  if (!/^#[0-9a-f]{6}$/i.test(to) || from.toLowerCase() === to.toLowerCase()) return;
  let changed = false;
  const next = Object.fromEntries(Object.entries(files).map(([name, body]) => {
    if (!STYLED.test(name)) return [name, body];
    const after = body.replace(VALUE, (_, head: string, value: string) => head + value.replace(HEX, (hex) => {
      if (full(hex) !== from.toLowerCase()) return hex;
      // See-through colours keep how see-through they are.
      const digits = hex.slice(1);
      return to + (digits.length === 8 ? digits.slice(6) : digits.length === 4 ? digits[3]!.repeat(2) : '');
    }));
    changed ||= after !== body;
    return [name, after];
  }));
  return changed ? next : undefined;
}

export const FONTS = {
  'Clean': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  'Classic': 'Georgia, "Times New Roman", serif',
  'Friendly': '"Trebuchet MS", "Segoe UI", Verdana, sans-serif',
  'Technical': 'ui-monospace, Consolas, "Courier New", monospace',
} as const;

const NOTE = '/* font chosen in the editor */';

/** One font for the whole page: a rule at the end of its stylesheet (or a style block), replaced when chosen again. */
export function refont(files: Record<string, string>, page: string, font: keyof typeof FONTS): Record<string, string> | undefined {
  const html = files[page];
  if (html === undefined || !FONTS[font]) return;
  const rule = `${NOTE}\nbody, body * { font-family: ${FONTS[font]} !important; }\n`;
  const place = (text: string) => text.includes(NOTE)
    ? text.replace(/\/\* font chosen in the editor \*\/\n[^\n]*\n?/, rule)
    : text.replace(/\n*$/, '\n\n') + rule;
  const linked = Array.from(html.matchAll(/<link\b[^>]*href=["']([^"':?#]+\.css)["']/gi), (match) => match[1]!.replace(/^\.?\//, '')).filter((name) => files[name] !== undefined).pop();
  if (linked) return { ...files, [linked]: place(files[linked]!) };
  if (html.includes(NOTE)) return { ...files, [page]: html.replace(/\/\* font chosen in the editor \*\/\n[^\n]*\n?/, rule) };
  return /<\/head>/i.test(html) ? { ...files, [page]: html.replace(/<\/head>/i, `<style>\n${rule}</style>\n</head>`) } : undefined;
}
