import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { findOpportunities } from '../src/agent/opportunities';

it('reads the UK and EU tender sources for real', async () => {
  const out: string[] = [];
  for (const q of ['website design', 'software development']) {
    const t0 = Date.now();
    const r = await findOpportunities({ queries: [q], sources: ['uktenders', 'eutenders'], sinceDays: 30 }, { signal: new AbortController().signal, wrap: t => t });
    out.push(`## ${q} ${Date.now() - t0} ms\n${r.text.slice(0, 1800)}`);
  }
  writeFileSync('live/results/tenders.txt', out.join('\n\n'));
}, 90_000);
