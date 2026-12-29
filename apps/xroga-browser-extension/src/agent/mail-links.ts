/** The addresses of a mailto link. It may name several, separated by commas, with percent codes (RFC 6068); one broken code must not lose the rest of the page (Crawlee's social extraction, Apache-2.0, does the same; written here). */
export function mailtoAddresses(href: string): string[] {
  return href.replace(/^mailto:/i, '').split('?')[0]!.split(',').map(part => {
    try { return decodeURIComponent(part).trim(); } catch { return part.trim(); }
  }).filter(e => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(e));
}
