/** More screens of an app (appView.ts): the command menu, the counter till, letters, a timeline to drag and the print settings. */
import type { AppData, Kind, Row } from './appData';
import { h, type Child } from './dom';
import { chapter, readEpub } from './epub';

export type Kit = {
  data: AppData; t: (text: string) => string;
  show: (...children: Child[]) => void; close: () => void; draw: () => void;
  toast: (text: string, undo?: () => void) => void;
  go: (kind: string) => void; open: (kind: Kind, id?: string) => void;
  /** Sends through the app's own server function, when one is deployed. */
  send?: (to: string, subject: string, text: string) => Promise<boolean>;
};

/** Every section, "new …", favourites and records, found by typing. Opened with Ctrl or Command and K. */
export function palette(kit: Kit, sections: Array<[string, string]>) {
  const { data, t } = kit, list = h('div', { role: 'listbox', 'aria-label': t('Results'), style: 'display:grid;gap:.25rem;max-height:50vh;overflow:auto' });
  type Entry = [string, () => void];
  const fixed: Entry[] = [
    ...sections.map(([id, label]): Entry => [label, () => { kit.close(); kit.go(id); }]),
    ...data.app.kinds.filter((kind) => data.can('add', kind.id)).map((kind): Entry => [`+ ${t('New')} ${kind.one}`, () => kit.open(kind)]),
    ...data.stars().map((one): Entry => [`★ ${data.title(one.kind.id, one.row.id)}`, () => kit.open(one.kind, one.row.id)]),
  ];
  const paint = (text: string) => {
    const wanted = text.trim().toLowerCase();
    const found: Entry[] = [...fixed.filter(([label]) => label.toLowerCase().includes(wanted)), ...data.search(text, 20).map((one): Entry => [`${data.title(one.kind.id, one.row.id)} · ${one.kind.one}`, () => kit.open(one.kind, one.row.id)])];
    list.replaceChildren(...(found.length ? found.slice(0, 40).map(([label, run]) => h('button', { type: 'button', role: 'option', style: 'text-align:start', onclick: run }, label)) : [h('p', { class: 'soft' }, t('Nothing found.'))]));
  };
  paint('');
  const input = h('input', { type: 'search', style: 'width:100%;margin-bottom:.5rem', 'aria-label': t('Go to or find'), placeholder: t('Go to or find'), oninput: (event: Event) => paint((event.target as HTMLInputElement).value), onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); (list.querySelector('button') as HTMLButtonElement | null)?.click(); } } });
  kit.show(input, list);
  input.focus();
}

