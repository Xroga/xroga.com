// `find_opportunities`: many public places where people ask for a service or post paid work, searched at the same time, in one
// call. No key, no page loads, no clicks. The source adapters follow the ones in VladUZH/harken (MIT) and
// Paul-Taiwo/openlisten (MIT), written here for the browser; the job-board sources follow those projects' public endpoints.
// It only reads. Which of the results is a real prospect is the model's judgement, not a word list's.
import { ACCEPT_PARAM, INDIVIDUALS_PARAM, DIRECT_KINDS, acceptedKinds, qualifies, windowDays } from './task-spec';
import { authorKey, type AuthorContact, type AuthorPost } from './author-contacts';
import type { AgentTool } from './tools';

import type { IntentKind, Judged, PostForJudge } from './intent-judge';

export interface Opportunity {
  source: string;
  title: string;
  text: string;
  url: string;
  author?: string;
  /** The source's own labels for the post. */
  tags?: string;
  /** ISO day it was posted, when the source says. */
  posted?: string;
  /** Replies, comments or bids it already has, when the source says: how many others have reached this buyer. */
  replies?: number;
  /** The author's own page on the site, when the page linked it beside the post. */
  authorPage?: string;
}

interface Source {
  /** What the source holds, for the tool's description. */
  about: string;
  /** Every entry is someone asking to hire, so a looser match is still a lead. */
  clients?: boolean;
  /** How an author is reached when the source never publishes an address. */
  reach?: string;
  /** A marketplace where the buyer is reached only through the site (an account there, no published address): searched like any other place; its posts carry no buyer e-mail. */
  marketplace?: boolean;
  /**
   * What every post here is, when the place holds one kind only (job ads, public tenders, marketplace projects). Such a place is read when the call accepts
   * that kind or names the place; read for a request it cannot answer, it only costs time and judging (a live hunt spent 151 of its 200 on projects whose
   * buyers no page shows an address for, 2026-12-24).
   */
  holds?: IntentKind;
  read(query: string, ask: Ask, since: Date, limit: number): Promise<Opportunity[]>;
}

/** One public address; with a body it is a POST of that JSON (the few sources that only take a search that way). */
/** session: sent with the person's own cookies for that site, so a site that refuses signed-out readers answers as it does in their own tab. */
type Ask = (url: string, post?: unknown, session?: boolean) => Promise<unknown>;

const TIMEOUT_MS = 12_000;

/** Reddit's own search page, newest first: what a person opens when its data address refuses. */
export function redditSearchPages(queries: string[], sinceDays: number): string[] {
  const t = sinceDays <= 1 ? 'day' : sinceDays <= 7 ? 'week' : sinceDays <= 31 ? 'month' : 'year';
  return queries.slice(0, 6).map(q => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}&sort=new&t=${t}`);
}
const TEXT_CHARS = 320;
// About 6,000 tokens: every later step of the run carries what a search returned, so a result is kept short.
const OUTPUT_CHARS = 24_000;
const NEAR_CHARS = 160;
/** Two of three words close together still count; one word out of several does not. */
const CLOSE_ENOUGH = 0.6;
const A_WORD = 0.3;

const enc = encodeURIComponent;
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v.filter(x => x && typeof x === 'object') as Record<string, unknown>[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, code: string) => {
      if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
      const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function day(v: unknown): string | undefined {
  const t = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(str(v));
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString().slice(0, 10);
}

const item = (source: string, title: unknown, text: unknown, url: unknown, author: unknown, posted: unknown, replies?: unknown): Opportunity => ({
  source,
  title: plain(str(title)).slice(0, 200),
  text: plain(str(text)),
  url: str(url),
  ...(str(author) ? { author: str(author) } : {}),
  ...(day(posted) ? { posted: day(posted) } : {}),
  ...(typeof replies === 'number' && replies >= 0 ? { replies } : {}),
});

/** Comments of Hacker News's monthly "who is hiring" or "freelancer" thread that match the words. */
async function hnThread(name: string, title: RegExp, query: string, ask: Ask, limit: number): Promise<Opportunity[]> {
  const threads = rows(obj(await ask('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=12')).hits);
  const thread = threads.find(h => title.test(str(h.title)));
  if (!thread) return [];
  const found = await ask(
    `https://hn.algolia.com/api/v1/search_by_date?query=${enc(query)}&tags=comment,story_${enc(str(thread.objectID))}&hitsPerPage=${limit}`,
  );
  return rows(obj(found).hits).map(h => item(name, thread.title, h.comment_text, `https://news.ycombinator.com/item?id=${str(h.objectID)}`, h.author, h.created_at));
}

