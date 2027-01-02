'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- report payloads are read-only JSON from the admin API, shaped per report and rendered as text. */

import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { fetchApiResponse } from '@/lib/api';
import styles from './admin.module.css';

export type Row = Record<string, any>;

export const count = (value: unknown) => (value === null || value === undefined ? '—' : Number(value).toLocaleString('en-US'));
export const usd = (value: unknown) => (value === null || value === undefined ? '—' : `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);
export const when = (value: unknown) => (value ? new Date(String(value)).toLocaleString() : '—');
export const seconds = (value: unknown) => (value === null || value === undefined ? '—' : Number(value) < 1000 ? `${Math.round(Number(value))} ms` : Number(value) < 120_000 ? `${(Number(value) / 1000).toFixed(1)} s` : `${Math.round(Number(value) / 60_000)} min`);
export const words = (value: unknown) => String(value ?? '—').replaceAll('_', ' ');
export const share = (part: unknown, whole: unknown) => (Number(whole) > 0 ? `${Math.round((100 * Number(part)) / Number(whole))}%` : '—');
export const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

export async function call(apiUrl: string, path: string, init: RequestInit = {}) {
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
export function useReport(apiUrl: string, path: string, refreshMs = 0) {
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

export function Status({ report, children }: { report: ReturnType<typeof useReport>; children: (data: any) => React.ReactNode }) {
  if (report.error) return <p role="alert" className={styles.error}>{report.error} <button type="button" onClick={report.reload}>Try again</button></p>;
  if (report.data === undefined) return <p className={styles.muted}>Loading…</p>;
  return <>{children(report.data)}</>;
}

export type Column = { key: string; label: string; format?: (value: any, row: Row) => React.ReactNode };
export function Table({ title, columns, rows, empty, note }: { title?: string; columns: Column[]; rows: Row[]; empty: string; note?: string }) {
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

export function Tiles({ items }: { items: Array<[string, string, string?]> }) {
  return (
    <dl className={styles.tiles}>
      {items.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <small>{note}</small>}</div>)}
    </dl>
  );
}

/** One series per chart, so the title names it and no legend is needed. */
export function Chart({ title, rows, x, y, kind = 'line', format = count }: { title: string; rows: Row[]; x: string; y: string; kind?: 'line' | 'bar'; format?: (v: unknown) => string }) {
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

export const userLink = (id: string, open: (id: string) => void) => <button type="button" className={styles.link} onClick={() => open(id)} title={id}>{String(id).slice(0, 8)}</button>;
