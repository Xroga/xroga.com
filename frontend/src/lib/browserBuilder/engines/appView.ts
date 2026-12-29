/**
 * The screens of an app built from a definition (appData.ts): sign-in by role, home, tables, boards, calendar,
 * timeline, record pages, people, backups, and the public shop front, booking page and quiz. Text is only ever put in
 * as text, never as markup.
 */
import { priceCart } from '../../../../../backend/src/ai/work/orders';
import { createAppData, appSql, type AppData, type AppSpec, type Tile, type Field, type Kind, type Person, type Row, type State } from './appData';
import { serverConfig, serverFiles, serverSql, type ServerName } from './server';
import { markQuiz, readQuiz, shuffleFor, type Question } from '../../../../../backend/src/ai/work/learn';
import { h, type Child, type Props } from './dom';
import { calendarFile, createTill, letters, palette, paperForm, printDesigner, readPicture, reader, signature, timeline, type Kit } from './appMore';

const CSS = `
.xa{--bg:#f6f7f9;--card:#fff;--ink:#17202e;--soft:#526075;--line:#dde2ea;--accent:#2457d6;--on:#fff;--bad:#a3142b;font:16px/1.45 system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:100vh}
@media (prefers-color-scheme:dark){.xa:not([data-theme=light]){--bg:#0f141c;--card:#181f2b;--ink:#e8edf5;--soft:#a7b4c8;--line:#2c3647;--bad:#ff9aa8}}
.xa[data-theme=dark]{--bg:#0f141c;--card:#181f2b;--ink:#e8edf5;--soft:#a7b4c8;--line:#2c3647;--bad:#ff9aa8}
.xa *{box-sizing:border-box}.xa h1{font-size:1.4rem;margin:0}.xa h2{font-size:1.15rem;margin:0 0 .5rem}.xa h3{font-size:1rem;margin:1rem 0 .4rem}
.xa button,.xa input,.xa select,.xa textarea{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:.55rem .75rem;min-height:2.75rem;max-width:100%}
.xa input[type=checkbox],.xa input[type=radio]{min-height:0;width:1.25rem;height:1.25rem}
.xa button{cursor:pointer}.xa button:hover{border-color:var(--accent)}.xa .main-button{background:var(--accent);border-color:var(--accent);color:var(--on)}
.xa :focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.xa header{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;justify-content:space-between;padding:.75rem 1rem;background:var(--card);border-bottom:1px solid var(--line)}
.xa nav{display:flex;gap:.25rem;overflow-x:auto;padding:.5rem 1rem;background:var(--card);border-bottom:1px solid var(--line)}
.xa nav button{border-color:transparent;white-space:nowrap}.xa nav button[aria-current=page]{background:var(--accent);color:var(--on)}
.xa main{padding:1rem;max-width:80rem;margin:0 auto}.xa .row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-bottom:.75rem}.xa .grow{flex:1 1 12rem}
.xa .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1rem}.xa .grid{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))}
.xa .big{font-size:2rem;font-weight:700}.xa .soft{color:var(--soft)}.xa .bad{color:var(--bad)}
.xa table{width:100%;border-collapse:collapse;background:var(--card);border-radius:12px;overflow:hidden}.xa th,.xa td{text-align:start;padding:.5rem .75rem;border-bottom:1px solid var(--line);vertical-align:top}
.xa th button,.xa td .open{border:0;background:none;padding:.25rem 0;min-height:2rem;font-weight:600;text-align:start}.xa td .open{color:var(--accent);text-decoration:underline}
.xa .scroll{overflow-x:auto}.xa .board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(14rem,1fr);gap:.75rem;overflow-x:auto;align-items:start}
.xa .column{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:.5rem;min-height:8rem}.xa .ticket{border:1px solid var(--line);border-radius:8px;padding:.5rem;margin-top:.5rem;display:grid;gap:.35rem}
.xa .month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}.xa .day{background:var(--card);border:1px solid var(--line);min-height:5.5rem;padding:.2rem;font-size:.8rem;overflow:hidden}.xa .day button{min-height:1.6rem;padding:0 .3rem;font-size:.8rem;width:100%;text-align:start;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.xa .track{position:relative;height:2rem;background:var(--line);border-radius:6px}.xa .track button{position:absolute;top:0;min-height:2rem;background:var(--accent);color:var(--on);border:0;padding:0 .4rem;white-space:nowrap;overflow:hidden}
.xa .bar{height:.75rem;background:var(--accent);border-radius:4px;min-width:2px}
.xa dialog{border:1px solid var(--line);border-radius:14px;padding:1.25rem;width:min(40rem,96vw);max-height:92vh;background:var(--card);color:var(--ink)}.xa dialog::backdrop{background:rgba(0,0,0,.45)}
.xa label.field{display:grid;gap:.25rem;margin-bottom:.75rem;font-weight:600}.xa label.field>input,.xa label.field>select,.xa label.field>textarea{font-weight:400;width:100%}
.xa .toast{position:fixed;inset-inline:1rem;bottom:1rem;margin:0 auto;max-width:30rem;background:var(--ink);color:var(--bg);border-radius:10px;padding:.75rem 1rem;display:flex;gap:1rem;justify-content:space-between;align-items:center;z-index:5}
.xa .toast button{background:transparent;color:inherit}
@media (max-width:40rem){.xa table.stack thead{display:none}.xa table.stack tr{display:block;border-bottom:4px solid var(--bg)}.xa table.stack td{display:flex;gap:1rem;justify-content:space-between}.xa table.stack td::before{content:attr(data-label);color:var(--soft)}.xa .day{min-height:3rem}}
@media print{.xa header,.xa nav,.xa main{display:none}.xa dialog .row.screen{display:none}.xa dialog{border:0;width:100%;max-height:none;position:static;color:#000;background:#fff}.xa dialog button,.xa dialog .screen{display:none}.xa .paper{display:block}}
.xa .paper{display:none}
.xa .chip{display:inline-block;border-radius:99px;padding:0 .6rem;margin:0 .25rem .25rem 0;border:1px solid var(--line);background:hsl(var(--hue) 70% 50% / .18)}
.xa .lane{margin-bottom:1rem}.xa .picked{border-color:var(--accent)}
`;