export const SOURCES: Record<string, Source> = {
  freelancer: {
    marketplace: true,
    holds: 'marketplace_project',
    about: 'projects clients have posted on Freelancer.com, with budgets; name the service, e.g. "website design"',
    clients: true,
    reach: 'reply through this link; Freelancer.com never shows a client’s e-mail, on any page',
    read: async (q, ask, _since, limit) => {
      const found = await ask(`https://www.freelancer.com/api/projects/0.1/projects/active/?query=${enc(q)}&sort_field=time_submitted&full_description=true&compact=true&job_details=true&limit=${Math.min(limit, 100)}`);
      return rows(obj(obj(found).result).projects).map(p => {
        const budget = obj(p.budget);
        const money = budget.minimum ? `Budget ${str(budget.minimum)}-${str(budget.maximum)} ${str(obj(p.currency).code)} ${str(p.type)}. ` : '';
        const tags = rows(p.jobs).map(j => str(j.name)).filter(Boolean).join(', ');
        return {
          ...item('freelancer', p.title, `${money}${tags ? `Skills: ${tags}. ` : ''}${str(p.description)}`, `https://www.freelancer.com/projects/${str(p.seo_url)}`, '', p.time_submitted),
          ...(tags ? { tags } : {}),
        };
      });
    },
  },
  hackernews: {
    about: 'Hacker News posts and comments',
    read: async (q, ask, since, limit) => {
      const found = await ask(
        `https://hn.algolia.com/api/v1/search_by_date?query=${enc(q)}&tags=(story,comment)&numericFilters=created_at_i>${Math.floor(since.getTime() / 1000)}&hitsPerPage=${limit}`,
      );
      return rows(obj(found).hits).map(h =>
        item('hackernews', h.title ?? h.story_title, h.comment_text ?? h.story_text, `https://news.ycombinator.com/item?id=${str(h.objectID)}`, h.author, h.created_at, h.num_comments),
      );
    },
  },
  hn_freelance: {
    about: 'this month’s Hacker News "Freelancer? Seeking freelancer?" thread',
    read: (q, ask, _since, limit) => hnThread('hn_freelance', /freelancer/i, q, ask, limit),
  },
  hn_hiring: {
    holds: 'hiring_staff',
    about: 'this month’s Hacker News "Who is hiring?" thread',
    read: (q, ask, _since, limit) => hnThread('hn_hiring', /who is hiring/i, q, ask, limit),
  },
  reddit: {
    // All of Reddit, newest first, read with the person's own Reddit session the way their tab reads it (Reddit refuses signed-out readers from many networks;
    // Mochiscout reads Reddit through the person's browser for the same reason). Read only: nothing is posted or voted.
    about: "Reddit posts across all communities, newest, read with the person's own Reddit session",
    read: async (q, ask, since, limit) => {
      const days = (Date.now() - since.getTime()) / 86_400_000;
      const t = days <= 1 ? 'day' : days <= 7 ? 'week' : days <= 31 ? 'month' : 'year';
      const found = await ask(`https://www.reddit.com/search.json?q=${enc(q)}&sort=new&t=${t}&limit=${Math.min(limit, 100)}&raw_json=1`, undefined, true);
      return rows(obj(obj(found).data).children).map(c => {
        const p = obj(obj(c).data);
        return item('reddit', p.title, `${str(p.subreddit_name_prefixed)} · ${str(p.selftext)}`, `https://www.reddit.com${str(p.permalink)}`, p.author, Number(p.created_utc), p.num_comments);
      });
    },
  },
  bluesky: {
    about: 'Bluesky posts',
    read: async (q, ask, since, limit) => {
      const found = await ask(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${enc(q)}&sort=latest&since=${enc(since.toISOString())}&limit=${Math.min(limit, 100)}`);
      return rows(obj(found).posts).map(p => {
        const handle = str(obj(p.author).handle);
        return item('bluesky', '', obj(p.record).text, `https://bsky.app/profile/${handle}/post/${str(p.uri).split('/').pop()}`, handle, p.indexedAt, p.replyCount);
      });
    },
  },
  mastodon: {
    about: 'Mastodon hashtag timelines (#hiring, #forhire, #freelance)',
    read: async (_q, ask) => {
      const lists = await Promise.all(['hiring', 'forhire', 'freelance'].map(tag => ask(`https://mastodon.social/api/v1/timelines/tag/${tag}?limit=40`)));
      return lists.flatMap(list => rows(list).map(p => item('mastodon', '', p.content, p.url, obj(p.account).acct, p.created_at, p.replies_count)));
    },
  },
  lemmy: {
    about: 'Lemmy community posts',
    read: async (q, ask, _since, limit) => {
      const found = await ask(`https://lemmy.world/api/v3/search?q=${enc(q)}&sort=New&type_=Posts&limit=${Math.min(limit, 50)}`);
      return rows(obj(found).posts).map(p => {
        const post = obj(p.post);
        return item('lemmy', post.name, post.body, post.ap_id, obj(p.creator).name, post.published, obj(p.counts).comments);
      });
    },
  },
  github: {
    about: 'open GitHub issues and discussions (bounties, help wanted)',
    read: async (q, ask, since, limit) => {
      const found = await ask(
        `https://api.github.com/search/issues?q=${enc(`${q} is:open created:>${since.toISOString().slice(0, 10)}`)}&sort=created&per_page=${Math.min(limit, 100)}`,
      );
      return rows(obj(found).items).map(i => item('github', i.title, i.body, i.html_url, obj(i.user).login, i.created_at, i.comments));
    },
  },
  stackexchange: {
    about: 'Stack Overflow questions (people stuck on a problem)',
    read: async (q, ask, since, limit) => {
      const found = await ask(
        `https://api.stackexchange.com/2.3/search/advanced?site=stackoverflow&q=${enc(q)}&sort=creation&order=desc&filter=withbody&fromdate=${Math.floor(since.getTime() / 1000)}&pagesize=${Math.min(limit, 100)}`,
      );
      return rows(obj(found).items).map(i => item('stackexchange', i.title, i.body, i.link, obj(i.owner).display_name, i.creation_date, i.answer_count));
    },
  },
  uktenders: {
    holds: 'public_tender',
    about: 'UK public bodies asking for a supplier (Contracts Finder tenders, with the buyer\'s own contact e-mail); name the service, e.g. "website", "video production", "cleaning"',
    clients: true,
    read: async (_q, ask, since) => {
      const found = await ask(`https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search?stages=tender&publishedFrom=${since.toISOString().slice(0, 19)}&size=100`);
      return rows(obj(found).releases).map(r => {
        const tender = obj(r.tender);
        const buyer = obj(r.buyer);
        const contact = obj(rows(r.parties).find(p => str(obj(p).id) === str(buyer.id))?.contactPoint);
        const value = obj(tender.value);
        // A tender whose submission deadline has passed is no longer open, whatever its stage says.
        const ends = str(obj(tender.tenderPeriod).endDate);
        if (ends && Date.parse(ends) < Date.now()) return null;
        return item(
          'uktenders',
          `${str(tender.title)} (${str(buyer.name)})`,
          `${str(tender.description)} ${value.amount ? `Value ${str(value.amount)} ${str(value.currency)}.` : ''} ${ends ? `Bids close ${ends.slice(0, 10)}.` : ''} ${str(contact.email) ? `Contact ${str(contact.email)}.` : ''}`,
          `https://www.contractsfinder.service.gov.uk/Notice/${str(r.id).slice(0, 36)}`,
          buyer.name,
          r.date,
        );
      }).filter((o): o is Opportunity => o !== null);
    },
  },
  findtender: {
    holds: 'public_tender',
    about: 'Larger UK tenders (Find a Tender, buyer e-mail)',
    clients: true,
    read: async (_q, ask, since) => {
      const out: Opportunity[] = [];
      // Every page of the window: the date range bounds it, and the next page is the API's own cursor.
      let url: string | undefined = `https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?updatedFrom=${since.toISOString().slice(0, 19)}&stages=tender&limit=100`;
      const seen = new Set<string>();
      // One tender is published again at each change (a new release under the same ocid): only its newest release is kept, as OCDS Kit compiles records (BSD, idea only).
      const newest = new Map<string, Record<string, unknown>>();
      while (url && !seen.has(url)) {
        seen.add(url);
        const page = obj(await ask(url));
        for (const r of rows(page.releases)) {
          const key = str(r.ocid) || str(r.id);
          const had = newest.get(key);
          if (!had || str(r.date) > str(had.date)) newest.set(key, r);
        }
        url = str(obj(page.links).next) || undefined;
      }
      {
        for (const r of newest.values()) {
          const tender = obj(r.tender);
          const ends = str(obj(tender.tenderPeriod).endDate);
          if ((ends && Date.parse(ends) < Date.now()) || (str(tender.status) && str(tender.status) !== 'active')) continue;
          const buyer = obj(rows(r.parties).find(p => Array.isArray(obj(p).roles) && (obj(p).roles as unknown[]).includes('buyer')));
          const contact = obj(buyer.contactPoint);
          const value = obj(tender.value);
          const id = str(r.id);
          out.push(item(
            'findtender',
            `${str(tender.title)} (${str(buyer.name)})`,
            `${str(tender.description)} ${value.amount ? `Value ${str(value.amount)} ${str(value.currency)}.` : ''} ${ends ? `Bids close ${ends.slice(0, 10)}.` : ''} ${str(contact.email) ? `Contact ${str(contact.email)}.` : ''}`,
            `https://www.find-tender.service.gov.uk/Notice/${id.replace(/^ocds-[^-]+-/, '')}`,
            buyer.name,
            r.date,
          ));
        }
      }
      return out;
    },
  },
  eutenders: {
    holds: 'public_tender',
    about: 'EU public bodies asking for a supplier (TED tender notices, all member states); name the service, e.g. "software development", "graphic design"',
    clients: true,
    read: async (q, ask, since, limit) => {
      const found = await ask('https://api.ted.europa.eu/v3/notices/search', {
        query: `FT~(${q.replace(/[^\p{L}\p{N} ]/gu, ' ').trim()}) AND publication-date>=${since.toISOString().slice(0, 10).replace(/-/g, '')}`,
        fields: ['title-proc', 'publication-date', 'buyer-name'],
        limit: Math.min(limit, 50),
        page: 1,
        scope: 'ACTIVE',
      });
      const pick = (v: unknown): string => {
        const m = obj(v);
        const first = m.eng ?? Object.values(m)[0];
        return str(Array.isArray(first) ? first[0] : first);
      };
      return rows(obj(found).notices).map(n =>
        item('eutenders', `${pick(n['title-proc'])} (${pick(n['buyer-name'])})`, pick(n['title-proc']), `https://ted.europa.eu/en/notice/-/detail/${str(n['publication-number'])}`, pick(n['buyer-name']), str(n['publication-date']).slice(0, 10)),
      );
    },
  },
  remotive: {
    holds: 'hiring_staff',
    about: 'Remotive remote jobs and contracts',
    read: async (q, ask, _since, limit) =>
      rows(obj(await ask(`https://remotive.com/api/remote-jobs?search=${enc(q)}&limit=${limit}`)).jobs).map(j =>
        item('remotive', `${str(j.title)} at ${str(j.company_name)}`, `${str(j.job_type)} ${str(j.candidate_required_location)} ${str(j.salary)} ${str(j.description)}`, j.url, j.company_name, j.publication_date),
      ),
  },
  remoteok: {
    holds: 'hiring_staff',
    about: 'Remote OK remote jobs',
    read: async (_q, ask) =>
      rows(await ask('https://remoteok.com/api'))
        .filter(j => j.position)
        .map(j => item('remoteok', `${str(j.position)} at ${str(j.company)}`, `${str(j.location)} ${str(j.description)}`, j.url, j.company, j.date)),
  },
  jobicy: {
    holds: 'hiring_staff',
    about: 'Jobicy remote jobs',
    read: async (_q, ask) =>
      rows(obj(await ask('https://jobicy.com/api/v2/remote-jobs?count=50')).jobs).map(j =>
        item('jobicy', `${str(j.jobTitle)} at ${str(j.companyName)}`, `${str(j.jobGeo)} ${str(j.jobExcerpt)}`, j.url, j.companyName, j.pubDate),
      ),
  },
  arbeitnow: {
    holds: 'hiring_staff',
    about: 'Arbeitnow jobs, mostly Europe',
    read: async (_q, ask) =>
      rows(obj(await ask('https://www.arbeitnow.com/api/job-board-api')).data).map(j =>
        item('arbeitnow', `${str(j.title)} at ${str(j.company_name)}`, `${str(j.location)} ${str(j.description)}`, j.url, j.company_name, j.created_at),
      ),
  },
};

