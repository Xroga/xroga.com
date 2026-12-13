// Answers are drawn by the Workspace's own renderer, so the panel and the website show one presentation. That renderer
// builds React elements and never sets markup: raw HTML stays text, only web links are links, and a picture loads only
// from an address the server itself offered. Answers here can repeat what a visited page says, so a link whose words do
// not name its real host shows that host.
import { useLayoutEffect, useRef } from 'react';
import { AnswerOwnLinks, MarkdownBlocks, type OwnLink } from '@/components/native-openui/upstream/components/markdown';
import '@/components/native-openui/upstream/components/theme.css';
import '@/components/native-openui/upstream/components/components.css';
import '@/components/native-openui/surface.css';
import '@/styles/answerExperience.css';

/**
 * Whether the link's text already names its real host: the text is that host, or an address on it. Text that merely
 * contains the host ("paypal.com" for pal.com) does not count, so the host is shown.
 */
export function textNamesHost(text: string, host: string): boolean {
  const value = text.trim().toLowerCase().replace(/^www\./, '');
  const real = host.toLowerCase().replace(/^www\./, '');
  if (!value || !real) return false;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/.test(value) ? value : `https://${value}`).host.replace(/^www\./, '') === real;
  } catch {
    return false;
  }
}

const ownLink: OwnLink = (destination, label) => {
  let url: URL;
  try {
    url = new URL(destination);
  } catch {
    return null;
  }
  if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return null;
  const host = url.host;
  return {
    href: url.href,
    note: host && !textNamesHost(label, host) ? <span className="nb-link-host"> ({host})</span> : undefined,
  };
};

/** The panel is narrow: a table of three or more columns is read as one card per row, each value under its column's name. */
function labelTables(root: HTMLElement) {
  for (const table of root.querySelectorAll('table')) {
    const names = [...table.querySelectorAll('thead th')].map(cell => cell.textContent?.trim() ?? '');
    if (names.length < 3) continue;
    table.setAttribute('data-stack', '');
    for (const row of table.querySelectorAll('tbody tr')) [...row.children].forEach((cell, at) => cell.setAttribute('data-label', names[at] ?? ''));
  }
}

export function Markdown({ text }: { text: string }) {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (root.current) labelTables(root.current); });
  return (
    <section ref={root} className="xroga-native-openui" dir="auto">
      <div className="iui-markdown">
        <AnswerOwnLinks.Provider value={ownLink}>
          <MarkdownBlocks text={text} />
        </AnswerOwnLinks.Provider>
      </div>
    </section>
  );
}