export type AppOptions = {
  /** A Supabase client, for an app several people share. Without it everything is kept on this device. */
  // The client is the one the built app installs; it is not a dependency here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase?: any;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  /** The server functions deployed to that Supabase project: 'pay', 'send', 'lookup' add their buttons here. */
  server?: readonly ServerName[];
  /** More ways to sign in, turned on in the Supabase project: an emailed link, or another account. */
  signIn?: ReadonlyArray<'link' | 'google' | 'github' | 'azure' | 'apple' | 'facebook'>;
};

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120_000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createApp(target: Element | string, spec: AppSpec, options: AppOptions = {}) {
  const root = typeof target === 'string' ? document.querySelector(target)! : target;
  if (!document.getElementById('xroga-app-style')) document.head.append(h('style', { id: 'xroga-app-style' }, CSS));
  const slug = spec.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'app';
  const t = (text: string) => spec.words?.[text] ?? text;
  const client = options.supabase;
  const serves = (name: ServerName) => !!client && !!options.server?.includes(name);
  /** Calls a server function once what was just changed has reached the database. */
  const call = async (name: ServerName, body: unknown): Promise<Record<string, unknown> | undefined> => {
    await queue;
    const { data: answer, error } = await client.functions.invoke(name, { body });
    if (error || answer?.error) { toast(answer?.error ? String(answer.error) : t('The server did not answer.')); return undefined; }
    return answer;
  };
  const memory = new Map<string, string>();
  let storage: Pick<Storage, 'getItem' | 'setItem'> = options.storage ?? { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => { memory.set(key, value); } };
  if (!options.storage) { try { localStorage.getItem(slug); storage = localStorage; } catch { /* a sandboxed frame keeps it in memory */ } }

  const box = h('div', { class: 'xa', dir: spec.direction ?? 'ltr', lang: spec.language });
  if (spec.accent) box.style.setProperty('--accent', spec.accent);
  root.replaceChildren(box);
  const body = h('div'), dialog = h('dialog') as HTMLDialogElement, toastBox = h('div', { 'aria-live': 'polite', role: 'status' });
  box.append(body, dialog, toastBox);

  let toastTimer = 0;
  function toast(text: string, undo?: () => void) {
    clearTimeout(toastTimer);
    const close = () => toastBox.replaceChildren();
    toastBox.replaceChildren(h('div', { class: 'toast' }, h('span', {}, text), undo && h('button', { type: 'button', onclick: () => { undo(); close(); draw(); } }, t('Undo'))));
    toastTimer = setTimeout(close, 6000) as unknown as number;
  }

  // Keeping the data.
  let sent = new Map<string, string>(), queue = Promise.resolve();
  function keep(state: State) {
    if (!client) {
      try { storage.setItem(slug, JSON.stringify(state)); }
      catch { toast(t('This device is full: the last change is not saved. Remove large files or download a backup.')); }
      return;
    }
    const now = new Map<string, string>(), add: unknown[] = [], edit: Array<{ id: string; data: Row; kind: string }> = [];
    for (const [kind, rows] of Object.entries(state.records)) for (const row of rows) {
      const text = JSON.stringify(row);
      now.set(row.id, text);
      if (!sent.has(row.id)) add.push({ app: slug, kind, id: row.id, data: row });
      else if (sent.get(row.id) !== text) edit.push({ id: row.id, data: row, kind });
    }
    const gone = [...sent.keys()].filter((id) => !now.has(id));
    sent = now;
    queue = queue.then(async () => {
      const check = ({ error }: { error: { message: string } | null }) => { if (error) toast(`${t('Not saved')}: ${error.message}`); };
      if (add.length) check(await client.from('app_records').insert(add));
      for (const one of edit) check(await client.from('app_records').update({ data: one.data, updated: new Date().toISOString() }).eq('app', slug).eq('id', one.id));
      if (gone.length) check(await client.from('app_records').delete().eq('app', slug).in('id', gone));
    }).catch(() => toast(t('Not saved: there is no connection.')));
  }

  let saved: State | undefined;
  if (!client) { try { saved = JSON.parse(storage.getItem(slug) ?? 'null') ?? undefined; } catch { toast(t('The saved data was damaged and could not be read.')); } }
  const data: AppData = createAppData(spec, { state: saved, save: keep });
  const app = data.app, admin = Object.keys(app.roles)[0]!;
  const visitorRole = Object.entries(app.roles).find(([, role]) => role.public)?.[0];
  let user: Person | undefined, route: { kind: string; view: string } = { kind: '', view: '' };
  let query: { search: string; where: Record<string, string>; sort: string; down: boolean; page: number; month: string } = { search: '', where: {}, sort: '', down: false, page: 0, month: new Date().toISOString().slice(0, 7) };

  const hasPublic = !!(app.store || app.booking || app.portal);
  const report = { by: '', field: '' }, picked = new Set<string>();
  let code = '';
  if (!client && !saved) { data.signAs({ id: 'owner', name: t('Owner'), role: admin }); data.sample(); }

  function go(kind: string, view = '') { picked.clear(); report.by = ''; report.field = ''; route = { kind, view }; query = { ...query, search: '', where: {}, sort: '', down: false, page: 0 }; draw(); (body.querySelector('h1') as HTMLElement | null)?.focus(); }

  const kit: Kit = { send: serves('send') ? async (to, subject, text) => !!(await call('send', { channel: 'email', to, subject, text })) : undefined, data, t, show: (...children) => show(...children), close: () => closeDialog(), draw: () => draw(), toast, go: (kind) => go(kind), open: (kind, id) => openRecord(kind, id) };
  const till = createTill(kit);
  let sections: Array<[string, string]> = [];
  document.addEventListener('keydown', (event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && box.isConnected && sections.length) { event.preventDefault(); palette(kit, sections); } });
  /** Tags as coloured marks; the same word has the same colour everywhere. */
  const chips = (list: unknown) => (Array.isArray(list) ? list : []).map((one) => h('span', { class: 'chip', style: `--hue:${[...String(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7)}` }, String(one)));
  const cellOf = (field: Field, value: unknown): Child => (field.type === 'tags' ? chips(value) : data.show(field, value));

  // Forms.
  function control(field: Field, value: unknown, onchange: (value: unknown) => void, label = field.label): HTMLElement {
    const common: Props = { name: field.id, required: field.required, 'aria-label': label };
    const text = value === undefined || value === null ? '' : String(value);
    const select = (options: Array<[string, string]>) => h('select', { ...common, onchange: (event: Event) => onchange((event.target as HTMLSelectElement).value) },
      h('option', { value: '' }, '—'), options.map(([id, name]) => h('option', { value: id, selected: id === text }, name)));
    if (field.type === 'choice') return select(field.choices.map((one) => [one, t(one)]));
    if (field.type === 'link') return select(data.list(field.to, { sort: data.kindOf(field.to).title }).map((row) => [row.id, data.title(field.to, row.id)]));
    if (field.type === 'person') return select([['owner', t('Owner')] as [string, string], ...data.state.people.map((person): [string, string] => [person.id, person.name])]);
    if (field.type === 'choices') {
      const chosen = new Set(Array.isArray(value) ? value as string[] : []);
      return h('span', { role: 'group', 'aria-label': label }, field.choices.map((one) => h('label', {}, h('input', { type: 'checkbox', checked: chosen.has(one), onchange: (event: Event) => { if ((event.target as HTMLInputElement).checked) chosen.add(one); else chosen.delete(one); onchange([...chosen]); } }), ` ${t(one)} `)));
    }
    if (field.type === 'tags') return h('input', { ...common, type: 'text', placeholder: t('Words with commas'), value: Array.isArray(value) ? value.join(', ') : text, oninput: (event: Event) => onchange((event.target as HTMLInputElement).value) });
    if (field.type === 'yes') return h('input', { ...common, type: 'checkbox', required: false, checked: !!value, onchange: (event: Event) => onchange((event.target as HTMLInputElement).checked) });
    if (field.type === 'long') return h('textarea', { ...common, rows: 4, value: text, oninput: (event: Event) => onchange((event.target as HTMLTextAreaElement).value) });
    if (field.type === 'file') {
      const file = value as { name?: string; url?: string } | '';
      return h('span', {}, h('input', { type: 'file', 'aria-label': label, onchange: (event: Event) => {
        const chosen = (event.target as HTMLInputElement).files?.[0];
        if (chosen) readPicture(chosen, onchange);
      } }), file && file.url && /^data:/.test(file.url) ? [h('a', { href: file.url, download: file.name }, ` ${file.name}`), /\.epub$/i.test(file.name ?? '') ? reader(kit, file.name!, file.url) : null] : null);
    }
    if (field.type === 'sign') return signature(kit, label, value as { url?: string } | '', onchange);
    const type = ({ number: 'number', money: 'number', date: 'date', time: 'time', datetime: 'datetime-local', email: 'email', phone: 'tel', url: 'url' } as Record<string, string>)[field.type] ?? 'text';
    const auto = field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : field.id === 'name' ? 'name' : undefined;
    return h('input', { ...common, type, step: type === 'number' ? 'any' : undefined, autocomplete: auto, value: text, oninput: (event: Event) => onchange((event.target as HTMLInputElement).value) });
  }

  function linesEditor(field: Field, lines: Array<Record<string, unknown>>, onchange: (lines: unknown) => void): HTMLElement {
    const list = lines.map((line) => ({ ...line })), holder = h('div', { class: 'scroll' });
    const paint = () => {
      holder.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, field.columns.map((column) => h('th', { scope: 'col' }, column.label)), h('th', {}, h('span', { class: 'soft' }, t('Remove'))))),
        h('tbody', {}, list.map((line, at) => h('tr', {}, field.columns.map((column) => h('td', {}, control(column, line[column.id], (value) => {
          line[column.id] = value;
          // Choosing a product brings its price along.
          if (column.type === 'link') { const chosen = data.full(column.to, String(value)); for (const other of field.columns) if (other.type === 'money' && chosen && chosen[other.id] !== undefined && !line[other.id]) { line[other.id] = chosen[other.id]; onchange(list); paint(); return; } }
          onchange(list);
        }, `${column.label}, ${t('line')} ${at + 1}`))), h('td', {}, h('button', { type: 'button', 'aria-label': `${t('Remove line')} ${at + 1}`, onclick: () => { list.splice(at, 1); onchange(list); paint(); } }, '×')))))),
      h('button', { type: 'button', onclick: () => { list.push({}); onchange(list); paint(); } }, `+ ${t('Line')}`));
    };
    paint();
    return holder;
  }

  function show(...children: Child[]) {
    dialog.replaceChildren(h('div', {}, children));
    if (!dialog.open) dialog.showModal();
  }
  const closeDialog = () => { if (dialog.open) dialog.close(); };
  dialog.addEventListener('close', () => draw());

  /** The clean page that is printed or saved as PDF: the record's fields and lines, without any form. */
  function paper(kind: Kind, record: Row): HTMLElement {
    const all = data.fieldsFor(kind.id);
    const letterhead = data.state.paper ?? {}, layout = letterhead.layouts?.[kind.id];
    // A layout the person designed says which fields are printed and in what order.
    const fields = layout ? layout.fields.map((id) => all.find((field) => field.id === id)).filter((field): field is Field => !!field) : all;
    return h('div', { class: 'paper' }, letterhead.logo ? h('img', { src: letterhead.logo, alt: '', style: 'max-height:4rem' }) : null, h('h1', { style: layout ? `color:${layout.accent}` : '' }, `${layout?.title || kind.one} ${data.title(kind.id, record.id)}`), h('p', {}, letterhead.company || app.name), letterhead.address ? h('p', { style: 'white-space:pre-wrap' }, letterhead.address) : null,
      fields.filter((field) => !['lines', 'file', 'sign'].includes(field.type) && data.show(field, record[field.id])).map((field) => h('p', {}, h('strong', {}, `${field.label}: `), data.show(field, record[field.id]))),
      fields.filter((field) => field.type === 'lines').map((field) => h('table', {}, h('thead', {}, h('tr', {}, field.columns.map((column) => h('th', {}, column.label)))), h('tbody', {}, ((record[field.id] ?? []) as Array<Record<string, unknown>>).map((line) => h('tr', {}, field.columns.map((column) => h('td', {}, data.show(column, line[column.id])))))))),
      fields.filter((field) => field.type === 'sign').map((field) => { const url = (record[field.id] as { url?: string } | undefined)?.url; return url && /^data:image\//.test(url) ? h('p', {}, h('strong', {}, `${field.label}: `), h('br'), h('img', { src: url, alt: '', style: 'max-height:5rem' })) : null; }),
      layout?.note ? h('p', { style: 'white-space:pre-wrap' }, layout.note) : null,
      letterhead.footer ? h('p', { style: 'white-space:pre-wrap' }, letterhead.footer) : null);
  }

  function openRecord(kind: Kind, id?: string, preset: Record<string, unknown> = {}) {
    const record = id ? data.full(kind.id, id) : undefined;
    if (id && !record) return closeDialog();
    if (record) data.visit(kind.id, record.id);
    const values: Record<string, unknown> = record ? { ...record } : { ...Object.fromEntries(kind.fields.filter((field) => field.value !== undefined).map((field) => [field.id, field.value === '{today}' ? new Date().toISOString().slice(0, 10) : field.value])), ...preset };
    const editable = record ? data.can('edit', kind.id, record) : data.can('add', kind.id);
    const errors = h('p', { class: 'bad', role: 'alert' });
    const fields = data.fieldsFor(kind.id).map((field) => {
      if (field.formula) return record ? h('p', {}, h('strong', {}, `${field.label}: `), data.show(field, record[field.id]) || '—') : null;
      const kept = values[field.id] as { name?: string; url?: string } | undefined;
      if ((!editable || data.locked(field)) && (field.type === 'file' || field.type === 'sign') && kept?.url && /^data:/.test(kept.url)) return h('p', {}, h('strong', {}, `${field.label}: `), field.type === 'sign' ? h('img', { src: kept.url, alt: t('Signature'), style: 'max-height:4rem;background:#fff' }) : [h('a', { href: kept.url, download: kept.name }, kept.name ?? ''), /\.epub$/i.test(kept.name ?? '') ? reader(kit, kept.name!, kept.url) : null]);
      if (!editable || data.locked(field)) return h('p', {}, h('strong', {}, `${field.label}: `), (values[field.id] === undefined ? '' : cellOf(field, values[field.id])) || '—');
      if (field.type === 'lines') return h('fieldset', {}, h('legend', {}, field.label), linesEditor(field, (values[field.id] as Array<Record<string, unknown>>) ?? [], (lines) => { values[field.id] = lines; }));
      return h('label', { class: 'field' }, `${field.label}${field.required ? ' *' : ''}`, control(field, values[field.id], (value) => { values[field.id] = value; }), field.help && h('small', { class: 'soft' }, field.help));
    });
    const save = (event: Event) => {
      event.preventDefault();
      const result = record ? data.change(kind.id, record.id, values) : data.add(kind.id, values);
      if (result.problems.length) { errors.textContent = result.problems.map((problem) => problem.text).join(' '); return; }
      closeDialog(); toast(t('Saved'));
    };
    const actions = record ? data.actionsFor(kind.id, record).map((action) => h('button', { type: 'button', onclick: () => {
      const perform = (asked: Record<string, unknown>) => {
        const result = data.act(kind.id, record.id, action.label, asked);
        if (result.problems.length) { toast(result.problems.map((problem) => problem.text).join(' ')); return; }
        toast(`${t(action.label)} ✓`);
        openRecord(kind, record.id);
      };
      if (!action.ask?.length) return perform({});
      const asked: Record<string, unknown> = {};
      show(h('form', { onsubmit: (event: Event) => { event.preventDefault(); perform(asked); } }, h('h2', {}, t(action.label)),
        action.ask.map((name) => { const field = kind.fields.find((one) => one.id === name)!; return h('label', { class: 'field' }, field.label, control(field, record[name], (value) => { asked[name] = value; })); }),
        h('div', { class: 'row' }, h('button', { class: 'main-button' }, t('Confirm')), h('button', { type: 'button', onclick: () => openRecord(kind, record.id) }, t('Back')))));
    } }, t(action.label))) : [];
    const related = record ? app.kinds.flatMap((other) => other.fields.filter((field) => field.type === 'link' && field.to === kind.id && data.can('see', other.id)).map((field) => {
      const rows = data.list(other.id, { rule: { field: field.id, test: 'is', value: record.id } });
      return h('section', {}, h('h3', {}, `${other.name} (${rows.length})`),
        rows.slice(0, 20).map((row) => h('div', {}, h('button', { type: 'button', onclick: () => openRecord(other, row.id) }, data.title(other.id, row.id) || other.one))),
        data.can('add', other.id) && h('button', { type: 'button', onclick: () => openRecord(other, undefined, { [field.id]: record.id }) }, `+ ${other.one}`));
    })) : [];
    let noteText = '';
    show(record && paper(kind, record), h('div', { class: 'screen' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, record ? data.title(kind.id, record.id) || kind.one : `${t('New')} ${kind.one}`), h('button', { type: 'button', onclick: closeDialog, 'aria-label': t('Close') }, '×')),
      record && h('div', { class: 'row' },
        h('button', { type: 'button', 'aria-pressed': String(data.starred(kind.id, record.id)), onclick: () => { data.star(kind.id, record.id); openRecord(kind, record.id); } }, `${data.starred(kind.id, record.id) ? '★' : '☆'} ${t('Favourite')}`),
        kind.vote ? h('button', { type: 'button', 'aria-pressed': String((record.votes as string[] | undefined)?.includes(data.who.id) ?? false), onclick: () => { data.toggle(kind.id, record.id, 'votes'); openRecord(kind, record.id); } }, `▲ ${t('Vote')} (${(record.votes as string[] | undefined)?.length ?? 0})`) : null,
        kind.watch ? h('button', { type: 'button', 'aria-pressed': String((record.watchers as string[] | undefined)?.includes(data.who.id) ?? false), onclick: () => { data.toggle(kind.id, record.id, 'watchers'); openRecord(kind, record.id); } }, (record.watchers as string[] | undefined)?.includes(data.who.id) ? t('Watching') : t('Watch')) : null,
        data.can('add', kind.id) ? h('button', { type: 'button', onclick: () => { const result = data.clone(kind.id, record.id); if (result.record) { toast(t('Copied')); openRecord(kind, result.record.id); } else toast(result.problems[0]!.text); } }, t('Duplicate')) : null),
      record && letters(kit, kind, record.id),
      record && kind.stage && h('div', { class: 'row' }, h('strong', {}, `${t(String(record[kind.stage.field] ?? ''))}`), data.nextSteps(kind.id, record).map((step) => h('button', { type: 'button', onclick: () => { const result = data.change(kind.id, record.id, { [kind.stage!.field]: step }); if (result.problems.length) toast(result.problems[0]!.text); openRecord(kind, record.id); } }, `→ ${t(step)}`))),
      actions.length ? h('div', { class: 'row' }, actions) : null,
      h('form', { onsubmit: save, novalidate: true }, fields, errors, h('div', { class: 'row' },
        editable && h('button', { class: 'main-button' }, t('Save')),
        record && h('button', { type: 'button', onclick: () => window.print() }, t('Print')),
        record && app.roles[data.who.role]?.can === '*' ? h('button', { type: 'button', onclick: () => printDesigner(kit, kind, () => keep(data.state), () => openRecord(kind, record.id)) }, t('Print layout')) : null,
        record && serves('pay') && serverConfig(spec).pay?.kind === kind.id ? h('button', { type: 'button', onclick: () => void call('pay', { id: record.id }).then((answer) => { if (answer?.url) void navigator.clipboard?.writeText(String(answer.url)).then(() => toast(t('Payment link copied'))); }) }, t('Payment link')) : null,
        record && serves('lookup') && record.website && kind.fields.some((field) => field.type === 'long') ? h('button', { type: 'button', onclick: () => void call('lookup', { domains: [String(record.website)] }).then((answer) => {
          const found = (answer as unknown as Array<{ about?: string; links?: string[]; error?: string }> | undefined)?.[0];
          if (!found) return;
          if (found.error) return toast(found.error);
          data.note(kind.id, record.id, [found.about, ...(found.links ?? [])].filter(Boolean).join('\n') || t('Nothing found.'));
          openRecord(kind, record.id);
        }) }, t('Look up the website')) : null,
        record && kind.date && (app.booking?.bookings === kind.id || kind.id === 'events') ? h('button', { type: 'button', onclick: () => { data.note(kind.id, record.id, `${t('Video link')}: https://meet.jit.si/${slug}-${crypto.randomUUID().slice(0, 12)}`); openRecord(kind, record.id); } }, t('Add video link')) : null,
        record && kind.date && record[kind.date] ? h('button', { type: 'button', onclick: () => download(`${kind.one}.ics`, calendarFile(`${kind.one}: ${data.title(kind.id, record.id)}`, String(record[kind.date]), String(record.time ?? '')), 'text/calendar') }, t('Add to calendar')) : null,
        record && data.can('delete', kind.id, record) && h('button', { type: 'button', onclick: () => { const result = data.remove(kind.id, record.id); if (result.problems.length) { errors.textContent = result.problems[0]!.text; return; } closeDialog(); toast(t('Deleted'), result.undo); } }, t('Delete')))),
      related,
      record && h('section', {}, h('h3', {}, t('Notes')), record.notes.map((note) => h('p', {}, note.text, h('br'), h('small', { class: 'soft' }, `${note.who} · ${note.at.slice(0, 16).replace('T', ' ')}`))),
        h('div', { class: 'row' }, h('input', { class: 'grow', 'aria-label': t('Add a note'), placeholder: t('Add a note'), oninput: (event: Event) => { noteText = (event.target as HTMLInputElement).value; } }), h('button', { type: 'button', onclick: () => { data.note(kind.id, record.id, noteText); openRecord(kind, record.id); } }, t('Add'))),
        h('details', {}, h('summary', {}, t('History')), record.history.map((entry, index) => h('p', { class: 'soft' }, `${entry.at.slice(0, 16).replace('T', ' ')} · ${entry.who}: ${entry.what}`,
          Object.keys(entry.was ?? {}).map((name) => editable && h('button', { type: 'button', onclick: () => { const result = data.restore(kind.id, record.id, index, name); toast(result.problems[0]?.text ?? t('Brought back')); openRecord(kind, record.id); } }, `${t('Bring back the earlier')} ${kind.fields.find((field) => field.id === name)?.label ?? name}`)))).reverse()))));
  }

  // Views of one kind.
  const download = (name: string, text: string, type: string) => { const link = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }) as HTMLAnchorElement; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); };
  const titleButton = (kind: Kind, row: Row) => h('button', { type: 'button', class: 'open', onclick: () => openRecord(kind, row.id) }, data.title(kind.id, row.id) || kind.one);
  const chooseFile = (accept: string, done: (text: string) => void) => { const input = h('input', { type: 'file', accept, onchange: () => { void (input as HTMLInputElement).files?.[0]?.text().then(done); } }) as HTMLInputElement; input.click(); };

  function views(kind: Kind, holder: HTMLElement) {
    const view = route.view || kind.views[0]!;
    const found = data.list(kind.id, { search: query.search, where: query.where, sort: query.sort, down: query.down });
    const fields = data.fieldsFor(kind.id).filter((field) => !['lines', 'long', 'file', 'sign'].includes(field.type));
    const shown = [fields.find((field) => field.id === kind.title), ...fields.filter((field) => field.id !== kind.title)].filter(Boolean).slice(0, 7) as Field[];
    const empty = () => h('p', { class: 'card soft' }, query.search || Object.values(query.where).some(Boolean) ? t('Nothing matches. Clear the search or the filters.') : `${t('Nothing here yet.')} ${data.can('add', kind.id) ? t('Press New to add the first one.') : ''}`);
    if (view === 'board' && kind.stage) {
      const stage = kind.stage.field;
      const move = (id: string, step: string) => { const result = data.change(kind.id, id, { [stage]: step }); if (result.problems.length) toast(result.problems[0]!.text); draw(); };
      const money = kind.fields.find((field) => field.type === 'money');
      const lane = kind.fields.find((field) => field.id === kind.lanes), lanes = lane ? [...new Set(found.map((row) => data.show(lane, row[lane.id]) || '—'))] : [''];
      const board = (among: Row[]) => h('div', { class: 'board' }, kind.stage!.steps.map((step) => {
        const rows = among.filter((row) => row[stage] === step), limit = kind.stage!.limits?.[step];
        return h('section', { class: 'column', 'aria-label': t(step), ondragover: (event: Event) => event.preventDefault(), ondrop: (event: DragEvent) => { event.preventDefault(); const id = event.dataTransfer?.getData('text/plain'); if (id) move(id, step); } },
          h('strong', {}, `${t(step)} (${rows.length}${limit ? ` / ${limit}` : ''})`), money && h('div', { class: 'soft' }, data.show(money, rows.reduce((sum, row) => sum + (Number(row[money.id]) || 0), 0))),
          rows.map((row) => h('div', { class: 'ticket', draggable: data.can('edit', kind.id, row), ondragstart: (event: DragEvent) => event.dataTransfer?.setData('text/plain', row.id) },
            titleButton(kind, row), shown.filter((field) => field.id !== kind.title && field.id !== stage).slice(0, 2).map((field) => h('small', { class: 'soft' }, cellOf(field, row[field.id]))),
            kind.vote && (row.votes as string[] | undefined)?.length ? h('small', {}, `▲ ${(row.votes as string[]).length}`) : null,
            data.nextSteps(kind.id, row).length ? h('select', { 'aria-label': `${t('Move')} ${data.title(kind.id, row.id)}`, onchange: (event: Event) => move(row.id, (event.target as HTMLSelectElement).value) }, h('option', { value: '' }, t('Move to…')), data.nextSteps(kind.id, row).map((next) => h('option', { value: next }, t(next)))) : null)));
      }));
      holder.replaceChildren(...lanes.map((name) => (lane ? h('section', { class: 'lane', 'aria-label': name }, h('h3', {}, `${lane.label}: ${name}`), board(found.filter((row) => (data.show(lane, row[lane.id]) || '—') === name))) : board(found))));
    } else if (view === 'calendar' && kind.date) {
      const [year, month] = query.month.split('-').map(Number) as [number, number];
      const first = new Date(Date.UTC(year, month - 1, 1)), days = new Date(Date.UTC(year, month, 0)).getUTCDate(), lead = (first.getUTCDay() + 6) % 7;
      const shift = (by: number) => { query.month = new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 7); draw(); };
      holder.replaceChildren(h('div', { class: 'row' }, h('button', { type: 'button', 'aria-label': t('Month before'), onclick: () => shift(-1) }, '‹'), h('h2', { class: 'grow' }, first.toLocaleDateString(app.language, { month: 'long', year: 'numeric', timeZone: 'UTC' })), h('button', { type: 'button', 'aria-label': t('Next month'), onclick: () => shift(1) }, '›')),
        h('div', { class: 'month' }, Array.from({ length: 7 }, (_, at) => h('strong', {}, new Date(Date.UTC(2024, 0, 1 + at)).toLocaleDateString(app.language, { weekday: 'short', timeZone: 'UTC' }))), Array.from({ length: lead }, () => h('span')), Array.from({ length: days }, (_, at) => {
          const day = `${query.month}-${String(at + 1).padStart(2, '0')}`;
          return h('div', { class: 'day', ondragover: (event: Event) => event.preventDefault(), ondrop: (event: DragEvent) => { event.preventDefault(); const id = event.dataTransfer?.getData('text/plain'), row = found.find((one) => one.id === id); if (!row) return; const result = data.shift(kind.id, row.id, Math.round((Date.parse(day) - Date.parse(String(row[kind.date]).slice(0, 10))) / 86_400_000)); if (result.problems.length) toast(result.problems[0]!.text); draw(); } }, data.can('add', kind.id) ? h('button', { type: 'button', 'aria-label': `${t('New')} ${day}`, onclick: () => openRecord(kind, undefined, { [kind.date]: day }) }, String(at + 1)) : String(at + 1),
            found.filter((row) => String(row[kind.date]).slice(0, 10) === day).map((row) => h('button', { type: 'button', draggable: data.can('edit', kind.id, row), ondragstart: (event: DragEvent) => event.dataTransfer?.setData('text/plain', row.id), onclick: () => openRecord(kind, row.id) }, data.title(kind.id, row.id))));
        })));
    } else if (view === 'timeline' && kind.date && kind.end) {
      holder.replaceChildren(timeline(kit, kind, found) ?? empty());
    } else if (view === 'tree') {
      holder.replaceChildren(found.length ? h('div', { class: 'card' }, data.tree(kind.id, found).map((one) => h('div', { style: `padding-inline-start:${one.depth * 1.5}rem` }, titleButton(kind, one.row), kind.stage ? h('small', { class: 'soft' }, ` ${t(String(one.row[kind.stage.field] ?? ''))}`) : null))) : empty());
    } else if (view === 'report') {
      const groups = data.fieldsFor(kind.id).filter((field) => ['choice', 'link', 'date', 'person', 'text'].includes(field.type));
      const amounts = data.fieldsFor(kind.id).filter((field) => field.type === 'number' || field.money);
      const by = groups.find((field) => field.id === report.by) ?? groups.find((field) => field.type === 'choice') ?? groups[0];
      const amount = amounts.find((field) => field.id === report.field);
      const result = by ? data.tile({ title: '', show: 'chart', kind: kind.id, by: by.id, field: amount?.id }) : undefined;
      const format = (value: number) => (amount ? data.show(amount, value) || '0' : String(value));
      const most = Math.max(1, ...(result?.groups.map((group) => group.value) ?? []));
      holder.replaceChildren(by && result ? h('div', { class: 'card' }, h('div', { class: 'row' },
        h('label', {}, `${t('Group by')} `, h('select', { onchange: (event: Event) => { report.by = (event.target as HTMLSelectElement).value; draw(); } }, groups.map((field) => h('option', { value: field.id, selected: field.id === by.id }, field.label)))),
        h('label', {}, `${t('Add up')} `, h('select', { onchange: (event: Event) => { report.field = (event.target as HTMLSelectElement).value; draw(); } }, h('option', { value: '' }, t('Number of records')), amounts.map((field) => h('option', { value: field.id, selected: field.id === amount?.id }, field.label)))),
        h('button', { type: 'button', onclick: () => download(`${kind.id}-report.csv`, '\ufeff' + [[by.label, amount?.label ?? t('Count')], ...result.groups.map((group) => [group.label, String(group.value)])].map((line) => line.map((one) => `"${one.replace(/^[=+@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv') }, t('Export CSV'))),
        result.groups.map((group) => h('div', {}, h('small', {}, `${t(group.label)}: ${format(group.value)}`), h('div', { class: 'bar', style: `width:${Math.max(0, group.value) / most * 100}%` }))),
        h('p', {}, h('strong', {}, `${t('Total')}: ${format(result.value)}`))) : empty());
    } else if (view === 'cards') {
      holder.replaceChildren(found.length ? h('div', { class: 'grid' }, found.map((row) => {
        const picture = kind.fields.find((field) => field.type === 'file'), file = picture && (row[picture.id] as { url?: string });
        return h('article', { class: 'card' }, file && /^data:image\//.test(file.url ?? '') ? h('img', { src: (file as { small?: string }).small ?? file.url, loading: 'lazy', alt: '', style: 'width:100%;border-radius:8px' }) : null, titleButton(kind, row), shown.filter((field) => field.id !== kind.title).slice(0, 4).map((field) => h('div', { class: 'soft' }, `${field.label}: ${data.show(field, row[field.id])}`)));
      })) : empty());
    } else {
      const pages = Math.max(1, Math.ceil(found.length / 50));
      query.page = Math.min(query.page, pages - 1);
      for (const id of [...picked]) if (!found.some((row) => row.id === id)) picked.delete(id);
      const bulk = h('div', { class: 'row', role: 'group', 'aria-label': t('Chosen records') });
      const paintBulk = () => bulk.replaceChildren(...(picked.size ? [h('strong', {}, `${picked.size} ${t('chosen')}`),
        kind.stage ? h('select', { 'aria-label': t('Move the chosen to'), onchange: (event: Event) => { const step = (event.target as HTMLSelectElement).value; let refused = 0; for (const id of picked) if (data.change(kind.id, id, { [kind.stage!.field]: step }).problems.length) refused += 1; toast(refused ? `${refused} ${t('could not be moved')}` : t('Saved')); picked.clear(); draw(); } }, h('option', { value: '' }, t('Move to…')), kind.stage.steps.map((step) => h('option', { value: step }, t(step)))) : null,
        kind.fields.some((field) => field.type === 'email') ? h('button', { type: 'button', onclick: () => {
          const field = kind.fields.find((one) => one.type === 'email')!.id, addresses = [...new Set(found.filter((row) => picked.has(row.id)).map((row) => String(row[field] ?? '')).filter(Boolean))];
          if (!addresses.length) return toast(t('No address is on these records.'));
          let subject = '', body = '';
          const mail = h('a', { class: 'main-button', style: 'padding:.6rem;border-radius:8px' }, t('Open in my mail')) as HTMLAnchorElement;
          const point = () => { mail.href = `mailto:?bcc=${addresses.map((one) => encodeURIComponent(one).replace(/%40/g, '@')).join(',')}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`; };
          point();
          show(h('h2', {}, `${t('Write to')} ${addresses.length}`), h('label', { class: 'field' }, t('Subject'), h('input', { oninput: (event: Event) => { subject = (event.target as HTMLInputElement).value; point(); } })), h('label', { class: 'field' }, t('Message'), h('textarea', { rows: 6, oninput: (event: Event) => { body = (event.target as HTMLTextAreaElement).value; point(); } })),
            h('div', { class: 'row' }, mail, h('button', { type: 'button', onclick: () => { void navigator.clipboard?.writeText(addresses.join(', ')).then(() => toast(t('Copied'))); } }, t('Copy the addresses')), h('button', { type: 'button', onclick: closeDialog }, t('Close'))), h('p', { class: 'soft' }, t('It opens in your own mail program; this app sends nothing itself.')));
        } }, t('Email the chosen')) : null,
        picked.size > 1 && data.can('delete', kind.id) ? h('button', { type: 'button', onclick: () => { const result = data.merge(kind.id, [...picked]); toast(result.problems[0]?.text ?? t('Merged')); picked.clear(); draw(); } }, t('Merge')) : null,
        data.can('delete', kind.id) ? h('button', { type: 'button', onclick: () => { const undo: Array<() => void> = []; let refused = 0; for (const id of picked) { const result = data.remove(kind.id, id); if (result.undo) undo.push(result.undo); else refused += 1; } picked.clear(); draw(); toast(refused ? `${refused} ${t('could not be deleted')}` : t('Deleted'), () => undo.reverse().forEach((one) => one())); } }, t('Delete')) : null].filter((one): one is HTMLElement => !!one) : []));
      paintBulk();
      const tick = (row: Row) => h('input', { type: 'checkbox', checked: picked.has(row.id), 'aria-label': `${t('Choose')} ${data.title(kind.id, row.id)}`, onchange: (event: Event) => { if ((event.target as HTMLInputElement).checked) picked.add(row.id); else picked.delete(row.id); paintBulk(); } });
      holder.replaceChildren(bulk, found.length ? h('div', { class: 'scroll' }, h('table', { class: 'stack' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'soft' }, t('Choose'))), shown.map((field) => h('th', { scope: 'col', 'aria-sort': query.sort === field.id ? (query.down ? 'descending' : 'ascending') : 'none' }, h('button', { type: 'button', onclick: () => { query.down = query.sort === field.id && !query.down; query.sort = field.id; draw(); } }, `${field.label}${query.sort === field.id ? (query.down ? ' ↓' : ' ↑') : ''}`))))),
        h('tbody', {}, found.slice(query.page * 50, query.page * 50 + 50).map((row) => h('tr', {}, h('td', { 'data-label': t('Choose') }, tick(row)), shown.map((field) => h('td', { 'data-label': field.label }, field.id === kind.title ? titleButton(kind, row) : cellOf(field, row[field.id])))))))) : empty(),
        pages > 1 ? h('div', { class: 'row' }, h('button', { type: 'button', disabled: query.page === 0, onclick: () => { query.page -= 1; draw(); } }, t('Previous')), `${query.page + 1} / ${pages}`, h('button', { type: 'button', disabled: query.page >= pages - 1, onclick: () => { query.page += 1; draw(); } }, t('Next'))) : document.createTextNode(''),
        h('p', { class: 'soft' }, `${found.length} ${t('in total')}`));
    }
  }

  function kindPage(kind: Kind): Child[] {
    const holder = h('div');
    const view = route.view || kind.views[0]!;
    const filters = data.fieldsFor(kind.id).filter((field) => field.type === 'choice').slice(0, 3);
    views(kind, holder);
    return [h('div', { class: 'row' }, h('h1', { class: 'grow', tabindex: -1 }, kind.name), data.can('add', kind.id) && h('button', { type: 'button', class: 'main-button', onclick: () => openRecord(kind) }, `+ ${t('New')} ${kind.one}`)),
      h('div', { class: 'row' }, h('input', { class: 'grow', type: 'search', 'aria-label': t('Search'), placeholder: t('Search'), value: query.search, oninput: (event: Event) => { query.search = (event.target as HTMLInputElement).value; query.page = 0; views(kind, holder); } }),
        filters.map((field) => h('select', { 'aria-label': field.label, onchange: (event: Event) => { query.where[field.id] = (event.target as HTMLSelectElement).value; query.page = 0; views(kind, holder); } }, h('option', { value: '' }, `${field.label}: ${t('all')}`), field.choices.map((one) => h('option', { value: one, selected: query.where[field.id] === one }, t(one)))))),
      h('div', { class: 'row' }, [...kind.views, ...(kind.fields.some((field) => field.type === 'link' && field.to === kind.id) && !kind.views.includes('tree') ? ['tree'] : []), 'report'].map((one) => h('button', { type: 'button', 'aria-pressed': String(view === one), class: view === one ? 'main-button' : '', onclick: () => { route.view = one; draw(); } }, t(one.replace(/^./, (first) => first.toUpperCase())))),
        (data.state.views?.[kind.id] ?? []).length ? h('select', { 'aria-label': t('Saved views'), onchange: (event: Event) => { const chosen = data.state.views![kind.id]!.find((one) => one.name === (event.target as HTMLSelectElement).value); if (!chosen) return; query = { ...query, search: chosen.search, where: { ...chosen.where }, sort: chosen.sort, down: chosen.down, page: 0 }; route.view = chosen.view; draw(); } }, h('option', { value: '' }, t('Saved views')), data.state.views![kind.id]!.map((one) => h('option', { value: one.name }, one.name))) : null,
        h('button', { type: 'button', onclick: () => {
          let name = '';
          show(h('form', { onsubmit: (event: Event) => { event.preventDefault(); if (!name.trim()) return; data.keepView(kind.id, { name: name.trim(), search: query.search, where: { ...query.where }, sort: query.sort, down: query.down, view }); closeDialog(); toast(t('Saved')); } }, h('h2', {}, t('Save this view')), h('label', { class: 'field' }, t('Name'), h('input', { required: true, oninput: (event: Event) => { name = (event.target as HTMLInputElement).value; } })), h('div', { class: 'row' }, h('button', { class: 'main-button' }, t('Save')), h('button', { type: 'button', onclick: closeDialog }, t('Close')))));
        } }, t('Save this view')),
        data.fieldsFor(kind.id).some((field) => field.type === 'email' || field.type === 'phone') && data.can('delete', kind.id) ? h('button', { type: 'button', onclick: () => {
          const groups = data.duplicates(kind.id);
          show(h('h2', {}, t('Duplicates')), groups.length ? groups.map((group) => h('div', { class: 'card' }, group.map((row) => h('p', {}, data.title(kind.id, row.id))), h('button', { type: 'button', onclick: () => { const result = data.merge(kind.id, group.map((row) => row.id)); toast(result.problems[0]?.text ?? t('Merged')); closeDialog(); } }, t('Merge')))) : h('p', {}, t('No duplicates found.')), h('button', { type: 'button', onclick: closeDialog }, t('Close')));
        } }, t('Find duplicates')) : null,
        data.who.role === admin ? h('button', { type: 'button', onclick: () => {
          let label = '', type = 'text', choices = '';
          const errors = h('p', { class: 'bad', role: 'alert' });
          show(h('form', { onsubmit: (event: Event) => { event.preventDefault(); const refused = data.addField(kind.id, label, type, choices); if (refused) { errors.textContent = refused; return; } closeDialog(); toast(t('Saved')); } }, h('h2', {}, `${t('Add a field to')} ${kind.name}`),
            h('label', { class: 'field' }, t('Name'), h('input', { oninput: (event: Event) => { label = (event.target as HTMLInputElement).value; } })),
            h('label', { class: 'field' }, t('Type'), h('select', { onchange: (event: Event) => { type = (event.target as HTMLSelectElement).value; } }, ['text', 'long', 'number', 'money', 'date', 'yes', 'email', 'phone', 'url', 'choice', 'file'].map((one) => h('option', { value: one }, t(one))))),
            h('label', { class: 'field' }, t('Choices, with commas (for a choice)'), h('input', { oninput: (event: Event) => { choices = (event.target as HTMLInputElement).value; } })),
            errors, h('div', { class: 'row' }, h('button', { class: 'main-button' }, t('Add')), h('button', { type: 'button', onclick: closeDialog }, t('Close')))));
        } }, t('Add a field')) : null,
        h('button', { type: 'button', onclick: () => download(`${kind.id}.csv`, '\ufeff' + data.toCsv(kind.id), 'text/csv') }, t('Export CSV')),
        data.can('add', kind.id) && h('button', { type: 'button', onclick: () => chooseFile('.csv,text/csv', (text) => { const result = data.fromCsv(kind.id, text); toast(`${result.added} ${t('added')}${result.refused.length ? `, ${result.refused.length} ${t('refused')}: ${t('line')} ${result.refused[0]!.line}, ${result.refused[0]!.why}` : ''}`); draw(); }) }, t('Import CSV'))),
      holder];
  }

  function home(): Child[] {
    const tiles: Tile[] = app.home ?? app.kinds.slice(0, 4).map((kind) => ({ title: kind.name, show: 'count' as const, kind: kind.id }));
    const hits = h('div');
    const soon = data.due(), recent = data.activity(6);
    return [h('h1', { tabindex: -1 }, app.name), app.about && h('p', { class: 'soft' }, app.about),
    h('div', { class: 'row' }, h('input', { class: 'grow', type: 'search', 'aria-label': t('Search everything'), placeholder: t('Search everything'), oninput: (event: Event) => { const found = data.search((event.target as HTMLInputElement).value); hits.replaceChildren(...found.map((one) => h('div', {}, titleButton(one.kind, one.row), ' ', h('span', { class: 'soft' }, one.kind.one)))); } })), hits,
    h('div', { class: 'grid' },
    soon.length ? h('section', { class: 'card' }, h('h2', {}, t('Due soon')), soon.slice(0, 8).map((one) => h('div', {}, titleButton(one.kind, one.row), ' ', h('small', { class: one.late ? 'bad' : 'soft' }, `${one.date}${one.late ? ` · ${t('late')}` : ''}`)))) : null, tiles.filter((one) => data.can('see', one.kind)).map((one) => {
      const result = data.tile(one), kind = data.kindOf(one.kind), field = kind.fields.find((each) => each.id === one.field);
      const format = (value: number) => (field ? data.show(field, value) : String(value));
      const most = Math.max(1, ...result.groups.map((group) => group.value));
      return h('section', { class: 'card' }, h('h2', {}, one.title),
        one.show === 'chart' ? result.groups.map((group) => h('div', {}, h('small', {}, `${t(group.label)}: ${format(group.value)}`), h('div', { class: 'bar', style: `width:${Math.max(0, group.value) / most * 100}%` })))
          : one.show === 'list' ? (result.rows.length ? result.rows.slice(0, 6).map((row) => h('div', {}, titleButton(kind, row))) : h('p', { class: 'soft' }, t('Nothing to show.')))
          : h('button', { type: 'button', class: 'big', 'data-tick': one.title, 'aria-label': `${one.title}: ${format(result.value)}`, onclick: () => go(one.kind) }, format(result.value)));
    }),
    data.stars().length ? h('section', { class: 'card' }, h('h2', {}, t('Favourites')), data.stars().slice(0, 8).map((one) => h('div', {}, titleButton(one.kind, one.row)))) : null,
    data.recent().length ? h('section', { class: 'card' }, h('h2', {}, t('Opened lately')), data.recent().slice(0, 6).map((one) => h('div', {}, titleButton(one.kind, one.row)))) : null,
    recent.length ? h('section', { class: 'card' }, h('h2', {}, t('Latest changes')), recent.map((one) => h('div', {}, titleButton(one.kind, one.row), ' ', h('small', { class: 'soft' }, `${one.entry.who}: ${one.entry.what.slice(0, 80)}`)))) : null),
    data.notices().length ? h('section', { class: 'card' }, h('h2', {}, t('Notices')), data.notices().slice(0, 8).map((notice) => h('p', {}, notice.text, ' ', h('small', { class: 'soft' }, notice.at.slice(0, 10))))) : null,
    app.learning ? quizList() : null];
  }

  // Quizzes.
  function quizList(): Child {
    const learning = app.learning!, kind = data.kindOf(learning.quizzes);
    return h('section', { class: 'card' }, h('h2', {}, t('Take a quiz')), data.list(kind.id).map((quiz) => h('button', { type: 'button', onclick: () => takeQuiz(quiz) }, data.title(kind.id, quiz.id))),
      data.can('add', kind.id) ? h('button', { type: 'button', onclick: importQuiz }, t('Import questions')) : null);
  }
  const split = (text: unknown) => String(text ?? '').split('|').map((one) => one.trim()).filter(Boolean);
  function takeQuiz(quiz: Row) {
    const learning = app.learning!;
    const lines = (quiz.questions ?? []) as Array<{ question: string; answer: string; choices?: string; type?: string }>;
    const answers: Record<string, unknown> = {}, result = h('p', { role: 'status' });
    // "A=1|B=2" is matching; "order" and "several" are said; a number is told from its answer.
    const asked = lines.map((line, at) => {
      const id = String(at), right = split(line.answer), choices = split(line.choices);
      const pairs = line.type === 'match' ? right.map((one) => one.split('=').map((part) => part.trim()) as [string, string]) : [];
      const marked: Question = line.type === 'match' ? { id, kind: 'pairs', right: Object.fromEntries(pairs) }
        : line.type === 'order' ? { id, kind: 'order', right }
        : line.type === 'several' ? { id, kind: 'many', right }
        : line.type === 'number' ? { id, kind: 'number', right: Number(right[0]), within: Number(right[1] ?? 0) }
        : line.type === 'written' ? { id, kind: 'open' } : { id, kind: 'text', right };
      return { id, line, right, choices, pairs, marked };
    });
    const input = (one: (typeof asked)[number]) => {
      const { id, line, choices, pairs, marked } = one;
      const select = (label: string, options: string[], chosen: (value: string) => void) => h('label', { class: 'field' }, label, h('select', { onchange: (event: Event) => chosen((event.target as HTMLSelectElement).value) }, h('option', { value: '' }, '—'), options.map((option) => h('option', { value: option }, option))));
      if (marked.kind === 'pairs') { const given: Record<string, string> = {}; answers[id] = given; const rights = shuffleFor(pairs.map((pair) => pair[1]), `${data.who.id}${id}`); return pairs.map((pair) => select(pair[0], rights, (value) => { given[pair[0]] = value; })); }
      if (marked.kind === 'order') { const items = shuffleFor(choices.length ? choices : one.right, `${data.who.id}${id}`), given: string[] = []; answers[id] = given; return items.map((_, place) => select(`${place + 1}.`, items, (value) => { given[place] = value; })); }
      if (marked.kind === 'many') { const given = new Set<string>(); return choices.map((choice) => h('label', {}, h('input', { type: 'checkbox', onchange: (event: Event) => { if ((event.target as HTMLInputElement).checked) given.add(choice); else given.delete(choice); answers[id] = [...given]; } }), ` ${choice} `)); }
      if (choices.length) return choices.map((choice) => h('label', {}, h('input', { type: 'radio', name: `q${id}`, onchange: () => { answers[id] = choice; } }), ` ${choice} `));
      return h(marked.kind === 'open' ? 'textarea' : 'input', { 'aria-label': line.question, inputMode: marked.kind === 'number' ? 'decimal' : undefined, oninput: (event: Event) => { answers[id] = (event.target as HTMLInputElement).value; } });
    };
    show(h('form', { onsubmit: (event: Event) => {
      event.preventDefault();
      const marked = markQuiz(asked.map((one) => one.marked), answers);
      result.textContent = `${t('Score')}: ${marked.got} / ${marked.of}${marked.toMark.length ? ` · ${t('Written answers wait for the teacher.')}` : ''}`;
      data.add(learning.results, { quiz: quiz.id, student: data.who.name, score: marked.got, of: marked.of, date: new Date().toISOString().slice(0, 10) });
    } }, h('h2', {}, data.title(learning.quizzes, quiz.id)),
      asked.map((one) => h('fieldset', {}, h('legend', {}, one.line.question), input(one))),
      result, h('div', { class: 'row' }, h('button', { class: 'main-button' }, t('Check my answers')), h('button', { type: 'button', onclick: closeDialog }, t('Close')))));
  }
  /** Questions from a file of another program (GIFT, Aiken, QTI) become a quiz here. */
  const importQuiz = () => chooseFile('.gift,.txt,.xml', (text) => {
    const read = readQuiz(text);
    const questions = read.questions.map((one) => {
      const named = (ids: readonly string[]) => ids.map((id) => one.choices?.find((choice) => choice.id === id)?.text ?? id).join('|');
      const type = ({ many: 'several', order: 'order', number: 'number', pairs: 'match', open: 'written' } as Record<string, string>)[one.kind] ?? '';
      const answer = one.kind === 'one' || one.kind === 'many' || one.kind === 'order' ? named(one.right) : one.kind === 'text' ? one.right.join('|') : one.kind === 'number' ? `${one.right}|${one.within ?? 0}` : one.kind === 'pairs' ? Object.entries(one.right).map(([left, right]) => `${left}=${right}`).join('|') : '-';
      return { question: one.text, type, choices: one.choices?.map((choice) => choice.text).join('|') ?? '', answer };
    });
    if (questions.length) data.add(app.learning!.quizzes, { [data.kindOf(app.learning!.quizzes).title]: `${t('Imported quiz')} ${new Date().toISOString().slice(0, 16)}`, questions });
    toast(`${questions.length} ${t('questions added')}${read.problems.length ? `. ${read.problems[0]}` : ''}`);
    draw();
  });

  // The screens for people outside: no account, and only what the visitor role allows.
  const basket = new Map<string, number>();
  let language = '';
  /** A product's own words in the chosen language, from its `translations` lines. */
  const said = (row: Row, key: 'name' | 'about', otherwise: string) => String(((row.translations ?? []) as Array<Record<string, unknown>>).find((one) => one.language === language)?.[key] || otherwise);
  /** A basket line is a product, or a product and one of its sizes or colours. */
  const basketLine = (key: string) => {
    const shop = app.store!, [id = '', variant = ''] = key.split('|');
    return asVisitor(() => {
      const row = data.full(shop.products, id), one = variant && shop.variants ? data.full(shop.variants.kind, variant) : undefined;
      if (!row || (variant && !one)) return undefined;
      const source = shop.price ?? data.kindOf(shop.products).fields.find((field) => field.type === 'money')!.id;
      const own = one && shop.variants!.price ? Number(one[shop.variants!.price]) : 0;
      const stock = one && shop.variants!.stock ? Number(one[shop.variants!.stock]) : shop.stock ? Number(row[shop.stock]) : Infinity;
      return { id, variant, row, price: own || Number(row[source]) || 0, left: stock, name: `${said(row, 'name', data.title(shop.products, id))}${one ? ` – ${String(one[shop.variants!.name])}` : ''}` };
    });
  };
  function asVisitor<T>(work: () => T): T {
    const before = data.who;
    data.signAs({ id: 'visitor', name: t('Visitor'), role: visitorRole ?? admin });
    try { return work(); } finally { data.signAs(before); }
  }
  function store(): Child[] {
    const shop = app.store!, products = data.kindOf(shop.products), price = shop.price ?? products.fields.find((field) => field.type === 'money')!.id;
    const money = products.fields.find((field) => field.id === price)!;
    const picture = shop.picture ?? products.fields.find((field) => field.type === 'file')?.id;
    const rows = asVisitor(() => data.list(shop.products, { search: query.search }));
    const count = [...basket.values()].reduce((sum, one) => sum + one, 0);
    const languages = [...new Set(rows.flatMap((row) => ((row.translations ?? []) as Array<Record<string, unknown>>).map((one) => String(one.language))).filter(Boolean))];
    const holder = h('div', { class: 'grid' }, rows.map((row) => {
      const file = picture ? row[picture] as { url?: string } : undefined;
      const choices = shop.variants ? asVisitor(() => data.list(shop.variants!.kind, { rule: { field: shop.variants!.product, test: 'is', value: row.id } })).reverse() : [];
      let key = choices.length ? `${row.id}|${choices[0]!.id}` : row.id;
      const cost = h('p', { class: 'big' }), buy = h('button', { type: 'button', class: 'main-button', onclick: () => { basket.set(key, (basket.get(key) ?? 0) + 1); toast(t('Added to the basket')); draw(); } }) as HTMLButtonElement;
      const paint = () => { const line = basketLine(key)!; cost.textContent = data.show(money, line.price); buy.textContent = line.left > 0 ? t('Add to basket') : t('Sold out'); buy.disabled = (basket.get(key) ?? 0) >= line.left; };
      paint();
      return h('article', { class: 'card' }, file && /^data:image\//.test(file.url ?? '') ? h('img', { src: (file as { small?: string }).small ?? file.url, loading: 'lazy', alt: '', style: 'width:100%;border-radius:8px' }) : null,
        h('h2', {}, said(row, 'name', data.title(shop.products, row.id))), shop.about && h('p', { class: 'soft' }, said(row, 'about', String(row[shop.about] ?? ''))), cost,
        choices.length ? h('select', { 'aria-label': `${t('Choose')}: ${data.title(shop.products, row.id)}`, style: 'width:100%;margin-bottom:.5rem', onchange: (event: Event) => { key = `${row.id}|${(event.target as HTMLSelectElement).value}`; paint(); } }, choices.map((one) => h('option', { value: one.id }, String(one[shop.variants!.name])))) : null,
        buy);
    }));
    const pages = shop.pages ? asVisitor(() => data.list(shop.pages!)).reverse() : [];
    return [h('div', { class: 'row' }, h('h1', { class: 'grow', tabindex: -1 }, app.name),
        languages.length ? h('select', { 'aria-label': t('Language'), onchange: (event: Event) => { language = (event.target as HTMLSelectElement).value; draw(); } }, h('option', { value: '' }, t('Original')), languages.map((one) => h('option', { value: one, selected: one === language }, one))) : null,
        h('button', { type: 'button', class: 'main-button', onclick: checkout }, `${t('Basket')} (${count})`)),
      pages.length ? h('div', { class: 'row' }, pages.map((page) => h('button', { type: 'button', onclick: () => show(h('h2', {}, data.title(shop.pages!, page.id)), data.kindOf(shop.pages!).fields.filter((field) => field.type === 'long').map((field) => h('p', { style: 'white-space:pre-wrap' }, String(page[field.id] ?? ''))), h('button', { type: 'button', onclick: closeDialog }, t('Close'))) }, data.title(shop.pages!, page.id)))) : null,
      app.about && h('p', { class: 'soft' }, app.about), rows.length ? holder : h('p', { class: 'card soft' }, t('Nothing to show.'))];
  }
  function checkout() {
    const shop = app.store!, orders = data.kindOf(shop.orders), lines = orders.fields.find((field) => field.type === 'lines')!;
    const product = lines.columns.find((column) => column.type === 'link' && column.to === shop.products)!, quantity = lines.columns.find((column) => column.type === 'number')!, price = lines.columns.find((column) => column.type === 'money')!;
    const variantColumn = lines.columns.find((column) => column.type === 'link' && column.to === shop.variants?.kind);
    const chosen = [...basket].flatMap(([key, count]) => { const line = basketLine(key); return line ? [{ key, count, ...line }] : []; });
    // The same engine as the chat's: a code takes its share or amount off while it is valid.
    const coupon = shop.coupons && code ? asVisitor(() => data.list(shop.coupons!)).find((row) => String(row.code).toLowerCase() === code.toLowerCase() && (!row.until || String(row.until) >= new Date().toISOString().slice(0, 10))) : undefined;
    const lineList = chosen.map((one) => ({ id: one.key, product: one.id, price: one.price, quantity: one.count }));
    const priced = priceCart(lineList, { currency: app.currency, offers: coupon ? [{ id: String(coupon.code), kind: Number(coupon.percent) ? 'percent' as const : 'amount' as const, value: Number(coupon.percent) || Number(coupon.amount) || 0, per: 'all' as const }] : [] });
    const total = priced.total;
    const values: Record<string, unknown> = {}, errors = h('p', { class: 'bad', role: 'alert' });
    const asked = orders.fields.filter((field) => !field.formula && !['coupon', 'channel'].includes(field.id) && !['lines', 'link', 'person', 'date'].includes(field.type) && field.id !== orders.stage?.field && !field.hide.includes(visitorRole ?? ''));
    show(h('h2', {}, t('Basket')), chosen.length ? chosen.map((one) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${one.name} × ${one.count}`), data.show(price, one.count * one.price),
      h('button', { type: 'button', 'aria-label': `${t('Remove')} ${one.name}`, onclick: () => { basket.delete(one.key); checkout(); } }, '×'))) : h('p', {}, t('The basket is empty.')),
    chosen.length && shop.coupons ? h('div', { class: 'row' }, h('input', { class: 'grow', 'aria-label': t('Discount code'), placeholder: t('Discount code'), value: code, onchange: (event: Event) => { code = (event.target as HTMLInputElement).value.trim(); checkout(); } }), code ? h('span', { class: coupon ? 'soft' : 'bad' }, coupon ? t('Code applied') : t('That code is not valid')) : null) : null,
    chosen.length ? h('p', { class: 'big', 'data-tick': 'basket' }, data.show(price, total)) : null,
    chosen.length ? h('form', { novalidate: true, onsubmit: (event: Event) => {
      event.preventDefault();
      // The discount is carried into each line's price, so the order adds up to what was shown.
      const share = priced.subtotal ? total / priced.subtotal : 1;
      const result = asVisitor(() => data.add(shop.orders, { ...values, ...(coupon && orders.fields.some((field) => field.id === 'coupon') ? { coupon: String(coupon.code) } : {}), [lines.id]: chosen.map((one) => ({ [product.id]: one.id, ...(variantColumn && one.variant ? { [variantColumn.id]: one.variant } : {}), [quantity.id]: one.count, [price.id]: Math.round(one.price * share * 100) / 100 })) }));
      if (result.problems.length) { errors.textContent = result.problems.map((problem) => problem.text).join(' '); return; }
      const placed = result.record!.id;
      basket.clear(); code = ''; closeDialog(); toast(t('Thank you. Your order is in.'));
      if (serves('pay')) void call('pay', { id: placed }).then((answer) => { if (answer?.url) location.assign(String(answer.url)); });
    } }, asked.map((field) => h('label', { class: 'field' }, field.label, control(field, '', (value) => { values[field.id] = value; }))), errors,
      h('p', { class: 'soft' }, t(serves('pay') ? 'You pay on the next page.' : 'No payment is taken here: you pay on delivery or as the shop arranges it.')), h('button', { class: 'main-button' }, t('Place the order'))) : null,
    h('button', { type: 'button', onclick: closeDialog }, t('Close')));
  }

  let booked: Record<string, unknown> = {};
  function booking(): Child[] {
    const setup = app.booking!, kind = data.kindOf(setup.bookings), rule = kind.noOverlap as { day: string; time: string; who?: string };
    const errors = h('p', { class: 'bad', role: 'alert' }), times = h('div', { class: 'row', role: 'group', 'aria-label': t('Free times') });
    const paintTimes = () => {
      const day = String(booked[rule.day] ?? '');
      if (!day) return times.replaceChildren(h('p', { class: 'soft' }, t('Choose a day to see the free times.')));
      if (setup.days && !setup.days.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) return times.replaceChildren(h('p', { class: 'soft' }, t('Closed on that day.')));
      const minute = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
      const free: string[] = [];
      for (let at = minute(setup.from ?? '09:00'); at < minute(setup.to ?? '17:00'); at += setup.minutes ?? 30) {
        const time = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
        if (new Date(`${day}T${time}`).getTime() > Date.now() && !data.check(kind.id, { ...booked, [rule.time]: time }).some((problem) => problem.field === rule.time)) free.push(time);
      }
      times.replaceChildren(...(free.length ? free.map((time) => h('button', { type: 'button', 'aria-pressed': String(booked[rule.time] === time), class: booked[rule.time] === time ? 'main-button' : '', onclick: () => { booked[rule.time] = time; paintTimes(); } }, time)) : [h('p', { class: 'soft' }, t('No free time on that day.'))]));
    };
    const asked = kind.fields.filter((field) => !field.formula && field.id !== rule.time && field.id !== kind.stage?.field && !field.hide.includes(visitorRole ?? ''));
    const form = h('form', { class: 'card', novalidate: true, onsubmit: (event: Event) => {
      event.preventDefault();
      const result = asVisitor(() => data.add(kind.id, booked));
      if (result.problems.length || !booked[rule.time]) { errors.textContent = result.problems.map((problem) => problem.text).join(' ') || t('Choose a time.'); return; }
      const day = booked[rule.day], time = booked[rule.time];
      booked = {}; draw(); toast(`${t('Booked')}: ${String(day)} ${String(time)}`);
      if (serves('pay') && serverConfig(spec).pay?.kind === kind.id) void call('pay', { id: result.record!.id }).then((answer) => { if (answer?.url) location.assign(String(answer.url)); });
    } }, asked.map((field) => h('label', { class: 'field' }, field.label, asVisitor(() => control(field, booked[field.id], (value) => { booked[field.id] = value; if (field.id === rule.day || field.id === rule.who || field.type === 'link') { delete booked[rule.time]; paintTimes(); } })))), times, errors, h('button', { class: 'main-button' }, t('Book')));
    // A link ending in #with=name opens the page of that team member.
    const asks = rule.who ? new URLSearchParams(location.hash.slice(1)).get(rule.who) : null, member = asks && setup.people ? asVisitor(() => data.list(setup.people!)).find((row) => String(row.name).toLowerCase() === asks.toLowerCase()) : undefined;
    if (member && !booked[rule.who!]) { booked[rule.who!] = member.id; const chosen = [...form.querySelectorAll('select')].find((select) => [...select.options].some((option) => option.value === member.id)); if (chosen) chosen.value = member.id; }
    paintTimes();
    return [h('h1', { tabindex: -1 }, app.name), app.about && h('p', { class: 'soft' }, app.about), form];
  }

  // Help articles anybody may read, and a form to write in.
  function portal(): Child[] {
    const setup = app.portal!, articles = data.kindOf(setup.articles);
    const list = h('div');
    const paint = (text: string) => {
      const rows = asVisitor(() => data.list(articles.id, { search: text }));
      list.replaceChildren(...(rows.length ? rows.map((row) => h('details', { class: 'card' }, h('summary', {}, data.title(articles.id, row.id)), articles.fields.filter((field) => field.type === 'long' || field.type === 'url').map((field) => h('p', { style: 'white-space:pre-wrap' }, String(row[field.id] ?? ''))))) : [h('p', { class: 'soft' }, t('Nothing found.'))]));
    };
    paint('');
    const requests = setup.requests ? data.kindOf(setup.requests) : undefined;
    const values: Record<string, unknown> = {}, errors = h('p', { class: 'bad', role: 'alert' });
    return [h('h1', { tabindex: -1 }, app.name), app.about && h('p', { class: 'soft' }, app.about),
      h('input', { type: 'search', style: 'width:100%', 'aria-label': t('Search the help'), placeholder: t('Search the help'), oninput: (event: Event) => paint((event.target as HTMLInputElement).value) }), list,
      requests ? h('form', { class: 'card', novalidate: true, onsubmit: (event: Event) => {
        event.preventDefault();
        const result = asVisitor(() => data.add(requests.id, values));
        if (result.problems.length) { errors.textContent = result.problems.map((problem) => problem.text).join(' '); return; }
        draw(); toast(t('Thank you. Your message is in.'));
      } }, h('h2', {}, t('Write to us')), requests.fields.filter((field) => !field.formula && field.id !== requests.stage?.field && field.type !== 'person' && !field.hide.includes(visitorRole ?? '')).map((field) => h('label', { class: 'field' }, field.label, asVisitor(() => control(field, field.value ?? '', (value) => { values[field.id] = value; })))), errors, h('button', { class: 'main-button' }, t('Send'))) : null];
  }
  const outside = () => (app.store ? store() : app.booking ? booking() : portal());

  // People, data and sharing.
  function people(): Child[] {
    let name = '', password = '', role = data.state.people.length ? Object.keys(app.roles).filter((one) => !app.roles[one]!.public).at(-1)! : admin;
    const errors = h('p', { class: 'bad', role: 'alert' });
    const roles = Object.entries(app.roles).filter(([, one]) => !one.public);
    return [h('h1', { tabindex: -1 }, t('People')), h('p', { class: 'soft' }, client ? t('People sign up themselves; give each one a role here.') : t('Accounts here keep people apart on this one device. To share data between devices, connect a database.')),
      data.state.people.map((person) => h('div', { class: 'row card' }, h('span', { class: 'grow' }, person.name),
        client && person.id !== user?.id ? h('select', { 'aria-label': `${t('Role')}: ${person.name}`, onchange: async (event: Event) => {
          const next = (event.target as HTMLSelectElement).value, { error } = await client.from('app_members').update({ role: next }).eq('app', slug).eq('user_id', person.id);
          if (error) toast(`${t('Not saved')}: ${error.message}`); else { person.role = next; toast(t('Saved')); }
        } }, h('option', { value: 'pending' }, t('Waiting for a role')), roles.map(([id, one]) => h('option', { value: id, selected: person.role === id }, one.name ?? id))) : h('span', { class: 'soft' }, app.roles[person.role]?.name ?? person.role),
        person.id !== user?.id && h('button', { type: 'button', onclick: async () => {
          if (client) { const { error } = await client.from('app_members').delete().eq('app', slug).eq('user_id', person.id); if (error) { toast(`${t('Not saved')}: ${error.message}`); return; } }
          const admins = data.state.people.filter((one) => one.role === admin);
          if (person.role === admin && admins.length === 1 && data.state.people.length > 1) { toast(t('The last admin cannot be removed while others remain.')); return; }
          data.state.people.splice(data.state.people.indexOf(person), 1); keep(data.state); draw();
        } }, t('Remove')))),
      client ? null : h('form', { class: 'card', onsubmit: async (event: Event) => {
        event.preventDefault();
        if (!name.trim() || password.length < 8) { errors.textContent = t('A name and a password of at least 8 characters are needed.'); return; }
        if (data.state.people.some((one) => one.name.toLowerCase() === name.trim().toLowerCase())) { errors.textContent = t('That name is taken.'); return; }
        if (!crypto.subtle) { errors.textContent = t('Accounts need a secure address (https or localhost).'); return; }
        const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
        const person = { id: `p-${salt.slice(0, 10)}`, name: name.trim(), role: data.state.people.length ? role : admin, salt, hash: await hashPassword(password, salt) };
        data.state.people.push(person);
        if (data.state.people.length === 1) { user = person; data.signAs(person); }
        keep(data.state); toast(t('Account added')); draw();
      } }, h('h2', {}, data.state.people.length ? t('Add a person') : t('Protect this app with accounts')),
        h('label', { class: 'field' }, t('Name'), h('input', { autocomplete: 'username', oninput: (event: Event) => { name = (event.target as HTMLInputElement).value; } })),
        h('label', { class: 'field' }, t('Password'), h('input', { type: 'password', autocomplete: 'new-password', oninput: (event: Event) => { password = (event.target as HTMLInputElement).value; } })),
        data.state.people.length ? h('label', { class: 'field' }, t('Role'), h('select', { onchange: (event: Event) => { role = (event.target as HTMLSelectElement).value; } }, roles.map(([id, one]) => h('option', { value: id, selected: id === role }, one.name ?? id)))) : h('p', { class: 'soft' }, `${t('The first account is')} ${app.roles[admin]!.name ?? admin}.`),
        errors, h('button', { class: 'main-button' }, t('Add')))];
  }

  function dataPage(): Child[] {
    const sql = appSql(spec);
    return [h('h1', { tabindex: -1 }, t('Data')), paperForm(kit, () => keep(data.state)),
      h('div', { class: 'card' }, h('h2', {}, t('Backup')), h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => download(`${slug}-backup.json`, JSON.stringify(data.state), 'application/json') }, t('Download a backup')),
        !client && h('button', { type: 'button', onclick: () => chooseFile('.json,application/json', (text) => {
          try {
            const read = JSON.parse(text) as State;
            if (!read || typeof read.records !== 'object' || !Array.isArray(read.people)) throw new Error('shape');
            Object.assign(data.state, read); keep(data.state); toast(t('Backup restored')); draw();
          } catch { toast(t('That file is not a backup of this app.')); }
        }) }, t('Restore a backup')),
        !client && h('button', { type: 'button', onclick: () => { const before = JSON.stringify(data.state.records); data.state.records = {}; data.state.notices = []; keep(data.state); draw(); toast(t('All records removed'), () => { data.state.records = JSON.parse(before); keep(data.state); }); } }, t('Remove all records')))),
      h('div', { class: 'card' }, h('h2', {}, t('Share between people and devices')), h('p', {}, t('Run this once in a Supabase project, then start the app with createApp(…, { supabase }). The database itself then holds every role.')),
        h('textarea', { rows: 10, readOnly: true, 'aria-label': 'SQL', style: 'width:100%;font-family:monospace', value: sql }), h('button', { type: 'button', onclick: () => { void navigator.clipboard?.writeText(sql).then(() => toast(t('Copied'))); } }, t('Copy'))),
      h('div', { class: 'card' }, h('h2', {}, t('Server functions')), h('p', {}, t('For payments, sending and incoming messages: save each as supabase/functions/name/index.ts, deploy it, set its secrets in Supabase, and pass server: [names] to createApp. Never put a key in the app itself.')),
        serverFiles(spec).map((file) => h('div', {}, h('button', { type: 'button', onclick: () => download(`${file.name}.ts`, file.code, 'text/plain') }, `${t('Download')} ${file.name}`), h('small', { class: 'soft' }, ` ${file.how}${file.secrets.length ? ` ${t('Secrets')}: ${file.secrets.join(', ')}` : ''}`))),
        h('button', { type: 'button', onclick: () => download('server.sql', serverSql(spec), 'text/plain') }, `${t('Download')} server.sql`))];
  }

  function signIn(): Child[] {
    let name = '', password = '';
    const errors = h('p', { class: 'bad', role: 'alert' });
    const enter = async (event: Event, up = false) => {
      event.preventDefault();
      if (client) {
        const { error } = up ? await client.auth.signUp({ email: name, password, options: { emailRedirectTo: location.origin + location.pathname } }) : await client.auth.signInWithPassword({ email: name, password });
        if (error) errors.textContent = error.message; else if (up) errors.textContent = t('Check your email to confirm the account.'); else await start();
        return;
      }
      const person = data.state.people.find((one) => one.name.toLowerCase() === name.trim().toLowerCase());
      if (!person || (await hashPassword(password, person.salt!)) !== person.hash) { errors.textContent = t('Wrong name or password.'); return; }
      user = person; data.signAs(person); go('');
    };
    const own = client ? undefined : Object.entries(app.roles).find(([, role]) => role.signup)?.[0];
    const join = async () => {
      if (!name.trim() || password.length < 8) { errors.textContent = t('A name and a password of at least 8 characters are needed.'); return; }
      if (data.state.people.some((one) => one.name.toLowerCase() === name.trim().toLowerCase())) { errors.textContent = t('That name is taken.'); return; }
      if (!crypto.subtle) { errors.textContent = t('Accounts need a secure address (https or localhost).'); return; }
      const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      const person = { id: `p-${salt.slice(0, 10)}`, name: name.trim(), role: own!, salt, hash: await hashPassword(password, salt) };
      data.state.people.push(person); user = person; data.signAs(person); keep(data.state); go('');
    };
    return [h('form', { class: 'card', style: 'max-width:24rem;margin:2rem auto', onsubmit: enter }, h('h1', { tabindex: -1 }, app.name), h('h2', {}, t('Sign in')),
      h('label', { class: 'field' }, client ? t('Email') : t('Name'), h('input', { type: client ? 'email' : 'text', autocomplete: client ? 'email' : 'username', oninput: (event: Event) => { name = (event.target as HTMLInputElement).value; } })),
      h('label', { class: 'field' }, t('Password'), h('input', { type: 'password', autocomplete: 'current-password', oninput: (event: Event) => { password = (event.target as HTMLInputElement).value; } })),
      errors, h('div', { class: 'row' }, h('button', { class: 'main-button' }, t('Sign in')), client ? h('button', { type: 'button', onclick: (event: Event) => void enter(event, true) }, t('Create an account')) : null,
        own ? h('button', { type: 'button', onclick: () => void join() }, t('Create my account')) : null,
        client ? (options.signIn ?? []).map((way) => h('button', { type: 'button', onclick: () => void (async () => {
          if (way === 'link' && !name.trim()) { errors.textContent = t('Write your email first.'); return; }
          const { error } = way === 'link' ? await client.auth.signInWithOtp({ email: name, options: { emailRedirectTo: location.origin + location.pathname } }) : await client.auth.signInWithOAuth({ provider: way, options: { redirectTo: location.origin + location.pathname } });
          errors.textContent = error ? error.message : way === 'link' ? t('Check your email for the sign-in link.') : '';
        })() }, way === 'link' ? t('Email me a link') : `${t('Continue with')} ${way[0]!.toUpperCase()}${way.slice(1)}`)) : null,
        hasPublic ? h('button', { type: 'button', onclick: () => go('@public') }, t('Back')) : null))];
  }

  const signOut = async () => { if (client) await client.auth.signOut(); user = undefined; route = { kind: hasPublic ? '@public' : '', view: '' }; draw(); };

  function draw() {
    const locked = !!client || data.state.people.length > 0;
    const inside = !locked || !!user;
    if (!inside) {
      const open = hasPublic && route.kind !== '@signin';
      body.replaceChildren(open ? h('header', {}, h('strong', {}, app.name), h('button', { type: 'button', onclick: () => go('@signin') }, t('Staff sign in'))) : h('span'), h('main', {}, open ? outside() : signIn()));
      return;
    }
    const kinds = app.kinds.filter((kind) => data.can('see', kind.id));
    const current = app.kinds.find((kind) => kind.id === route.kind && data.can('see', kind.id));
    const isAdmin = data.who.role === admin;
    const tabs: Array<[string, string]> = [['', t('Home')], ...(hasPublic ? [['@public', app.store ? t('Shop front') : app.booking ? t('Booking page') : t('Help centre')] as [string, string]] : []), ...(app.till && data.can('add', app.till.sales) ? [['@till', t('Till')] as [string, string]] : []), ...kinds.map((kind): [string, string] => [kind.id, `${kind.icon} ${kind.name}`]), ...(isAdmin ? [['@people', t('People')], ['@data', t('Data')]] as Array<[string, string]> : [])];
    sections = tabs;
    const page = route.kind === '@people' && isAdmin ? people() : route.kind === '@data' && isAdmin ? dataPage() : route.kind === '@public' && hasPublic ? outside() : route.kind === '@till' && app.till && data.can('add', app.till.sales) ? till() : current ? kindPage(current) : home();
    body.replaceChildren(h('header', {}, h('strong', {}, app.name), h('span', { class: 'row', style: 'margin:0' }, user ? h('span', { class: 'soft' }, `${user.name} · ${app.roles[user.role]?.name ?? user.role}`) : null,
      h('button', { type: 'button', 'aria-label': t('Go to or find'), title: `${t('Go to or find')} (Ctrl K)`, onclick: () => palette(kit, sections) }, '⌕'),
      h('button', { type: 'button', 'aria-label': t('Light or dark'), onclick: () => { box.dataset.theme = box.dataset.theme === 'dark' ? 'light' : 'dark'; } }, '◐'),
      user ? h('button', { type: 'button', onclick: () => void signOut() }, t('Sign out')) : null)),
      h('nav', { 'aria-label': t('Sections') }, tabs.map(([id, label]) => h('button', { type: 'button', 'aria-current': route.kind === id ? 'page' : 'false', onclick: () => go(id) }, label))),
      h('main', {}, page));
  }

  async function start() {
    if (!client) { data.repeats(); if (data.state.people.length) route = { kind: hasPublic ? '@public' : '', view: '' }; else data.signAs({ id: 'owner', name: t('Owner'), role: admin }); draw(); return; }
    const { data: session } = await client.auth.getSession();
    const account = session?.session?.user;
    user = undefined;
    if (account) {
      const member = await client.from('app_members').select('role,name').eq('app', slug).eq('user_id', account.id).maybeSingle();
      // A new account asks to be let in; it can see nothing until an admin gives it a role.
      if (!member.data && !member.error) await client.from('app_members').insert({ app: slug, user_id: account.id, role: 'pending', name: account.email });
      user = { id: account.id, name: member.data?.name || account.email, role: member.data?.role ?? visitorRole ?? 'none' };
      data.signAs(user);
      const members = await client.from('app_members').select('user_id,role,name').eq('app', slug);
      data.state.people = (members.data ?? []).map((one: { user_id: string; role: string; name: string }) => ({ id: one.user_id, role: one.role, name: one.name || one.user_id.slice(0, 8) }));
    } else data.signAs({ id: 'visitor', name: t('Visitor'), role: visitorRole ?? 'none' });
    // Read in pages, so a large app is not cut off at the server's row limit.
    const records: State['records'] = {};
    sent = new Map();
    for (let from = 0; ; from += 1000) {
      const page = await client.from('app_records').select('kind,id,owner,data').eq('app', slug).order('id').range(from, from + 999);
      if (page.error) { toast(`${t('Could not load')}: ${page.error.message}`); break; }
      for (const row of page.data) { const record = { ...row.data, id: row.id, owner: row.owner ?? row.data.owner } as Row; (records[row.kind] ??= []).push(record); sent.set(row.id, JSON.stringify(record)); }
      if (page.data.length < 1000) break;
    }
    data.state.records = records;
    if (user) data.repeats();
    if (!user && hasPublic) route = { kind: '@public', view: '' };
    draw();
  }
  void start();
  return { data, go, open: (kind: string, id?: string) => openRecord(data.kindOf(kind), id), draw };
}