/** Bars on a line of time: drag one to move it, drag its end to lengthen it; arrow keys move it a day, with Shift its end. */
export function timeline(kit: Kit, kind: Kind, found: Row[]): HTMLElement | null {
  const { data, t } = kit, day = 86_400_000;
  const dated = found.filter((row) => row[kind.date]).map((row) => ({ row, from: Date.parse(String(row[kind.date]).slice(0, 10)), to: Date.parse(String(row[kind.end] || row[kind.date]).slice(0, 10)) + day }));
  if (!dated.length) return null;
  const low = Math.min(...dated.map((one) => one.from)), width = Math.max(...dated.map((one) => one.to)) - low || day;
  const move = (id: string, days: number, ends: boolean) => { const result = data.shift(kind.id, id, days, ends); if (result.problems.length) kit.toast(result.problems[0]!.text); kit.draw(); };
  return h('div', { class: 'card' }, h('p', { class: 'soft' }, t('Drag a bar to move it, or its end to lengthen it.')), dated.sort((a, b) => a.from - b.from).map((one) => {
    const editable = data.can('edit', kind.id, one.row), name = data.title(kind.id, one.row.id);
    let startX = 0, ends = false, dragged = false;
    const bar = h('button', { type: 'button', 'data-bar': one.row.id, 'aria-label': `${name}, ${String(one.row[kind.date])} → ${String(one.row[kind.end] || one.row[kind.date])}`, style: `inset-inline-start:${(one.from - low) / width * 100}%;width:${Math.max((one.to - one.from) / width * 100, 3)}%;touch-action:pan-y`,
      onpointerdown: (event: PointerEvent) => { if (!editable) return; startX = event.clientX; const box = bar.getBoundingClientRect(); ends = !!kind.end && box.right - event.clientX < 16; dragged = false; bar.setPointerCapture(event.pointerId); },
      onpointermove: (event: PointerEvent) => { if (!editable || !bar.hasPointerCapture(event.pointerId)) return; const by = event.clientX - startX; if (Math.abs(by) > 4) dragged = true; if (ends) bar.style.paddingInlineEnd = `${Math.max(0, by)}px`; else bar.style.transform = `translateX(${by}px)`; },
      onpointerup: (event: PointerEvent) => { if (!dragged) return; const rtl = getComputedStyle(bar).direction === 'rtl', track = bar.parentElement!.getBoundingClientRect().width || 1; move(one.row.id, Math.round((event.clientX - startX) * (rtl ? -1 : 1) / track * width / day), ends); },
      onclick: () => { if (!dragged) kit.open(kind, one.row.id); dragged = false; },
      onkeydown: (event: KeyboardEvent) => { if (!editable || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return; event.preventDefault(); move(one.row.id, event.key === 'ArrowRight' ? 1 : -1, event.shiftKey && !!kind.end); (document.querySelector(`[data-bar="${one.row.id}"]`) as HTMLElement | null)?.focus(); } }, name);
    return h('div', {}, h('small', {}, `${name} · ${String(one.row[kind.date])} → ${String(one.row[kind.end] || one.row[kind.date])}`), h('div', { class: 'track' }, bar));
  }));
}

/** Messages written from this record, to copy or to open in the person's own mail program. Nothing is sent by the app. */
export function letters(kit: Kit, kind: Kind, id: string): Child {
  const { data, t } = kit, mine = (data.app.letters ?? []).filter((one) => one.kind === kind.id);
  if (!mine.length) return null;
  return h('div', { class: 'row' }, mine.map((letter) => h('button', { type: 'button', onclick: () => {
    let subject = data.fillIn(kind.id, id, letter.subject), body = data.fillIn(kind.id, id, letter.body);
    // "to" names a field of this record, or a link and the field of what it points at: "customer.email".
    const [first = '', second] = (letter.to ?? '').split('.'), record = data.full(kind.id, id)!, link = kind.fields.find((field) => field.id === first);
    const to = second && link ? String(data.full(link.to, String(record[first]))?.[second] ?? '') : String(record[first] ?? '');
    const mail = h('a', { class: 'main-button', style: 'padding:.6rem;border-radius:8px' }, t('Open in my mail')) as HTMLAnchorElement;
    const point = () => { mail.href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`; };
    point();
    kit.show(h('h2', {}, t(letter.name)), h('p', { class: 'soft' }, to ? `${t('To')}: ${to}` : t('No address is on this record.')),
      h('label', { class: 'field' }, t('Subject'), h('input', { value: subject, oninput: (event: Event) => { subject = (event.target as HTMLInputElement).value; point(); } })),
      h('label', { class: 'field' }, t('Message'), h('textarea', { rows: 8, value: body, oninput: (event: Event) => { body = (event.target as HTMLTextAreaElement).value; point(); } })),
      h('div', { class: 'row' }, kit.send && to ? h('button', { type: 'button', class: 'main-button', onclick: () => void kit.send!(to, subject, body).then((sent) => { if (sent) { kit.close(); kit.toast(t('Sent')); } }) }, t('Send now')) : null, mail, h('button', { type: 'button', onclick: () => { void navigator.clipboard?.writeText(`${subject}\n\n${body}`).then(() => kit.toast(t('Copied'))); } }, t('Copy')), h('button', { type: 'button', onclick: kit.close }, t('Close'))),
      h('p', { class: 'soft' }, t(kit.send ? 'Send now goes through your own server.' : 'This app sends nothing itself.')));
  } }, t(letter.name))));
}

/** The name, address, footer and logo printed on every record. */
export function paperForm(kit: Kit, save: () => void): HTMLElement {
  const { data, t } = kit, paper = (data.state.paper ??= {});
  const field = (key: 'company' | 'address' | 'footer', label: string) => h('label', { class: 'field' }, t(label), h('textarea', { rows: key === 'company' ? 1 : 2, value: paper[key] ?? '', onchange: (event: Event) => { paper[key] = (event.target as HTMLTextAreaElement).value; save(); } }));
  return h('div', { class: 'card' }, h('h2', {}, t('Printed pages')), field('company', 'Business name'), field('address', 'Address and contacts'), field('footer', 'Footer, for example how to pay'),
    h('label', { class: 'field' }, t('Logo'), h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: (event: Event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file || file.size > 500_000) { if (file) kit.toast(t('Choose a picture under 500 KB.')); return; }
      const reader = new FileReader();
      reader.onload = () => { paper.logo = String(reader.result); save(); kit.draw(); };
      reader.readAsDataURL(file);
    } })), paper.logo ? h('img', { src: paper.logo, alt: t('Logo'), style: 'max-height:4rem' }) : null);
}

/** A counter screen: touch or scan products, take the money, print the receipt. It takes no card payments itself. */
export function createTill(kit: Kit) {
  const bill = new Map<string, number>();
  let wanted = '', given = '', method = '', customer = '';
  return function till(): Child[] {
    const { data, t } = kit, setup = data.app.till!, products = data.kindOf(setup.products), sales = data.kindOf(setup.sales);
    const price = setup.price ?? products.fields.find((field) => field.type === 'money')!.id, money = products.fields.find((field) => field.id === price)!;
    const lines = sales.fields.find((field) => field.type === 'lines')!;
    const product = lines.columns.find((column) => column.type === 'link' && column.to === setup.products)!, quantity = lines.columns.find((column) => column.type === 'number')!, each = lines.columns.find((column) => column.type === 'money')!;
    const code = products.fields.find((field) => /^(code|sku|barcode)$/i.test(field.id))?.id;
    const rows = data.list(setup.products, { sort: products.title }), chosen = [...bill].map(([id, count]) => ({ id, count, row: data.full(setup.products, id)! })).filter((one) => one.row);
    // A customer's group may take something off every price.
    const groups = setup.groups, people = groups ? data.list(groups.customers, { sort: data.kindOf(groups.customers).title }) : [];
    const link = groups ? data.kindOf(groups.customers).fields.find((field) => field.type === 'link')! : undefined;
    const group = link && customer ? data.full(link.to, String(data.full(groups!.customers, customer)?.[link.id] ?? '')) : undefined;
    const off = group ? Math.min(Math.max(Number(group[groups!.off]) || 0, 0), 100) : 0;
    const costOf = (row: Row) => Math.round((Number(row[price]) || 0) * (100 - off)) / 100;
    const total = Math.round(chosen.reduce((sum, one) => sum + one.count * costOf(one.row), 0) * 100) / 100;
    const left = (row: Row) => (setup.stock ? Number(row[setup.stock]) || 0 : Infinity);
    const add = (id: string, by: number) => { const row = data.full(setup.products, id); if (!row) return; const next = Math.min((bill.get(id) ?? 0) + by, left(row)); if (next <= 0) bill.delete(id); else bill.set(id, next); if (next < (bill.get(id) ?? 0) + by && by > 0) kit.toast(t('No more in stock.')); kit.draw(); };
    const methods = sales.fields.find((field) => field.type === 'choice' && field.id !== sales.stage?.field);
    const grid = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(8rem,1fr))' });
    const paint = () => grid.replaceChildren(...rows.filter((row) => !wanted || data.title(setup.products, row.id).toLowerCase().includes(wanted.toLowerCase())).map((row) => h('button', { type: 'button', disabled: left(row) <= (bill.get(row.id) ?? 0), style: 'min-height:5rem', onclick: () => add(row.id, 1) }, h('strong', {}, data.title(setup.products, row.id)), h('br'), data.show(money, row[price]))));
    paint();
    const change = Math.round((Number(given) - total) * 100) / 100;
    const changeLine = h('p', { class: 'big', role: 'status' }, given && change >= 0 ? `${t('Change')}: ${data.show(money, change)}` : '');
    const pay = () => {
      const values: Record<string, unknown> = { [lines.id]: chosen.map((one) => ({ [product.id]: one.id, [quantity.id]: one.count, [each.id]: costOf(one.row) })) };
      if (methods) values[methods.id] = method || methods.choices[0];
      if (sales.date) values[sales.date] = '{today}';
      if (setup.stock && chosen.some((one) => left(data.full(setup.products, one.id)!) < one.count)) return kit.toast(t('No more in stock.'));
      const result = data.add(sales.id, values);
      if (result.problems.length) return kit.toast(result.problems.map((problem) => problem.text).join(' '));
      if (setup.stock) for (const one of chosen) data.change(setup.products, one.id, { [setup.stock]: left(data.full(setup.products, one.id)!) - one.count });
      const paper = data.state.paper ?? {}, back = given && change >= 0 ? change : undefined;
      bill.clear(); given = ''; customer = ''; kit.draw();
      kit.show(h('div', { class: 'receipt' }, paper.logo ? h('img', { src: paper.logo, alt: '', style: 'max-height:3rem' }) : null, h('h2', {}, paper.company || data.app.name), paper.address ? h('p', { style: 'white-space:pre-wrap' }, paper.address) : null,
        h('p', { class: 'soft' }, new Date().toLocaleString(data.app.language)), chosen.map((one) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${one.count} × ${data.title(setup.products, one.id)}`), data.show(money, one.count * costOf(one.row)))),
        off ? h('p', {}, `${t('Discount')}: ${off}%`) : null,
        h('p', { class: 'big' }, `${t('Total')}: ${data.show(money, total)}`), back !== undefined ? h('p', {}, `${t('Change')}: ${data.show(money, back)}`) : null, paper.footer ? h('p', { style: 'white-space:pre-wrap' }, paper.footer) : null),
        h('div', { class: 'row screen' }, h('button', { type: 'button', class: 'main-button', onclick: () => window.print() }, t('Print')), h('button', { type: 'button', onclick: kit.close }, t('Next customer'))));
    };
    return [h('h1', { tabindex: -1 }, t('Till')),
      h('input', { type: 'search', style: 'width:100%;margin-bottom:.75rem', 'aria-label': t('Find or scan a product'), placeholder: t('Find or scan a product'), value: wanted, oninput: (event: Event) => { wanted = (event.target as HTMLInputElement).value; paint(); },
        onkeydown: (event: KeyboardEvent) => { if (event.key !== 'Enter') return; event.preventDefault(); const typed = wanted.trim().toLowerCase(); const hit = rows.find((row) => code && String(row[code]).toLowerCase() === typed) ?? rows.find((row) => typed && data.title(setup.products, row.id).toLowerCase().includes(typed)); if (hit) { wanted = ''; add(hit.id, 1); } } }),
      grid,
      h('section', { class: 'card', style: 'margin-top:1rem', 'aria-label': t('Bill') }, h('h2', {}, t('Bill')), chosen.length ? chosen.map((one) => h('div', { class: 'row' }, h('span', { class: 'grow' }, data.title(setup.products, one.id)),
        h('button', { type: 'button', 'aria-label': `${t('One less')}: ${data.title(setup.products, one.id)}`, onclick: () => add(one.id, -1) }, '−'), h('strong', {}, String(one.count)), h('button', { type: 'button', 'aria-label': `${t('One more')}: ${data.title(setup.products, one.id)}`, onclick: () => add(one.id, 1) }, '+'),
        h('span', {}, data.show(money, one.count * costOf(one.row))))) : h('p', { class: 'soft' }, t('Touch a product to add it.')),
        groups && people.length ? h('label', { class: 'field' }, t('Customer'), h('select', { onchange: (event: Event) => { customer = (event.target as HTMLSelectElement).value; kit.draw(); } }, h('option', { value: '' }, '—'), people.map((one) => h('option', { value: one.id, selected: one.id === customer }, data.title(groups.customers, one.id))))) : null,
        off ? h('p', {}, `${t('Discount')}: ${off}%`) : null,
        h('p', { class: 'big' }, `${t('Total')}: ${data.show(money, total)}`),
        methods ? h('label', { class: 'field' }, methods.label, h('select', { onchange: (event: Event) => { method = (event.target as HTMLSelectElement).value; } }, methods.choices.map((one) => h('option', { value: one, selected: one === method }, t(one))))) : null,
        h('label', { class: 'field' }, t('Cash given'), h('input', { type: 'number', step: 'any', value: given, oninput: (event: Event) => { given = (event.target as HTMLInputElement).value; const back = Math.round((Number(given) - total) * 100) / 100; changeLine.textContent = given && back >= 0 ? `${t('Change')}: ${data.show(money, back)}` : ''; } })), changeLine,
        h('button', { type: 'button', class: 'main-button', disabled: !chosen.length, onclick: pay }, t('Take the payment')))];
  };
}

