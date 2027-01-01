'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- report payloads are read-only JSON from the admin API, shaped per report and rendered as text. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { fetchApiResponse } from '@/lib/api';
import SystemErrors from '../(shell)/admin/AdminPageClient';
import styles from './admin.module.css';

type Row = Record<string, any>;

const SECTIONS = [
  'Overview', 'Users', 'Live Activity', 'User Journeys', 'AI Analytics', 'Prompt Analytics', 'Feature Analytics', 'App Building',
  'Search Analytics', 'Plugins', 'Automations', 'API Usage', 'Costs', 'Retention', 'Product Insights', 'System Health', 'Audit Logs', 'Settings',
] as const;
type Section = (typeof SECTIONS)[number];
const slug = (section: string) => section.toLowerCase().replaceAll(' ', '-');
const RANGED: Section[] = ['Overview', 'User Journeys', 'AI Analytics', 'Prompt Analytics', 'Feature Analytics', 'App Building', 'Search Analytics', 'Automations', 'API Usage', 'Costs', 'Product Insights', 'System Health'];

const count = (value: unknown) => (value === null || value === undefined ? '—' : Number(value).toLocaleString('en-US'));
const usd = (value: unknown) => (value === null || value === undefined ? '—' : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);
const when = (value: unknown) => (value ? new Date(String(value)).toLocaleString() : '—');
const seconds = (value: unknown) => (value === null || value === undefined ? '—' : Number(value) < 1000 ? `${Math.round(Number(value))} ms` : Number(value) < 120_000 ? `${(Number(value) / 1000).toFixed(1)} s` : `${Math.round(Number(value) / 60_000)} min`);
const words = (value: unknown) => String(value ?? '—').replaceAll('_', ' ');
const share = (part: unknown, whole: unknown) => (Number(whole) > 0 ? `${Math.round((100 * Number(part)) / Number(whole))}%` : '—');
const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

