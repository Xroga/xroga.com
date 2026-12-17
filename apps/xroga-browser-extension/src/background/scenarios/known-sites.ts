// The address book on real sites: Wikipedia and Hacker News are kept with search addresses; a question finds the right site, `open` gives the results address, and the real page loads on it.
import { KNOWN_SITES_KEY, runKnownSites } from '../../agent/known-sites';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-known-sites',
  set: 'C',
  title: 'a known site with a search address takes the agent straight to real results',
  covers: 'known_sites: add with {query} template, search by the question, open with a query, navigate to the resolved address',
  async run(ctx) {
    await chrome.storage.local.remove(KNOWN_SITES_KEY);
    await runKnownSites({ action: 'add', name: 'Wikipedia', url: 'https://en.wikipedia.org/', description: 'Encyclopedia articles about animals, people, places and science.', searchUrl: 'https://en.wikipedia.org/w/index.php?search={query}' });
    await runKnownSites({ action: 'add', name: 'Hacker News', url: 'https://news.ycombinator.com/', description: 'Technology news, startup discussion and programming links.', searchUrl: 'https://hn.algolia.com/?q={query}' });
    const found = await runKnownSites({ action: 'search', query: 'encyclopedia article about an animal' });
    const opened = await runKnownSites({ action: 'open', name: 'wikipedia', query: 'okapi giraffe relative' });
    const to = /Go to (\S+?)( \(|\.$)/.exec(opened.text)?.[1] ?? '';
    const tabId = await ctx.open(to || 'about:blank');
    await new Promise(r => setTimeout(r, 2000));
    const tab = await chrome.tabs.get(tabId);
    const page = await ctx.call('read', { format: 'text' });
    await chrome.storage.local.remove(KNOWN_SITES_KEY);
    const checks: Record<string, boolean> = {
      ranked: found.text.indexOf('Wikipedia') >= 0 && (found.text.indexOf('Hacker News') < 0 || found.text.indexOf('Wikipedia') < found.text.indexOf('Hacker News')),
      resolved: to === 'https://en.wikipedia.org/w/index.php?search=okapi%20giraffe%20relative',
      landedOnResults: /okapi/i.test(tab.url ?? '') || /okapi/i.test(tab.title ?? '') || /okapi/i.test(page.text),
      realPage: page.ok && page.text.length > 500 && /okapi/i.test(page.text),
    };
    return outcome(
      'the question finds Wikipedia, open gives the results address, and the real Okapi page or results load',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), to, url: tab.url, title: tab.title }),
      Object.values(checks).every(Boolean),
    );
  },
});
