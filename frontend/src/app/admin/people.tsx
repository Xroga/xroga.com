'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- report payloads are read-only JSON from the admin API, shaped per report and rendered as text. */

import { useState } from 'react';
import styles from './admin.module.css';
import { call, Chart, count, isoDay, share, Status, Table, Tiles, userLink, useReport, when, words, type Row } from './shared';

const CATEGORIES = ['App building', 'Images and video', 'Automation', 'Coding', 'Research', 'Web search', 'Writing', 'Data analysis', 'Questions', 'Chat and other'];
const percent = (value: unknown) => (value === null || value === undefined ? '—' : `${value}%`);
const place = (city: unknown, country: unknown) => [city, country].filter(Boolean).join(', ') || '—';

function Pager({ offset, size, total, move }: { offset: number; size: number; total: number; move: (offset: number) => void }) {
  return (
    <div className={styles.filters}>
      <button type="button" disabled={offset === 0} onClick={() => move(Math.max(0, offset - size))}>Previous</button>
      <span>{total === 0 ? '0' : `${offset + 1}–${Math.min(offset + size, total)}`} of {count(total)}</span>
      <button type="button" disabled={offset + size >= total} onClick={() => move(offset + size)}>Next</button>
    </div>
  );
}

function Search({ label, submit, children }: { label: string; submit: (text: string) => void; children?: React.ReactNode }) {
  const [typed, setTyped] = useState('');
  return (
    <form className={styles.filters} onSubmit={(event) => { event.preventDefault(); submit(typed.trim()); }}>
      <input type="search" aria-label={label} placeholder={label} value={typed} maxLength={100} onChange={(event) => setTyped(event.target.value)} />
      <button type="submit">Search</button>
      {children}
    </form>
  );
}

function PromptList({ rows, open }: { rows: Row[]; open?: (id: string) => void }) {
  if (rows.length === 0) return <p className={styles.muted}>No saved prompts match.</p>;
  return (
    <>
      {rows.map((row, index) => (
        <article key={`${row.userId}-${row.at}-${index}`} className={styles.panel}>
          <p className={styles.muted}>
            {open ? <><button type="button" className={styles.link} onClick={() => open(row.userId)}>{row.email ?? String(row.userId).slice(0, 8)}</button> · </> : null}
            {when(row.at)} · {row.category} · {words(row.mode)} mode
          </p>
          <p className={styles.prompt}>{row.text}</p>
        </article>
      ))}
    </>
  );
}