export const OPPORTUNITIES_TOOL: AgentTool = {
  name: 'find_opportunities',
  source: 'agent',
  group: 'working',
  description:
    'Find people and companies asking for help or offering paid work, across many public sources at once, in one call: ' +
    Object.entries(SOURCES).map(([id, s]) => `${id} (${s.about})`).join(', ') +
    '. One quick source among many for client hunting, job or freelance hunting and finding demand: never the whole hunt. Follow the route the person wants (direct businesses with emails, platforms, communities, niche boards). Job boards, public tenders and marketplace projects are read when accept includes their kind (or sources names them), because they are not people asking for a supplier. Then go on to the places in the person\'s own tabs (Reddit, LinkedIn posts, groups, forums, niche boards). ' +
    'Give several short queries in the words the other side would write ("need a web designer", "react contract", "looking for bookkeeper"); more queries find more. ' +
    'Results start with the closest matches of each source, and a later search leaves out what you already saw. Each has their address, author and any email in the post; judge each one (someone selling the same service is not a client). ' +
    'For LinkedIn, Facebook, X and other sites not listed, and Reddit when its source is refused, also use web_search with site: (for example site:reddit.com) or open them in the person’s own tabs.',
  parameters: {
    type: 'object',
    properties: {
      queries: { type: 'array', minItems: 1, items: { type: 'string', minLength: 2, maxLength: 200 }, description: 'Short searches, each a few words' },
      sources: { type: 'array', items: { type: 'string', enum: Object.keys(SOURCES) }, description: 'Which sources; leave out for all that hold what this request counts. Pick by the person\'s goal; places they name or exclude come first' },
      sinceDays: { type: 'integer', minimum: 1, description: 'How far back to look, in days. Left out, the window the person named in their request is used (45 when they named none)' },
      accept: ACCEPT_PARAM,
      individuals: INDIVIDUALS_PARAM,
      forums: { type: 'array', items: { type: 'string', maxLength: 300 }, description: 'Any Discourse forums found for this business (address): searched too' },
      feeds: { type: 'array', items: { type: 'string', maxLength: 300 }, description: 'Any sites or RSS/Atom feeds found for this business: their newest posts are read too' },
      perSource: { type: 'integer', minimum: 1, maximum: 100, description: 'Results asked of each source per query (default 25)' },
      withEmail: { type: 'boolean', description: 'Only posts that hold an email' },
      brief: { type: 'boolean', description: 'One line per post, no excerpt: many more per call' },
      more: { type: 'boolean', description: 'The next posts already found in this task that did not fit, without searching again' },
      recall: { type: 'boolean', description: 'The posts already shown in this task again (best first; skip pages)' },
      skip: { type: 'number' },
      offer: { type: 'string', maxLength: 800, description: 'What the person sells: posts are judged for buyer intent' },
    },
    required: ['queries'],
    additionalProperties: false,
  },
};