/** An attached EPUB book, a chapter at a time; where you stopped is remembered on this device. */
export function reader(kit: Kit, name: string, url: string): Child {
  const { t } = kit;
  return h('button', { type: 'button', onclick: async () => {
    try {
      const book = await readEpub(new Uint8Array(await (await fetch(url)).arrayBuffer())), key = `xroga-book:${name}:${url.length}`;
      let at = 0;
      try { at = Math.min(Number(localStorage.getItem(key)) || 0, book.chapters.length - 1); } catch { /* storage may be closed to the page */ }
      const page = async () => {
        const words = await chapter(book, at);
        try { localStorage.setItem(key, String(at)); } catch { /* as above */ }
        const turn = (by: number) => { at += by; void page(); };
        kit.show(h('h2', {}, book.title || name), h('p', { class: 'soft' }, `${t('Chapter')} ${at + 1} / ${book.chapters.length}`), words,
          h('div', { class: 'row' }, h('button', { type: 'button', disabled: at === 0, onclick: () => turn(-1) }, t('Back')), h('button', { type: 'button', disabled: at >= book.chapters.length - 1, onclick: () => turn(1) }, t('Next')), h('button', { type: 'button', onclick: kit.close }, t('Close'))));
      };
      if (!book.chapters.length) return kit.toast(t('This book has no chapters.'));
      await page();
    } catch { kit.toast(t('This book could not be opened.')); }
  } }, t('Read'));
}

