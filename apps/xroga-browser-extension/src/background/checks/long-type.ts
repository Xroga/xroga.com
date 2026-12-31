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

defineCheck({
  name: 'chat-send',
  title: 'A chat box that shows Send only after typing is still sent',
  description: 'Enter submits a box whose Send button appears with the first character (it used to be refused as a changed target).',
  async run() {
    const previous = setResponder(approveAll);
    const tab = await openTab(`${FIXTURE_ORIGIN}/c-field-text.html`);
    try {
      const { session } = await layer();
      await session.share(tab.id!);
      await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        world: 'MAIN',
        func: () => {
          const form = document.createElement('form');
          form.action = '/chat';
          form.innerHTML = '<input aria-label="Message the assistant"><output></output>';
          const box = form.querySelector('input')!;
          box.addEventListener('input', () => {
            if (form.querySelector('button')) return;
            const send = document.createElement('button');
            send.textContent = 'Send prompt';
            box.after(send);
          });
          form.addEventListener('submit', event => {
            event.preventDefault();
            form.querySelector('output')!.textContent = `sent:${box.value}`;
          });
          document.body.prepend(form);
        },
      });
      const snap = await session.call('snapshot', { tabId: tab.id!, window: 'page' });
      const line = (snap.page?.snapshot ?? snap.text).split('\n').find(l => /textbox "Message the assistant"/.test(l)) ?? '';
      const ref = /\[(\w+)\]/.exec(line)?.[1];
      if (!ref) throw new Error(`no chat box: ${snap.text.slice(0, 600)}`);
      const result = await session.call('type', { tabId: tab.id!, target: { ref }, text: 'hello there', submit: true });
      const [read] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: () => document.querySelector('output')!.textContent });
      if (read!.result !== 'sent:hello there') throw new Error(`${result.text.slice(0, 600)} · page shows "${read!.result}"`);
      return { sent: read!.result };
    } finally {
      await chrome.tabs.remove(tab.id!).catch(() => undefined);
      setResponder(previous);
    }
  },
});