async function call(apiUrl: string, path: string, init: RequestInit = {}) {
  const { data: { session } } = await createClient().auth.getSession();
  const response = await fetchApiResponse(`${apiUrl}/api/admin/insights${path}`, {
    ...init, signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', ...(session?.access_token ? { authorization: `Bearer ${session.access_token}` } : {}) },
  });
  const body = (await response.json().catch(() => ({}))) as Row;
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

/** Loads one report; refreshes on an interval only while the tab is visible. */
function useReport(apiUrl: string, path: string, refreshMs = 0) {
  const [state, setState] = useState<{ path: string; data?: any; at?: string; error?: string; loading: boolean }>({ path, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState((previous) => (previous.path === path ? { ...previous, loading: true } : { path, loading: true }));
    call(apiUrl, path).then(
      (body) => live && setState({ path, data: body.data, at: body.generatedAt, loading: false }),
      (error: Error) => live && setState({ path, error: error.message, loading: false }),
    );
    return () => { live = false; };
  }, [apiUrl, path, tick]);
  useEffect(() => {
    if (!refreshMs) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') setTick((t) => t + 1); }, refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // While the path is changing, the previous report must not be drawn with the new view's layout.
  return state.path === path ? { ...state, reload } : { loading: true, data: undefined, error: undefined, at: undefined, reload };
}

function Status({ report, children }: { report: ReturnType<typeof useReport>; children: (data: any) => React.ReactNode }) {
  if (report.error) return <p role="alert" className={styles.error}>{report.error} <button type="button" onClick={report.reload}>Try again</button></p>;
  if (report.data === undefined) return <p className={styles.muted}>Loading…</p>;
  return <>{children(report.data)}</>;
}

type Column = { key: string; label: string; format?: (value: any, row: Row) => React.ReactNode };
function Table({ title, columns, rows, empty, note }: { title?: string; columns: Column[]; rows: Row[]; empty: string; note?: string }) {
  return (
    <section className={styles.panel}>
      {title && <h3>{title}</h3>}
      {note && <p className={styles.muted}>{note}</p>}
      {rows.length === 0 ? <p className={styles.muted}>{empty}</p> : (
        <div className={styles.scroll}>
          <table>
            <thead><tr>{columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((row, index) => (
              <tr key={index}>{columns.map((c) => <td key={c.key}>{c.format ? c.format(row[c.key], row) : (row[c.key] ?? '—')}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Tiles({ items }: { items: Array<[string, string, string?]> }) {
  return (
    <dl className={styles.tiles}>
      {items.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <small>{note}</small>}</div>)}
    </dl>
  );
}

/** One series per chart, so the title names it and no legend is needed. */
function Chart({ title, rows, x, y, kind = 'line', format = count }: { title: string; rows: Row[]; x: string; y: string; kind?: 'line' | 'bar'; format?: (v: unknown) => string }) {
  const data = rows.map((row) => ({ [x]: row[x], [y]: Number(row[y] ?? 0) }));
  const empty = data.every((row) => !row[y]);
  const axis = { stroke: 'var(--console-muted)', fontSize: 11, tickLine: false };
  const tooltip = <Tooltip formatter={(value) => [format(value), title]} contentStyle={{ background: 'var(--console-panel)', border: '1px solid var(--console-line)', borderRadius: 8, color: 'var(--console-ink)' }} />;
  return (
    <figure className={styles.panel}>
      <figcaption>{title}</figcaption>
      {empty ? <p className={styles.muted}>Nothing recorded in this period.</p> : (
        <ResponsiveContainer width="100%" height={200}>
          {kind === 'line' ? (
            <LineChart data={data}><CartesianGrid stroke="var(--console-line)" vertical={false} /><XAxis dataKey={x} {...axis} minTickGap={32} /><YAxis {...axis} width={48} />{tooltip}<Line dataKey={y} stroke="var(--console-series)" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart>
          ) : (
            <BarChart data={data}><CartesianGrid stroke="var(--console-line)" vertical={false} /><XAxis dataKey={x} {...axis} minTickGap={8} /><YAxis {...axis} width={48} />{tooltip}<Bar dataKey={y} fill="var(--console-series)" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} /></BarChart>
          )}
        </ResponsiveContainer>
      )}
    </figure>
  );
}

const userLink = (id: string, open: (id: string) => void) => <button type="button" className={styles.link} onClick={() => open(id)} title={id}>{String(id).slice(0, 8)}</button>;

const featureColumns: Column[] = [
  { key: 'feature', label: 'Feature', format: words }, { key: 'users', label: 'People', format: count },
  { key: 'operations', label: 'Operations', format: count }, { key: 'succeeded', label: 'Succeeded', format: count },
  { key: 'failed', label: 'Failed', format: count }, { key: 'cancelled', label: 'Cancelled', format: count },
  { key: 'medianMs', label: 'Median time', format: seconds }, { key: 'repeatUsers', label: 'Repeat (2+ days)', format: (v, r) => `${count(v)} of ${count(r.everUsers)}` },
  { key: 'usedOnceUsers', label: 'One day only', format: (v, r) => `${count(v)} of ${count(r.maturedUsers)}` },
  { key: 'returningUsers', label: 'Users who return', format: (v, r) => share(v, r.everUsers) },
  { key: 'adoptionPercent', label: 'Adoption', format: (v) => (v === null ? '—' : `${v}%`) },
];

function Overview({ apiUrl, query }: { apiUrl: string; query: string }) {
  const report = useReport(apiUrl, `/overview${query}`, 60_000);
  return <Status report={report}>{({ totals: t, daily, features }) => (
    <>
      <Tiles items={[
        ['Registered users', count(t.registeredUsers)], ['New today', count(t.newToday)], ['Active today', count(t.activeToday)],
        ['Active, 7 days', count(t.activeWeek)], ['Active, 30 days', count(t.activeMonth)], ['Returned (2+ days)', count(t.returningUsers)],
        ['Have not returned', count(t.notReturned)], ['AI requests', count(t.aiRequests), 'in range'], ['Tokens', count(t.tokens), 'in range'],
        ['App builds', count(t.appBuilds), 'in range'], ['Searches', count(t.searches), 'in range'], ['Automation runs', count(t.automationRuns), 'in range'],
        ['Connected apps', count(t.connectedPlugins), 'now'], ['Failed AI requests', count(t.failedAiRequests), 'in range'],
        ['Estimated AI spend', usd(t.estimatedSpendUsd), 'metered by Xroga, not a bill'], ['Invoiced spend', usd(t.invoicedSpendUsd), 'from recorded invoices'],
      ]} />
      <div className={styles.grid}>
        <Chart title="Signups per day" rows={daily} x="day" y="signups" kind="bar" />
        <Chart title="Daily active users" rows={daily} x="day" y="dau" />
        <Chart title="Weekly active users (rolling 7 days)" rows={daily} x="day" y="wau" />
        <Chart title="Monthly active users (rolling 30 days)" rows={daily} x="day" y="mau" />
        <Chart title="Returning active users" rows={daily} x="day" y="returning" />
        <Chart title="AI requests" rows={daily} x="day" y="aiRequests" />
        <Chart title="Estimated spend" rows={daily} x="day" y="costUsd" format={usd} />
        <Chart title="Automation runs" rows={daily} x="day" y="automationRuns" kind="bar" />
        <Chart title="Operations by feature" rows={features.map((f: Row) => ({ ...f, feature: words(f.feature) }))} x="feature" y="operations" kind="bar" />
      </div>
    </>
  )}</Status>;
}

function Profile({ apiUrl, id, close }: { apiUrl: string; id: string; close: () => void }) {
  const report = useReport(apiUrl, `/users/${id}`);
  return (
    <section className={styles.panel} aria-label="User profile">
      <button type="button" onClick={close}>← Back to all users</button>
      <Status report={report}>{({ user, timeline }) => !user ? <p className={styles.muted}>No account with this id.</p> : (
        <>
          <h3>{user.email}</h3>
          <p className={styles.muted}>{user.id}</p>
          <Tiles items={[
            ['Signed up', when(user.signedUpAt)], ['Last activity', when(user.lastActivityAt)], ['Status', user.status], ['Plan', user.plan],
            ['Active days', count(user.activeDays)], ['Open sessions', count(user.openSessions)], ['AI requests', count(user.aiRequests)],
            ['Tokens', count(user.tokens)], ['Estimated cost', usd(user.costUsd)], ['App builds', count(user.appBuilds)],
            ['Searches', count(user.searches)], ['Automation runs', count(user.automationRuns)], ['Connected apps', count(user.plugins)], ['Features used', count(user.featuresUsed)],
          ]} />
          <Table title="Timeline (newest 200)" empty="No recorded activity." rows={timeline} columns={[
            { key: 'at', label: 'Time', format: when }, { key: 'type', label: 'Event', format: words }, { key: 'feature', label: 'Feature', format: words },
            { key: 'status', label: 'Status', format: words }, { key: 'durationMs', label: 'Duration', format: seconds }, { key: 'ref', label: 'Request id' },
          ]} />
        </>
      )}</Status>
    </section>
  );
}

function Users({ apiUrl, open }: { apiUrl: string; open: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('signup');
  const [offset, setOffset] = useState(0);
  const query = new URLSearchParams({ filter, sort, limit: '25', offset: String(offset) });
  if (search) query.set('search', search);
  const report = useReport(apiUrl, `/users?${query}`);
  return (
    <>
      <form className={styles.filters} onSubmit={(e) => { e.preventDefault(); setSearch(typed.trim()); setOffset(0); }}>
        <input type="search" aria-label="Search by email or user id" placeholder="Email or user id" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit">Search</button>
        <select aria-label="Filter users" value={filter} onChange={(e) => { setFilter(e.target.value); setOffset(0); }}>
          <option value="all">All users</option><option value="new">New (7 days)</option><option value="returning">Returning</option>
          <option value="active">Active (7 days)</option><option value="inactive">Inactive (30 days)</option><option value="never_used">Never used anything</option>
        </select>
        <select aria-label="Sort users" value={sort} onChange={(e) => { setSort(e.target.value); setOffset(0); }}>
          <option value="signup">Newest signup</option><option value="activity">Latest activity</option><option value="engaged">Most engaged</option>
          <option value="tokens">Most tokens</option><option value="cost">Highest cost</option>
        </select>
      </form>
      <Status report={report}>{({ rows, total }) => (
        <>
          <Table empty="No users match." rows={rows} columns={[
            { key: 'id', label: 'User', format: (v) => userLink(v, open) }, { key: 'email', label: 'Email' }, { key: 'signedUpAt', label: 'Signed up', format: when },
            { key: 'lastActivityAt', label: 'Last activity', format: when }, { key: 'status', label: 'Status' }, { key: 'plan', label: 'Plan' },
            { key: 'openSessions', label: 'Sessions', format: count }, { key: 'activeDays', label: 'Active days', format: count }, { key: 'aiRequests', label: 'AI requests', format: count },
            { key: 'tokens', label: 'Tokens', format: count }, { key: 'costUsd', label: 'Est. cost', format: usd }, { key: 'appBuilds', label: 'Builds', format: count },
            { key: 'searches', label: 'Searches', format: count }, { key: 'automationRuns', label: 'Automations', format: count }, { key: 'plugins', label: 'Apps', format: count },
            { key: 'featuresUsed', label: 'Features', format: count },
          ]} />
          <div className={styles.filters}>
            <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button>
            <span>{total === 0 ? '0' : `${offset + 1}–${Math.min(offset + 25, total)}`} of {count(total)}</span>
            <button type="button" disabled={offset + 25 >= total} onClick={() => setOffset(offset + 25)}>Next</button>
          </div>
        </>
      )}</Status>
    </>
  );
}

function Live({ apiUrl, open }: { apiUrl: string; open: (id: string) => void }) {
  const report = useReport(apiUrl, '/activity?limit=100', 10_000);
  return <Status report={report}>{(rows) => (
    <Table note={`Refreshes every 10 seconds. These are recorded actions; they do not show who is online now. Updated ${when(report.at)}.`} empty="No activity recorded yet." rows={rows} columns={[
      { key: 'at', label: 'Time', format: when }, { key: 'userId', label: 'User', format: (v) => userLink(v, open) }, { key: 'type', label: 'Event', format: words },
      { key: 'feature', label: 'Feature', format: words }, { key: 'status', label: 'Status', format: words }, { key: 'durationMs', label: 'Duration', format: seconds }, { key: 'ref', label: 'Request id' },
    ]} />
  )}</Status>;
}

function Journeys({ apiUrl, cohorts }: { apiUrl: string; cohorts: boolean }) {
  const report = useReport(apiUrl, '/retention?weeks=12');
  return <Status report={report}>{(data) => !cohorts ? (
    <>
      <Chart title="Signup funnel (all accounts)" rows={data.funnel} x="step" y="users" kind="bar" />
      <Table empty="No accounts yet." rows={data.funnel} columns={[{ key: 'step', label: 'Step' }, { key: 'users', label: 'Accounts', format: count }, { key: 'of', label: 'Of signups', format: (_v, r) => share(r.users, data.funnel[0]?.users) }]} />
      <Tiles items={[['Built an app', share(data.milestones.builtAnApp, data.milestones.users), `${count(data.milestones.builtAnApp)} accounts`], ['Connected an app', share(data.milestones.connectedAPlugin, data.milestones.users), `${count(data.milestones.connectedAPlugin)} accounts`]]} />
    </>
  ) : (
    <Table title="Weekly retention by signup week" note="Share of each week's signups that did something in the weeks after. A dash means the week has not started yet." empty="No signups in the last 12 weeks." rows={data.cohorts} columns={[
      { key: 'week', label: 'Signup week' }, { key: 'size', label: 'Signups', format: count },
      ...Array.from({ length: 12 }, (_, i) => ({ key: `w${i}`, label: `Week ${i}`, format: (_v: unknown, r: Row) => (r.active?.[i] === null || r.active?.[i] === undefined ? '—' : share(r.active[i], r.size)) })),
    ]} />
  )}</Status>;
}

function Ai({ apiUrl, query, view, open }: { apiUrl: string; query: string; view: 'ai' | 'api' | 'costs'; open: (id: string) => void }) {
  const report = useReport(apiUrl, `/ai${query}`);
  return <Status report={report}>{({ totals: t, models, errors, topUsers, daily, monthly, invoices }) => (
    <>
      {view === 'costs' ? (
        <>
          <Tiles items={[['Estimated spend', usd(t.costUsd), 'metered by Xroga from token counts and published rates'], ['Spent on unsuccessful calls', usd(t.unsuccessfulCostUsd), 'failed, cancelled or still open'],
            ['Cost per successful call', t.succeeded > 0 ? usd(t.costUsd / t.succeeded) : '—']]} />
          <div className={styles.grid}><Chart title="Estimated spend per day" rows={daily} x="day" y="costUsd" format={usd} /><Chart title="Estimated spend per month (12 months)" rows={monthly} x="month" y="costUsd" format={usd} kind="bar" /></div>
          <Table title="Cost per model route and feature" empty="No calls in this period." rows={models} columns={[{ key: 'route', label: 'Route' }, { key: 'feature', label: 'Feature' }, { key: 'requests', label: 'Calls', format: count }, { key: 'costUsd', label: 'Est. cost', format: usd }, { key: 'per', label: 'Per successful call', format: (_v, r) => (r.succeeded > 0 ? usd(r.costUsd / r.succeeded) : '—') }]} />
          <Table title="Cost per user (top 20)" empty="No calls in this period." rows={topUsers} columns={[{ key: 'userId', label: 'User', format: (v) => userLink(v, open) }, { key: 'requests', label: 'Calls', format: count }, { key: 'tokens', label: 'Tokens', format: count }, { key: 'costUsd', label: 'Est. cost', format: usd }]} />
          <Table title="Verified amounts from invoices" empty="No invoice recorded. Amounts above are estimates." rows={invoices} columns={[{ key: 'provider', label: 'Provider', format: words }, { key: 'periodStart', label: 'From' }, { key: 'periodEnd', label: 'To' }, { key: 'amountUsd', label: 'Amount', format: usd }, { key: 'reference', label: 'Invoice' }]} />
          <InvoiceForm apiUrl={apiUrl} saved={report.reload} />
        </>
      ) : (
        <>
          <Tiles items={[[view === 'api' ? 'Provider calls' : 'Requests', count(t.requests)], ['Succeeded', count(t.succeeded), share(t.succeeded, t.requests)], ['Failed', count(t.failed), share(t.failed, t.requests)],
            ['Cancelled', count(t.cancelled)], ['Still open', count(t.pending)], ['Input tokens', count(t.inputTokens)], ['Output tokens', count(t.outputTokens)],
            ['Median time', seconds(t.medianMs)], ['95th percentile', seconds(t.p95Ms)], ['Slowest counted', seconds(t.maxMs), 'calls over 10 minutes are left out'], ['Without reported usage', count(t.withoutReportedUsage)]]} />
          <div className={styles.grid}><Chart title="Requests per day" rows={daily} x="day" y="requests" /><Chart title="Tokens per day" rows={daily} x="day" y="tokens" /><Chart title="Failed requests per day" rows={daily} x="day" y="failed" kind="bar" /></div>
          <Table title="By model route" empty="No calls in this period." rows={models} columns={[{ key: 'route', label: 'Route' }, { key: 'feature', label: 'Feature' }, { key: 'requests', label: 'Calls', format: count }, { key: 'users', label: 'People', format: count }, { key: 'failed', label: 'Failed', format: count }, { key: 'inputTokens', label: 'Input', format: count }, { key: 'outputTokens', label: 'Output', format: count }, { key: 'medianMs', label: 'Median time', format: seconds }, { key: 'costUsd', label: 'Est. cost', format: usd }]} />
          <Table title="Errors and cancellations" empty="None recorded." rows={errors} columns={[{ key: 'category', label: 'Category', format: words }, { key: 'status', label: 'Counted as' }, { key: 'count', label: 'Calls', format: count }, { key: 'users', label: 'People', format: count }, { key: 'costUsd', label: 'Est. cost', format: usd }]} />
          <Table title="Heaviest users (top 20 by cost)" empty="No calls in this period." rows={topUsers} columns={[{ key: 'userId', label: 'User', format: (v) => userLink(v, open) }, { key: 'requests', label: 'Calls', format: count }, { key: 'tokens', label: 'Tokens', format: count }, { key: 'costUsd', label: 'Est. cost', format: usd }]} />
        </>
      )}
    </>
  )}</Status>;
}

function InvoiceForm({ apiUrl, saved }: { apiUrl: string; saved: () => void }) {
  const [message, setMessage] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    try {
      await call(apiUrl, '/costs', { method: 'POST', body: JSON.stringify({ ...values, amountUsd: Number(values.amountUsd) }) });
      setMessage('Invoice recorded.'); form.reset(); saved();
    } catch (error) { setMessage((error as Error).message); }
  }
  return (
    <form className={`${styles.panel} ${styles.filters}`} onSubmit={submit}>
      <h3>Record an invoice</h3>
      <select name="provider" aria-label="Provider">{['zurelay', 'google_cloud', 'vercel', 'supabase', 'cloudflare', 'azure', 'other'].map((p) => <option key={p} value={p}>{words(p)}</option>)}</select>
      <input name="periodStart" type="date" aria-label="Period start" required />
      <input name="periodEnd" type="date" aria-label="Period end" required />
      <input name="amountUsd" type="number" min="0" step="0.000001" aria-label="Amount in US dollars" placeholder="Amount USD" required />
      <input name="reference" aria-label="Invoice number" placeholder="Invoice number" maxLength={120} required />
      <button type="submit">Save</button>
      {message && <span role="status">{message}</span>}
    </form>
  );
}

function Features({ apiUrl, query, only }: { apiUrl: string; query: string; only?: string }) {
  const report = useReport(apiUrl, `/features${query}`);
  return <Status report={report}>{(rows: Row[]) => {
    const shown = only ? rows.filter((r) => r.feature === only) : rows;
    return (
      <>
        {!only && <Chart title="People per feature (ranking)" rows={rows.map((r) => ({ ...r, feature: words(r.feature) }))} x="feature" y="users" kind="bar" />}
        <Table empty="Nothing recorded for this period." rows={shown} columns={featureColumns} />
      </>
    );
  }}</Status>;
}

function Simple({ apiUrl, path, render }: { apiUrl: string; path: string; render: (data: any, reload: () => void) => React.ReactNode }) {
  const report = useReport(apiUrl, path);
  return <Status report={report}>{(data) => render(data, report.reload)}</Status>;
}

function Settings({ apiUrl }: { apiUrl: string }) {
  const [message, setMessage] = useState('');
  const send = async (target: string) => {
    setMessage('Sending…');
    try {
      const { data } = await call(apiUrl, '/export', { method: 'POST', body: JSON.stringify({ target }) });
      setMessage(data.error ? `${data.error}. ${data.sent} sent.` : `${data.sent} records sent${data.more ? '; more remain' : ''}.`);
    } catch (error) { setMessage((error as Error).message); }
  };
  return <Simple apiUrl={apiUrl} path="/settings" render={(data) => (
    <>
      <Table title="Administrators" note="To add one, set XROGA_ADMIN_EMAILS on both the API and the website, give the account the admin role, and have them turn on two-factor authentication." empty="" rows={data.administrators.map((email: string) => ({ email }))} columns={[{ key: 'email', label: 'Email' }]} />
      <section className={styles.panel}>
        <h3>External analytics (optional)</h3>
        <p className={styles.muted}>Off until keys are set on the API server. Sends internal user ids, model, tokens, cost and timing, from the first time you press send. No emails, prompts or answers.</p>
        {(['posthog', 'langfuse'] as const).map((target) => (
          <p key={target}>{target === 'posthog' ? 'PostHog' : 'Langfuse'}: {data.integrations[target] ? <button type="button" onClick={() => void send(target)}>Send new records</button> : 'not configured'}</p>
        ))}
        {message && <p role="status">{message}</p>}
      </section>
      <Table title="Model prices used for estimates" empty="" rows={data.prices} columns={[{ key: 'route', label: 'Route' }, { key: 'model', label: 'Model' }, { key: 'inputUsdPer1M', label: 'Input $/1M' }, { key: 'outputUsdPer1M', label: 'Output $/1M' }]} />
    </>
  )} />;
}

export default function AdminConsole({ apiUrl, email }: { apiUrl: string; email: string }) {
  const [section, setSection] = useState<Section>('Overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [profile, setProfile] = useState<string | null>(null);
  const [from, setFrom] = useState(() => isoDay(29));
  const [to, setTo] = useState(() => isoDay(0));
  const query = useMemo(() => `?from=${from}&to=${to}`, [from, to]);

  useEffect(() => {
    const fromHash = () => { setSection(SECTIONS.find((s) => `#${slug(s)}` === window.location.hash) ?? 'Overview'); setProfile(null); };
    fromHash();
    try { if (localStorage.getItem('xroga-admin-theme') === 'light') setTheme('light'); } catch { /* storage blocked */ }
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem('xroga-admin-theme', next); } catch { /* storage blocked */ }
  };
  const signOut = async () => { await createClient().auth.signOut(); window.location.assign('/auth/login'); };
  const open = setProfile;

  const body = () => {
    if (profile) return <Profile apiUrl={apiUrl} id={profile} close={() => setProfile(null)} />;
    switch (section) {
      case 'Overview': return <Overview apiUrl={apiUrl} query={query} />;
      case 'Users': return <Users apiUrl={apiUrl} open={open} />;
      case 'Live Activity': return <Live apiUrl={apiUrl} open={open} />;
      case 'User Journeys': return <Journeys apiUrl={apiUrl} cohorts={false} />;
      case 'Retention': return <Journeys apiUrl={apiUrl} cohorts />;
      case 'AI Analytics': return <Ai key="ai" apiUrl={apiUrl} query={query} view="ai" open={open} />;
      case 'API Usage': return <Ai key="api" apiUrl={apiUrl} query={query} view="api" open={open} />;
      case 'Costs': return <Ai key="costs" apiUrl={apiUrl} query={query} view="costs" open={open} />;
      case 'Feature Analytics': return <Features apiUrl={apiUrl} query={query} />;
      case 'App Building': return <Features apiUrl={apiUrl} query={query} only="app_building" />;
      case 'Search Analytics': return <Features apiUrl={apiUrl} query={query} only="search" />;
      case 'Prompt Analytics': return <Simple apiUrl={apiUrl} path={`/prompts${query}`} render={(rows) => (
        <>
          <Chart title="Conversations by category" rows={rows} x="category" y="count" kind="bar" />
          <Table note="Estimated by keyword matching on each conversation's first request, inside the database. Prompt text is never shown here. Token and latency figures are under AI Analytics." empty="No conversations in this period." rows={rows} columns={[{ key: 'category', label: 'Category' }, { key: 'count', label: 'Conversations', format: count }, { key: 'users', label: 'People', format: count }]} />
        </>
      )} />;
      case 'Plugins': return <Simple apiUrl={apiUrl} path="/plugins" render={(rows) => (
        <Table note="Apps connected now. Disconnections and per-app runs are not recorded yet, so they are not shown." empty="No connected apps." rows={rows} columns={[{ key: 'plugin', label: 'App' }, { key: 'connectedUsers', label: 'Connected people', format: count }, { key: 'newIn30Days', label: 'New in 30 days', format: count }, { key: 'firstConnectedAt', label: 'First connection', format: when }, { key: 'lastConnectedAt', label: 'Latest connection', format: when }]} />
      )} />;
      case 'Automations': return <Simple apiUrl={apiUrl} path={`/automations${query}`} render={(data) => (
        <>
          <Tiles items={[['Automations saved', count(data.rules.created)], ['Active', count(data.rules.active)], ['Never run', count(data.rules.neverRun)], ['People with one', count(data.rules.users)]]} />
          <Table title="Runs by outcome" empty="No runs in this period." rows={data.runs} columns={[{ key: 'status', label: 'Outcome', format: words }, { key: 'count', label: 'Runs', format: count }, { key: 'users', label: 'People', format: count }, { key: 'avgSeconds', label: 'Average seconds', format: count }]} />
          <Table title="Saved automations by type" empty="None saved." rows={data.byType} columns={[{ key: 'kind', label: 'Kind', format: words }, { key: 'schedule', label: 'Schedule', format: words }, { key: 'count', label: 'Saved', format: count }]} />
          <Table title="Runs by user" empty="No runs in this period." rows={data.byUser} columns={[{ key: 'userId', label: 'User', format: (v) => userLink(v, open) }, { key: 'runs', label: 'Runs', format: count }, { key: 'failed', label: 'Failed', format: count }]} />
        </>
      )} />;
      case 'Product Insights': return <Simple apiUrl={apiUrl} path={`/insights${query}`} render={(rows: Row[]) => rows.length === 0 ? <p className={styles.muted}>No finding meets the minimum counts in this period.</p> : (
        <div className={styles.grid}>{rows.map((i) => (
          <article key={i.finding + i.feature} className={styles.panel}>
            <h3>{i.finding}</h3>
            <p><b>{i.metrics}</b></p>
            <p className={styles.muted}>Feature: {words(i.feature)} · {count(i.affectedUsers)} people · confidence {i.confidence}</p>
            <p>{i.impact}</p>
            <p>{i.recommendation}</p>
          </article>
        ))}</div>
      )} />;
      case 'System Health': return (
        <>
          <Simple apiUrl={apiUrl} path={`/health${query}`} render={(data) => (
            <>
              <p className={styles.muted}>Records reach back to {when(data.recordsReachBackTo)}.</p>
              <Table title="Failures and stuck work by feature" empty="No operations in this period." rows={data.operations} columns={[{ key: 'feature', label: 'Feature', format: words }, { key: 'total', label: 'Operations', format: count }, { key: 'failed', label: 'Failed', format: count }, { key: 'rate', label: 'Failure rate', format: (_v, r) => share(r.failed, r.total) }, { key: 'stuck', label: 'Open over an hour', format: count }]} />
              <Table title="System errors by service" empty="No system errors recorded. That alone does not prove everything is healthy." rows={data.systemErrors} columns={[{ key: 'api', label: 'Service' }, { key: 'severity', label: 'Severity' }, { key: 'count', label: 'Errors', format: count }, { key: 'lastAt', label: 'Latest', format: when }]} />
            </>
          )} />
          <section className={styles.panel}><SystemErrors /></section>
        </>
      );
      case 'Audit Logs': return <Simple apiUrl={apiUrl} path="/audit?limit=200" render={(data) => (
        <Table note={`Newest ${data.rows.length} of ${count(data.total)}. Entries cannot be edited or deleted by the application.`} empty="No entries." rows={data.rows} columns={[{ key: 'created_at', label: 'Time', format: when }, { key: 'actor_id', label: 'Administrator' }, { key: 'action', label: 'Action', format: words }, { key: 'target_user_id', label: 'User viewed' }, { key: 'detail', label: 'Detail', format: (v) => (v && Object.keys(v).length ? JSON.stringify(v) : '—') }]} />
      )} />;
      case 'Settings': return <Settings apiUrl={apiUrl} />;
    }
  };

  return (
    // The site records sessions with Microsoft Clarity; masking keeps other people's emails out of those recordings.
    <div className={styles.console} data-theme={theme} data-clarity-mask="true">
      <nav className={styles.sidebar} aria-label="Admin sections">
        <strong>Xroga Admin</strong>
        {SECTIONS.map((s) => <a key={s} href={`#${slug(s)}`} aria-current={s === section ? 'page' : undefined} onClick={() => setProfile(null)}>{s}</a>)}
      </nav>
      <main className={styles.main}>
        <header className={styles.header}>
          <h2>{profile ? 'User profile' : section}</h2>
          {!profile && RANGED.includes(section) && (
            <div className={styles.filters}>
              <select aria-label="Date range preset" value="" onChange={(e) => { if (e.target.value) { setFrom(isoDay(Number(e.target.value))); setTo(isoDay(0)); } }}>
                <option value="">Range…</option><option value="0">Today</option><option value="6">7 days</option><option value="29">30 days</option><option value="89">90 days</option><option value="364">1 year</option>
              </select>
              <input type="date" aria-label="From (UTC)" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              <input type="date" aria-label="To (UTC)" value={to} min={from} max={isoDay(0)} onChange={(e) => e.target.value && setTo(e.target.value)} />
              <span className={styles.muted}>UTC</span>
            </div>
          )}
          <div className={styles.filters}>
            <span className={styles.muted}>{email}</span>
            <button type="button" onClick={toggle}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
            <button type="button" onClick={() => void signOut()}>Sign out</button>
          </div>
        </header>
        {body()}
      </main>
    </div>
  );
}