export function AllPrompts({ apiUrl, query, open }: { apiUrl: string; query: string; open: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams(query.slice(1));
  params.set('limit', '50'); params.set('offset', String(offset));
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  const report = useReport(apiUrl, `/all-prompts?${params}`);
  return (
    <>
      <Search label="Search the words people typed" submit={(text) => { setSearch(text); setOffset(0); }}>
        <select aria-label="Category" value={category} onChange={(event) => { setCategory(event.target.value); setOffset(0); }}>
          <option value="">All categories</option>
          {CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </Search>
      <p className={styles.muted}>Newest first, from saved conversations. Keys, passwords and card numbers are hidden. Guest chats and deleted conversations are not here. Each view is written to the audit log.</p>
      <Status report={report}>{({ rows, total }) => (
        <>
          <PromptList rows={rows} open={open} />
          <Pager offset={offset} size={50} total={total} move={setOffset} />
        </>
      )}</Status>
    </>
  );
}

export function WhatUsersDo({ apiUrl, query, open }: { apiUrl: string; query: string; open: (id: string) => void }) {
  const report = useReport(apiUrl, `/usage-mix${query}`);
  return <Status report={report}>{({ totals, activities, categories, mainUse, people }) => (
    <>
      <Tiles items={[['Prompts', count(totals.prompts), 'in range'], ['People who typed one', count(totals.users)],
        ...activities.map((row: Row): [string, string, string] => [row.activity, percent(row.percent), `${count(row.prompts)} prompts, ${count(row.users)} people`])]} />
      <div className={styles.grid}>
        <Chart title="Share of all prompts by category (%)" rows={categories} x="category" y="percent" kind="bar" format={percent} />
        <Chart title="People by their main use" rows={mainUse} x="category" y="users" kind="bar" />
      </div>
      <Table title="All categories" note="Estimated from keywords in the first 500 characters of each prompt." empty="No prompts in this period." rows={categories} columns={[{ key: 'category', label: 'Category' }, { key: 'prompts', label: 'Prompts', format: count }, { key: 'percent', label: 'Share', format: percent }, { key: 'users', label: 'People', format: count }]} />
      <Table title="Each person's main use (200 most active)" empty="No prompts in this period." rows={people} columns={[{ key: 'userId', label: 'User', format: (value) => userLink(value, open) }, { key: 'email', label: 'Email' }, { key: 'prompts', label: 'Prompts', format: count }, { key: 'main', label: 'Mostly' }, { key: 'mainPercent', label: 'Of their prompts', format: percent }]} />
    </>
  )}</Status>;
}

export function UserDetails({ apiUrl, open }: { apiUrl: string; open: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ limit: '25', offset: String(offset) });
  if (search) params.set('search', search);
  const report = useReport(apiUrl, `/people?${params}`);
  return (
    <>
      <Search label="Name, email, phone or username" submit={(text) => { setSearch(text); setOffset(0); }} />
      <Status report={report}>{({ rows, total }) => (
        <>
          <Table note="Phone numbers are the ones people chose to add. Location is approximate (country and city from their connection)." empty="No users match." rows={rows} columns={[
            { key: 'id', label: 'User', format: (value) => userLink(value, open) }, { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
            { key: 'username', label: 'Username' }, { key: 'signInWith', label: 'Signed in with' }, { key: 'city', label: 'Location', format: (value, row) => place(value, row.country) },
            { key: 'source', label: 'Came from' }, { key: 'timezone', label: 'Time zone' }, { key: 'signedUpAt', label: 'Joined', format: when }, { key: 'lastSignInAt', label: 'Last sign-in', format: when },
          ]} />
          <Pager offset={offset} size={25} total={total} move={setOffset} />
        </>
      )}</Status>
    </>
  );
}

/** Shown on a person's profile: who they are, what they typed, and a message box to them. */
export function PersonCard({ apiUrl, id }: { apiUrl: string; id: string }) {
  const person = useReport(apiUrl, `/people?search=${id}&limit=1`);
  const prompts = useReport(apiUrl, `/all-prompts?user=${id}&from=${isoDay(364)}&to=${isoDay(0)}&limit=100`);
  return (
    <>
      <Status report={person}>{({ rows }) => {
        const user = rows[0];
        return !user ? null : <Tiles items={[
          ['Name', user.name ?? '—'], ['Phone', user.phone ?? '—'], ['Username', user.username ?? '—'], ['Signed in with', user.signInWith ?? '—'],
          ['Location now', place(user.city, user.country)], ['Location when joined', place(user.firstCity, user.firstCountry)],
          ['Came from', user.source, user.referrer ?? undefined], ['First page', user.landingPage ?? '—'], ['Campaign', user.campaign ?? '—'],
          ['Time zone', user.timezone ?? '—'], ['Language', user.language ?? '—'],
        ]} />;
      }}</Status>
      <MessageForm apiUrl={apiUrl} to={[id]} heading="Message this person" />
      <h3>Their prompts (newest 100 in the last year)</h3>
      <Status report={prompts}>{({ rows }) => <PromptList rows={rows} />}</Status>
    </>
  );
}

const newId = () => crypto.randomUUID();

function MessageForm({ apiUrl, to, heading, sent }: { apiUrl: string; to: string[] | 'all'; heading: string; sent?: () => void }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  // Kept until a send succeeds, so that trying again after a lost answer cannot deliver it twice.
  const [id, setId] = useState(newId);
  const who = to === 'all' ? 'every user' : `${to.length} ${to.length === 1 ? 'person' : 'people'}`;
  const ready = title.trim() && message.trim() && (to === 'all' || to.length > 0);

  async function send() {
    setBusy(true);
    try {
      const { sent: delivered } = await call(apiUrl, '/messages', { method: 'POST', body: JSON.stringify({ id, to, title, message, link }) });
      setStatus(`Sent to ${count(delivered)}.`); setTitle(''); setMessage(''); setLink(''); setId(newId()); sent?.();
    } catch (error) { setStatus((error as Error).message); }
    setBusy(false); setConfirming(false);
  }

  return (
    <form className={`${styles.panel} ${styles.compose}`} onSubmit={(event) => { event.preventDefault(); setStatus(''); setConfirming(true); }}>
      <h3>{heading}</h3>
      <input aria-label="Title" placeholder="Title" value={title} maxLength={120} required onChange={(event) => { setTitle(event.target.value); setConfirming(false); }} />
      <textarea aria-label="Message" placeholder="Your message" value={message} maxLength={2000} rows={4} required onChange={(event) => { setMessage(event.target.value); setConfirming(false); }} />
      <input aria-label="Link to a Xroga page (optional)" placeholder="Optional link to a Xroga page, for example /workspace" value={link} maxLength={300} onChange={(event) => setLink(event.target.value)} />
      <div className={styles.filters}>
        {confirming ? (
          <>
            <button type="button" disabled={busy} onClick={() => void send()}>{busy ? 'Sending…' : `Yes, send to ${who}`}</button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
          </>
        ) : <button type="submit" disabled={!ready}>Send to {who}</button>}
        {status && <span role="status">{status}</span>}
      </div>
    </form>
  );
}

export function Messages({ apiUrl }: { apiUrl: string }) {
  const [audience, setAudience] = useState<'all' | 'selected'>('selected');
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ limit: '10', offset: String(offset) });
  if (search) params.set('search', search);
  const people = useReport(apiUrl, `/people?${params}`);
  const history = useReport(apiUrl, '/messages');
  const ids = Object.keys(chosen);
  const toggle = (id: string, email: string) => setChosen((current) => {
    const next = { ...current };
    if (next[id]) delete next[id]; else next[id] = email;
    return next;
  });
  return (
    <>
      <p className={styles.muted}>Messages appear inside Xroga to signed-in users: in their notifications and as a card until they close it. No email is sent.</p>
      <div className={styles.filters}>
        <label><input type="radio" name="audience" checked={audience === 'selected'} onChange={() => setAudience('selected')} /> Selected people</label>
        <label><input type="radio" name="audience" checked={audience === 'all'} onChange={() => setAudience('all')} /> All users</label>
      </div>
      {audience === 'selected' && (
        <section className={styles.panel}>
          <Search label="Find people by name or email" submit={(text) => { setSearch(text); setOffset(0); }} />
          <Status report={people}>{({ rows, total }) => (
            <>
              {rows.map((row: Row) => (
                <label key={row.id} className={styles.pick}>
                  <input type="checkbox" checked={Boolean(chosen[row.id])} onChange={() => toggle(row.id, row.email)} /> {row.email} <span className={styles.muted}>{row.name ?? ''}</span>
                </label>
              ))}
              <Pager offset={offset} size={10} total={total} move={setOffset} />
            </>
          )}</Status>
          <p className={styles.muted}>{ids.length ? `Selected: ${Object.values(chosen).join(', ')}` : 'Nobody selected yet.'}</p>
        </section>
      )}
      <MessageForm key={audience} apiUrl={apiUrl} to={audience === 'all' ? 'all' : ids} heading={audience === 'all' ? 'Message all users' : 'Message the selected people'} sent={history.reload} />
      <Status report={history}>{(rows: Row[]) => (
        <Table title="Sent messages" empty="Nothing sent yet." rows={rows} columns={[{ key: 'sentAt', label: 'Sent', format: when }, { key: 'title', label: 'Title' }, { key: 'body', label: 'Message' }, { key: 'audience', label: 'To' }, { key: 'recipients', label: 'People', format: count }, { key: 'read', label: 'Read', format: (value, row) => `${count(value)} (${share(value, row.recipients)})` }]} />
      )}</Status>
    </>
  );
}

