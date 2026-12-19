// The complexity router: which way a request is executed, decided with cheap rules before any model call. It adds no model and no second
// orchestrator: it only decides what the existing run is offered and how it starts.
//
//   direct   - an explicit, safe, single read: answered from the page with no model call (direct-read.ts)
//   readers  - a question for the web: search and top pages read in parallel before the first model turn (routing.ts, subagents.ts)
//   single   - one model-driven agent: the ordinary case; worker tools are not even offered
//   multi    - several independent parts or a long, staged request: the worker tools are offered (at most four tasks, three at a time)
//
// Offering a tool a task does not need costs tokens on every turn and invites a swarm where one agent is faster, so "multi" has to be earned.
import { directRead } from './direct-read';
import { isResearchRequest } from './routing';
import { skillsFor } from './skills';

export type Route = 'direct' | 'readers' | 'single' | 'multi';

export interface RouteDecision {
  route: Route;
  /** Whether start_parallel_tasks and parallel_task_status are offered to this run. */
  offerWorkers: boolean;
  /** Why, in words a person can read in a log. */
  reasons: string[];
}

const SITE = /\bhttps?:\/\/[^\s"'<>)]+|\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|ai|dev|app|co|uk|edu|gov|info|me|xyz)\b/gi;
const PARALLEL_WORDS = /\b(?:in parallel|simultaneously|at the same time|concurrently|separately for each|split (?:the )?work|one worker per|several agents|multiple agents|sub-?agents?)\b/i;
const STAGED = /\b(?:then|after that|afterwards|finally|once (?:that|it|they)(?:'s| is| are)? done)\b/gi;
const BUILD_AFTER_RESEARCH = /\b(?:research|investigate|analy[sz]e|compare|study)\b[\s\S]{0,200}\b(?:implement|build|create|write|prepare|set up|configure|apply|fix|update)\b/i;

function distinctSites(request: string): number {
  const hosts = new Set<string>();
  for (const m of request.match(SITE) ?? []) {
    try {
      hosts.add(new URL(/^https?:/i.test(m) ? m : `https://${m}`).hostname.replace(/^www\./, '').toLowerCase());
    } catch {
      /* not a site */
    }
  }
  return hosts.size;
}

function listItems(request: string): number {
  const numbered = request.match(/(?:^|\n)\s*(?:\d+[.)]|[-*•])\s+\S/g)?.length ?? 0;
  return numbered;
}

/** The route for a request. `hasWorkers` is true when this conversation already started workers, whose status a follow-up still needs. */
/** Hunting for clients, leads or prospects is many independent searches and reads: workers are always offered for it, whatever the wording. */
const MANY = /\b(find|collect|gather|compile|research|list|build|get)\b[^.\n]{0,30}\b(\d{2,3})\b[^.\n]{0,40}\b(companies|businesses|people|leads|clients|customers|prospects|contacts|emails?|sites|websites|products|candidates|influencers|creators|competitors|listings|jobs|opportunities)\b|\bfor each of (these|the) \d+/i;
/** Two or more separate counts of things to collect ("20 website clients and 20 automation clients"), or a stated split into categories: independent workstreams. */
const COUNTS = /(\b\d{1,3}\b[^.\n]{0,40}\b(clients?|customers?|leads?|prospects?|buyers?|companies|businesses|contacts|keywords|competitors|campaigns|tables|queries|pages|products)\b)[\s\S]{0,160}(\b\d{1,3}\b[^.\n]{0,40}\b(clients?|customers?|leads?|prospects?|buyers?|companies|businesses|contacts|keywords|competitors|campaigns|tables|queries|pages|products)\b)|\b(each|every|per) (category|service|type|kind|niche|industry|region|country)\b/i;
/** A wide study of something with several sides (a business, an ad account, a database, a market): its parts can be looked at at the same time. */
const WIDE = /\b(audit|analy[sz]e|analysis|research|review|study|investigate|diagnose|assess)\b[^.\n]{0,60}\b(business|database|account|campaigns?|competitors?|market|website|site|codebase|schema|store|funnel|ads?)\b/i;
const HUNT = /\b(find|get|bring|hunt|search|look)\b[^.\n]{0,60}\b(clients?|customers?|leads?|prospects?|buyers?)\b|\b(client|lead|prospect)\s+(hunt|hunting|generation|research)\b/i;

/** A request that collects people or items from the web (clients, leads, prospects, sources, products, candidates). */
export const collects = (text: string): boolean => HUNT.test(text) || MANY.test(text) || COUNTS.test(text);

export function routeFor(request: string, options: { hasWorkers?: boolean } = {}): RouteDecision {
  const text = request.trim();
  const reasons: string[] = [];
  if (!text) return { route: 'single', offerWorkers: !!options.hasWorkers, reasons: ['empty request'] };

  if (directRead(text)) return { route: 'direct', offerWorkers: !!options.hasWorkers, reasons: ['an explicit open-and-read of one site'] };

  const sites = distinctSites(text);
  const stages = text.match(STAGED)?.length ?? 0;
  const items = listItems(text);
  if (PARALLEL_WORDS.test(text)) reasons.push('the request asks for parallel or split work');
  if (sites >= 3) reasons.push(`${sites} different sites named`);
  if (items >= 3) reasons.push(`${items} listed parts`);
  if (skillsFor(text).some(skill => skill.id === 'work-split')) reasons.push('a work-split playbook applies');
  if (text.length > 280 && stages >= 2) reasons.push('a long request with several stages');
  if (BUILD_AFTER_RESEARCH.test(text) && text.length > 120) reasons.push('research followed by implementation');

  // One reason is a hint, not a proof: a short request that merely mentions "then" stays with one agent. It takes a clear signal.
  if (HUNT.test(text)) reasons.push('hunting for clients is many independent searches');
  if (MANY.test(text)) reasons.push('a long list of independent items to collect');
  if (COUNTS.test(text)) reasons.push('several separate things to collect that can be worked at the same time');
  if (WIDE.test(text)) reasons.push('a wide study whose parts can be looked at at the same time');
  const clear = COUNTS.test(text) || WIDE.test(text) || MANY.test(text) || HUNT.test(text) || PARALLEL_WORDS.test(text) || sites >= 3 || items >= 3 || reasons.length >= 2;
  if (clear || options.hasWorkers) {
    return { route: 'multi', offerWorkers: true, reasons: reasons.length ? reasons : ['this conversation already has workers'] };
  }
  if (isResearchRequest(text)) return { route: 'readers', offerWorkers: false, reasons: ['a question for the web: parallel readers are cheaper than workers'] };
  return { route: 'single', offerWorkers: false, reasons: reasons.length ? [`${reasons[0]}, but not enough to justify workers`] : ['an ordinary request for one agent'] };
}
