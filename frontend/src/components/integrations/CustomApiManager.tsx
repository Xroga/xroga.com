'use client';

import { useCallback, useEffect, useState } from 'react';
import { Globe, KeyRound, Loader2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

import {
  CUSTOM_API_AUTH_CHOICES,
  customApi,
  customApiAbilities,
  customApiFields,
  customApiSecret,
  customApiSignInInput,
  type CustomApiAuthStyle,
  type CustomApiField,
  type SafeCustomApi,
} from '@/lib/customApi';

const field =
  'w-full rounded-token-sm border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-secondary)]';
const label = 'block text-xs font-semibold text-[var(--text-primary)]';
const hint = 'mt-1 text-[11px] leading-4 text-[var(--text-muted)]';

/**
 * Connect your own API (RFC-005). The person gives an address, an optional API description and their key; after that the
 * Workspace chat can use the API like a connected app. The key goes to the server once and is never shown again.
 */
/** Only a web page is opened, whatever the address says. */
function openSignIn(address: string) {
  const page = new URL(address);
  if (page.protocol !== 'https:') throw new Error('The sign-in page of this service is not safe to open.');
  window.location.assign(page.href);
}

export function CustomApiManager() {
  const [items, setItems] = useState<SafeCustomApi[] | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [specUrl, setSpecUrl] = useState('');
  const [specText, setSpecText] = useState('');
  const [authStyle, setAuthStyle] = useState<CustomApiAuthStyle>('bearer');
  const [authName, setAuthName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [moreKeys, setMoreKeys] = useState('');
  const [details, setDetails] = useState<Record<string, string | boolean>>({});

  const load = useCallback(async () => {
    try {
      const result = await customApi.list();
      setItems(result.items);
      setEnabled(result.enabled);
      setLoadFailed(false);
    } catch {
      // A failed load is not the same as the feature being off: say so and offer another try.
      setItems([]);
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const choice = CUSTOM_API_AUTH_CHOICES.find((item) => item.value === authStyle)!;
  const fields = customApiFields[authStyle] ?? [];
  const secret = customApiSecret(authStyle);
  /** A mailbox has no web address or description: the email address and the password are enough. */
  const mailbox = authStyle === 'mailbox';

  function input(one: CustomApiField) {
    const id = `custom-api-${one.name}`;
    const value = String(details[one.name] ?? '');
    const set = (next: string | boolean) => setDetails((now) => ({ ...now, [one.name]: next }));
    if (one.kind === 'check') {
      return (
        <label key={one.name} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
          <input type="checkbox" checked={details[one.name] === true} onChange={(e) => set(e.target.checked)} />
          {one.label}
        </label>
      );
    }
    return (
      <div key={one.name}>
        <label className={label} htmlFor={id}>{one.label}</label>
        {one.options ? (
          <select id={id} className={field} value={value || one.options[0]} onChange={(e) => set(e.target.value)}>
            {one.options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        ) : one.kind === 'lines' ? (
          <textarea id={id} spellCheck={false} autoComplete="off" className={`${field} h-20 font-mono text-[11px]`} value={value} onChange={(e) => set(e.target.value)} required={one.required} placeholder={one.placeholder} />
        ) : (
          <input id={id} autoComplete="off" type={/secret|sessionToken|^token$/i.test(one.name) ? 'password' : 'text'} className={field} value={value} onChange={(e) => set(e.target.value)} required={one.required} placeholder={one.placeholder} />
        )}
        {one.hint ? <p className={hint}>{one.hint}</p> : null}
      </div>
    );
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy('save');
    try {
      const result = await customApi.create({
        name: name.trim(),
        baseUrl: mailbox ? '' : baseUrl.trim(),
        ...(mailbox ? {} : specText.trim() ? { specText } : specUrl.trim() ? { specUrl: specUrl.trim() } : {}),
        authStyle,
        ...(choice.needsName ? { authName: authName.trim() } : {}),
        ...(authStyle !== 'none' && apiKey ? { apiKey } : {}),
        ...(moreKeys.trim() && !mailbox ? { moreKeys } : {}),
        ...customApiSignInInput(authStyle, details),
      });
      if (result.api.signInUrl) {
        // The service sends the person back to Xroga, which finishes the connection by itself.
        openSignIn(result.api.signInUrl);
        return;
      }
      if (result.api.keyRefused) toast.error(`${result.api.name} is saved, but it did not accept the key. Remove it and connect it again with the right key.`);
      else toast.success(`${result.api.name} is connected. Ask for it in the chat.`);
      setApiKey(''); setMoreKeys('');
      setName(''); setBaseUrl(''); setSpecUrl(''); setSpecText(''); setAuthName(''); setDetails({});
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not connect this API.');
    } finally {
      setBusy(null);
    }
  }

  async function signIn(api: SafeCustomApi) {
    if (busy) return;
    setBusy(api.id);
    try {
      openSignIn((await customApi.signIn(api.id)).signInUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open the sign-in page.');
      setBusy(null);
    }
  }

  async function remove(api: SafeCustomApi) {
    if (busy) return;
    if (!window.confirm(`Remove ${api.name}? Xroga deletes the saved key and can no longer use this API.`)) return;
    setBusy(api.id);
    try {
      await customApi.remove(api.id);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove this API.');
    } finally {
      setBusy(null);
    }
  }

  if (items === null) return null;
  if (loadFailed) {
    return (
      <section className="rounded-token-md border border-[var(--border-subtle)] p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Your own API or mailbox</h3>
        <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Your APIs could not be loaded just now.</p>
        <button type="button" onClick={() => void load()} className="mt-2 rounded-token-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]">Try again</button>
      </section>
    );
  }
  if (!enabled) {
    return (
      <section className="rounded-token-md border border-[var(--border-subtle)] p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Your own API or mailbox</h3>
        <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Connecting your own API is not switched on yet.</p>
      </section>
    );
  }

  return (
    <section className="rounded-token-md border border-[var(--border-subtle)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Your own API or mailbox</h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[var(--text-secondary)]">
            Connect any web API with your own key, or a mailbox at any email provider, then ask for it in the chat. Reading runs straight away. Changes follow your
            plugin permission; deleting, sending to others and sharing always ask first. Payment actions are not offered yet.
          </p>
        </div>
        {!open ? (
          <div className="flex shrink-0 gap-2">
            {([['Connect an API', 'bearer'], ['Connect a mailbox', 'mailbox']] as const).map(([words, style]) => (
              <button key={style} type="button" onClick={() => { setAuthStyle(style); setOpen(true); }}
                className="rounded-token-sm border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
                {words}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {open ? (
        <form onSubmit={save} className="mt-4 space-y-3">
          <div>
            <label className={label} htmlFor="custom-api-name">Name</label>
            <input id="custom-api-name" className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder={mailbox ? 'Work mail' : 'My Shop'} />
          </div>
          {mailbox ? null : (<>
          <div>
            <label className={label} htmlFor="custom-api-url">Address</label>
            <input id="custom-api-url" className={field} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required inputMode="url" placeholder="https://api.example.com/v1" />
            <p className={hint}>The start of every request. It must begin with https://.</p>
          </div>
          <div>
            <label className={label} htmlFor="custom-api-spec-url">API description (optional)</label>
            <input id="custom-api-spec-url" className={field} value={specUrl} onChange={(e) => setSpecUrl(e.target.value)} inputMode="url" placeholder="Link to an OpenAPI or Swagger file" />
            <textarea aria-label="Or paste the API description" className={`${field} mt-2 h-24 font-mono text-[11px]`} value={specText}
              onChange={(e) => setSpecText(e.target.value)} placeholder="…or paste it here (JSON or YAML)" />
            <p className={hint}>Leave this empty and Xroga looks for the description itself. If none is found, it can still read and change any path you name.</p>
          </div>
          </>)}
          <div>
            <label className={label} htmlFor="custom-api-auth">How Xroga signs in</label>
            <select id="custom-api-auth" className={field} value={authStyle} onChange={(e) => setAuthStyle(e.target.value as CustomApiAuthStyle)}>
              {CUSTOM_API_AUTH_CHOICES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          {choice.needsName ? (
            <div>
              <label className={label} htmlFor="custom-api-auth-name">{authStyle === 'header' ? 'Header name' : 'Parameter name'}</label>
              <input id="custom-api-auth-name" className={field} value={authName} onChange={(e) => setAuthName(e.target.value)} required maxLength={60}
                placeholder={authStyle === 'header' ? 'X-API-Key' : 'api_key'} />
            </div>
          ) : null}
          {fields.filter((one) => one.required).map(input)}
          {secret ? (
            <div>
              <label className={label} htmlFor="custom-api-key"><KeyRound className="mr-1 inline h-3 w-3" aria-hidden />{secret.label}{secret.optional ? ' (optional)' : ''}</label>
              {secret.severalLines ? (
                <textarea id="custom-api-key" autoComplete="off" spellCheck={false} className={`${field} h-24 font-mono text-[11px]`} value={apiKey} onChange={(e) => setApiKey(e.target.value)} required />
              ) : (
                <input id="custom-api-key" type="password" autoComplete="off" className={field} value={apiKey} onChange={(e) => setApiKey(e.target.value)} required={!secret.optional} />
              )}
              <p className={hint}>Saved encrypted. Xroga never shows it again, and the AI never sees it.</p>
            </div>
          ) : null}
          {fields.some((one) => !one.required) ? (
            <details key={authStyle} className="rounded-token-sm border border-[var(--border-subtle)] px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]">More details (optional)</summary>
              <div className="mt-3 space-y-3">{fields.filter((one) => !one.required).map(input)}</div>
            </details>
          ) : null}
          {mailbox ? null : (<div>
            <label className={label} htmlFor="custom-api-more-keys">Extra keys or headers (optional)</label>
            <textarea id="custom-api-more-keys" autoComplete="off" spellCheck={false} className={`${field} h-16 font-mono text-[11px]`} value={moreKeys}
              onChange={(e) => setMoreKeys(e.target.value)} placeholder={'X-App-Id: 12345\nversion=2024-07'} />
            <p className={hint}>For an API that wants more than one. One on each line: &ldquo;Name: value&rdquo; goes in a header, &ldquo;name=value&rdquo; in the address (and in the sign-in, for an API that asks for an audience). Saved encrypted too.</p>
          </div>)}
          <div className="flex gap-2">
            <button type="submit" disabled={busy === 'save'}
              className="inline-flex items-center gap-1.5 rounded-token-sm bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              {busy === 'save' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
              Connect
            </button>
            <button type="button" onClick={() => { setOpen(false); setApiKey(''); setMoreKeys(''); setDetails({}); }}
              className="rounded-token-sm border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {items.length ? (
        <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
          {items.map((api) => (
            <li key={api.id} className="flex items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <Globe className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">{api.name}</span>
                  <span className="block truncate text-[11px] text-[var(--text-muted)]">{api.host} · {api.needsSignIn ? 'Sign in to use it' : customApiAbilities(api)}</span>
                </span>
              </span>
              {api.authStyle === 'browser' ? (
                <button type="button" onClick={() => void signIn(api)} disabled={busy === api.id}
                  className="ml-auto shrink-0 rounded-token-sm border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-50">
                  {api.needsSignIn ? 'Sign in' : 'Sign in again'}
                </button>
              ) : null}
              <button type="button" onClick={() => void remove(api)} disabled={busy === api.id} aria-label={`Remove ${api.name}`}
                className="shrink-0 rounded-token-sm border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] disabled:opacity-50">
                {busy === api.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
