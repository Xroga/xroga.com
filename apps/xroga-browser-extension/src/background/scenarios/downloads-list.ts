// browser_data downloads_list on the real browser: a real file is downloaded from the internet, then listed by name, state and size, with no folder path in the answer.
import { runBrowserData } from '../../agent/browser-data';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S8-downloads-list',
  set: 'C',
  title: 'a real download is listed with its name, state and size, and without its folder',
  covers: 'browser_data downloads_list: chrome.downloads.search, newest first, filter by name, file name only',
  async run() {
    const url = 'https://www.w3.org/Icons/w3c_home.png';
    const id = await chrome.downloads.download({ url, filename: 'Xroga-Canary/w3c-s8-list.png', conflictAction: 'uniquify' });
    for (let i = 0; i < 40; i++) {
      const [d] = await chrome.downloads.search({ id });
      if (d?.state !== 'in_progress') break;
      await new Promise(r => setTimeout(r, 250));
    }
    const all = await runBrowserData({ action: 'downloads_list', max: 5 });
    const filtered = await runBrowserData({ action: 'downloads_list', text: 'w3c-s8-list' });
    const none = await runBrowserData({ action: 'downloads_list', text: 'zzz-no-such-file-zzz' });
    await chrome.downloads.removeFile(id).catch(() => undefined);
    await chrome.downloads.erase({ id }).catch(() => undefined);
    const checks: Record<string, boolean> = {
      listed: !all.isError && /w3c-s8-list/.test(all.text) && /complete/.test(all.text),
      sized: /\d+(\.\d)? (KB|B)/.test(filtered.text),
      fromSite: /from w3\.org/.test(filtered.text),
      noFolder: !/[\\/]Xroga-Canary|Users[\\/]/.test(filtered.text),
      filterWorks: !filtered.isError && /downloads · 1,/.test(filtered.text),
      emptyIsAnswer: !none.isError && /nothing matches/.test(none.text),
    };
    return outcome(
      'the real download is listed by file name only, complete, with its size and source site; a filter finds it and a non-match says so',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), filtered: filtered.text.slice(0, 300) }),
      Object.values(checks).every(Boolean),
    );
  },
});