/** A pad to sign with a finger or the mouse. */
export function signature(kit: Kit, label: string, value: { url?: string } | '', onchange: (value: unknown) => void): HTMLElement {
  const canvas = h('canvas', { width: 600, height: 200, role: 'img', 'aria-label': label, style: 'display:block;width:100%;max-width:30rem;touch-action:none;background:#fff;border:1px solid var(--line);border-radius:8px' }) as HTMLCanvasElement;
  const pen = canvas.getContext('2d')!;
  pen.lineWidth = 3; pen.lineCap = 'round'; pen.strokeStyle = '#111';
  if (value && value.url && /^data:image\//.test(value.url)) { const old = new Image(); old.onload = () => pen.drawImage(old, 0, 0); old.src = value.url; }
  const point = (event: PointerEvent): [number, number] => { const box = canvas.getBoundingClientRect(); return [(event.clientX - box.left) / box.width * canvas.width, (event.clientY - box.top) / box.height * canvas.height]; };
  canvas.addEventListener('pointerdown', (event) => { canvas.setPointerCapture(event.pointerId); pen.beginPath(); pen.moveTo(...point(event)); });
  canvas.addEventListener('pointermove', (event) => { if (!canvas.hasPointerCapture(event.pointerId)) return; pen.lineTo(...point(event)); pen.stroke(); });
  canvas.addEventListener('pointerup', () => onchange({ name: 'signature.png', url: canvas.toDataURL('image/png') }));
  return h('span', {}, canvas, h('button', { type: 'button', onclick: () => { pen.clearRect(0, 0, canvas.width, canvas.height); onchange(''); } }, kit.t('Sign again')));
}

/** A large photo is made smaller before it is kept, so records stay light on any device. */
export function readPicture(file: File, done: (value: { name: string; url: string; small?: string }) => void) {
  const keep = () => { const reader = new FileReader(); reader.onload = () => done({ name: file.name, url: String(reader.result) }); reader.readAsDataURL(file); };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400_000) return keep();
  const image = new Image(), url = URL.createObjectURL(file);
  image.onerror = () => { URL.revokeObjectURL(url); keep(); };
  image.onload = () => {
    URL.revokeObjectURL(url);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const thumb = document.createElement('canvas'), less = Math.min(1, 320 / Math.max(canvas.width, canvas.height));
    thumb.width = Math.round(canvas.width * less); thumb.height = Math.round(canvas.height * less);
    thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    done({ name: file.name, url: canvas.toDataURL(type, 0.85), small: thumb.toDataURL(type, 0.8) });
  };
  image.src = url;
}

