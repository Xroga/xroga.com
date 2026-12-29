/**
 * A message cannot be taken back, so the same address is not written to twice in a run by accident: a model that sends one as a try and then the whole list
 * sends the first person two. What was sent is read off the calls themselves (an address and a written text, then a submit). Typing the address again is
 * refused once, with the reason; the same call again goes through, for a person who asked for a second message.
 */
import type { LayerPort } from './ports';

const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** A message is written text; a sign-in or a search carries an address too and is not one. */
const MESSAGE_CHARS = 40;

export const addressesIn = (text: string): string[] => (text.match(ADDRESS) ?? []).map(a => a.toLowerCase());

export class SentOnce {
  readonly #sent = new Set<string>();
  readonly #told = new Set<string>();
  #typed: string[] = [];

  has(address: string): boolean {
    return this.#sent.has(address.toLowerCase());
  }

  layer(layer: LayerPort): LayerPort {
    return {
      tabs: () => layer.tabs(),
      tabInfo: tabId => layer.tabInfo(tabId),
      wrap: (text, source) => layer.wrap(text, source),
      call: async (tool, args, signal) => {
        const values = typedValues(tool, args);
        const again = [...new Set(values.flatMap(addressesIn))].filter(a => this.#sent.has(a) && !this.#told.has(a));
        if (again.length) {
          again.forEach(a => this.#told.add(a));
          const message = `Nothing was typed: a message to ${again.join(', ')} was already sent in this run. Leave them out and go on with the others. If the person asked for a second message to them, send the same call again.`;
          return { ok: false, error: { code: 'INVALID_ARGUMENT', message }, text: message } as never;
        }
        const result = await layer.call(tool, args, signal);
        if (result.ok) {
          this.#typed.push(...values);
          if (result.receipt?.sensitive === 'submit') {
            if (this.#typed.some(v => v.length >= MESSAGE_CHARS && !addressesIn(v).length)) this.#typed.flatMap(addressesIn).forEach(a => this.#sent.add(a));
            this.#typed = [];
          }
        }
        return result;
      },
    };
  }
}

/** The text a call puts into the page. */
function typedValues(tool: string, args: unknown): string[] {
  const a = (args ?? {}) as { value?: unknown; text?: unknown; fields?: Array<{ value?: unknown }> };
  const values = tool === 'fill_form' ? (a.fields ?? []).map(f => f?.value) : tool === 'set' ? [a.value] : tool === 'type' ? [a.text] : [];
  return values.filter((v): v is string => typeof v === 'string');
}
