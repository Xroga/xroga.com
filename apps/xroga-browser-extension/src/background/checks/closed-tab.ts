// A late call on a tab that has been closed, with nobody waiting for it, must not become an extension error.
import { defineCheck } from './registry';
import { sleep } from './helpers';

defineCheck({
  name: 'closed-tab',
  title: 'Closed tab is not an error',
  description: 'A rejection from a closed tab is silenced in the real service worker; any other one is still reported.',
  async run() {
    const seen: Array<{ message: string; silenced: boolean }> = [];
    const watch = (event: Event) => {
      const rejection = event as PromiseRejectionEvent;
      seen.push({ message: String((rejection.reason as Error)?.message), silenced: rejection.defaultPrevented });
    };
    self.addEventListener('unhandledrejection', watch);
    try {
      const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
      await chrome.tabs.remove(tab.id!);
      void chrome.tabs.get(tab.id!);
      void chrome.tabs.update(tab.id!, { active: true });
      void Promise.reject(new Error('a different failure'));
      await sleep(800);
    } finally {
      self.removeEventListener('unhandledrejection', watch);
    }
    const gone = seen.filter(s => s.message.includes('No tab with id') || s.message.includes('No tab with given id'));
    const other = seen.find(s => s.message === 'a different failure');
    if (gone.length !== 2 || gone.some(s => !s.silenced) || !other || other.silenced) throw new Error(JSON.stringify(seen));
    return { seen };
  },
});
