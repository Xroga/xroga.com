// Many messages from one call: the same steps run once per person with no model turn between them, in a webmail whose message is written in an
// editor inside a frame that appears a moment after Compose. The page's own list of what was sent is the verdict.
import { runPlan } from '@src/agent/batch-plan';
import type { Result } from '@src/browser-control';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { evaluate } from '../checks/helpers';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'MAIL-1-send-many',
  set: 'C',
  title: 'twenty messages, each with its own body in a framed editor, go out from one batch',
  covers: 'batch foreach over compose, fill (To, Subject, rich body), send and its confirmation',
  async run(ctx) {
    const tabId = await ctx.open(`${FIXTURE_ORIGIN}/e-webmail.html?rich=1`);
    const people = Array.from({ length: 20 }, (_, i) => ({ to: `p${i}@x.test`, subject: `Plan ${i}`, body: `Hello ${i},\n\nHere is what I can do for shop ${i}.\n\nRegards,\nSam` }));
    const box = (name: string) => ({ role: 'textbox', name });
    const started = Date.now();
    const out = await runPlan(
      [{
        foreach: people,
        steps: [
          { tool: 'click', args: { target: { role: 'button', name: 'Compose' } } },
          { tool: 'fill_form', args: { fields: [{ target: box('To'), value: '${item.to}' }, { target: box('Subject'), value: '${item.subject}' }, { target: box('Message'), value: '${item.body}' }] } },
          { tool: 'click', args: { target: { role: 'button', name: 'Send' } }, expect: { for: 'text', value: 'Message sent' } },
        ],
      }],
      {
        run: async (tool, args) => {
          const r = (await ctx.call(tool, args)) as Result;
          return { text: r.ok ? 'ok' : (r.error?.message ?? 'failed'), isError: !r.ok };
        },
        test: async condition => ((await ctx.call('wait', { text: (condition as { value: string }).value, timeoutMs: 3_000 })) as Result).ok,
      },
    ).catch((e: unknown) => ({ text: String(e) }));
    const ms = Date.now() - started;
    const sent = await evaluate<string[]>(tabId, undefined, "[...document.querySelectorAll('#sent li')].map(li => li.textContent)");
    const good = people.filter((p, i) => sent[i] === `SENT to ${p.to} | subject: ${p.subject} | ${p.body.replace(/\n+/g, ' ')} END`).length;
    // One blank line between paragraphs arrives as one blank line.
    const html = await evaluate<string>(tabId, undefined, "document.querySelector('#sent li')?.dataset.html ?? ''");
    if (html !== 'Hello 0,<div><br></div><div>Here is what I can do for shop 0.</div><div><br></div><div>Regards,</div><div>Sam</div>') return outcome('the paragraphs arrive as written', html, false);
    // Correcting a draft: select all, then type, replaces the text instead of adding to it.
    await ctx.call('click', { target: { role: 'button', name: 'Compose' } });
    await ctx.call('fill_form', { fields: [{ target: box('To'), value: 'fix@x.test' }, { target: box('Subject'), value: 'Fix' }, { target: box('Message'), value: 'first draft' }] });
    await ctx.call('press', { keys: 'Control+A', target: box('Message') });
    await ctx.call('type', { text: 'final text', target: box('Message') });
    await ctx.call('click', { target: { role: 'button', name: 'Send' } });
    const corrected = await evaluate<string>(tabId, undefined, "[...document.querySelectorAll('#sent li')].at(-1)?.textContent ?? ''");
    if (corrected !== 'SENT to fix@x.test | subject: Fix | final text END') return outcome('select all, then type, replaces the draft', JSON.stringify({ corrected }), false);
    return outcome('all 20 arrive once, each with its own body', JSON.stringify({ good, sent: sent.length, ms, perMessage: Math.round(ms / people.length), first: sent[0], out: out.text.slice(0, 500) }), good === 20 && sent.length === 20);
  },
});
