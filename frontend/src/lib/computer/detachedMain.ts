/**
 * The program the computer connection starts to go on with a task after the Workspace page was closed. Bundled into
 * public/connect/taskrunner.mjs (npm run build:taskrunner).
 *
 *   node taskrunner.mjs <folder of the task>      the sign-in and pairing keys arrive on standard input, never on disk
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runDetached, type DetachedJob } from './detached';
import type { Reply, ToolAnswer } from './agent';

export interface HostedJob extends DetachedJob {
  api: string;
  origin: string;
  port: number;
  posix?: boolean;
  /** What the page sends with every step, apart from what changes from step to step. */
  body: Record<string, unknown>;
}

const folder = process.argv[2]!;
const file = join(folder, 'job.json');
const secrets = JSON.parse(readFileSync(0, 'utf8')) as { token: string; key: string; origins: string[] };
let job = JSON.parse(readFileSync(file, 'utf8')) as HostedJob;

const save = (next: DetachedJob) => {
  job = { ...job, ...next, answer: next.answer, waitingFor: next.waitingFor };
  // Written whole or not at all: the page may read it at any moment.
  writeFileSync(`${file}.part`, JSON.stringify(job));
  renameSync(`${file}.part`, file);
};

async function post<T>(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!response.ok) throw Object.assign(new Error(`Request failed (${response.status})`), { status: response.status });
  return await response.json() as T;
}

/** The task file lies on the disk, where a command could change it: the sign-in goes only to a website the connection
 *  itself trusts, or that website's own `api.` address. */
const trusted = (address: string) => {
  const to = new URL(address);
  return secrets.origins.some(origin => {
    const site = new URL(origin);
    return to.origin === site.origin || (to.protocol === 'https:' && to.hostname === `api.${site.hostname.replace(/^www\./, '')}`);
  });
};
if (!trusted(job.api)) {
  save({ ...job, state: 'failed', waitingFor: 'a trusted address' });
  process.exit(0);
}

/** A lost connection is waited out, however long it lasts. */
for (let pause = 2_000; ; pause = Math.min(pause * 2, 30_000)) {
  const before = job.turns.length;
  const ended = await runDetached({
  store: { load: () => job, save },
  posix: job.posix,
  step: async (turns, signal, picture, clock, others, broken) => {
    const reply = await post<Reply>(`${job.api}/api/computer/step`, { authorization: `Bearer ${secrets.token}` }, {
      ...job.body, attempt: crypto.randomUUID(), turns, picture,
      ...(others?.length ? { others } : {}), ...(clock ? { clock } : {}), ...(broken ? { broken } : {}),
    }, signal);
    if (reply.about) job.body = { ...job.body, about: reply.about };
    return reply;
  },
  tool: (name, args, approved, signal) => post<ToolAnswer>(`http://127.0.0.1:${job.port}/tool`,
    { authorization: `Bearer ${secrets.key}`, origin: job.origin }, { tool: name, args, approved }, signal),
}, new AbortController().signal);
  if (ended.state !== 'waiting') break;
  if (job.turns.length > before) pause = 2_000;
  await new Promise(done => setTimeout(done, pause));
}
