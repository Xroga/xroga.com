/** Elements made from code. Text only ever goes in as text, never as markup. */
export type Child = Node | string | number | null | undefined | false | Child[];
export type Props = Record<string, unknown>;
export function h(tag: string, props: Props = {}, ...children: Child[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value as EventListener);
    else if (key in element && key !== 'list' && key !== 'form') (element as unknown as Props)[key] = value;
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  const add = (child: Child) => { if (Array.isArray(child)) child.forEach(add); else if (child !== null && child !== undefined && child !== false) element.append(child instanceof Node ? child : String(child)); };
  children.forEach(add);
  return element;
}
