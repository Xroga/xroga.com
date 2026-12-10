// Answers as sanitised Markdown. The renderer builds React elements and never sets markup: raw HTML is dropped, only
// http, https and mailto links survive and each shows its host, no bare address becomes a link, a remote image loads
// only when clicked, and a link opens in an ordinary tab outside the agent's group.
import { Children, isValidElement, useState } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { CircleDot, icons as lucideIcons } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { remarkAnswerMarks } from './answer-marks';
import { BRAND_MARKS } from './brand-marks';
import { t } from '@src/ui/i18n';

const SCHEMES = new Set(['http:', 'https:', 'mailto:']);

/** The address a link or image may use, or '' when its scheme is not allowed. */
export function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return SCHEMES.has(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

/** The host a link shows (a non-ASCII host in its punycode form, as URL gives it). */
export function linkHost(href: string): string {
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'mailto:' ? parsed.pathname : parsed.host;
  } catch {
    return '';
  }
}

function textOf(children: ReactNode): string {
  return Children.toArray(children)
    .map(child => {
      if (typeof child === 'string' || typeof child === 'number') return String(child);
      if (isValidElement<{ children?: ReactNode }>(child)) return textOf(child.props.children);
      return '';
    })
    .join('');
}

/** Whether a link's text is its own address: a bare address, which stays text. */
export function isBareAddress(text: string, href: string): boolean {
  const norm = (s: string) =>
    s
      .trim()
      .replace(/^mailto:/i, '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/$/, '');
  return norm(text).toLowerCase() === norm(href).toLowerCase();
}

/**
 * Whether the link's text already names its real host: the text is that host, or an address on it. Text that merely
 * contains the host ("paypal.com" for pal.com) does not count, so the host is shown.
 */
export function textNamesHost(text: string, host: string): boolean {
  const value = text.trim().toLowerCase();
  if (!value || !host) return false;
  if (value === host.toLowerCase()) return true;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/.test(value) ? value : `https://${value}`).host === host.toLowerCase();
  } catch {
    return false;
  }
}

function openOutside(href: string): void {
  if (globalThis.chrome?.tabs) void chrome.tabs.create({ url: href, active: true });
  else window.open(href, '_blank', 'noopener,noreferrer');
}

/** An answer's icon mark: a Lucide icon looked up by name on the device; a name this panel does not have shows a plain dot. */
function MarkIcon({ name, tone }: { name: string; tone?: string }) {
  const pascal = name.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  const Icon = (lucideIcons as Record<string, LucideIcon>)[pascal] ?? CircleDot;
  return (
    <span className="nb-mark" data-tone={tone || undefined}>
      <Icon aria-hidden="true" size={16} strokeWidth={2} />
    </span>
  );
}

/** The brand mark of a host, by exact domain or a subdomain of it ([hex, path] from the Simple Icons set, drawn on the device), or nothing. */
export function brandMarkFor(host: string): [string, string] | undefined {
  const name = host.replace(/^www./i, '').toLowerCase();
  if (Object.hasOwn(BRAND_MARKS, name)) return BRAND_MARKS[name];
  const parts = name.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (Object.hasOwn(BRAND_MARKS, parent)) return BRAND_MARKS[parent];
  }
  return undefined;
}

/** A source's mark, made on the device and never fetched: its brand's own mark when it has one, else its first letter on a colour taken from the host. */
function SiteMark({ host }: { host: string }) {
  const name = host.replace(/^www./i, '');
  const brand = brandMarkFor(host);
  if (brand) {
    const dark = /^(000000|ffffff|111111|0a0a0a)$/i.test(brand[0]);
    return (
      <span aria-hidden="true" className="nb-site-mark nb-site-brand">
        <svg viewBox="0 0 24 24" width="12" height="12" fill={dark ? '#111111' : `#${brand[0]}`}>
          <path d={brand[1]} />
        </svg>
      </span>
    );
  }
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span aria-hidden="true" className="nb-site-mark" style={{ background: `hsl(${hash} 55% 42%)` }}>
      {(name.match(/[a-z0-9]/i)?.[0] ?? '·').toUpperCase()}
    </span>
  );
}

function RemoteImage({ src, alt }: { src: string; alt: string }) {
  const [shown, setShown] = useState(false);
  if (shown) return <img src={src} alt={alt} className="max-w-full rounded" referrerPolicy="no-referrer" />;
  return (
    <button
      type="button"
      className="rounded border border-dashed border-nb-border px-2 py-1 font-sans text-xs text-nb-muted hover:bg-nb-surface"
      onClick={() => setShown(true)}>
      {t('markdown.showImage', { host: linkHost(src) })}
      {alt ? ` · ${alt}` : ''}
    </button>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="rounded px-1.5 py-0.5 font-sans text-xs text-nb-muted hover:bg-nb-surface"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}>
      {copied ? t('markdown.copied') : label}
    </button>
  );
}