/** A calendar file for one record, with a reminder, so the person's own calendar does the reminding. */
export function calendarFile(title: string, date: string, time = '', note = ''): string {
  const clean = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const day = date.slice(0, 10).replace(/-/g, ''), clock = /^(\d{1,2}):(\d{2})/.exec(time || date.slice(11));
  const start = clock ? `DTSTART:${day}T${clock[1]!.padStart(2, '0')}${clock[2]}00` : `DTSTART;VALUE=DATE:${day}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Xroga//App//EN', 'BEGIN:VEVENT', `UID:${day}-${Math.random().toString(36).slice(2)}@app`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`, start, `SUMMARY:${clean(title)}`, note ? `DESCRIPTION:${clean(note)}` : '',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${clean(title)}`, `TRIGGER:${clock ? '-PT1H' : '-PT15H'}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

/** Which fields are printed, in what order, under what heading: one design for each kind of record. */
export function printDesigner(kit: Kit, kind: Kind, save: () => void, back: () => void) {
  const { data, t } = kit, fields = data.fieldsFor(kind.id).filter((field) => field.type !== 'file');
  const all = (data.state.paper ??= {}), layout = ((all.layouts ??= {})[kind.id] ??= { title: '', fields: fields.map((field) => field.id), accent: '#17202e', note: '' });
  const paint = () => {
    const order = [...layout.fields.map((id) => fields.find((field) => field.id === id)).filter((field) => !!field), ...fields.filter((field) => !layout.fields.includes(field.id))];
    const move = (id: string, by: number) => { const at = layout.fields.indexOf(id), to = at + by; if (to < 0 || to >= layout.fields.length) return; layout.fields.splice(at, 1); layout.fields.splice(to, 0, id); save(); paint(); };
    kit.show(h('h2', {}, `${t('Print layout')}: ${kind.one}`),
      h('label', { class: 'field' }, t('Heading'), h('input', { value: layout.title, placeholder: kind.one, onchange: (event: Event) => { layout.title = (event.target as HTMLInputElement).value; save(); } })),
      h('label', { class: 'field' }, t('Colour'), h('input', { type: 'color', value: layout.accent, onchange: (event: Event) => { layout.accent = (event.target as HTMLInputElement).value; save(); } })),
      order.map((field) => h('div', { class: 'row' }, h('label', { class: 'grow' }, h('input', { type: 'checkbox', checked: layout.fields.includes(field!.id), onchange: (event: Event) => { if ((event.target as HTMLInputElement).checked) layout.fields.push(field!.id); else layout.fields = layout.fields.filter((id) => id !== field!.id); save(); paint(); } }), ` ${field!.label}`),
        h('button', { type: 'button', 'aria-label': `${t('Up')}: ${field!.label}`, onclick: () => move(field!.id, -1) }, '↑'), h('button', { type: 'button', 'aria-label': `${t('Down')}: ${field!.label}`, onclick: () => move(field!.id, 1) }, '↓'))),
      h('label', { class: 'field' }, t('Closing words'), h('textarea', { rows: 3, value: layout.note, onchange: (event: Event) => { layout.note = (event.target as HTMLTextAreaElement).value; save(); } })),
      h('button', { type: 'button', class: 'main-button', onclick: back }, t('Done')));
  };
  paint();
}
