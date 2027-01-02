/**
 * Which of the owner's open-source repositories serve a request, and what the builder is told about them. Every command
 * draws on at least five: the ones its subject calls for, then ones whose way of working serves any job. Only those
 * the subject calls for come with install lines and code, so a small request stays quick to answer.
 */
import { REPO_CAPABILITIES, type RepoCapability } from './repoCapabilities.data.js';
import { OWN_VERSIONS } from './repoOwnVersions.js';

/** The kind of work each area serves, in the words people ask for it. */
const AREAS: ReadonlyArray<[area: string, asks: RegExp]> = [
  ['Coding agents and runtimes', /\b(?:coding|code) (?:agent|assistant)s?\b|\bai (?:developer|coder|engineer)\b|\bcopilot\b|\bterminal agent\b/i],
  ['Agent frameworks and orchestration', /\bagents?\b|\bagentic\b|\bmulti-?agent\b|\borchestrat\w+|\bchat ?bots?\b|\bai assistant\b|\bautonomous\b|एजेंट|ایجنٹ/i],
  ['RAG, vector search and retrieval', /\brag\b|\bretrieval\b|\bvector\b|\bsemantic search\b|\bembeddings?\b|\bknowledge[- ]base\b|\b(?:chat|ask|talk|search) (?:with|over|through|across) (?:my |your |our |the )?(?:docs?|documents?|pdfs?|files?|data)\b/i],
  ['MCP servers, SDKs and tool connections', /\bmcp\b|\bmodel context protocol\b|\btool server\b/i],
  ['Documents, OCR, speech and media', /\bpdfs?\b|\bocr\b|\binvoices?\b|\bdocx\b|\bpptx\b|\btranscri\w+|\bspeech\b|\bvoice\b|\btext[- ]to[- ]speech\b|\btts\b|\bsubtitles?\b|\bdocument (?:reader|parser|processing|extraction)\b/i],
  ['Training, fine-tuning and learning resources', /\bfine[- ]?tun\w*|\btrain(?:ing)? (?:a |my |our )?(?:ai |language |ml )?model\b|\blora\b|\bmachine learning\b|\bdeep learning\b|\bllm from scratch\b/i],
  ['Model serving, gateways and local inference', /\blocal (?:model|llm|ai)\b|\b(?:run|host|serve) (?:a |an |my |the )?(?:model|llm)\b|\binference\b|\bmodel serving\b|\b(?:llm|ai) (?:gateway|proxy|router)\b|\bollama\b|\bvllm\b/i],
  ['Browser automation and web crawling', /\bscrap(?:e|er|ing)\b|\bcrawl\w*|\bbrowser automation\b|\bheadless\b|\bautomate (?:a |the )?(?:browser|website|web form)s?\b/i],
  ['Code intelligence and static analysis', /\bstatic analysis\b|\blint(?:er|ing)?\b|\bcode (?:search|review|analysis|intelligence|graph)\b|\brefactor\w*|\btree-?sitter\b|\bcodebase\b|\bvulnerabilit\w+|\bsecurity scan\w*/i],
  ['Evaluation, observability and guardrails', /\bevals?\b|\bevaluat\w+ (?:an? |my |the )?(?:llm|model|agent|prompt)s?\b|\bobservability\b|\b(?:llm|ai) (?:tracing|monitoring)\b|\bguard ?rails?\b|\bprompt injection\b|\bhallucinat\w+/i],
  ['Memory and knowledge', /\b(?:long[- ]term|agent|ai|persistent) memory\b|\bremembers? (?:me|users?|past|previous)\b|\bknowledge graph\b|\bsecond brain\b/i],
];

const DULL = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'our', 'app', 'apps', 'build', 'make', 'create', 'website', 'using', 'use', 'want', 'need', 'please', 'tool', 'tools', 'open', 'source']);
const words = (text: string) => new Set(text.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 && !DULL.has(w)));
const short = (name: string) => name.split('/')[1]!.toLowerCase();

const LEAST = 5, MOST = 10, MOST_PER_AREA = 3;
/** A whole site draws on at least ten (owner 2027-01-02), with room to spare: each of its sections on one or two or more. */
const SITE_LEAST = 12, SITE = /\b(?:web ?site|landing ?page|home ?page|portfolio|pages?)\b|वेबसाइट|ویب ?سائٹ/i;

/** Areas whose way of working serves any job: reading code, checking it, trying it in a browser, carrying a task through. */
const ALWAYS = ['Code intelligence and static analysis', 'Evaluation, observability and guardrails', 'Browser automation and web crawling', 'Coding agents and runtimes', 'Memory and knowledge'];
/** Differs from request to request, so the same few are not drawn on every time. */
const mix = (text: string) => { let n = 0; for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) >>> 0; return n; };

