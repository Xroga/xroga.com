/**
 * Looks at a page as it is drawn and tells what keeps people from using it: things without a name, text too pale to
 * read, controls too small for a finger or out of reach of the keyboard. One function that needs nothing else, so it
 * runs in a built page's own check and in any page an agent has open. Studied in Batch 7 (Lighthouse, dsh-verify); the
 * code is Xroga's own.
 */
export interface PageAudit { serious: string[]; notes: string[]; looked: number }
type Colour = [number, number, number, number];

export function auditOpenPage(page: Document = document): PageAudit {
  const view = page.defaultView!, serious: string[] = [], notes: string[] = [], all = Array.from(page.body.querySelectorAll<HTMLElement>('*')).slice(0, 4_000);
  const styles = new Map<Element, CSSStyleDeclaration>(), style = (at: Element) => { let found = styles.get(at); if (!found) styles.set(at, found = view.getComputedStyle(at)); return found; };
  const hides = new Map<Element, boolean>(), hidden = (at: Element): boolean => { let found = hides.get(at); if (found === undefined) hides.set(at, found = style(at).opacity === '0' || at.getAttribute('aria-hidden') === 'true' || at.hasAttribute('inert') || (at.parentElement ? hidden(at.parentElement) : false)); return found; };
  const seen = (at: HTMLElement) => at.getClientRects().length > 0 && style(at).visibility === 'visible' && !hidden(at);
  const words = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const where = (at: Element) => `<${at.tagName.toLowerCase()}${at.id ? ` id="${at.id}"` : typeof at.className === 'string' && at.className.trim() ? ` class="${at.className.trim().slice(0, 60)}"` : at.getAttribute('name') ? ` name="${at.getAttribute('name')}"` : ''}>`;
  const some = (list: readonly Element[]) => Array.from(new Set(list.map(where))).slice(0, 3).join(', ') + (list.length > 3 ? ' and more' : '');
  const named = (at: HTMLElement): string => {
    const by = words((at.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id ? page.getElementById(id)?.textContent : '')).join(' '));
    if (by || words(at.getAttribute('aria-label'))) return by || words(at.getAttribute('aria-label'));
    const field = at as HTMLInputElement;
    if (/^(?:INPUT|SELECT|TEXTAREA)$/.test(at.tagName)) return /^(?:submit|button|reset)$/.test(field.type) ? words(field.value) || (field.type === 'button' ? '' : field.type) : field.type === 'image' ? words(field.alt) : words(Array.from(field.labels ?? []).map((label) => label.textContent).join(' ')) || words(at.title);
    return words(at.textContent) || words(Array.from(at.querySelectorAll('img[alt],[aria-label],svg title')).map((inside) => inside.getAttribute('alt') || inside.getAttribute('aria-label') || inside.textContent).join(' ')) || words(at.title);
  };
  const shown = all.filter(seen), controls = shown.filter((at) => at.matches('button,a[href],[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],input:not([type=hidden]),select,textarea') && !(at as HTMLButtonElement).disabled);
  const isField = (at: Element) => at.matches('input:not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea'), nameless = controls.filter((at) => !named(at));
  const fields = nameless.filter(isField), hinted = fields.filter((at) => words(at.getAttribute('placeholder'))), bare = fields.filter((at) => !hinted.includes(at)), buttons = nameless.filter((at) => !isField(at));
  if (buttons.length) serious.push(`${some(buttons)} ${buttons.length === 1 ? 'has' : 'have'} no name, so a screen reader says only “button” or “link”. Add an aria-label that says what it does.`);
  if (bare.length) serious.push(`${some(bare)} ${bare.length === 1 ? 'has' : 'have'} no label, so nobody is told what to enter. Join a <label> to it.`);
  if (hinted.length) notes.push(`${hinted.length} ${hinted.length === 1 ? 'field is' : 'fields are'} named only by a placeholder, which goes away while typing`);
  const unreachable = shown.filter((at) => /^(?:button|link|tab|checkbox|switch|menuitem)$/.test(at.getAttribute('role') ?? '') && at.tabIndex < 0 && !at.hasAttribute('tabindex'));
  if (unreachable.length) serious.push(`${some(unreachable)} cannot be reached with the keyboard. Use a real <button>, or add tabindex="0" and answer Enter and Space.`);

  const colour = (text: string): Colour | undefined => { const part = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(text); return part ? [Number(part[1]), Number(part[2]), Number(part[3]), part[4] === undefined ? 1 : part[4].endsWith('%') ? parseFloat(part[4]) / 100 : Number(part[4])] : undefined; };
  const over = (top: Colour, under: Colour): Colour => [0, 1, 2].map((index) => top[index]! * top[3] + under[index]! * (1 - top[3])).concat(1) as Colour;
  /** What lies behind an element, or undefined where a picture, a gradient or a layer makes it unknowable from here. */
  const grounds = new Map<Element, Colour | undefined>(), behind = (at: Element): Colour | undefined => { if (!grounds.has(at)) grounds.set(at, beneath(at)); return grounds.get(at); };
  const beneath = (at: Element): Colour | undefined => {
    const own = style(at), paint = colour(own.backgroundColor);
    if (!paint || own.backgroundImage !== 'none' || own.opacity !== '1' || own.filter !== 'none' || own.mixBlendMode !== 'normal' || (own.backdropFilter && own.backdropFilter !== 'none')) return undefined;
    if (paint[3] === 1) return paint;
    // Something placed freely may lie over anything, and not over its parent.
    if (/^(?:absolute|fixed)$/.test(own.position)) return undefined;
    const under = at.parentElement ? behind(at.parentElement) : [255, 255, 255, 1] as Colour;
    return under && over(paint, under);
  };
  const light = (at: Colour) => { const part = [0, 1, 2].map((index) => { const value = at[index]! / 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; }); return 0.2126 * part[0]! + 0.7152 * part[1]! + 0.0722 * part[2]!; };
  /** The colours of the plain gradient behind an element, when nothing else is in between. */
  const shades = (at: Element | null): Colour[] | undefined => {
    for (; at; at = at.parentElement) {
      const own = style(at), image = own.backgroundImage;
      if (own.opacity !== '1' || own.filter !== 'none' || own.mixBlendMode !== 'normal') return undefined;
      if (image !== 'none') {
        const stops = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(image) && !/url\(|gradient\(.*gradient\(/.test(image) ? (image.match(/rgba?\([^)]*\)/g) ?? []).map(colour) : [];
        return stops.length > 1 && stops.every((stop) => stop && stop[3] === 1) ? stops as Colour[] : undefined;
      }
      if (colour(own.backgroundColor)?.[3] !== 0 || /^(?:absolute|fixed)$/.test(own.position)) return undefined;
    }
    return undefined;
  };
  const pale: Element[] = [], weak: Element[] = [];
  for (const at of shown) {
    if (at.closest('svg,canvas,[disabled],[aria-disabled=true]') || !Array.from(at.childNodes).some((node) => node.nodeType === 3 && words(node.textContent).length > 1)) continue;
    const own = style(at), ink = colour(own.color), ground = behind(at);
    const grounded = ground ? [ground] : shades(at);
    if (!ink || !grounded || own.getPropertyValue('-webkit-background-clip') === 'text') continue;
    // Over a gradient the text is judged against the shade it stands out from best, so a complaint is never a guess.
    const ratio = Math.max(...grounded.map((shade) => { const a = light(over(ink, shade)), b = light(shade); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })), size = parseFloat(own.fontSize), large = size >= 24 || (size >= 18.66 && Number(own.fontWeight) >= 700);
    if (ratio < 1.8) pale.push(at); else if (ratio < (large ? 3 : 4.5)) weak.push(at);
  }
  if (pale.length) serious.push(`The text in ${some(pale)} has almost the same colour as what is behind it, so it cannot be read. Give it a clear contrast (4.5 to 1).`);
  if (weak.length) notes.push(`${weak.length} ${weak.length === 1 ? 'piece of text is' : 'pieces of text are'} paler than the 4.5 to 1 that weak eyes need (${some(weak)})`);
  if (page.documentElement.clientWidth < 600) {
    const small = controls.filter((at) => { const box = at.getBoundingClientRect(); return box.width > 0 && !/^(?:INPUT|SELECT|TEXTAREA)$/.test(at.tagName) && Math.min(box.width, box.height) < 24 && !(at.tagName === 'A' && style(at).display === 'inline'); });
    if (small.length) notes.push(`${small.length} ${small.length === 1 ? 'control is' : 'controls are'} smaller than 24 pixels, hard to hit with a finger (${some(small)})`);
  }
  const heads = shown.filter((at) => /^H[1-6]$/.test(at.tagName)), jump = heads.find((at, index) => index > 0 && Number(at.tagName[1]) > Number(heads[index - 1]!.tagName[1]) + 1);
  if (jump) notes.push(`the headings skip a level at “${words(jump.textContent).slice(0, 50)}”`);
  if (heads.length && !heads.some((at) => at.tagName === 'H1')) notes.push('there is no main heading (h1)');
  const bareTables = shown.filter((at) => at.tagName === 'TABLE' && !/^(?:presentation|none)$/.test(at.getAttribute('role') ?? '') && (at as HTMLTableElement).rows.length > 1 && (at as HTMLTableElement).rows[0]!.cells.length > 1 && !at.querySelector('th,[role=columnheader],[role=rowheader],[scope]'));
  if (bareTables.length) notes.push(`${some(bareTables)} ${bareTables.length === 1 ? 'is a table' : 'are tables'} without header cells (th), so a screen reader cannot say which column a value belongs to`);
  // Roles that mean nothing, and roles that promise a state and never tell it.
  const roles = ' alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img image insertion link list listbox listitem log main mark marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript suggestion superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem ';
  const states: Record<string, string> = { checkbox: 'aria-checked', switch: 'aria-checked', radio: 'aria-checked', menuitemcheckbox: 'aria-checked', menuitemradio: 'aria-checked', combobox: 'aria-expanded', slider: 'aria-valuenow', scrollbar: 'aria-valuenow', heading: 'aria-level' };
  const withRole = shown.filter((at) => at.hasAttribute('role')), odd = withRole.filter((at) => { const given = words(at.getAttribute('role')).toLowerCase().split(' ').filter(Boolean); return given.length > 0 && !given.some((role) => roles.includes(` ${role} `) || role.startsWith('doc-') || role.startsWith('graphics-')); }), mute = withRole.filter((at) => { const state = states[at.getAttribute('role') ?? '']; return state && !at.hasAttribute(state) && !/^(?:INPUT|SELECT|H[1-6])$/.test(at.tagName); });
  if (odd.length) notes.push(`${some(odd)} ${odd.length === 1 ? 'has' : 'have'} a role that does not exist, so it is ignored`);
  if (mute.length) notes.push(`${some(mute)} ${mute.length === 1 ? 'does' : 'do'} not tell the state its role promises (such as ${states[mute[0]!.getAttribute('role')!]})`);
  const trapped = all.filter((at) => at.tabIndex >= 0 && at.matches('button,a[href],input:not([type=hidden]),select,textarea,[tabindex]') && !(at as HTMLButtonElement).disabled && at.closest('[aria-hidden=true]') && !at.closest('[inert]') && at.getClientRects().length > 0 && style(at).visibility === 'visible');
  if (trapped.length) notes.push(`${some(trapped)} can be reached with the keyboard but ${trapped.length === 1 ? 'is' : 'are'} hidden from screen readers`);
  const frames = shown.filter((at) => at.tagName === 'IFRAME' && !words(at.title) && !words(at.getAttribute('aria-label')) && at.getAttribute('role') !== 'presentation');
  if (frames.length) notes.push(`${some(frames)} ${frames.length === 1 ? 'is a frame' : 'are frames'} without a title`);
  const loud = Array.from(page.querySelectorAll('video,audio')).filter((at) => (at as HTMLMediaElement).autoplay && !(at as HTMLMediaElement).muted);
  if (loud.length) notes.push(`${some(loud)} plays sound without being asked`);
  // Names that point somewhere must point at one thing.
  const count = new Map<string, number>(); for (const at of Array.from(page.querySelectorAll('[id]')).slice(0, 4_000)) count.set(at.id, (count.get(at.id) ?? 0) + 1);
  const pointing = shown.filter((at) => ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for'].some((name) => (at.getAttribute(name) ?? '').split(/\s+/).some((id) => id && (count.get(id) ?? 0) > 1))), lost = shown.filter((at) => ['aria-labelledby', 'aria-describedby', ...(at.tagName === 'LABEL' ? ['for'] : [])].some((name) => { const ids = (at.getAttribute(name) ?? '').split(/\s+/).filter(Boolean); return ids.length > 0 && ids.every((id) => !count.has(id)); }));
  if (pointing.length) notes.push(`${some(pointing)} ${pointing.length === 1 ? 'points' : 'point'} at an id that is on the page more than once, so the wrong label may be read`);
  if (lost.length) notes.push(`${some(lost)} ${lost.length === 1 ? 'points' : 'point'} at an id that is not on the page, so its label is lost`);
  // People who speak to their device say the words they see.
  const spoken = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), other = controls.filter((at) => { if (isField(at) || !words(at.getAttribute('aria-label'))) return false; const see = spoken(words(at.innerText)); return see.length > 1 && !spoken(named(at)).includes(see); });
  if (other.length) notes.push(`${some(other)} ${other.length === 1 ? 'is' : 'are'} called something other than what is written on ${other.length === 1 ? 'it' : 'them'}, so it cannot be used by voice`);
  const strayItems = shown.filter((at) => at.tagName === 'LI' && !at.getAttribute('role') && !(at.parentElement && /^(?:UL|OL|MENU)$/.test(at.parentElement.tagName))), emptyHeads = heads.filter((at) => !named(at));
  if (strayItems.length) notes.push(`${some(strayItems)} ${strayItems.length === 1 ? 'lies' : 'lie'} outside a list (ul or ol)`);
  if (emptyHeads.length) notes.push(`${some(emptyHeads)} ${emptyHeads.length === 1 ? 'is a heading' : 'are headings'} without words`);
  if (all.length > 40 && !page.querySelector('main,[role=main]')) notes.push('nothing says where the main part is (main), so a screen reader cannot jump to it');
  // Fields a browser can fill in for the person, and fields that must take a pasted password.
  const own = shown.filter((at): at is HTMLInputElement => at.tagName === 'INPUT' && !(at as HTMLInputElement).disabled), asks = own.filter((at) => /^(?:email|tel|password)$/.test(at.type) && !at.autocomplete);
  if (asks.length) notes.push(`${some(asks)} ${asks.length === 1 ? 'does' : 'do'} not say what ${asks.length === 1 ? 'it asks' : 'they ask'} for (autocomplete), so the browser cannot fill ${asks.length === 1 ? 'it' : 'them'} in`);
  const refuses = own.filter((at) => /^(?:password|email|tel)$/.test(at.type) && at.onpaste !== null && /return\s+false|preventDefault/.test(String(at.onpaste)));
  if (refuses.length) serious.push(`${some(refuses)} ${refuses.length === 1 ? 'refuses' : 'refuse'} pasted text, which keeps people from using a password manager. Allow it.`);
  return { serious, notes, looked: all.length };
}
