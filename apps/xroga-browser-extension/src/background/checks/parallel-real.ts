// Real-model measurement of the worker path against doing the same job in one agent: four independent three-step pages, each giving a code after a short load.
//   NB_LIVE=1 node fixtures/autorun.mjs parallel-real --args '{"model":"deepseek-v4.1-flash-1214","baseUrl":"https://api.zurelay.com/v1","arms":["parallel","single"]}'
// Grading is by the answer containing the four codes (the page decides them); wall time, workers seen at once and the codes found are reported per arm.
import { openDB } from 'idb';
import { runManager } from '@src/extension/index';
import { activeBranch, listConversations } from '@src/store/conversations';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel } from './panel-chat';

const ALL_CODES = ['K7Q2-41', 'M3X9-86', 'R5T8-20', 'V1B6-73', 'H4N7-15', 'W9C3-62', 'D2F8-37', 'P6L1-94', 'S8J5-08', 'T3Y7-51', 'B9G2-46', 'Z5M4-29', 'C6R3-18', 'N2K9-74', 'F8H5-33', 'Q4D7-69', 'J1W6-82', 'X9T2-05', 'L5P8-47', 'Y3V1-90'];
type Job = { id: string; label: string; state: string; after?: string[]; windowId?: number; result?: string; outcome?: string; conversationId?: string; createdAt?: number; startedAt?: number; endedAt?: number };
// The worker job table lives in IndexedDB (local/job-table.ts); this reads the same store the product writes.
const readJobs = async (): Promise<Job[]> => {
  const db = await openDB('xroga-worker-jobs', 1, { upgrade(d) { if (!d.objectStoreNames.contains('jobs')) d.createObjectStore('jobs', { keyPath: 'id' }); } });
  try { return (await db.getAll('jobs')) as Job[]; } finally { db.close(); }
};
const urlsFor = (n: number) => Array.from({ length: n }, (_, i) => `${FIXTURE_ORIGIN}/par-${i + 1}.html`);
const job = (n: number) => `Each of these ${n} pages has a three-step account check (choose a region, confirm, then a confirmation code appears after a short load). Get the confirmation code from every page and list all ${n}.`;

const TASKS: Record<string, (n: number) => string> = {
  parallel: n => `${job(n)} Use start_parallel_tasks with one worker per page, then collect the results: ${urlsFor(n).join(' ')}`,
  single: n => `${job(n)} Do it yourself, one page after another, in this tab; do not use start_parallel_tasks or delegate: ${urlsFor(n).join(' ')}`,
  free: n => `${job(n)} ${urlsFor(n).join(' ')}`,
};

