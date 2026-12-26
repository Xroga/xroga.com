import { expect, it } from 'vitest';
import { manageLeads, type Lead, type LeadStore } from '../leads';

it('saves ten thousand leads in batches without slowing as the book grows, and still never doubles one', async () => {
  let book: Lead[] = [];
  const store: LeadStore = { get: async () => book, set: async l => void (book = l) };
  const row = (i: number) => ({ name: `Shop ${i}`, email: `hello@shop${i}.test`, website: `https://www.shop${i}.test/`, url: `https://forum.test/t/${i}` });
  const save = async (from: number, n: number) => { const t = performance.now(); await manageLeads({ action: 'save', leads: Array.from({ length: n }, (_, k) => row(from + k)) }, store); return performance.now() - t; };
  for (let i = 0; i < 10_000; i += 100) await save(i, 100);
  expect(book).toHaveLength(10_000);
  const again = await save(9_900, 100);
  expect(book).toHaveLength(10_000);
  // Comparing each row with every lead took minutes in all at this size; one batch into the full book stays well under a second.
  expect(again).toBeLessThan(2_000);
}, 60_000);
