import { describe, expect, it } from 'vitest';
import { repairingPluginCaller, type PluginToolName } from '../plugin-repair';
import type { PluginFailureKind } from '../plugin-failures';

type R = { isError: boolean; failureKind?: PluginFailureKind; text: string };
const ok = (text: string): R => ({ isError: false, text });
const notFound: R = { isError: true, failureKind: 'search_again', text: 'not found' };

function scripted(replies: R[]) {
  const calls: Array<{ name: PluginToolName; body: unknown }> = [];
  return { calls, run: async (name: PluginToolName, body: unknown) => { calls.push({ name, body }); return replies.shift() ?? ok('extra'); } };
}

describe('repairing a call the provider search did not list', () => {
  it('searches again with the same words, then repeats the same call, once', async () => {
    const s = scripted([ok('found'), notFound, ok('found again'), ok('the balance')]);
    const call = repairingPluginCaller(s.run);
    await call('plugin_search', { query: 'check my Monid balance' });
    const result = await call('plugin_read', { slug: 'MONID_BALANCE', arguments: {} });
    expect(result.text).toBe('the balance');
    expect(s.calls.map(c => c.name)).toEqual(['plugin_search', 'plugin_read', 'plugin_search', 'plugin_read']);
    expect((s.calls[2]!.body as { query: string }).query).toBe('check my Monid balance (retry)');
    expect(s.calls[3]!.body).toEqual(s.calls[1]!.body);
  });

  it('uses the change search for a change', async () => {
    const s = scripted([ok('found'), notFound, ok('found again'), ok('done')]);
    const call = repairingPluginCaller(s.run);
    await call('plugin_action_search', { query: 'draft an email' });
    await call('plugin_act', { slug: 'GMAIL_CREATE_EMAIL_DRAFT', arguments: {}, request: 'x' });
    expect(s.calls.map(c => c.name)).toEqual(['plugin_action_search', 'plugin_act', 'plugin_action_search', 'plugin_act']);
  });

  it('repairs only once: a second refusal is reported as the first one was', async () => {
    const s = scripted([ok('found'), notFound, ok('found again'), { ...notFound, text: 'still not found' }]);
    const call = repairingPluginCaller(s.run);
    await call('plugin_search', { query: 'q' });
    const result = await call('plugin_read', { slug: 'S', arguments: {} });
    expect(result.text).toBe('not found');
    expect(s.calls).toHaveLength(4);
  });

  it('does nothing when there was no earlier search to repeat', async () => {
    const s = scripted([notFound]);
    const result = await repairingPluginCaller(s.run)('plugin_read', { slug: 'S', arguments: {} });
    expect(result.text).toBe('not found');
    expect(s.calls).toHaveLength(1);
  });

  it('never repairs other failures: policy refusals, reconnects, uncertain outcomes', async () => {
    for (const kind of ['policy', 'reconnect', 'uncertain', 'retry', 'auth', 'use_action_tool'] as PluginFailureKind[]) {
      const s = scripted([ok('found'), { isError: true, failureKind: kind, text: kind }]);
      const call = repairingPluginCaller(s.run);
      await call('plugin_search', { query: 'q' });
      const result = await call('plugin_read', { slug: 'S', arguments: {} });
      expect(result.text).toBe(kind);
      expect(s.calls).toHaveLength(2);
    }
  });

  it('a failed re-search returns the original failure and makes no second call', async () => {
    const s = scripted([ok('found'), notFound, { isError: true, text: 'limit' }]);
    const call = repairingPluginCaller(s.run);
    await call('plugin_search', { query: 'q' });
    const result = await call('plugin_read', { slug: 'S', arguments: {} });
    expect(result.text).toBe('not found');
    expect(s.calls.map(c => c.name)).toEqual(['plugin_search', 'plugin_read', 'plugin_search']);
  });

  it('a successful call passes straight through', async () => {
    const s = scripted([ok('data')]);
    const result = await repairingPluginCaller(s.run)('plugin_read', { slug: 'S', arguments: {} });
    expect(result.text).toBe('data');
    expect(s.calls).toHaveLength(1);
  });
});

describe('a read call for a tool the change search offered', () => {
  it('goes through the guarded change route at once, without a useless search', async () => {
    const s = scripted([notFound, ok('rows')]);
    const call = repairingPluginCaller(s.run, slug => slug === 'GOOGLESHEETS_BATCH_GET');
    const result = await call('plugin_read', { slug: 'GOOGLESHEETS_BATCH_GET', arguments: { spreadsheet_id: 'x' } });
    expect(result.text).toBe('rows');
    expect(s.calls.map(c => c.name)).toEqual(['plugin_read', 'plugin_act']);
    expect(s.calls[1]!.body).toMatchObject({ slug: 'GOOGLESHEETS_BATCH_GET', arguments: { spreadsheet_id: 'x' } });
  });
  it('reports the first refusal when the change route fails too', async () => {
    const s = scripted([notFound, { isError: true, text: 'denied' }]);
    const call = repairingPluginCaller(s.run, () => true);
    expect((await call('plugin_read', { slug: 'S', arguments: {} })).text).toBe('not found');
  });
});

describe('a change when no change search has run in this task', () => {
  it('searches by the tool’s own name, then repeats the same call', async () => {
    const s = scripted([notFound, ok('found'), ok('written')]);
    const call = repairingPluginCaller(s.run);
    const result = await call('plugin_act', { slug: 'GOOGLESHEETS_BATCH_UPDATE', arguments: { a: 1 }, request: 'x' });
    expect(result.text).toBe('written');
    expect(s.calls.map(c => c.name)).toEqual(['plugin_act', 'plugin_action_search', 'plugin_act']);
    expect((s.calls[1]!.body as { query: string }).query).toBe('googlesheets batch update (retry)');
  });
});
