// What a run sends on every turn. The whole catalogue is over 80 tools and about 120,000 characters, and every model turn waits for all of it to be read, cached or not:
// measured on the model's provider, a decision took 8.9 s with everything and under 5 s with a small list. So a run starts with the tools nearly every task uses, plus the
// ones whose own descriptions fit the request, and `load_tools` (one line per remaining tool) brings in any other. Nothing is removed: a tool named directly is loaded and run.
import { capabilityEntries, matchCapabilities } from './capability-router';
import { agentSystemPrompt } from './prompt';
import type { AgentTool } from './tools';

/** On every turn: seeing, acting, searching, finishing, and the small tools the loop itself leans on. */
export const CORE_TOOLS: ReadonlySet<string> = new Set([
  'tabs', 'navigate', 'snapshot', 'read', 'find', 'click', 'set', 'type', 'press', 'fill_form', 'form_model', 'scroll', 'wait', 'handle_dialog', 'upload', 'batch', 'submit_each',
  'done', 'ask_user', 'plan', 'web_search', 'find_opportunities', 'find_contacts', 'leads', 'outreach', 'job_alerts', 'find_businesses', 'find_hiring', 'http_get', 'extract_rows', 'calculate', 'delegate', 'hunt_leads', 'run_code', 'read_sheet', 'write_grid', 'find_skill', 'read_skill',
  'plugin_search',
  // Workers are offered in every parent run from the first reply: whether to split is the model's choice from the shape of the work (WORKER_RULE), never
  // the request's words. Held back, the tool and its rule were missing, so a several-service request ran as one long thread (12.7 min, 2026-12-22).
  'start_parallel_tasks', 'parallel_task_status',
  // A worker in a pipeline (only workers have them): its instruction says to hand items on or take them, from the first reply.
  'hand_items', 'take_items',
]);

/**
 * The tools that act on a page. A run that has gone two turns without looking at a page (a hunt with the finding tools) stops sending them until it
 * does, or calls one: their 17,000 characters of descriptions went out with every turn of a 30-turn hunt (2026-12-24: each request's size is what the
 * provider's first word waits on). Page tasks keep them from the first reply.
 */
export const PAGE_TOOLS = ['click', 'set', 'type', 'press', 'fill_form', 'form_model', 'scroll', 'wait', 'handle_dialog', 'upload'] as const;
/** Calls that look at a page: after one, the page tools come in. */
export const PAGE_VIEWS = new Set(['navigate', 'tabs', 'snapshot', 'read', 'find', 'extract_rows', 'screenshot', 'canvas', 'read_sheet']);

export const LOAD_TOOLS = 'load_tools';

function loadTool(deferred: readonly AgentTool[]): AgentTool {
  const line = (t: AgentTool) => `${t.name}: ${(t.description.split(/(?<=[.;:])\s|\(/)[0] ?? '').replace(/[.;:]$/, '').trim().slice(0, 70)}`;
  return {
    name: LOAD_TOOLS,
    source: 'agent',
    group: 'working',
    description: `More tools are ready to use. Name the ones the task needs, all in one call, and they are yours from the next reply:\n${deferred.map(line).join('\n')}`,
    parameters: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' }, description: 'Tool names from the list' } }, required: ['names'], additionalProperties: false },
  };
}

/** A file sent with the request is read or converted with one of these. */
const FILE_TOOLS = ['read_attachment', 'read_file', 'read_pdf', 'convert_image', 'ocr'];

/**
 * The tools a skill, playbook or saved guidance calls for by name. Only an unmistakable mention counts: a name with an underscore, or one written as code, so that ordinary
 * words ("table", "plan", "media") in prose bring nothing in.
 */
export function namedTools(text: string, tools: readonly AgentTool[]): string[] {
  return tools.map(t => t.name).filter(name => new RegExp(name.includes('_') ? `\\b${name}\\b` : `\`${name}\``).test(text));
}

/**
 * The tool list a run starts with, and the full list it can load from (absent when everything is already in). What is already known to be needed is wired in from the first
 * turn: the tools the request's words fit, the ones its skills and guidance name, and the file tools when a file came with it.
 */
const HUNT_TOOLS: ReadonlySet<string> = new Set(['find_opportunities', 'find_contacts', 'leads', 'outreach', 'job_alerts', 'find_businesses', 'find_hiring', 'hunt_leads']);
// English and Roman Urdu/Hindi words that mean people, companies, work or reaching out are wanted.
const HUNT_WORDS = /lead|client|customer|prospect|job|hiring|hire|recruit|vacan|career|business|compan|agenc|vendor|supplier|founder|startup|investor|sponsor|influencer|creator|buyer|seller|freelanc|gig|project|work for|contact|e-?mail|phone|outreach|pitch|message|follow.?up|sales|market|opportunit|find people|dhoond|dhundh|kaam|naukri|gahak|grahak/i;

const WORKER_TOOLS: ReadonlySet<string> = new Set(['start_parallel_tasks', 'parallel_task_status']);
// Asked for by name, many items, or several separate things to cover.
const SPLIT_WORDS = /\b([3-9]\d|\d{3,})\b|agents?\b|workers?\b|parallel|leads?\b|clients|customers|prospects|jobs\b|compare|several|multiple|research|each of|for each|एजेंट|वर्कर|ایجنٹ/i;

export function startingTools(full: AgentTool[], request: string, known: { guidance?: string; files?: boolean; keep?: readonly string[] } = {}): { tools: AgentTool[]; full?: AgentTool[] } {
  const rest = full.filter(t => !CORE_TOOLS.has(t.name));
  const fits = new Set(matchCapabilities(request, capabilityEntries(rest)).map(hit => hit.call.split(' ')[0]));
  for (const name of [...namedTools(known.guidance ?? '', rest), ...(known.files ? FILE_TOOLS : []), ...(known.keep ?? [])]) fits.add(name);
  // Asked to close tabs: the one tool that closes many at once is there from the first reply.
  if (/tab|टैब|ٹیب/i.test(request) && /clos|band|बंद|بند/i.test(request)) fits.add('browser_data');
  // Client, job and business hunting is paid for on every turn it is offered: left out when the request plainly is not about that.
  // Only a plain English request is judged this way; in any other script the words cannot be read, so the tools stay.
  const hunting = !/^[\x00-\x7F\u2018-\u201D\u2026]*$/.test(request) || HUNT_WORDS.test(`${request}\n${known.guidance ?? ''}`);
  // A worker is a whole run of its own, paid like one: offered from the start only for work that splits.
  const splits = SPLIT_WORDS.test(`${request}\n${known.guidance ?? ''}`);
  const deferred = full.filter(t => !fits.has(t.name) && (!CORE_TOOLS.has(t.name) || (!hunting && HUNT_TOOLS.has(t.name)) || (!splits && WORKER_TOOLS.has(t.name))));
  if (!deferred.length) return { tools: full };
  return { tools: [...full.filter(t => !deferred.includes(t)), loadTool(deferred)], full };
}

/** The instruction lines that apply only once these tools are in: sent with the load, so the standing prompt stays short. */
export function addedGuidance(before: readonly string[], after: readonly string[]): string {
  const had = new Set(agentSystemPrompt({ tools: [...before] }).split('\n'));
  return agentSystemPrompt({ tools: [...after] })
    .split('\n')
    .filter(line => line.trim() && !had.has(line))
    .join('\n');
}
