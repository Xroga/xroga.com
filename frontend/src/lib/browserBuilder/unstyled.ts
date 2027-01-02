/**
 * Pages whose markup asks for classes no stylesheet defines show as bare text and oversized pictures (a shoe site,
 * 2027-01-02: its home page's whole first screen). The browser raises no error for it, so it is read from the files.
 */
const FRAMEWORK = /tailwind|bootstrap|bulma|unocss|daisyui|<link\b[^>]*href=["']https?:\/\/(?!fonts\.)[^"']+\.css/i;
const named = (html: string) => [...new Set([...html.replace(/<script\b[\s\S]*?<\/script>/gi, '').matchAll(/\bclass=["']([^"'{}$<>]+)["']/g)]
  .flatMap((match) => match[1]!.split(/\s+/)).filter((name) => /^[A-Za-z_-][\w-]*$/.test(name)))];

export function unstyledPages(files: Record<string, string>): string[] {
  const entries = Object.entries(files);
  const sheets = entries.filter(([name]) => name.endsWith('.css')).map(([, body]) => body).join('\n');
  const scripts = entries.filter(([name]) => /\.(?:js|mjs)$/.test(name)).map(([, body]) => body).join('\n');
  return entries.flatMap(([name, body]) => {
    if (!name.endsWith('.html') || FRAMEWORK.test(body)) return [];
    const css = sheets + (body.match(/<style\b[\s\S]*?<\/style>/gi) ?? []).join('\n');
    const inline = (body.match(/<script\b[\s\S]*?<\/script>/gi) ?? []).join('\n');
    const used = named(body);
    const bare = used.filter((cls) => !new RegExp(`\\.${cls}(?![\\w-])`).test(css) && !new RegExp(`(?<![\\w-])${cls}(?![\\w-])`).test(scripts + inline));
    return bare.length >= 5 && bare.length * 4 >= used.length
      ? [`${name}: these classes are used but nothing styles them, so that part of the page shows unstyled: ${bare.slice(0, 20).join(', ')}. Add their rules to a stylesheet the page loads, laid out as the design intends.`]
      : [];
  }).slice(0, 12);
}
