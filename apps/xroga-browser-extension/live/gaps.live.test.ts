import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { findContacts } from '../src/agent/contacts';
import { fetchHtml } from '../src/agent/contact-fast';

it('reads real business sites for contacts and gaps', async () => {
  const layer = { tabs: async () => ({ activeTabId: 1 }), call: async () => ({ text: '', isError: false }), wrap: (t: string) => t } as never;
  const t0 = Date.now();
  const r = await findContacts({ sites: ['springfield-dental.co.uk', 'horsforthsmileclinic.co.uk', 'manorsquaredental.co.uk', 'templepractice.com', 'vicidental.com', 'ivory-dental.co.uk'], gaps: true }, { layer, signal: new AbortController().signal, fetchHtml });
  writeFileSync('live/results/gaps.txt', `${Date.now() - t0} ms\n${r.text}`);
}, 90_000);
