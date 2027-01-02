// A page the person points at as the source of their data is read whole: the last row of a long table, collapsed text, field values,
// an editor, a closed shadow root and a frame from another origin. What was read is then written into another page's field.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { layer } from '../layer';
import { openTab } from '../tabs';
import { approveAll, setResponder } from '../prompts';
import { defineCheck } from './registry';

const MARKS = ['MARK-HEADING', 'Item 600', '1800 USD', 'MARK-COLLAPSED', 'MARK-TEXTAREA', 'MARK-INPUT-7731', 'MARK-EDITABLE', 'MARK-SHADOW', 'MARK-FRAME'];

defineCheck({
  name: 'read-source',
  title: 'A data page is read whole and written from',
  description: 'Table, hidden text, fields, editor, shadow root and frame are all read.',
  async run() {
    const previous = setResponder(approveAll);
    const source = await openTab(`${FIXTURE_ORIGIN}/c-source-data.html`);
    const target = await openTab(`${FIXTURE_ORIGIN}/c-field-text.html`);
    try {
      const { session } = await layer();
      await session.share(source.id!);
      await session.share(target.id!);
      const report: Record<string, { ms: number; chars: number; missing: string[] }> = {};
      for (const [name, args] of [['read', { tabId: source.id! }], ['snapshot', { tabId: source.id!, window: 'page' }]] as const) {
        const at = Date.now();
        const result = await session.call(name, args as never);
        const text = `${result.text}\n${result.page?.snapshot ?? ''}`;
        report[name] = { ms: Date.now() - at, chars: text.length, missing: MARKS.filter(m => !text.includes(m)) };
      }
      await chrome.scripting.executeScript({ target: { tabId: target.id! }, func: () => { const t = document.createElement('textarea'); t.setAttribute('aria-label', 'Copied'); document.body.prepend(t); } });
      const snap = await session.call('snapshot', { tabId: target.id!, window: 'page' });
      const ref = /\[(\w+)\]/.exec((snap.page?.snapshot ?? snap.text).split('\n').find(l => /textbox "Copied"/.test(l)) ?? '')?.[1];
      const copy = 'Item 600 · 1800 USD · MARK-FRAME supplier: Northwind';
      const typed = await session.call('type', { tabId: target.id!, target: { ref: ref! }, text: copy });
      const [got] = await chrome.scripting.executeScript({ target: { tabId: target.id! }, func: () => document.querySelector('textarea')!.value });
      if (got!.result !== copy) throw new Error(`write: ${typed.text.slice(0, 300)}`);
      // Between them, the two ways of reading miss nothing.
      const missed = report.read!.missing.filter(m => report.snapshot!.missing.includes(m));
      if (missed.length) throw new Error(`neither read saw: ${missed.join(', ')} · ${JSON.stringify(report)}`);
      return report;
    } finally {
      for (const t of [source, target]) await chrome.tabs.remove(t.id!).catch(() => undefined);
      setResponder(previous);
    }
  },
});