/** Rows of a rendered table, from its cells' text, for Copy and Save as CSV. */
function tableRows(node: HTMLTableElement | null): string[][] {
  if (!node) return [];
  return [...node.rows].map(row => [...row.cells].map(cell => cell.innerText.trim()));
}

export function toCsv(rows: string[][]): string {
  return rows.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

function Table({ children }: { children?: ReactNode }) {
  const [node, setNode] = useState<HTMLTableElement | null>(null);
  const save = () => {
    const blob = new Blob([toCsv(tableRows(node))], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'table.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="my-4">
      <div className="nb-table-frame">
        <table ref={setNode} className="nb-table">
          {children}
        </table>
      </div>
      <div className="mt-1 flex gap-1 font-sans">
        <CopyButton
          text={tableRows(node)
            .map(r => r.join('\t'))
            .join('\n')}
          label={t('markdown.copy')}
        />
        <button
          type="button"
          className="rounded px-1.5 py-0.5 font-sans text-xs text-nb-muted hover:bg-nb-surface"
          onClick={save}>
          {t('markdown.saveCsv')}
        </button>
      </div>
    </div>
  );
}

const components: Components = {
  a({ href, children }) {
    const safe = href ? safeUrl(href) : '';
    const text = textOf(children);
    if (!safe || isBareAddress(text, safe)) return <span>{children}</span>;
    const host = linkHost(safe);
    // A short link is a source pill, as in the Workspace: a mark, the name, and the real host when the name does not say it. A long one stays a plain link.
    if (text.length <= 32 && host) {
      return (
        <a
          href={safe}
          rel="noopener noreferrer"
          title={safe}
          className="nb-pill"
          onClick={e => {
            e.preventDefault();
            openOutside(safe);
          }}>
          <SiteMark host={host} />
          <span className="nb-pill-text">{children}</span>
          {!textNamesHost(text, host) && !textNamesHost(text, host.replace(/^www./i, '')) ? <span className="nb-pill-host">{`(${host})`}</span> : null}
        </a>
      );
    }
    return (
      <a
        href={safe}
        rel="noopener noreferrer"
        className="text-nb-link underline decoration-nb-link/40 underline-offset-2 hover:decoration-nb-link"
        onClick={e => {
          e.preventDefault();
          openOutside(safe);
        }}>
        {children}
        {host && !textNamesHost(text, host) ? <span className="text-nb-muted"> ({host})</span> : null}
      </a>
    );
  },
  img({ src, alt }) {
    const safe = typeof src === 'string' ? safeUrl(src) : '';
    if (!safe) return <span>{alt ?? ''}</span>;
    return <RemoteImage src={safe} alt={alt ?? ''} />;
  },
  pre({ children }) {
    const code = textOf(children);
    // The language the answer named, shown in a header bar with Copy, as the Workspace's code blocks do.
    const className = isValidElement<{ className?: string }>(children) ? children.props.className : undefined;
    const language = /(?:^|s)language-([w+#.-]{1,24})/.exec(className ?? '')?.[1] ?? '';
    return (
      <div className="nb-code">
        <div className="nb-code-head">
          <span>{language}</span>
          <CopyButton text={code} label={t('markdown.copy')} />
        </div>
        <pre>{children}</pre>
      </div>
    );
  },
  table: Table,
  span({ node, children }) {
    const props = (node?.properties ?? {}) as Record<string, unknown>;
    const classes = Array.isArray(props.className) ? (props.className as string[]) : [];
    const tone = typeof props.dataTone === 'string' && props.dataTone ? props.dataTone : undefined;
    if (classes.includes('nb-mark') && typeof props.dataIcon === 'string') return <MarkIcon name={props.dataIcon} tone={tone} />;
    if (classes.includes('nb-badge')) return <span className="nb-badge" data-tone={tone}>{children}</span>;
    return <span>{children}</span>;
  },
  strong({ node, children }) {
    const accent = (node?.properties as Record<string, unknown> | undefined)?.dataAccent;
    return <strong data-accent={typeof accent === 'string' && accent ? accent : undefined}>{children}</strong>;
  },
};

const schema = {
  ...defaultSchema,
  // Ids and names would let answers clobber the panel's own; the default prefixes them, and nothing needs them.
  clobberPrefix: 'md-',
  protocols: { href: ['http', 'https', 'mailto'], src: ['http', 'https'] },
  // The answer marks (icons, badges, accents) are small elements made by remarkAnswerMarks; only these attributes survive, never markup from the text.
  attributes: {
    ...defaultSchema.attributes,
    span: [['className', 'nb-mark', 'nb-badge'], 'dataIcon', 'dataTone', 'dataLead'],
    strong: ['dataAccent'],
  },
};

export function Markdown({ text }: { text: string }) {
  return (
    <div className="nb-markdown">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkAnswerMarks]}
        rehypePlugins={[[rehypeSanitize, schema]]}
        urlTransform={url => safeUrl(url)}
        components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
