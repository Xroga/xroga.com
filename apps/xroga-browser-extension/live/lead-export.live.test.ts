// "export my leads as a CSV" on an unrelated open page (the owner's video: google.com), empty lead book. Real model, simulated page.
import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { apiKey, runLive, type Scenario } from './harness';
import { LEADS_TOOL, csvSave, manageLeads, type Lead } from '@src/agent/leads';

const book: Lead[] = [];
const store = { get: async () => book, set: async (l: Lead[]) => { book.splice(0, book.length, ...l); } };

const REPEATS = Number(process.env.LIVE_REPEATS ?? 3);
const LABEL = process.env.LIVE_LABEL ?? 'run';
const SCENARIO: Scenario = {
  request: 'export my leads as a CSV',
  url: 'https://www.google.com/',
  title: 'Google',
  extraTools: [LEADS_TOOL],
  agentTool: async call => {
    if (call.toolName !== 'leads') return { text: 'not available here', isError: true };
    const done = await manageLeads(call.input, store);
    csvSave(call.input, done);
    return done;
  },
  outline: ['link "Gmail"', 'link "Images"', 'searchbox "Search"', 'button "Google Search"', 'button "I\'m Feeling Lucky"'].join('\n'),
};
const live = apiKey() ? describe : describe.skip;
live('lead export on an unrelated page', () => {
  it(`records the calls over ${REPEATS} runs`, async () => {
    const runs = [];
    for (let i = 0; i < REPEATS; i++) runs.push(await runLive(SCENARIO));
    const rows = runs.map(r => ({ tools: r.calls.map(c => `${c.turn}:${c.tool}:${c.ms}ms`), turns: r.modelTurns, wallMs: r.wallMs, end: r.end }));
    mkdirSync('live/results', { recursive: true });
    writeFileSync(`live/results/lead-export-${LABEL}.json`, JSON.stringify(rows, null, 2));
    console.log(LABEL, JSON.stringify(rows));
    expect(runs.length).toBe(REPEATS);
  }, 600_000);
});
