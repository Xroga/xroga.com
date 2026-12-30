// A long text typed into a field arrives whole, line breaks included, and fast (it used to be one key at a time).
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { layer } from '../layer';
import { openTab } from '../tabs';
import { approveAll, setResponder } from '../prompts';
import { defineCheck } from './registry';

defineCheck({
  name: 'long-type',
  title: 'Long text goes in at once',
  description: 'Two long lines typed into a textarea are read back exactly, in a few seconds.',
  async run() {
    const previous = setResponder(approveAll);
    const tab = await openTab(`${FIXTURE_ORIGIN}/c-field-text.html`);
    try {
      const { session } = await layer();
      await session.share(tab.id!);
      await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: () => { const t = document.createElement('textarea'); t.setAttribute('aria-label', 'Long brief'); document.body.prepend(t); } });
      const snap = await session.call('snapshot', { tabId: tab.id!, window: 'page' });
      const line = (snap.page?.snapshot ?? snap.text).split('\n').find(l => /textbox "Long brief"/.test(l)) ?? '';
      const ref = /\[(\w+)\]/.exec(line)?.[1];
      if (!ref) throw new Error(`no textarea: ${snap.text.slice(0, 600)}`);
      const text = `${'Build a car showroom site with motion graphics. '.repeat(20)}\n${'Ten models, ünïcode, 🚗 and more. '.repeat(20)}`;
      const at = Date.now();
      const result = await session.call('type', { tabId: tab.id!, target: { ref }, text });
      const ms = Date.now() - at;
      const [read] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: () => document.querySelector('textarea')!.value });
      if (read!.result !== text) throw new Error(`${result.text.slice(0, 400)} · got ${String(read!.result).length} of ${text.length}`);
      if (ms > 15_000) throw new Error(`slow: ${ms} ms`);
      return { characters: text.length, ms };
    } finally {
      await chrome.tabs.remove(tab.id!).catch(() => undefined);
      setResponder(previous);
    }
  },
});
