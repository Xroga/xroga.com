// Drags in real Chrome through the tools the agent uses: a mouse-driven handle, the browser's own drag and drop, and a painted (canvas) board.
// Each must land, and each is timed. Arguments: {"reps": 4}. Reports milliseconds; asserts only that every drag did its work, never a speed.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { layer } from '../layer';
import { attach } from '../spike-session';
import { defineCheck } from './registry';
import { evaluate, withTab } from './helpers';

const button = (name: string) => ({ role: 'button', name });
const CASES = [
  { name: 'handle', page: 'd-drag.html', tool: 'drag', input: async () => ({ from: button('Handle'), to: button('Target') }), state: 'window.dragState.pointer', good: /over target/ },
  { name: 'native', page: 'd-drag.html', tool: 'drag', input: async () => ({ from: button('Card'), to: button('Drop zone') }), state: 'window.dragState.native', good: /dropped card/ },
  {
    name: 'canvas', page: 'konva-board.html', tool: 'canvas',
    input: async (tabId: number) => {
      const [x, y, w, h] = await evaluate<[number, number, number, number]>(tabId, undefined, `(()=>{const s=document.querySelector('#stage').getBoundingClientRect();return [s.x,s.y,innerWidth,innerHeight]})()`);
      return { action: 'drag', at: [(x + 120) / w, (y + 200) / h], to: [(x + 400) / w, (y + 100) / h] };
    },
    state: `document.querySelector('#state').textContent`, good: /card at 3[34]\d,[56]\d/,
  },
];

defineCheck({
  name: 'drag-bench',
  title: 'Drags land, and how long they take',
  description: 'A mouse handle, a native drag and drop and a canvas shape, each dragged several times on a fresh page.',
  async run(args) {
    const { session } = await layer();
    const rows: Array<{ name: string; ms: number; state: unknown; ok: boolean; error?: string }> = [];
    for (const c of CASES)
      for (let i = 0; i < Number(args.reps ?? 4); i++)
        await withTab(`${FIXTURE_ORIGIN}/${c.page}`, async tab => {
          await attach(tab.tabId);
          await session.call('snapshot' as never, { tabId: tab.tabId } as never);
          const input = await c.input(tab.tabId);
          const started = performance.now();
          const result = await session.call(c.tool as never, { ...input, tabId: tab.tabId } as never);
          const ms = Math.round(performance.now() - started);
          const state = await evaluate(tab.tabId, undefined, c.state);
          rows.push({ name: c.name, ms, state, ok: c.good.test(String(state)), ...(result.ok ? {} : { error: `${result.error?.code} ${result.error?.message}` }) });
        });
    if (rows.some(r => !r.ok)) throw new Error(`drags that did not land: ${JSON.stringify(rows)}`);
    return { rows };
  },
});