export function TrafficSources({ apiUrl, query }: { apiUrl: string; query: string }) {
  const report = useReport(apiUrl, `/sources${query}`);
  return <Status report={report}>{({ totals, sources, referrers, landingPages, countries, cities, signInMethods }) => (
    <>
      <Tiles items={[['Signups', count(totals.signups), 'in range'], ['With a recorded source', count(totals.tracked)], ['Started on the blog', count(totals.viaBlog)], ['Counting since', when(totals.trackingSince)]]} />
      <p className={styles.muted}>Sources are recorded from the day this was released. Accounts that joined earlier show as not recorded or joined before tracking; their sign-in method is still known.</p>
      <div className={styles.grid}>
        <Chart title="Signups by source" rows={sources} x="source" y="users" kind="bar" />
        <Chart title="Signups by sign-in method" rows={signInMethods} x="provider" y="users" kind="bar" />
      </div>
      <Table title="Sources" empty="No signups in this period." rows={sources} columns={[{ key: 'source', label: 'Source' }, { key: 'users', label: 'Signups', format: count }, { key: 'percent', label: 'Share', format: percent }, { key: 'returned', label: 'Came back on another day', format: count }]} />
      <Table title="Referring sites and campaigns" empty="None recorded." rows={referrers} columns={[{ key: 'referrer', label: 'Site' }, { key: 'utmSource', label: 'Campaign source' }, { key: 'campaign', label: 'Campaign' }, { key: 'users', label: 'Signups', format: count }]} />
      <Table title="First page they opened" empty="None recorded." rows={landingPages} columns={[{ key: 'page', label: 'Page' }, { key: 'users', label: 'Signups', format: count }]} />
      <div className={styles.grid}>
        <Table title="Countries" empty="None recorded." rows={countries} columns={[{ key: 'country', label: 'Country' }, { key: 'users', label: 'Users', format: count }]} />
        <Table title="Cities" empty="None recorded." rows={cities} columns={[{ key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 'users', label: 'Users', format: count }]} />
      </div>
    </>
  )}</Status>;
}
