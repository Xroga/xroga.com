import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState } from 'react';
import { CloseIcon } from '@src/ui/icons';
import { WORKSPACE_ORIGIN } from '@src/xroga/workspace';

type Plugin = { slug: string; name?: string; logo?: string; description?: string; toolsCount?: number; canConnect?: boolean;
  deprecated?: boolean; noAuth?: boolean; categories?: Array<{ name: string }> };
const ACCESS: Array<{ mode: Mode; label: string; help: string }> = [
  { mode: 'full_access', label: 'Full access', help: 'Reads and edits without asking. Sending, publishing, deleting and payments still ask.' },
  { mode: 'low_risk', label: 'Ask before changes', help: 'Reads on its own and asks before it changes anything.' },
  { mode: 'always_ask', label: 'Ask every time', help: 'Asks before reading or changing anything.' },
  { mode: 'read_only', label: 'Read only', help: 'Can look, but never changes anything in this app.' },
];

/** What Xroga may do in one connected app, chosen here so nobody has to open the Workspace for it. */
function AppAccess({ toolkit }: { toolkit: string }) {
  const [mode, setMode] = useState<Mode>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setMode(undefined);
    setFailed(false);
    void request('permission', { toolkit }).then(data => { if (current) setMode(data.mode); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [toolkit]);
  async function choose(next: Mode) {
    setSaving(true);
    setFailed(false);
    try {
      setMode((await request('setPermission', { toolkit, mode: next })).mode);
    } catch { setFailed(true); } finally { setSaving(false); }
  }
  return (
    <label className="block rounded-xl border border-nb-border bg-nb-bg p-3 text-xs">
      <span className="font-medium">What Xroga can do here</span>
      <select className="mt-2 w-full rounded-lg border border-nb-border bg-nb-bg px-2 py-2 text-sm" value={mode ?? ''} disabled={!mode || saving}
        onChange={event => void choose(event.target.value as Mode)}>
        {mode ? null : <option value="">{failed ? 'Unavailable' : 'Loading…'}</option>}
        {ACCESS.map(option => <option key={option.mode} value={option.mode}>{option.label}</option>)}
      </select>
      <span className="mt-1.5 block text-nb-muted" role="status">
        {failed ? 'Could not save or load this choice. Try again.' : saving ? 'Saving…' : ACCESS.find(option => option.mode === mode)?.help}
      </span>
    </label>
  );
}

const SHOWN = 6;
/** The app's abilities in plain names: no slugs, scopes or risk codes. */
function Abilities({ title, tools, app }: { title: string; tools: Tool[]; app: string }) {
  const [all, setAll] = useState(false);
  if (!tools.length) return null;
  const label = (tool: Tool) => {
    const words = (tool.name ?? tool.slug).replace(/_/g, ' ').trim();
    const plain = words.toLowerCase().startsWith(app.toLowerCase() + ' ') ? words.slice(app.length + 1) : words;
    const text = plain === plain.toUpperCase() ? plain.toLowerCase() : plain;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return (
    <section className="rounded-xl border border-nb-border bg-nb-bg p-3 text-xs">
      <h4 className="font-medium">{title} <span className="text-nb-muted">({tools.length})</span></h4>
      <ul className="mt-2 space-y-1.5">
        {(all ? tools : tools.slice(0, SHOWN)).map(tool => <li key={tool.slug} className="flex gap-2">
          <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-nb-accent" /><span>{label(tool)}</span>
        </li>)}
      </ul>
      {tools.length > SHOWN ? <button type="button" className="mt-2 font-medium text-nb-link hover:underline" onClick={() => setAll(value => !value)}>
        {all ? 'Show less' : 'Show all'}
      </button> : null}
    </section>
  );
}

// The logo comes only from the backend allowlist; a missing or failing image falls back to the first letter.
function PluginIcon({ plugin, size = 28 }: { plugin: { slug: string; name?: string; logo?: string }; size?: number }) {
  const [failed, setFailed] = useState(false);
  const letter = (plugin.name ?? plugin.slug).trim().charAt(0).toUpperCase() || '?';
  const box = { width: size, height: size } as const;
  return plugin.logo && !failed ? (
    <img src={plugin.logo} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer"
      onError={() => setFailed(true)} className="shrink-0 rounded-md bg-white object-contain p-0.5" style={box} />
  ) : (
    <span aria-hidden="true" style={box} className="flex shrink-0 items-center justify-center rounded-md bg-nb-surface text-xs font-semibold">{letter}</span>
  );
}

type Tool = { slug: string; name?: string; risk?: string; scopes?: string[] };
type Mode = 'always_ask' | 'read_only' | 'low_risk' | 'full_access';
type Reply = { error?: string; items?: Plugin[]; nextCursor?: string; tools?: Tool[]; redirectUrl?: string; mode?: Mode };

async function request(op: string, data: Record<string, string> = {}): Promise<Reply> {
  const value = await chrome.runtime.sendMessage({ type: 'xroga.browser.plugins.v1', op, ...data }) as Reply | undefined;
  if (!value || value.error) throw new Error(value?.error || 'The Xroga extension is reconnecting. Try again.');
  return value;
}

export function Plugins({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'discover' | 'connected'>('discover');
  const [items, setItems] = useState<Plugin[]>([]);
  const [connected, setConnected] = useState<Plugin[]>([]);
  const [selected, setSelected] = useState<Plugin>();
  const [details, setDetails] = useState<Tool[]>();
  const [cursor, setCursor] = useState('');
  const [loading, setLoading] = useState(false);
  const [connectionsChecked, setConnectionsChecked] = useState(false);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const [linkState, setLinkState] = useState<'opening' | 'pending'>();
  const [version, setVersion] = useState(0);
  const generation = useRef(0);
  const linkBusy = useRef(false);

  useEffect(() => {
    if (!open) return;
    setConnectionsChecked(false);
    setConnectionError('');
    let current = true;
    const refresh = () => void request('connected').then(
      data => {
        if (!current) return;
        setConnected((data.items ?? []).filter(item => !item.noAuth));
        setConnectionsChecked(true);
        setConnectionError('');
      },
      (failure: Error) => {
        if (!current) return;
        setConnected([]);
        setConnectionsChecked(false);
        setConnectionError(failure.message);
      },
    );
    refresh();
    window.addEventListener('focus', refresh);
    return () => { current = false; window.removeEventListener('focus', refresh); };
  }, [open, version]);

  useEffect(() => {
    if (!open) return;
    const current = ++generation.current;
    setLoading(true);
    setItems([]);
    setCursor('');
    setError('');
    const timer = window.setTimeout(() => void request('catalog', { search: query }).then(
      data => {
        if (current !== generation.current) return;
        setItems(data.items ?? []);
        setCursor(data.nextCursor ?? '');
        setLoading(false);
      },
      (failure: Error) => {
        if (current !== generation.current) return;
        setError(failure.message);
        setLoading(false);
      },
    ), query ? 220 : 0);
    const invalidate = () => { generation.current++; };
    return () => { window.clearTimeout(timer); invalidate(); };
  }, [open, query, version]);

  useEffect(() => {
    if (!open || !selected) return;
    let current = true;
    setDetails(undefined);
    setDetailsError('');
    setLinkState(undefined);
    void request('details', { toolkit: selected.slug }).then(
      data => { if (current) setDetails(data.tools ?? []); },
      (failure: Error) => { if (current) setDetailsError(failure.message); },
    );
    return () => { current = false; };
  }, [open, selected]);

  async function loadMore() {
    const current = generation.current;
    setLoading(true);
    try {
      const data = await request('catalog', { search: query, cursor });
      if (current !== generation.current) return;
      setItems(previous => [...new Map([...previous, ...(data.items ?? [])].map(item => [item.slug, item])).values()]);
      setCursor(data.nextCursor ?? '');
    } catch (failure) {
      if (current === generation.current) setError((failure as Error).message);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  async function connect(plugin: Plugin) {
    if (linkBusy.current || linkState) return;
    linkBusy.current = true;
    setLinkState('opening');
    setDetailsError('');
    try {
      const data = await request('link', { toolkit: plugin.slug });
      const url = new URL(data.redirectUrl ?? '');
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          url.hostname !== 'connect.composio.dev') throw new Error('Invalid authorization link.');
      await chrome.tabs.create({ url: url.href });
      setLinkState('pending');
    } catch (failure) {
      setDetailsError((failure as Error).message);
      setLinkState(undefined);
    } finally {
      linkBusy.current = false;
    }
  }

  const filtered = tab === 'discover' ? items : connected.filter(item =>
    (item.name ?? item.slug).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const isConnected = (item: Plugin) => connectionsChecked && connected.some(plugin => plugin.slug === item.slug);
  const button = 'rounded-lg border border-nb-border px-2.5 py-1.5 text-xs font-medium hover:bg-nb-surface disabled:opacity-50';
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Content className="fixed inset-0 z-30 flex min-w-0 flex-col gap-3 overflow-hidden bg-nb-canvas p-3 focus:outline-none">
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="text-xl font-semibold">Plugins</Dialog.Title>
            <Dialog.Close aria-label="Close plugins" className="rounded-lg p-2 hover:bg-nb-surface"><CloseIcon size={18} /></Dialog.Close>
          </div>
          <Dialog.Description className="text-xs text-nb-muted">Connect and use apps from your Xroga account.</Dialog.Description>
          {selected ? (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto break-words">
              <button type="button" className={button} onClick={() => setSelected(undefined)}>Back to plugins</button>
              <div className="flex items-center gap-3 rounded-xl border border-nb-border bg-nb-bg p-3">
                <PluginIcon plugin={selected} size={40} />
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold">{selected.name ?? selected.slug}</h3>
                  {isConnected(selected)
                    ? <span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-600"><span aria-hidden="true" className="size-2 rounded-full bg-green-600" />Connected</span>
                    : <span className="text-xs text-nb-muted">Not connected</span>}
                </div>
              </div>
              {selected.description ? <p className="text-sm text-nb-muted">{selected.description}</p> : null}
              {isConnected(selected) ? (
                <>
                  <AppAccess toolkit={selected.slug} />
                  <button type="button" className={button + ' w-full py-2'} onClick={() => void chrome.tabs.create({
                    url: new URL('/dashboard/integrations/' + encodeURIComponent(selected.slug), WORKSPACE_ORIGIN).href,
                  })}>Manage account</button>
                </>
              ) : selected.canConnect && !selected.deprecated && !selected.noAuth && connectionsChecked ? (
                <button type="button" className="w-full rounded-lg bg-nb-accent px-3 py-2.5 text-sm font-semibold text-white hover:bg-nb-accent-strong disabled:opacity-60"
                  disabled={!!linkState} onClick={() => void connect(selected)}>
                  {linkState === 'pending' ? 'Authorization opened' : linkState === 'opening' ? 'Opening authorization…' : 'Connect'}
                </button>
              ) : <p className="text-xs text-nb-muted">{selected.noAuth ? 'No account is needed for this app.' : connectionsChecked ? 'This app cannot be connected yet.' : 'Connection status unavailable.'}</p>}
              {linkState === 'pending' && !isConnected(selected) ? <p className="text-xs text-nb-muted">Finish authorization in Chrome, then return here. The connection updates by itself.</p> : null}
              {detailsError ? <p role="alert" className="text-xs text-nb-muted">{detailsError}</p> : null}
              {!details && !detailsError ? <p role="status" className="text-xs text-nb-muted">Loading what it can do…</p> : null}
              {details?.length ? <>
                <Abilities key={selected.slug + ':read'} title="Can read" app={selected.name ?? selected.slug} tools={details.filter(tool => tool.risk === 'read')} />
                <Abilities key={selected.slug + ':change'} title="Can make changes" app={selected.name ?? selected.slug} tools={details.filter(tool => tool.risk !== 'read')} />
              </> : details ? <p className="text-xs text-nb-muted">No details are available for this app.</p> : null}
            </div>
          ) : (
            <>
              <input type="search" value={query} maxLength={120} onChange={event => setQuery(event.target.value)}
                aria-label="Search plugins" placeholder="Search apps" className="rounded-lg border border-nb-border bg-nb-bg px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button + (tab === 'discover' ? ' border-nb-accent bg-nb-accent text-white hover:bg-nb-accent-strong' : '')} aria-pressed={tab === 'discover'} onClick={() => setTab('discover')}>Discover</button>
                <button type="button" className={button + (tab === 'connected' ? ' border-nb-accent bg-nb-accent text-white hover:bg-nb-accent-strong' : '')} aria-pressed={tab === 'connected'} onClick={() => setTab('connected')}>
                  Connected{connectionsChecked ? ' (' + connected.length + ')' : ''}
                </button>
                <button type="button" className={button} onClick={() => setVersion(value => value + 1)}>Refresh</button>
              </div>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
                {tab === 'connected' && !connectionsChecked ? <li role="status" className="text-xs text-nb-muted">{connectionError || 'Checking connections…'}</li> : null}
                {tab === 'discover' && error ? <li role="alert" className="text-xs text-nb-muted">{error}</li> : null}
                {tab === 'discover' && loading && !filtered.length ? <li role="status" className="text-xs text-nb-muted">Loading plugins…</li> : null}
                {filtered.map(item => <li key={item.slug}>
                  <button type="button" onClick={() => setSelected(item)} className="w-full min-w-0 rounded-lg border border-nb-border p-2.5 text-left hover:bg-nb-surface">
                    <span className="flex items-center gap-2.5">
                      <PluginIcon plugin={item} />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium">{item.name ?? item.slug}</span>
                        <span className={'text-xs ' + (isConnected(item) ? 'font-medium text-green-600' : 'text-nb-muted')}>{isConnected(item) ? 'Connected' : item.noAuth ? 'No account required'
                          : !connectionsChecked ? 'Connection unchecked' : item.canConnect ? 'Available to connect' : 'Catalog listing'}</span>
                        {item.categories?.[0] ? <span className="ml-2 text-xs text-nb-muted">{item.categories[0].name}</span> : null}
                      </span>
                    </span>
                  </button>
                </li>)}
                {!filtered.length && (tab === 'discover' ? !loading && !error : connectionsChecked) ? <li className="text-xs text-nb-muted">No matching plugins.</li> : null}
                {tab === 'discover' && cursor ? <li><button type="button" className={button} disabled={loading} onClick={() => void loadMore()}>Load more</button></li> : null}
              </ul>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