/** The query's words without their endings, so "designer" also finds "design" and "needed" finds "need". */
const wordsOf = (query: string): string[] => [...new Set((query.toLowerCase().match(/[\p{L}\p{N}+#.]{3,}/gu) ?? []).map(w => (w.length > 5 ? w.slice(0, -2) : w)))];

/**
 * How closely a post says what was asked: the weight of the query's words found near each other. A word found in most of the
 * results says little and a rare one says much, so weights come from the results themselves; no word is listed here, and it
 * holds for every trade and language. A word in the title counts again.
 */
export function closeness(title: string, text: string, query: string, weight: (word: string) => number = () => 1): { score: number; at: number } {
  const words = wordsOf(query);
  if (!words.length) return { score: 1, at: 0 };
  const total = words.reduce((n, w) => n + weight(w), 0);
  const head = title.toLowerCase();
  const lower = `${head} ${text.toLowerCase()}`;
  const hits: [at: number, word: number][] = [];
  words.forEach((w, i) => {
    for (let at = lower.indexOf(w); at >= 0; at = lower.indexOf(w, at + w.length)) hits.push([at, i]);
  });
  hits.sort((a, b) => a[0] - b[0]);
  let best = { score: 0, at: 0 };
  for (let start = 0; start < hits.length && best.score < 1; start++) {
    const near = new Set<number>();
    for (let i = start; i < hits.length && hits[i][0] - hits[start][0] <= NEAR_CHARS; i++) near.add(hits[i][1]);
    const score = [...near].reduce((n, i) => n + weight(words[i]), 0) / total;
    if (score > best.score) best = { score, at: Math.max(0, hits[start][0] - head.length - 1) };
  }
  const inTitle = words.reduce((n, w) => n + (head.includes(w) ? weight(w) : 0), 0) / total;
  return { score: best.score + inTitle / 2, at: best.at };
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** For tests: nothing is kept between runs any more (each run passes its own `kept`), so there is nothing to forget. */
export function resetOpportunityCache(): void {}

/** Per source, over past hunts on this device: searches, posts found, buyers (intent 60+ when judged), refusals and when last refused. */
/**
 * What each place has given over past hunts on this device (chrome.storage.local, this browser profile only; never shared). Built-in sources and every forum or
 * feed the agent found are kept the same way, so a place that gave buyers is tried again and one that gave nothing is not leaned on; unknown places stay open.
 */
export type SourceStats = Record<string, {
  searches: number; found: number; buyers: number; refused: number; lastRefused?: string; why?: string;
  /** The address to search again (forums and feeds the agent found). */
  address?: string;
  /** Day of the last search, and the newest post date it has given. */
  lastExploredAt?: string; newestPost?: string;
  /** Posts that carried an e-mail, and posts judged suspicious. */
  withEmail?: number; suspicious?: number;
  /** Over past hunts: buyers it gave that the hunt tried to reach, and how many of them had a published e-mail anywhere (post, profile, own site). */
  asks?: number; reached?: number;
  /** Writing systems seen in its posts (Latin, Arabic, Devanagari, ...): which languages it serves, read from the text, not from a list of words. */
  scripts?: string[];
}>;

/** The writing system of a text, by the Unicode script of most of its letters. */
export function scriptOf(text: string): string | null {
  const counts = new Map<string, number>();
  for (const [name, re] of [['Latin', /\p{Script=Latin}/u], ['Arabic', /\p{Script=Arabic}/u], ['Devanagari', /\p{Script=Devanagari}/u], ['Cyrillic', /\p{Script=Cyrillic}/u], ['Han', /\p{Script=Han}/u],
    ['Hiragana/Katakana', /[\p{Script=Hiragana}\p{Script=Katakana}]/u], ['Hangul', /\p{Script=Hangul}/u], ['Greek', /\p{Script=Greek}/u], ['Hebrew', /\p{Script=Hebrew}/u], ['Thai', /\p{Script=Thai}/u], ['Bengali', /\p{Script=Bengali}/u]] as const) {
    let n = 0;
    for (const ch of text.slice(0, 600)) if (re.test(ch)) n++;
    if (n) counts.set(name, n);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export interface OpportunityDeps {
  signal: AbortSignal;
  /**
   * Posts found in this task that did not fit in the result they were found in, kept in order for `more`. Without it they were lost: a hunt found 645 posts
   * and showed about a hundred, and the rest were never seen again unless the same words were searched again (2026-12-24).
   */
  waiting?: Map<string, unknown>;
  /** Every post shown in this task, for recall: an older search's list is left out of later requests (context.ts), never lost. */
  seen?: Map<string, unknown>;
  fetch?: typeof fetch;
  /** A source address the person's settings block is not read. */
  allowed?: (url: string) => boolean;
  wrap(text: string): string;
  now?: () => number;
  /** The person's request for this task, used to judge buyer intent when a call gives no offer. */
  request?: string;
  /** Sources that refused in this run (blocked, asked to slow down): not asked again in this run unless named. */
  refused?: Map<string, string>;
  /** What each source has given over past hunts on this device, read before and added to after each search (see SourceStats). */
  stats?: { read(): Promise<SourceStats>; write(next: SourceStats): Promise<void> };
  /** The public profiles of post authors whose posts hold no address: the e-mails and sites each author published there (author-contacts.ts). */
  authors?: (posts: AuthorPost[]) => Promise<Map<string, AuthorContact>>;
  /** Buyer intent for many posts at once against what the person sells (see intent-judge.ts); without it posts are only ranked by their words. */
  judge?: (offer: string, posts: PostForJudge[]) => Promise<Array<Judged | null>>;
  /** Given every post the search kept, at once, for a caller that works on them itself (hunt_leads) instead of reading pages of text. */
  collect?: (posts: Array<Opportunity & { judged?: Judged | null }>) => void;
  /** Told what the search has done so far, as each source answers and as posts are judged. */
  progress?: (line: string) => void;
  /** Reads a data address in a real tab of the person's browser, with their session: used when a site refuses the plain request. */
  inTab?: (url: string) => Promise<unknown>;
  /** Shows the page behind an address that is read directly. */
  show?: (url: string) => void;
  /** Addresses already shown in this run. A later search leaves them out, so it only brings new ones. */
  shown?: Set<string>;
  /**
   * Answers already read in this run, by address. Client hunting must bring fresh posts every time the person asks, so nothing is kept
   * between runs; inside one run, the same address asked twice (a retry, two queries sharing a source) is read once.
   */
  kept?: Map<string, unknown>;
}

/** A found forum or feed reads like a client-posted source: posts are kept on one matching word and ranked by the judge. */
/** The kinds a call accepts, with those of the places it names: naming a place asks for what it holds. */
/** With individuals, companies recruiting or announcing are not who is wanted, whatever else was named. */
export function kindsFor(accept: unknown, sources?: unknown, individuals?: unknown): readonly IntentKind[] {
  const named = (Array.isArray(sources) ? sources.map(String) : []).flatMap(id => SOURCES[id]?.holds ?? []);
  return [...new Set([...acceptedKinds(accept), ...named])].filter(kind => individuals !== true || (kind !== 'hiring_staff' && kind !== 'business_change'));
}

const sourceOf = (id: string): Source => SOURCES[id] ?? { about: id, clients: true, read: async () => [] };

function originOf(v: string): string | null {
  try {
    const u = new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? m[1]!.replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
};

/** What a site's answer means, in words the model and the person can act on: a refusal, a busy site, a missing page and a broken server are different things. */
export function httpTrouble(status: number): string {
  if (status === 401) return 'wants a sign-in (401)';
  if (status === 403) return 'refused the request (403)';
  if (status === 429) return 'asked us to slow down (429)';
  if (status === 404 || status === 410) return `nothing at that address (${status})`;
  return status >= 500 ? `its server failed twice (${status})` : `answered ${status}`;
}
/** The answers that will not change by asking again in the same task. */
const REFUSED = /\((?:401|403|429|404|410)\)|blocked in Settings/;

/** A feed's text in the alphabet it was written in: a byte-order mark, the server's charset, or the file's own declaration (older feeds are Windows-1251, Shift_JIS, ISO-8859-1). */
export async function feedText(response: Response): Promise<string> {
  if (typeof response.arrayBuffer !== 'function') return response.text();
  const bytes = new Uint8Array(await response.arrayBuffer());
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 300));
  const mark = head.startsWith('\u00ff\u00fe') ? 'utf-16le' : head.startsWith('\u00fe\u00ff') ? 'utf-16be' : head.startsWith('\u00ef\u00bb\u00bf') ? 'utf-8' : undefined;
  const named = mark ?? /charset=["']?([\w-]+)/i.exec(response.headers?.get('content-type') ?? '')?.[1] ?? /<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(named).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes); // a name no browser knows
  }
}

/** Feeds may give the usual vocabularies a prefix of their own (<a:feed xmlns:a="…Atom">, <creator> under xmlns:x="…dc…"): the names are put back to the usual ones. */
function plainNames(xml: string): string {
  const head = xml.slice(0, 4000);
  const root = /<([\w.-]+):(?:feed|RDF)[\s>]/i.exec(head)?.[1];
  let out = xml;
  for (const [, prefix, uri] of head.matchAll(/xmlns:([\w.-]+)=["']([^"']+)["']/gi)) {
    const usual = /purl\.org\/dc\/elements/.test(uri!) ? 'dc:' : /purl\.org\/rss\/1\.0\/modules\/content/.test(uri!) ? 'content:' : (/w3\.org\/2005\/Atom/.test(uri!) && prefix === root) || /purl\.org\/rss\/1\.0\/?$/.test(uri!) ? '' : undefined;
    if (usual !== undefined && usual !== `${prefix}:`) out = out.replace(new RegExp(`(</?)${prefix!.replace(/[.-]/g, '\\$&')}:`, 'g'), `$1${usual}`);
  }
  return out;
}

/** The newest posts of a feed, or of a site whose page names its feed (link rel alternate) or serves one at a usual address. */
export async function readFeed(address: string, get: typeof fetch, deps: { signal: AbortSignal; allowed?: (url: string) => boolean }, nested = false): Promise<Opportunity[]> {
  const read = async (url: string) => {
    if (deps.allowed && !deps.allowed(url)) throw new Error('blocked in Settings');
    const r = await get(url, { credentials: 'omit', signal: AbortSignal.any([deps.signal, AbortSignal.timeout(TIMEOUT_MS)]) });
    if (deps.allowed && r.url && !deps.allowed(r.url)) throw new Error('blocked in Settings');
    if (!r.ok) throw new Error(httpTrouble(r.status));
    return { url: r.url || url, text: plainNames(await feedText(r)) };
  };
  let page = await read(address);
  const isFeed = (text: string) => /<(rss|feed|rdf:RDF|opml)[\s>]/i.test(text.slice(0, 2000)) || isJsonFeed(text);
  if (!isFeed(page.text)) {
    const named = [...page.text.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).find(l => /rel=["'][^"']*alternate/i.test(l) && /(rss|atom|feed)\+(xml|json)/i.test(l));
    const href = named && /href=["']([^"']+)["']/i.exec(named)?.[1];
    const tries = href ? [new URL(href.replace(/&amp;/g, '&'), page.url).href] : ['/feed', '/rss.xml', '/atom.xml', '/index.xml', '/feed.xml'].map(p => new URL(p, page.url).href);
    let found: typeof page | null = null;
    for (const t of tries) {
      try {
        const got = await read(t);
        if (isFeed(got.text)) { found = got; break; }
      } catch { /* the next usual address */ }
    }
    if (!found) throw new Error('no feed found on the site');
    page = found;
  }
  const host = new URL(page.url).host;
  if (isJsonFeed(page.text)) return jsonFeed(page.text, host);
  if (/<opml[\s>]/i.test(page.text.slice(0, 2000))) {
    // A list of feeds: each is read, a few at a time, and one that fails does not lose the others. A list inside a list is not followed.
    if (nested) return [];
    const listed = [...new Set([...page.text.matchAll(/\bxmlUrl=["']([^"']+)["']/gi)].map(m => decodeXml(m[1]!)).filter(u => /^https?:\/\//.test(u)))];
    const posts: Opportunity[] = [];
    const next = listed.values();
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (const url of next) posts.push(...(await readFeed(url, get, deps, true).catch(() => [])));
    }));
    return posts;
  }
  const entries = [...page.text.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(m => m[0]);
  return entries.map(e => {
    const links = [...e.matchAll(/<link\b([^>]*?)\/?>/gi)].map(m => ({ href: /href=["']([^"']+)["']/i.exec(m[1]!)?.[1], rel: /rel=["']([^"']+)["']/i.exec(m[1]!)?.[1] ?? 'alternate' })).filter(l => l.href);
    // An Atom entry can name its replies, its edit address and its feed beside itself: the post is the "alternate" one.
    const link = tag(e, 'link') || (links.find(l => l.rel === 'alternate') ?? links[0])?.href || tag(e, 'guid');
    const by = tag(e, 'author');
    // RSS writes an author as "mail@site.com (Name)", Atom as <name>, <email> inside <author>: the address is the author's own publication.
    const mail = tag(by, 'email') || /[^\s<>()"':;,]+@[^\s<>()"':;,]+\.[a-z]{2,}/i.exec(decodeXml(by.replace(/<[^>]+>/g, ' ')))?.[0] || '';
    const name = tag(by, 'name') || (/<\w/.test(by) ? '' : /\(([^)]+)\)/.exec(by)?.[1] ?? by) || tag(e, 'dc:creator') || tag(e, 'name');
    // The full post when the feed carries it: people write how to reach them at the end, which a summary cuts.
    const body = ['content:encoded', 'content', 'description', 'summary'].map(n => decodeXml(tag(e, n))).sort((x, y) => y.length - x.length)[0]!;
    return item(`feed ${host}`, decodeXml(tag(e, 'title')), mail && !body.includes(mail) ? `${body}\nAuthor's e-mail in the feed: ${mail}` : body, decodeXml(link), decodeXml(name), tag(e, 'pubDate') || tag(e, 'published') || tag(e, 'updated') || tag(e, 'dc:date'));
  }).filter(o => /^https?:\/\//.test(o.url));
}

const isJsonFeed = (text: string): boolean => /^\s*\{/.test(text) && /"version"\s*:\s*"https?:\\?\/\\?\/jsonfeed\.org/.test(text.slice(0, 2000));

/** A JSON Feed (jsonfeed.org), which some blogs and communities publish instead of RSS. */
function jsonFeed(text: string, host: string): Opportunity[] {
  let feed: { items?: Array<Record<string, unknown>> };
  try { feed = JSON.parse(text) as typeof feed; } catch { throw new Error('its feed is not readable'); }
  return (feed.items ?? []).map(e => {
    const who = (Array.isArray(e.authors) ? e.authors[0] : e.author) as { name?: unknown } | undefined;
    return item(`feed ${host}`, str(e.title), decodeXml(str(e.content_html) || str(e.content_text) || str(e.summary)), str(e.url) || str(e.external_url) || str(e.id), str(who?.name), str(e.date_published) || str(e.date_modified));
  }).filter(o => /^https?:\/\//.test(o.url));
}

const decodeXml = (v: string) => v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

export async function findOpportunities(input: unknown, deps: OpportunityDeps): Promise<{ text: string; isError: boolean }> {
  const args = obj(input);
  if (args.more === true && deps.waiting) return nextWaiting(deps, args.brief === true);
  if (args.recall === true && deps.seen) return recallSeen(deps, args.brief === true, Number(args.skip) || 0);
  const queries = [...new Set((Array.isArray(args.queries) ? args.queries : []).map(q => str(q).trim()).filter(q => q.length >= 2))];
  if (!queries.length) return { text: 'error INVALID_ARGUMENT: give at least one query', isError: true };
  const asked = (Array.isArray(args.sources) ? args.sources.map(str) : []).filter(id => id in SOURCES);
  const accept = kindsFor(args.accept, asked, args.individuals);
  // Places that hold only a kind this request does not count are not read; they are named in the result with the kind that adds them.
  const unasked = asked.length ? [] : Object.keys(SOURCES).filter(id => SOURCES[id]!.holds && !accept.includes(SOURCES[id]!.holds!));
  const skipped = asked.length ? [] : [...(deps.refused ?? new Map<string, string>())].filter(([id]) => id in SOURCES);
  const ids = asked.length ? asked : Object.keys(SOURCES).filter(id => !deps.refused?.has(id) && !unasked.includes(id));
  const now = deps.now?.() ?? Date.now();
  const named = windowDays(deps.request);
  const sinceDays = Number(args.sinceDays) >= 1 ? Math.floor(Number(args.sinceDays)) : (named ?? 45);
  const since = new Date(now - sinceDays * 86_400_000);
  const limit = Number(args.perSource) >= 1 ? Math.min(100, Math.floor(Number(args.perSource))) : 25;
  const get = deps.fetch ?? fetch;

  const pending = new Map<string, Promise<unknown>>();
  // Whether a site that refused gave its answer inside a tab. Tried once and followed by the other searches: behind a human check every one of them opened its
  // own tab and waited it out, and one round of a hunt stood for four minutes (2026-12-26).
  const tabAnswers = new Map<string, Promise<boolean>>();
  const viaTab = async (url: string): Promise<unknown> => {
    const host = new URL(url).host;
    const first = tabAnswers.get(host);
    if (first && !(await first)) return null;
    const attempt = deps.inTab!(url).catch(() => null);
    if (!first) tabAnswers.set(host, attempt.then(v => v !== null && v !== undefined));
    return attempt;
  };
  const ask: Ask = (url, post, session) => {
    const key = post === undefined ? url : `${url} ${JSON.stringify(post)}`;
    if (deps.kept?.has(key)) return Promise.resolve(deps.kept.get(key));
    const going = pending.get(key);
    if (going) return going;
    const read = (async () => {
      if (deps.allowed && !deps.allowed(url)) throw new Error('blocked in Settings');
      // A site read with the person's own session is entered the way they enter it: its page opens in their browser and the list is read from inside it.
      if (session && post === undefined && deps.inTab) {
        const seen = await viaTab(url);
        if (seen !== null && seen !== undefined) {
          deps.kept?.set(key, seen);
          return seen;
        }
      }
      deps.show?.(url);
      const once = () => get(url, {
        credentials: session ? 'include' : 'omit',
        signal: AbortSignal.any([deps.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        ...(post === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(post) }),
      });
      // A server that failed or a line that dropped is asked once more after a short, uneven pause: one 504 used to put a whole source aside for the rest
      // of the task. A silent one is not (it has already had its full time).
      const again = async () => { await new Promise(done => setTimeout(done, 400 + Math.random() * 500)); return once(); };
      let response = await once().catch((error: Error) => { if (deps.signal.aborted || error.name === 'TimeoutError') throw error; return again(); });
      if (response.status >= 500) response = await again();
      if (deps.allowed && response.url && !deps.allowed(response.url)) throw new Error('blocked in Settings');
      if (!response.ok) {
        // A site that refuses a request made without the person's session often answers the same address in their own browser (Reddit's search refused
        // every plain request in live hunts, 2026-12-24): it is read there, in a tab beside their work, before it is counted as refused.
        if (post === undefined && deps.inTab && [401, 403, 429].includes(response.status)) {
          const seen = await viaTab(url);
          if (seen !== null && seen !== undefined) {
            deps.kept?.set(key, seen);
            return seen;
          }
        }
        throw new Error(httpTrouble(response.status));
      }
      const value: unknown = await response.json();
      deps.kept?.set(key, value);
      return value;
    })();
    pending.set(key, read);
    return read;
  };

  const failed = new Map<string, string>();
  const troubled = new Set<string>();
  // Each source's posts are judged as soon as that source answers, while slower sources are still being read: a search used to wait for the slowest source
  // (UK tenders, about 12 s) and only then start judging (about 13 s more for 200 posts), measured 2026-12-24. Verdicts are kept by address and reused below.
  const offer = str(args.offer).trim() || (deps.request ?? '').trim();
  // Which posts go on to the buyer judge. A source's own search already matched each post to the query: with a judge reading every post against the offer,
  // the judge decides; without one, most of the query's words are needed. Judged by most of the query's words, 2,020 of a hunt's posts were dropped unread because the buyers said it differently
  // ("someone to make a site for my bakery" against "need a website built for my business"), live run 2026-12-24.
  const judging = !!(offer && deps.judge);
  const closeEnough = (o: Opportunity & { query: string }, weight?: (word: string) => number): { score: number; at: number } | null => {
    const head = o.tags ? `${o.title} ${o.tags}` : o.title;
    const byQuery = closeness(head, o.text, o.query, weight);
    if (!judging) return byQuery.score >= (sourceOf(o.source).clients ? A_WORD : CLOSE_ENOUGH) ? byQuery : null;
    // A post a site's own search returned is the judge's to decide, however it is worded. A feed returns everything it holds, so its posts need a word of the
    // query or the offer first.
    const best = [byQuery, closeness(head, o.text, offer, weight)].sort((x, y) => y.score - x.score)[0]!;
    return (o as Opportunity & { fromFeed?: boolean }).fromFeed && best.score < A_WORD ? null : best;
  };
  const early = new Map<string, Promise<Judged | null>>();
  const earlySame = new Set<string>();
  const judgeEarly = (posts: Opportunity[]): void => {
    if (!offer || !deps.judge) return;
    // The same bar as the final list below (a client board's posts need one word, any other source most of them) and the same test for copies, so a post
    // is judged only if it can be shown: judged by a looser bar, half of 2,121 judged posts were then left out (one hunt-sized search, 2026-12-24).
    const todo = posts.filter(o => {
      if (early.has(o.url) || deps.shown?.has(o.url)) return false;
      const same = `${o.author ?? ''} ${(o.text || o.title).slice(0, 160)}`.toLowerCase();
      if (earlySame.has(same)) return false;
      const ok = !!closeEnough(o as Opportunity & { query: string });
      if (ok) earlySame.add(same);
      return ok;
    });
    if (!todo.length) return;
    const all = deps.judge(offer, todo.map(o => ({ source: o.source, title: o.title, text: o.text, ...(o.posted ? { posted: o.posted } : {}) }))).catch(() => todo.map(() => null));
    todo.forEach((o, i) => early.set(o.url, all.then(v => v[i] ?? null)));
  };
  const reads = ids.length * queries.length;
  let answered = 0;
  let posts = 0;
  const heard: string[] = [];
  const tell = (id: string, n: number | string) => {
    answered++;
    if (typeof n === 'number') posts += n;
    heard.push(`${id} ${n}`);
    deps.progress?.(`${answered} of ${reads} searches answered · ${posts} posts · ${heard.slice(-3).join(', ')}`);
  };
  const groups = await Promise.all(
    ids.flatMap(id =>
      queries.map(async query => {
        try {
          const source = SOURCES[id];
          // A board of clients' own projects is read deeply: it costs one request and ranking finds the fitting ones.
          const found = await source.read(query, ask, since, source.clients ? 100 : limit);
          const kept = found
            .filter(o => /^https?:\/\//.test(o.url) && (!o.posted || o.posted >= since.toISOString().slice(0, 10) || (id.startsWith('hn_') && !named)))
            .map(o => ({ ...o, query }));
          judgeEarly(kept);
          tell(id, kept.length);
          return kept;
        } catch (error) {
          const why = deps.signal.aborted ? 'stopped' : error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'no answer in time';
          failed.set(id, why);
          tell(id, why);
          // A place that refused is not asked again in this task. One whose server or line failed gets another call to recover in ("~" marks the first time).
          if (!deps.signal.aborted && deps.refused) deps.refused.set(REFUSED.test(why) || (deps.refused.has(`~${id}`) && !troubled.has(id)) ? id : `~${id}`, why), troubled.add(id);
          return [];
        }
      }),
    ),
  );

  // Places the model found for this business, beyond the built-in sources: any Discourse forum (its own search) and any site's feed. A feed address is a
  // way to read posts, never a buyer itself. The FeedScout (MIT) idea of finding a site's feed from its page, written here.
  const forums = [...new Set((Array.isArray(args.forums) ? args.forums : []).map(f => originOf(str(f))).filter(Boolean))] as string[];
  const feeds = [...new Set((Array.isArray(args.feeds) ? args.feeds : []).map(f => str(f).trim()).filter(f => /^https?:\/\//.test(f)))];
  const extra = await Promise.all([
    ...forums.map(async origin => {
      const name = `forum ${new URL(origin).host}`;
      const search = async (query: string) => {
        const found = obj(await ask(`${origin}/search.json?q=${enc(`${query} after:${since.toISOString().slice(0, 10)} order:latest`)}`));
        const titles = new Map(rows(found.topics).map(t => [str(obj(t).id), str(obj(t).title)]));
        return rows(found.posts).map(p => ({ ...item(name, titles.get(str(p.topic_id)) ?? '', p.blurb, `${origin}/t/${str(p.topic_id)}/${str(p.post_number)}`, p.username, p.created_at), query }));
      };
      let got: Array<Opportunity & { query: string; fromFeed?: boolean }> = [];
      try {
        // The first search shows whether this is a forum that answers searches; only then are the others asked, together.
        got = await search(queries[0]!);
        const rest = await Promise.all(queries.slice(1).map(q => search(q).catch(() => [])));
        got.push(...rest.flat());
        got = await askers(origin, name, got, ask, since);
      } catch (error) {
        // Not a forum of that kind (or its search is closed): its newest posts are read from the feed its page names.
        try {
          got = (await readFeed(origin, get, deps)).flatMap(o => queries.map(query => ({ ...o, source: name, query, fromFeed: true })));
        } catch {
          failed.set(new URL(origin).host, error instanceof Error ? error.message : 'no answer');
        }
      }
      got = got.filter(o => !o.posted || o.posted >= since.toISOString().slice(0, 10));
      judgeEarly(got);
      deps.progress?.(`${name}: ${got.length} posts`);
      return got;
    }),
    ...feeds.map(async address => {
      try {
        const posts = await readFeed(address, get, deps);
        return posts.filter(o => !o.posted || o.posted >= since.toISOString().slice(0, 10)).flatMap(o => queries.map(query => ({ ...o, query, fromFeed: true })));
      } catch (error) {
        failed.set(address, error instanceof Error ? error.message : 'no answer');
        return [];
      }
    }),
  ]);
  const candidates = [...groups.flat(), ...extra.flat()];
  const found = new Map<string, number>();
  const corpus = [...new Map(candidates.map(o => [o.url, `${o.title} ${o.text}`.toLowerCase()])).values()];
  const weight = (word: string): number => {
    let n = found.get(word);
    if (n === undefined) found.set(word, (n = corpus.filter(t => t.includes(word)).length));
    return Math.log(1 + corpus.length / (1 + n));
  };
  const seen = new Set<string>();
  let weak = 0;
  let copies = 0;
  const unique = candidates
    .flatMap(o => {
      const hit = closeEnough(o, weight);
      if (hit) return [{ ...o, score: hit.score, at: hit.at }];
      weak++;
      return [];
    })
    // The closest first, so of two copies of a post the better match is the one kept.
    .sort((a, b) => b.score - a.score || (b.posted ?? '').localeCompare(a.posted ?? ''))
    .filter(o => {
      const same = `${o.author ?? ''} ${(o.text || o.title).slice(0, 160)}`.toLowerCase();
      // The same post found by several phrases is one post, not a copy; the same words posted at another address are.
      if (seen.has(o.url)) return false;
      if (seen.has(same)) {
        seen.add(o.url);
        copies++;
        return false;
      }
      seen.add(o.url);
      seen.add(same);
      return true;
    });
  let fresh: Array<(typeof unique)[number] & { judged?: Judged | null; profile?: AuthorContact }> = deps.shown ? unique.filter(o => !deps.shown!.has(o.url)) : unique;
  const earlier = unique.length - fresh.length;
  // offer: every new post is judged for buyer intent against what the person sells. Buyers come first, by intent; sellers, closed and unrelated posts are set
  // aside and counted by kind, so a hunt that read 800 posts knows why each was kept or dropped.
  // Without an offer the person's own request is the yardstick: every search is judged for buyers, not only those where the model remembered to say it.
  const setAside = new Map<string, number>();
  let judgedCount = 0;
  if (offer && deps.judge && fresh.length) {
    const rest = fresh.filter(o => !early.has(o.url));
    const late = rest.length ? deps.judge(offer, rest.map(o => ({ source: o.source, title: o.title, text: o.text, ...(o.posted ? { posted: o.posted } : {}) }))) : Promise.resolve([]);
    const lateBy = late.then(v => new Map(rest.map((o, i) => [o.url, v[i] ?? null] as const)));
    const verdicts = await Promise.all(fresh.map(o => early.get(o.url) ?? lateBy.then(m => m.get(o.url) ?? null)));
    // On a place that holds one kind only, a buyer's post is that kind, whatever it sounds like: a job ad is not someone looking for a supplier.
    const kindHere = (id: string, v: Judged | null): Judged | null => {
      const holds = SOURCES[id]?.holds;
      return v && holds && (v.kind === 'marketplace_project' || DIRECT_KINDS.includes(v.kind)) ? { ...v, kind: holds } : v;
    };
    fresh = fresh.map((o, i) => ({ ...o, judged: kindHere(o.source, verdicts[i] ?? null) }));
    judgedCount = verdicts.filter(Boolean).length;
    // Set-aside posts are counted, never listed: a switch to list them was turned on by habit in live runs and undid the sorting (2026-12-23).
    // The person's request decides which kinds count (task-spec.ts): a job ad or a business that just opened is a lead only when they asked for those.
    const keep = fresh.filter(o => qualifies(o.judged, accept));
    for (const o of fresh) if (!qualifies(o.judged, accept)) setAside.set(o.judged!.kind, (setAside.get(o.judged!.kind) ?? 0) + 1);
    const unread = verdicts.filter(v => !v).length;
    deps.progress?.(`${verdicts.length} posts judged: ${keep.length - unread} buyers${[...setAside].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, n]) => `, ${n} ${k.replace(/_/g, ' ')}`).join('')}${unread ? `, ${unread} could not be judged` : ''}`);
    fresh = keep.sort((a, b) => (b.judged?.intent ?? 25) - (a.judged?.intent ?? 25) || b.score - a.score);
  }
  // A post with no address in it is not the end: its author's public profile often holds their e-mail or their website. Those are read once per author per
  // task, and only for posts that passed the judge: reading the profiles of every seller and off-topic poster too was most of a search's time (2026-12-24).
  if (deps.authors && fresh.length) {
    const profiles = await deps.authors(fresh.filter(o => o.author && !o.text.match(EMAIL)?.length)).catch(() => new Map<string, AuthorContact>());
    fresh = fresh.map(o => (profiles.has(authorKey(o)) ? { ...o, profile: profiles.get(authorKey(o))! } : o));
  }
  // withEmail keeps only posts with a published address, in the post or its author's profile, so a hunt that needs e-mails sees those at once.
  if (args.withEmail === true) fresh = fresh.filter(o => !!o.text.match(EMAIL)?.length || !!o.profile?.emails.length);
  // brief: one line each (source, day, title, address, emails), so a single call shows well over a hundred posts instead of about fifty (a 200-client hunt saw
  // 47 of 853 per call and delivered 4 in 21 minutes, 2026-12-23).
  const brief = args.brief === true;
  // Every source takes its turn: round by round, the next-best post of each source, client-posted sources first within a round. A busy
  // source (a marketplace with thousands of posts) can no longer fill the whole result and push every community, board and tender out of
  // sight: client hunting is many kinds of places, and the model sees all of them that answered.
  const bySource = new Map<string, typeof fresh>();
  for (const o of fresh) bySource.set(o.source, [...(bySource.get(o.source) ?? []), o]);
  const order = [...bySource.keys()].sort((a, b) => Number(!!sourceOf(b).clients) - Number(!!sourceOf(a).clients) || (bySource.get(b)![0]!.score - bySource.get(a)![0]!.score));
  const all: typeof fresh = [];
  if (judgedCount) all.push(...fresh);
  else for (let round = 0; all.length < fresh.length; round++) for (const id of order) { const o = bySource.get(id)![round]; if (o) all.push(o); }

  deps.collect?.(all);
  const { lines, shown } = renderPosts(all, brief, deps);
  // What did not fit is kept for `more`, not dropped.
  for (const o of all.slice(shown)) if (!deps.waiting?.has(o.url)) deps.waiting?.set(o.url, o);

  const count = new Map<string, number>();
  for (const o of all) count.set(o.source, (count.get(o.source) ?? 0) + 1);
  let memory = '';
  if (deps.stats) {
    try {
      const past = await deps.stats.read();
      const next: SourceStats = { ...past };
      const buyersBy = new Map<string, number>();
      for (const o of all) if ((o.judged?.intent ?? 0) >= 60) buyersBy.set(o.source, (buyersBy.get(o.source) ?? 0) + 1);
      // Forums and feeds the agent found are places too: kept under their own name with the address to search again.
      const found = [...forums.map(f => [`forum ${new URL(f).host}`, f] as const), ...feeds.map(f => [`feed ${originOf(f) ? new URL(originOf(f)!).host : f}`, f] as const)];
      const day = new Date(now).toISOString().slice(0, 10);
      for (const [id, address] of [...ids.map(i => [i, undefined] as const), ...found]) {
        const mine = all.filter(o => o.source === id);
        const was = next[id] ?? { searches: 0, found: 0, buyers: 0, refused: 0 };
        const why = failed.get(id);
        const newest = mine.map(o => o.posted ?? '').filter(Boolean).sort().at(-1);
        const scripts = [...new Set([...(was.scripts ?? []), ...mine.map(o => scriptOf(`${o.title} ${o.text}`)).filter((x): x is string => !!x)])].slice(0, 8);
        next[id] = { ...was, ...(address ? { address } : {}), lastExploredAt: day, ...(newest && newest > (was.newestPost ?? '') ? { newestPost: newest } : {}),
          withEmail: (was.withEmail ?? 0) + mine.filter(o => /[\w.+-]+@[\w-]+\.[\w.-]+/.test(o.text) || !!o.profile?.emails.length).length,
          suspicious: (was.suspicious ?? 0) + mine.filter(o => o.judged?.kind === 'suspicious').length,
          ...(scripts.length ? { scripts } : {}),
          searches: was.searches + 1, found: was.found + (count.get(id) ?? 0), buyers: was.buyers + (buyersBy.get(id) ?? 0), ...(why && why !== 'stopped' ? { refused: was.refused + 1, lastRefused: new Date(now).toISOString().slice(0, 10), why } : {}) };
      }
      await deps.stats.write(next);
      // The sources that gave buyers before, best first, so the next searches lean on them; one line, past hunts only.
      const best = Object.entries(past).filter(([, v]) => v.buyers > 0 || v.found > 0).sort((a, b) => b[1].buyers - a[1].buyers || b[1].found / b[1].searches - a[1].found / a[1].searches).slice(0, 8);
      if (best.length) memory = `past hunts on this device: ${best.map(([id, v]) => `${id}${v.address ? ` <${v.address}>` : ''} ${v.buyers} buyers/${v.found} posts in ${v.searches} searches${v.withEmail ? `, ${v.withEmail} with an e-mail` : ''}${v.suspicious ? `, ${v.suspicious} suspicious` : ''}${v.newestPost ? `, newest ${v.newestPost}` : ''}${v.scripts?.length ? `, ${v.scripts.join('/')}` : ''}${v.lastRefused ? ` (refused ${v.lastRefused})` : ''}`).join(', ')}. Places found before can be passed again as forums or feeds; new places are always worth trying too.`;
    } catch {
      /* the memory is a help, never a reason to fail a search */
    }
  }
  const head = [
    `find_opportunities · ${all.length} found${shown < all.length ? `, ${shown} shown` : ''} · last ${sinceDays} days${!(Number(args.sinceDays) >= 1) && named ? ' (the window the person named)' : ''}`,
    ...(shown < all.length && deps.waiting ? [`${all.length - shown} more found are kept for this task, best first (nothing is lost): call find_opportunities with more:true to see the next ones without searching again (${deps.waiting.size} kept in all).`] : []),
    ...(weak || copies ? [`left out: ${[weak ? `${weak} whose words did not match the searches` : '', copies ? `${copies} copies of the same post` : ''].filter(Boolean).join(', ')}`] : []),
    ...(earlier ? [`${earlier} already shown earlier, left out`] : []),
    ...(judgedCount ? [`judged for buyer intent: ${judgedCount}; set aside: ${[...setAside].map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ') || 'none'}${setAside.has('hiring_staff') || setAside.has('business_change') ? ' (job posts and business news count only when the request asks for them: accept takes their kinds)' : ''}`] : []),
    ...(count.size ? [`by source: ${[...count].map(([id, n]) => `${id} ${n}`).join(', ')}`] : []),
    'Each entry is the post itself, with every e-mail address it holds: list it from here without opening its page. Sites that hide a buyer’s address hide it on the page too.',
    ...(failed.size ? [`not read: ${[...failed].map(([id, why]) => `${id} (${why})`).join(', ')}`] : []),
    ...(unasked.length ? [`not read because this request does not count what they hold (add the kind to accept to include them): ${[...new Set(unasked.map(id => SOURCES[id]!.holds!))].map(k => `${k}: ${unasked.filter(id => SOURCES[id]!.holds === k).join(', ')}`).join('; ')}`] : []),
    ...(skipped.length ? [`not asked again (refused earlier in this task; name it in sources to retry): ${skipped.map(([id]) => id).join(', ')}`] : []),
    ...(memory ? [memory] : []),
    // A live hunt searched only these built-in places eleven times and never looked for the buyers' own (2026-12-23): said where it is read.
    ...(!forums.length && !feeds.length ? ['Only the built-in places were searched. Buyers mostly ask where their own trade talks: find those forums, communities, groups and blogs (web_search in the buyers\' language and region, e.g. "<their trade> forum", "<their problem> community"), then call again with their addresses as forums and feeds.'] : []),
  ];
  if (!all.length) return { text: [...head, earlier ? 'Nothing new. Try other words for more.' : 'Nothing matched. Try shorter or different words, or a longer sinceDays.'].join('\n'), isError: failed.size === ids.length };
  // Said last, where it is read just before the next step.
  // This used to say that no e-mail could be found anywhere else, so the model dropped every buyer whose post had none (2026-12-23).
  const end = 'The emails listed are all a post itself gives. For a buyer that names its company or site, that site often publishes an address: find_contacts reads many sites in one call. Otherwise its link is the way to reach them. Call again for the next posts: those shown are left out.';
  return { text: `${head.join('\n')}\n${deps.wrap(lines.join('\n'))}\n${end}`, isError: false };
}

type Shown = Opportunity & { at: number; score: number; judged?: Judged | null; profile?: AuthorContact };

/** The posts as the model reads them, best first, until the result is full; the shown ones are marked as shown for the task. */
function renderPosts(all: Shown[], brief: boolean, deps: OpportunityDeps): { lines: string[]; shown: number } {
  const lines: string[] = [];
  let size = 0;
  let shown = 0;
  for (const o of all) {
    // The addresses of the whole post are listed, so cutting its text does not lose them.
    const emails = [...new Set(o.text.match(EMAIL) ?? [])].slice(0, 5);
    const block = [
      `${shown + 1}. [${o.source}${o.posted ? ` · ${o.posted}` : ''}${o.author ? ` · ${o.author}` : ''}] ${o.title}`.trim(),
      ...(o.judged ? [`   intent ${o.judged.intent} · ${o.judged.kind.replace(/_/g, ' ')}: ${o.judged.reason}`] : []),
      `   ${o.url}`,
      ...(emails.length
        ? [`   emails: ${emails.join(', ')}`]
        : o.profile?.emails.length
          ? [`   emails: ${o.profile.emails.slice(0, 3).join(', ')} (published in the author's profile ${o.profile.emailFrom ?? o.profile.profile}${o.profile.emailFrom ? `, linked from ${o.profile.profile}` : ''})`]
          : o.profile?.sites.length
            ? [`   author's own site (from their profile ${o.profile.profile}): ${o.profile.sites.join(', ')} — find_contacts reads its published address`]
            : sourceOf(o.source).reach ? [`   contact: ${sourceOf(o.source).reach}`] : []),
      // A long post is shown around the words that matched.
      ...(o.text && !brief ? [`   ${o.text.slice(Math.max(0, Math.min(o.at - 150, o.text.length - TEXT_CHARS)), Math.max(0, Math.min(o.at - 150, o.text.length - TEXT_CHARS)) + TEXT_CHARS)}`] : []),
    ].join('\n');
    if (size + block.length > OUTPUT_CHARS) break;
    lines.push(block);
    size += block.length;
    shown++;
    deps.shown?.add(o.url);
    deps.seen?.set(o.url, o);
  }
  return { lines, shown };
}

/** The posts already shown in this task again, best first, a page at a time: older lists are shortened in later requests, so this is how they come back. */
function recallSeen(deps: OpportunityDeps, brief: boolean, skip: number): { text: string; isError: boolean } {
  const all = ([...deps.seen!.values()] as Shown[]).sort((a, b) => (b.judged?.intent ?? 25) - (a.judged?.intent ?? 25) || b.score - a.score);
  if (!all.length) return { text: 'find_opportunities · recall: no post has been shown in this task yet.', isError: false };
  const page = all.slice(Math.max(0, skip));
  const { lines, shown } = renderPosts(page, brief, { ...deps, seen: undefined });
  const next = skip + shown;
  const head = `find_opportunities · recall · posts ${skip + 1}-${next} of the ${all.length} shown in this task${next < all.length ? `; call again with recall:true, skip:${next} for the rest` : ''}`;
  return { text: `${head}\n${deps.wrap(lines.join('\n'))}`, isError: false };
}

/** The next page of posts kept for this task, best first, without a new search. */
function nextWaiting(deps: OpportunityDeps, brief: boolean): { text: string; isError: boolean } {
  const kept = [...deps.waiting!.values()] as Shown[];
  const ready = kept.filter(o => !deps.shown?.has(o.url)).sort((a, b) => (b.judged?.intent ?? 25) - (a.judged?.intent ?? 25) || b.score - a.score);
  if (!ready.length) return { text: 'find_opportunities · more: every post found in this task has been shown. Search with other words or other places for new ones.', isError: false };
  const { lines, shown } = renderPosts(ready, brief, deps);
  for (const o of ready.slice(0, shown)) deps.waiting!.delete(o.url);
  const left = ready.length - shown;
  const head = `find_opportunities · more · ${shown} of the ${ready.length} kept posts shown${left ? `; ${left} still kept: call again with more:true` : '; that was the last of them'}`;
  return { text: `${head}\n${deps.wrap(lines.join('\n'))}`, isError: false };
}

export interface HuntAsk {
  queries: string[];
  offer: string;
  sinceDays: number;
  accept?: unknown;
  sources?: string[];
  communities?: string[];
}

/** Every new post the sources give for one round of a hunt, judged, with only the kinds the request counts. */
type Hit = Opportunity & { query: string; fromFeed?: boolean };

/**
 * A forum's search finds words in replies too, and a reply is mostly someone offering help. The person with the need opened the thread, so a reply is
 * replaced by its thread's opening post, read once per thread. Live, 2026-12-24: two agencies answering a shop owner were saved as the clients.
 */
async function askers(origin: string, name: string, hits: Hit[], ask: Ask, since: Date): Promise<Hit[]> {
  const topicOf = (h: Hit) => /\/t\/(\d+)\/(\d+)$/.exec(h.url);
  const opened = new Set(hits.flatMap(h => { const m = topicOf(h); return m && m[2] === '1' ? [m[1]!] : []; }));
  const replies = new Map<string, Hit>();
  for (const h of hits) { const m = topicOf(h); if (m && m[2] !== '1' && !opened.has(m[1]!) && !replies.has(m[1]!)) replies.set(m[1]!, h); }
  const queue = [...replies];
  const first: Hit[] = [];
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, h] = next;
      const topic = obj(await ask(`${origin}/t/${id}.json`).catch(() => null));
      const post = obj(rows(obj(topic.post_stream).posts)[0]);
      if (Number(post.post_number) !== 1 || !str(post.cooked) || (Date.parse(str(post.created_at)) || 0) < since.getTime()) continue;
      first.push({ ...item(name, str(topic.title) || h.title, post.cooked, `${origin}/t/${id}/1`, post.username, post.created_at), query: h.query });
    }
  }));
  return [...hits.filter(h => !topicOf(h) || topicOf(h)![2] === '1'), ...first];
}

export async function collectPosts(ask: HuntAsk, deps: OpportunityDeps): Promise<Array<Opportunity & { judged?: Judged | null }>> {
  let got: Array<Opportunity & { judged?: Judged | null }> = [];
  const { authors: _later, ...rest } = deps;
  const out = await findOpportunities(
    { queries: ask.queries, ...(ask.offer ? { offer: ask.offer } : {}), brief: true, perSource: 100, sinceDays: ask.sinceDays, ...(ask.accept ? { accept: ask.accept } : {}), ...(ask.sources?.length ? { sources: ask.sources } : {}), forums: ask.communities ?? [] },
    // The hunt reads the authors itself, while the next round is already searching.
    { ...rest, collect: posts => { got = posts; } },
  );
  // A post nobody judged is not a buyer. Live, 2026-12-24: a stopped run left its last posts unjudged and 179 job ads for engineers were saved as ad clients.
  if (deps.judge) got = got.filter(p => p.judged);
  for (const p of got) deps.shown?.add(p.url);
  if (out.isError && !got.length) throw new Error(/not read: (.*)/.exec(out.text)?.[1] ?? out.text.split('\n')[0]);
  return got;
}

/** The hunt's memory of places on this device: communities that gave reachable buyers before, best first, and where each hunt adds what its places gave. */
export function placeMemory(stats: NonNullable<OpportunityDeps['stats']>) {
  return {
    best: async (): Promise<string[]> =>
      Object.values(await stats.read())
        .filter(v => v.address && (v.asks ?? 0) > 0)
        // Share of its buyers who could be reached, with two imagined unreachable ones added so a place seen once does not lead on luck.
        .sort((a, b) => (b.reached ?? 0) / ((b.asks ?? 0) + 2) - (a.reached ?? 0) / ((a.asks ?? 0) + 2) || (b.asks ?? 0) - (a.asks ?? 0))
        .slice(0, 12)
        .map(v => v.address!),
    /** Every site that gave buyers before, the most reachable first, as "site found/reached": what the next hunt's planning learns from. */
    past: async (): Promise<string[]> =>
      Object.entries(await stats.read())
        .filter(([, v]) => (v.asks ?? 0) > 0)
        .sort(([, a], [, b]) => (b.reached ?? 0) - (a.reached ?? 0) || (b.asks ?? 0) - (a.asks ?? 0))
        .slice(0, 15)
        .map(([site, v]) => `${site} ${v.asks}/${v.reached ?? 0}`),
    add: async (yields: Array<{ place: string; asks: number; mail: number }>): Promise<void> => {
      const all = { ...(await stats.read()) };
      for (const y of yields) {
        const was = all[y.place] ?? { searches: 0, found: 0, buyers: 0, refused: 0 };
        all[y.place] = { ...was, asks: (was.asks ?? 0) + y.asks, reached: (was.reached ?? 0) + y.mail };
      }
      await stats.write(all);
    },
  };
}
