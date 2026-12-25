/** A page's HTML as readable text, its relative links made whole so they can be followed like the links of a page read in a tab. */
export async function htmlPage(raw: string, base: string): Promise<{ title: string; text: string; html: string }> {
  const html = raw.replace(/(<a\s[^>]*href=["'])([^"'#][^"']*)(["'])/gi, (m, a: string, href: string, z: string) => {
    if (/^(?:https?:|mailto:|tel:|javascript:)/i.test(href)) return m;
    try {
      return a + new URL(href, base).href + z;
    } catch {
      return m;
    }
  });
  const { htmlToText } = await import('./office-read');
  return { html, text: htmlToText(html), title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, ' ').trim() ?? '' };
}
