// What the repository register once called "tests only", run in real Chrome: the page tools through the real panel, the lead book in its real database, feeds from real sites, the
// rests of busy sites in the browser's storage, and the search of past conversations.
import { browserLeadStore, manageLeads, type Lead } from '@src/agent/leads';
import { readFeed } from '@src/agent/opportunities';
import { resetSourceHealth, resilientFetch } from '@src/agent/source-health';
import { searchConversations } from '@src/store/conversation-search';
import { activeBranch, appendEntry, createConversation, deleteConversation, listConversations } from '@src/store/conversations';
import { settingsStorage } from '@src/store/settings';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel } from './panel-chat';

const signal = () => AbortSignal.timeout(20_000);
const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => { const t = performance.now(); const r = await work(); return [r, Math.round(performance.now() - t)]; };

defineCheck({
  name: 'repo-features',
  title: 'Repository features live',
  description: 'Feeds, lead book, page data, source rests and conversation search in real Chrome.',
  async run() {
    const report: Record<string, unknown> = {};
    const wrong: string[] = [];
    const expect = (ok: unknown, what: string) => { if (!ok) wrong.push(what); };

    // Feeds of every kind, from real sites and in the shapes real sites rarely show on demand.
    const feeds = { rss: 'https://habr.com/ru/rss/articles/', rdf: 'https://rss.asahi.com/rss/asahi/newsheadlines.rdf', json: 'https://www.jsonfeed.org/feed.json', site: 'https://github.blog/', cyrillic: `${FIXTURE_ORIGIN}/c-feed-1251.xml`, prefixed: `${FIXTURE_ORIGIN}/c-feed-prefixed.xml`, list: `${FIXTURE_ORIGIN}/c-feeds.opml` };
    const read = Object.fromEntries(await Promise.all(Object.entries(feeds).map(async ([kind, url]) => [kind, await readFeed(url, fetch, { signal: signal() }).then(p => p.map(o => o.title), (e: Error) => e.message)] as const)));
    report.feeds = Object.fromEntries(Object.entries(read).map(([k, v]) => [k, Array.isArray(v) ? `${v.length} posts, first: ${v[0]?.slice(0, 50)}` : v]));
    for (const kind of ['rss', 'rdf', 'json', 'site']) expect(Array.isArray(read[kind]) && read[kind].length, `feed ${kind}`);
    expect(read.cyrillic?.[0] === 'Ищу дизайнера сайта', 'feed in windows-1251');
    expect(read.prefixed?.[0] === 'Need a video editor', 'feed with its own prefix');
    expect(read.list?.length === 2, 'list of feeds');

    // The lead book: an old one is moved, 10,000 leads are saved, searched, checked for duplicates, merged and put apart.
    const mine = await browserLeadStore.get();
    try {
      await browserLeadStore.set([]);
      await chrome.storage.local.set({ 'xroga-leads': [{ id: 'old', company: 'Old Book', stage: 'new', notes: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' }] satisfies Lead[] });
      const { LeadTable } = await import('@src/local/lead-table');
      const moved = await new LeadTable<Lead>({ get: async () => (await chrome.storage.local.get('xroga-leads'))['xroga-leads'] as Lead[] | undefined, remove: () => chrome.storage.local.remove('xroga-leads') }).get();
      expect(moved.length === 1 && !(await chrome.storage.local.get('xroga-leads'))['xroga-leads'], 'old lead book moved');
      const rows = Array.from({ length: 10_000 }, (_, i) => ({ company: `Firm${i} Digital Agency`, website: `https://firm${i}.example`, fit: i === 777 ? 'needs a florist' : 'needs a website' }));
      const [, saveMs] = await timed(() => manageLeads({ action: 'save', leads: rows }));
      const [, oneMs] = await timed(() => manageLeads({ action: 'save', leads: [{ company: 'Firm5x Digital Agency', phone: '+44 20 7946 0000' }, { company: 'Brightpath Studio' }, { company: 'Brightpth Studio', email: 'hi@brightpath.example' }] }));
      const [search, searchMs] = await timed(() => manageLeads({ action: 'list', query: 'florst' }));
      const [dup, dupMs] = await timed(() => manageLeads({ action: 'duplicates' }));
      const all = await browserLeadStore.get();
      const [a, b] = all.filter(l => /^Brightp/.test(l.company ?? ''));
      await manageLeads({ action: 'merge', ids: [a!.id, b!.id] });
      const merged = (await browserLeadStore.get()).length;
      await manageLeads({ action: 'unmerge', ids: [a!.id] });
      const apart = (await browserLeadStore.get()).length;
      report.leads = { saveMs, oneMs, searchMs, dupMs, search: search.text.slice(0, 160), merged, apart };
      expect(search.text.includes('1 of ') && search.text.includes('Firm777 '), 'lead search with a typo');
      expect(dup.text.includes(`${a!.id} + ${b!.id}`), 'near-duplicate names');
      expect(merged === all.length - 1 && apart === all.length, 'merge and undo');
    } finally {
      await browserLeadStore.set(mine);
    }

    // A rest a busy site asked for is written down for the next start.
    resetSourceHealth();
    const busy = (async () => new Response('', { status: 429, headers: { 'retry-after': '120' } })) as unknown as typeof fetch;
    await resilientFetch('https://busy.example/x', { signal: signal() }, { attempts: 1, fetcher: busy }).catch(() => undefined);
    await sleep(200);
    const rests = (await chrome.storage.local.get('xroga_source_rests_v1'))['xroga_source_rests_v1'] as Record<string, unknown> | undefined;
    expect(rests?.['busy.example'], 'rest kept in storage');
    await chrome.storage.local.remove('xroga_source_rests_v1');
    resetSourceHealth();

    // Past conversations are found by what was said in them, with a typo.
    const c = await createConversation({ mode: 'ask', title: 'Untitled talk' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Compare greenhouse suppliers in Rotterdam' }] } } as Parameters<typeof appendEntry>[1]);
    const hit = await searchConversations(await listConversations(), 'grenhouse rotterdam', activeBranch);
    report.conversations = hit.map(h => h.title);
    expect(hit[0]?.id === c.id, 'conversation search');
    await deleteConversation(c.id);

    // Page data through the panel's own model loop.
    await seedFixtureModel();
    await settingsStorage.set(s => ({ ...s, defaultMode: 'auto' }));
    const window = (await chrome.windows.getCurrent()).id!;
    const texts: string[] = [];
    for (const name of ['c-rdfa.html', 'c-audit-page.html']) {
      await scriptReplies([{ toolCalls: [{ name: 'read', input: { format: 'data' } }] }, { text: 'Read it.' }]);
      const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/${name}`, active: false });
      await waitForLoad(page.id!);
      const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
      await waitForLoad(view.id!);
      await sleep(600);
      await panel(page.id!, 'type-send', { text: `PAGE-DATA ${name}` });
      for (let i = 0; i < 60 && (await panel(page.id!, 'read')).status !== 'Done'; i++) await sleep(200);
      const talk = (await listConversations()).find(x => x.title.startsWith(`PAGE-DATA ${name}`));
      texts.push(talk ? (await activeBranch(talk.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' ? [p.text] : [])) : [])).join('\n') : '');
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }
    report.pageData = texts.map(t => /(RDFa|JSON-LD) \([\s\S]{0,220}/.exec(t)?.[0] ?? t.slice(0, 200));
    const rdfa = /RDFa \(1 items\):\n\s*LocalBusiness: (.*)/.exec(texts[0]!)?.[1] ?? '';
    expect(rdfa.includes('Brightpath Studio') && rdfa.includes('Leeds'), 'RDFa');
    expect(/Dentist[\s\S]*Brightpath Dental/.test(texts[1]!), 'JSON-LD');

    // A small picture found on the page by the element that shows it: the ref comes from the page, so it is asked for first.
    {
      const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
      await waitForLoad(page.id!);
      const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
      await waitForLoad(view.id!);
      await sleep(600);
      const said = async (title: string, tool: string) => {
        const talk = (await listConversations()).find(x => x.title.startsWith(title));
        return talk ? (await activeBranch(talk.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' && p.toolName === tool ? [p.text] : [])) : [])).join('\n') : '';
      };
      const until = async (tool: string) => { for (let i = 0; i < 80 && !(await said('FIND-IMAGE', tool)); i++) await sleep(250); return said('FIND-IMAGE', tool); };
      // Refs live as long as the run, so the run waits a moment while its next step is written with the ref it just got.
      await scriptReplies([{ toolCalls: [{ name: 'find', input: { role: 'button' } }] }, { toolCalls: [{ name: 'wait', input: { ms: 3_000 } }] }]);
      await panel(page.id!, 'type-send', { text: 'FIND-IMAGE where is this button drawn' });
      const found = await until('find');
      const ref = /\[(\w*\d+)\]/.exec(found)?.[1] ?? /\b([a-z]\d+)\b/.exec(found)?.[1];
      await sleep(700);
      await scriptReplies([{ toolCalls: [{ name: 'load_tools', input: { names: ['find_image'] } }] }, { toolCalls: [{ name: 'find_image', input: { ref: ref ?? 'none' } }] }, { text: 'Located.' }]);
      const placed = await until('find_image');
      report.findImage = { ref, found: found.slice(0, 400), placed: placed.slice(0, 200) };
      expect(placed && !/^error/.test(placed) && /0\.\d+/.test(placed), 'find_image');
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }

    if (wrong.length) throw new Error(JSON.stringify({ wrong, ...report }, null, 1));
    return report;
  },
});