defineCheck({
  name: 'parallel-real',
  title: 'Workers against one agent, real model',
  description: 'Four independent three-step pages, with start_parallel_tasks and without; wall time and the codes found.',
  async run(raw) {
    const args = raw as unknown as { model: string; baseUrl: string; arms?: string[]; repeat?: number; activeRunLimit?: number; pages?: number; prompt?: string };
    const response = await fetch('http://localhost:8787/__live/keys');
    if (!response.ok) throw new Error('Run with NB_LIVE=1');
    const key = ((await response.json()) as Record<string, string | undefined>).openai;
    const provider = { id: 'real', kind: 'openai-compatible', name: 'Real', baseUrl: args.baseUrl, models: [{ name: args.model, overrides: { contextWindow: 64000 } }] };
    const stored = (await chrome.storage.local.get('nb.settings'))['nb.settings'] ?? {};
    await chrome.storage.local.set({
      'nb.providers': [provider],
      'nb.keys': { real: key },
      'nb.settings': { ...stored, defaultMode: 'auto', defaultModel: { providerId: 'real', model: args.model } },
    });
    if (args.activeRunLimit) runManager.setFallbackActiveRunLimit(args.activeRunLimit);
    await chrome.storage.local.remove('xroga_parallel_jobs_v1');
    const before = new Set((await readJobs()).map(j => j.id));
    const window = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(800);
    const out: Array<Record<string, unknown>> = [];
    try {
      for (let rep = 0; rep < (args.repeat ?? 1); rep++) {
        for (const arm of args.arms ?? ['parallel', 'single']) {
          await panel(page.id!, 'click', { label: 'New chat' });
          await sleep(600);
          const known = new Set((await listConversations()).map(c => c.id));
          const start = Date.now();
          const n = Math.min(20, args.pages ?? 4);
          // arm "prompt": the person's own words, which name no workers or tools; whether to split the work is the model's choice.
          await panel(page.id!, 'type-send', { text: arm === 'prompt' && args.prompt ? args.prompt : TASKS[arm]!(n) });
          const firstSeen = new Map<string, number>();
          const lastActive = new Map<string, number>();
          let maxActive = 0;
          let maxWindows = 0;
          const everJobs = new Map<string, Job>();
          const sampler = setInterval(async () => {
            const jobs = (await readJobs()).filter(j => !before.has(j.id));
            const active = jobs.filter(j => j.state === 'starting' || j.state === 'running').length;
            if (active > maxActive) maxActive = active;
            maxWindows = Math.max(maxWindows, (await chrome.windows.getAll()).length);
            for (const j of jobs) everJobs.set(j.id, j);
          }, 150);
          for (let i = 0; i < 40 && (await panel(page.id!, 'read')).status === 'Done'; i++) await sleep(50);
          let last = await panel(page.id!, 'read');
          for (let i = 0; i < 5000; i++) {
            last = await panel(page.id!, 'read');
            if (last.status === 'Done') break;
            await sleep(200);
          }
          clearInterval(sampler);
          const ms = Date.now() - start;
          const text = `${last.transcript}\n${last.body}`;
          const codes = ALL_CODES.slice(0, Math.min(20, args.pages ?? 4));
          const found = codes.filter(c => text.includes(c));
          const workers = (await listConversations()).filter(c => !known.has(c.id) && c.title.startsWith('Worker: '));
          // The parent's tool calls, reply by reply (names only): shows whether the model split the work, and if not, what it did instead.
          const parent = (await listConversations()).find(c => !known.has(c.id) && !c.title.startsWith('Worker: '));
          const replies = parent ? (await activeBranch(parent.id)).flatMap(e => { const m = (e as { message?: { role?: string; parts?: Array<{ type?: string; toolName?: string }> } }).message; return m?.role === 'assistant' ? [(m.parts ?? []).filter(p => p.type === 'tool-call').map(p => p.toolName).join('+') || 'text'] : []; }) : [];
          out.push({ arm, rep, ms, replies, status: last.status, found: found.length, ok: found.length === codes.length, pages: codes.length, maxWindows, jobs: everJobs.size, byState: [...everJobs.values()].reduce((m: Record<string, number>, j) => ((m[j.state] = (m[j.state] ?? 0) + 1), m), {}), failedJobs: [...everJobs.values()].filter(j => j.state !== 'completed').map(j => `${j.label}:${j.state}:${j.result ?? ''}`).slice(0, 8), workers: workers.length, maxActive,
            // Each worker's own timeline (seconds from the request): when it began, when it ended, and what it waited for. Overlapping spans with no
            // `after` mean the parts ran side by side without waiting on each other.
            timeline: [...everJobs.values()].map(j => ({ label: j.label, after: j.after ?? [], outcome: j.outcome ?? j.state, began: j.startedAt ? +((j.startedAt - start) / 1000).toFixed(1) : null, ended: j.endedAt ? +((j.endedAt - start) / 1000).toFixed(1) : null, result: (j.result ?? '').slice(0, 300) })),
            answer: text.slice(-3000) });
        }
      }
      return { model: args.model, runs: out };
    } finally {
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
      runManager.setFallbackActiveRunLimit(undefined);
      await chrome.storage.local.remove(['xroga_parallel_jobs_v1', 'nb.keys']);
    }
  },
});