/** Those the subject calls for (any named outright first), and those drawn on for how the work is done. */
function chosen(request: string, all: readonly RepoCapability[]): { fit: RepoCapability[]; way: RepoCapability[] } {
  const said = request.toLowerCase(), asked = words(request);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A repository's own name counts only when it is distinctive: "Agent" or "Memory" in a sentence names no project.
  const named = all.filter((repo) => said.includes(repo.name.toLowerCase())
    || (short(repo.name).length > 4 && !/^(?:agents?|memory|skills?|servers?|browser|context|search|models?|courses?|awesome.*|llm|mcp.*)$/.test(short(repo.name))
      && new RegExp(`(?<![\\w-])${escape(short(repo.name))}(?![\\w-])`).test(said)));
  const areas = AREAS.filter(([, asks]) => asks.test(request)).map(([area]) => area);
  const score = (repo: RepoCapability) => {
    let hits = 0;
    for (const word of words(`${repo.name} ${repo.about}`)) if (asked.has(word)) hits++;
    return hits * 2 + (repo.install ? 2 : 0) + (repo.usage ? 1 : 0) - (/GPL/i.test(repo.licence) ? 2 : 0);
  };
  // The list is in order of use within an area, which decides between equals.
  const ranked = areas.map((area) => all.filter((repo) => repo.area === area && !named.includes(repo)).map((repo, order) => ({ repo, worth: score(repo), order }))
    .sort((a, b) => b.worth - a.worth || a.order - b.order).slice(0, MOST_PER_AREA).map((e) => e.repo));
  const picks = named.slice(0, MOST);
  // One from each area in turn, so a job with several parts gets help with every part.
  for (let turn = 0; turn < MOST_PER_AREA; turn++) for (const list of ranked) if (list[turn] && picks.length < MOST) picks.push(list[turn]!);
  const way: RepoCapability[] = [];
  const least = SITE.test(request) ? SITE_LEAST : LEAST;
  const seed = mix(said);
  const pools = ALWAYS.map((area) => all.filter((repo) => repo.area === area && !picks.includes(repo))).filter((list) => list.length);
  for (let i = 0; picks.length + way.length < least && i < least * pools.length; i++) {
    const pool = pools[i % pools.length]!;
    const repo = pool[(seed + i) % pool.length]!;
    if (!way.includes(repo)) way.push(repo);
  }
  return { fit: picks, way };
}

export function repoPicks(request: string, all: readonly RepoCapability[] = REPO_CAPABILITIES): RepoCapability[] {
  const { fit, way } = chosen(request, all);
  return [...fit, ...way];
}

const line = (repo: RepoCapability) => `- ${repo.name} (${repo.licence || 'licence not stated'}${repo.lang ? `, ${repo.lang}` : ''}): ${repo.about}`
  + `${repo.install ? ` Install: ${repo.install}${repo.command ? ' (also a command-line program)' : ''}.` : ` Source: https://github.com/${repo.name}.`}`
  + (repo.usage ? `\n  From its README:\n${repo.usage.split('\n').map((l) => '    ' + l).join('\n')}` : '')
  + (OWN_VERSIONS[repo.name] ? `\n  Where the person wants this in their own product, write Xroga’s own version and copy none of its code: ${OWN_VERSIONS[repo.name]}` : '');

/** "Which repositories do you have?" gets every name, by area. */
const ASKS_FOR_ALL = /\b(?:which|what|list|show)\b[^.?!]{0,40}\b(?:repos?|repositor(?:y|ies))\b[^.?!]{0,30}\b(?:you|xroga)\b|\b300 (?:repos?|repositories)\b/i;

const everyName = () => {
  const areas = [...new Set(REPO_CAPABILITIES.map((r) => r.area))];
  return `THE ${REPO_CAPABILITIES.length} OPEN-SOURCE REPOSITORIES XROGA KNOWS, by area:\n${areas.map((area) => `${area}: ${REPO_CAPABILITIES.filter((r) => r.area === area).map((r) => r.name).join(', ')}`).join('\n')}`;
};

/** Words that show an answer is about making software, so a library may help it. */
const MAKING = /\b(?:build|make|create|code|coding|app|tool|library|libraries|package|repos?|repositor(?:y|ies)|github|script|pipeline|deploy|implement|project|software|developers?)\b/i;

/** For an answer in words: only those the subject calls for, and nothing where no software is being talked about. */
export function repoAnswerNotes(request: string): string {
  if (ASKS_FOR_ALL.test(request)) return everyName();
  if (!MAKING.test(request)) return '';
  const { fit } = chosen(request, REPO_CAPABILITIES);
  return fit.length ? `OPEN-SOURCE PROJECTS XROGA KNOWS FOR THIS SUBJECT (an install name given here was checked to belong to that repository). Name or use one only where it truly helps the answer, and say what has to run on the person's own computer or server:\n${fit.map(line).join('\n')}` : '';
}

export function repoNotes(request: string): string {
  if (ASKS_FOR_ALL.test(request)) return everyName();
  const { fit, way } = chosen(request, REPO_CAPABILITIES);
  if (!fit.length && !way.length) return '';
  return `OPEN-SOURCE REPOSITORIES TO DRAW ON FOR THIS COMMAND (an install name given here was checked to belong to that repository). Draw on every one listed: put its library in the project where it serves what was asked, together with others when the job has several parts, and otherwise follow its way of working (how it reads, plans, checks and tests). In a site or app with several sections, give each section two or three of them to follow or use, different ones in different sections; in one small task use them all. Never add a dependency only to count it, and where none covers something asked for, hunt for it with “open: <keywords>” lines, read how it works and build it yourself, as well as it can be built: never leave it out and never answer that it cannot be done. A browser preview runs only browser code: for Python, servers, GPU or command-line tools write the real project files with the dependency, and tell the person plainly what has to run on their own computer or server. A GPL or AGPL project is run as a separate program and its code is never copied into theirs. The whole source of every one is open to you, front and back: "open: owner/name" reads how it works, "open: all owner/name" reads every file, and a take block copies files into the project with their licence. Read it before writing a call you are unsure of.${fit.length ? `\n\nFor the subject:\n${fit.map(line).join('\n')}` : ''}${way.length ? `\n\nFor how the work is done:\n${way.map((repo) => `- ${repo.name}: ${repo.about}`).join('\n')}` : ''}`;
}
