// One lead hunt run in code from start to finish: the model names the offer, the places, the kinds of business and the demand words once, and this
// walks every place, reads every site for its published e-mail and saves each lead as it is found, until the count asked for is reached or nothing
// is left to read. A 200-lead hunt was 30+ model turns of one search or one site list each (2026-12-24: 7 searches, 2 leads saved, then "not
// reachable"); here it is one call whose progress the person watches.
import { ACCEPT_PARAM, acceptedKinds, windowDays } from './task-spec';
import type { IntentKind } from './intent-judge';
import type { AgentTool } from './tools';
import type { Business } from './prospects';
import type { SiteContacts } from './contacts';
import type { Opportunity } from './opportunities';

export const HUNT_TOOL: AgentTool = {
  name: 'hunt_leads',
  source: 'agent',
  group: 'working',
  description:
    'Find many leads in ONE call that runs until the count is reached: it walks every place (a country or region is opened into its towns, largest first), ' +
    "lists the businesses of the given kinds there, reads each one's own site for its published e-mail, also searches the demand sources for posts asking " +
    'for the offer, and saves every lead to the lead book as it goes (the person sees the count rise). Use it for any hunt of more than a handful of leads, ' +
    'then write_grid fromLeads true for a sheet. Nothing is guessed: only addresses a site or post publishes.',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'integer', minimum: 1, description: 'How many leads are wanted' },
      offer: { type: 'string', maxLength: 800, description: 'What the person sells, for judging posts' },
      places: {
        type: 'array',
        items: { type: 'string', maxLength: 200 },
        description: "Towns, cities, regions or countries, in the person's order",
      },
      kinds: {
        type: 'array',
        items: { type: 'string', maxLength: 80 },
        description:
          'OpenStreetMap tags of the businesses that would buy it (shop=bakery, office=lawyer, amenity=dentist, craft=plumber…)',
      },
      queries: {
        type: 'array',
        items: { type: 'string', maxLength: 200 },
        description: 'Words a buyer would post ("need a website for my shop"): demand posts are searched too',
      },
      withoutWebsite: {
        type: 'boolean',
        description: 'Only businesses with no website of their own (they keep their phone and any e-mail the map has)',
      },
      needEmail: { type: 'boolean', description: 'Keep only leads with an e-mail (default true)' },
      sinceDays: { type: 'integer', minimum: 1, description: 'Demand posts this recent, in days. Left out, the window the person named in their request is used (30 when they named none)' },
      accept: ACCEPT_PARAM,
      onlyAsking: {
        type: 'boolean',
        description: 'Only people who asked (posts), no map businesses: for "who posted / asked recently" requests',
      },
    },
    required: ['target'],
    additionalProperties: false,
  },
};

import { authorKey, routeFor, type AuthorContact, type AuthorPost } from './author-contacts';

export interface HuntDeps {
  signal: AbortSignal;
  progress?: (line: string) => void;
  businesses: (place: string, kinds: string[]) => Promise<{ area: string; list: Business[] } | { error: string }>;
  towns: (region: string) => Promise<string[]>;
  contacts: (sites: string[]) => Promise<SiteContacts[]>;
  /** Demand posts judged as buyers, with the e-mail they hold if any. */
  posts?: (queries: string[], offer: string, sinceDays: number, accept: readonly IntentKind[]) => Promise<Array<Opportunity & { email?: string }>>;
  /** The person's own request, for what it fixes for the task (the window, see task-spec.ts). */
  request?: string;
  /** The public profiles of post authors: the e-mails and websites each author published there (author-contacts.ts). */
  authors?: (posts: AuthorPost[]) => Promise<Map<string, AuthorContact>>;
  /** Saves leads; returns how many were new to the book. */
  save: (leads: Array<Record<string, unknown>>) => Promise<number>;
  /** Websites and e-mails already in the lead book, so a second hunt brings new ones. */
  known: () => Promise<Set<string>>;
}

const KIND_CALL = 6;
const PLACES_AT_ONCE = 6;
const SITES_AT_ONCE = 12;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const keyOf = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/+$/, '');

export async function huntLeads(input: unknown, deps: HuntDeps): Promise<{ text: string; isError: boolean }> {
  const args = (input ?? {}) as Record<string, unknown>;
  const target = Math.max(1, Math.floor(Number(args.target) || 0));
  const strs = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : []);
  const places = strs(args.places);
  const kinds = strs(args.kinds);
  const queries = strs(args.queries);
  const offer = String(args.offer ?? '').trim();
  const needEmail = args.needEmail !== false;
  const withoutWebsite = args.withoutWebsite === true;
  const onlyAsking = args.onlyAsking === true;
  const named = windowDays(deps.request);
  const sinceDays = Math.max(1, Math.floor(Number(args.sinceDays) || named || 30));
  const accept = acceptedKinds(args.accept);
  if (!Number(args.target))
    return { text: 'error INVALID_ARGUMENT\ntarget (how many leads) is needed.', isError: true };
  if (!(places.length && kinds.length) && !queries.length)
    return {
      text: 'error INVALID_ARGUMENT\nGive places and kinds (businesses on the map), queries (demand posts), or both.',
      isError: true,
    };

  const seen = await deps.known().catch(() => new Set<string>());
  let saved = 0;
  let asking = 0;
  let askingMail = 0;
  // What was saved, counted here so the person's answer needs no second read of the lead book (a live hunt spent 8 of its 20 turns re-reading and parsing
  // the book only to count e-mails and sources, 2026-12-24).
  let savedMail = 0;
  const bySource = new Map<string, number>();
  const authorStats = { read: 0, profileMail: 0, siteMail: 0 };
  let reserved = 0;
  const notes: string[] = [];
  const done = () => saved + reserved >= target || deps.signal.aborted;
  const tell = (where: string) => deps.progress?.(`${saved} of ${target} leads saved · ${where}`);

  const keep = async (rows: Array<Record<string, unknown>>, asked = false) => {
    const fresh = rows.filter(r => {
      const keys = [r.email, r.website, r.url].filter(Boolean).map(v => keyOf(String(v)));
      if (!keys.length || keys.some(k => seen.has(k))) return false;
      keys.forEach(k => seen.add(k));
      // Someone who asked in public is a lead even before an address is found: the post itself is the way to reach them (a reply, a message).
      return !needEmail || !!r.email || asked;
    });
    // Places run side by side: room is taken before the save is awaited, so the count asked for is met, not passed.
    const take = fresh.slice(0, Math.max(0, target - saved - reserved));
    if (!take.length) return;
    reserved += take.length;
    try {
      const added = await deps.save(take);
      saved += added;
      if (added) {
        savedMail += Math.min(added, take.filter(r => r.email).length);
        for (const r of take.slice(0, added)) { const k = /^https?:/.test(String(r.source ?? '')) ? 'OpenStreetMap' : String(r.source ?? 'map'); bySource.set(k, (bySource.get(k) ?? 0) + 1); }
      }
      if (asked) {
        asking += added;
        askingMail += take.filter(r => r.email).length > 0 ? Math.min(added, take.filter(r => r.email).length) : 0;
      }
    } finally {
      reserved -= take.length;
    }
  };

  // Demand posts and the map run at the same time: neither waits for the other, and a source that fails in one never stops the other.
  const demand = (async () => {
    if (queries.length && deps.posts) {
      tell('searching demand posts');
      const posts = await deps
        .posts(queries, offer, sinceDays, accept)
        .catch((e: unknown) => (notes.push(`posts: ${(e as Error).message}`), []));
      const withMail = posts.filter(p => p.email || EMAIL.test(p.text));
      await keep(
        withMail.map(p => ({
          name: p.author || p.title,
          company: p.author,
          email: p.email ?? p.text.match(EMAIL)?.[0],
          url: p.url,
          source: p.source,
          fit: p.title.slice(0, 160),
          publishedAt: p.posted,
          intent: 'explicit',
          evidence: p.text.slice(0, 300),
        })),
        true,
      );
      // An ask whose text holds no address: its author's own profile first (the e-mail in their bio, then the sites they link there, read for their
      // published address), and only then the post page itself.
      let open = posts.filter(p => !(p.email || EMAIL.test(p.text)));
      if (open.length && deps.authors && !done()) {
        tell(`reading the profiles of ${open.length} post authors`);
        const profiles = await deps.authors(open).catch(() => new Map<string, AuthorContact>());
        const lead = (p: Opportunity, c: AuthorContact, email: string | undefined, extra: Record<string, unknown>) => ({
          name: p.author || p.title,
          email,
          url: p.url,
          source: p.source,
          fit: p.title.slice(0, 160),
          publishedAt: p.posted,
          intent: 'explicit',
          evidence: p.text.slice(0, 300),
          profile: c.profile,
          ...extra,
        });
        const direct = open.filter(p => profiles.get(authorKey(p))?.emails.length);
        await keep(direct.map(p => { const c = profiles.get(authorKey(p))!; return lead(p, c, c.emails[0], { route: 'email', emailSource: c.emailFrom ?? c.profile }); }), true);
        const linked = open.filter(p => !profiles.get(authorKey(p))?.emails.length && profiles.get(authorKey(p))?.sites.length);
        const siteOf = new Map<string, Opportunity>();
        for (const p of linked) for (const site of profiles.get(authorKey(p))!.sites) if (!siteOf.has(site)) siteOf.set(site, p);
        const siteList = [...siteOf.keys()];
        const reached = new Set<string>();
        for (let i = 0; i < siteList.length && !done(); i += SITES_AT_ONCE) {
          const found = await deps.contacts(siteList.slice(i, i + SITES_AT_ONCE)).catch(() => []);
          const rows = found.flatMap(c => {
            const p = siteOf.get(c.entry);
            if (!p || !c.emails[0] || reached.has(authorKey(p))) return [];
            reached.add(authorKey(p));
            return [lead(p, profiles.get(authorKey(p))!, c.emails[0], { website: c.site ?? c.entry, route: 'email', emailSource: c.read[0] ?? c.entry })];
          });
          await keep(rows, true);
          tell('reading the websites authors link from their profiles');
        }
        open = open.filter(p => !profiles.get(authorKey(p))?.emails.length && !reached.has(authorKey(p)));
        authorStats.read = open.length + direct.length + reached.size;
        authorStats.profileMail = direct.length;
        authorStats.siteMail = reached.size;
      }
      const sites = [...new Set(open.map(p => p.url))];
      for (let i = 0; i < sites.length && !done(); i += SITES_AT_ONCE) {
        const found = await deps.contacts(sites.slice(i, i + SITES_AT_ONCE)).catch(() => []);
        const byUrl = new Map(posts.map(p => [p.url, p]));
        await keep(
          found.map(c => {
            const p = byUrl.get(c.entry);
            return {
              name: p?.author || p?.title,
              email: c.emails[0],
              website: c.site,
              route: c.emails[0] ? 'email' : p ? routeFor(p, c.read.find(r => /contact/i.test(r))) : 'reply to the post',
              url: c.entry,
              source: p?.source,
              fit: p?.title.slice(0, 160),
              publishedAt: p?.posted,
              intent: 'explicit',
              evidence: p?.text.slice(0, 300),
            };
          }),
          true,
        );
        tell('reading the sites named in posts');
      }
    }
  })();

  // The map: place by place, several at once, each place's sites read for their published address.
  const queue = onlyAsking ? [] : [...places];
  const opened = new Set<string>();
  const retried = new Map<string, number>();
  let walked = 0;
  const kindCalls: string[][] = [];
  for (let i = 0; i < kinds.length; i += KIND_CALL) kindCalls.push(kinds.slice(i, i + KIND_CALL));
  const one = async (place: string) => {
    for (const ks of kindCalls) {
      if (done()) return;
      const got = await deps.businesses(place, ks).catch((e: unknown) => ({ error: (e as Error).message }));
      if ('error' in got) {
        // A region the map lists as one area is opened into its towns, so "USA" or "UK" walks every city.
        if (!opened.has(place) && /PLACE_NOT_FOUND|too large|timeout|MAP_UNAVAILABLE/i.test(got.error)) {
          opened.add(place);
          const towns = await deps.towns(place).catch(() => []);
          if (towns.length) {
            queue.push(...towns);
            return;
          }
        }
        // A busy map server (504, timeout) is not the end of a place: it goes to the back of the queue and is asked again once the others have had their
        // turn (a 600-lead hunt stopped at 30 because two in three map calls answered 504, 2026-12-24).
        if (/MAP_UNAVAILABLE|504|502|503|timeout|busy/i.test(got.error) && (retried.get(place) ?? 0) < 3) {
          retried.set(place, (retried.get(place) ?? 0) + 1);
          await new Promise(r => setTimeout(r, 3_000 * (retried.get(place) ?? 1)));
          queue.push(place);
          return;
        }
        notes.push(`${place}: ${got.error.split('\n')[0]!.slice(0, 120)}`);
        return;
      }
      const list = got.list.filter(b => (withoutWebsite ? !b.website : true));
      await keep(
        list
          .filter(b => b.email || (withoutWebsite && b.phone && !needEmail))
          .map(b => ({
            name: b.name,
            company: b.name,
            email: b.email,
            phone: b.phone,
            website: b.website,
            address: b.address,
            source: 'OpenStreetMap',
            fit: `${ks.join(', ')} in ${got.area}`,
            intent: 'weak_inferred',
          })),
      );
      const toRead = withoutWebsite ? [] : list.filter(b => b.website && !b.email && !seen.has(keyOf(b.website)));
      for (let i = 0; i < toRead.length && !done(); i += SITES_AT_ONCE) {
        const chunk = toRead.slice(i, i + SITES_AT_ONCE);
        const found = await deps.contacts(chunk.map(b => b.website!)).catch(() => []);
        const byEntry = new Map(found.map(c => [c.entry, c]));
        await keep(
          chunk.map(b => {
            const c = byEntry.get(b.website!);
            return {
              name: b.name,
              company: b.name,
              email: c?.emails[0],
              phone: b.phone ?? c?.phones[0],
              website: b.website,
              address: b.address,
              source: c?.read[0] ?? 'OpenStreetMap',
              fit: `${ks.join(', ')} in ${got.area}`,
              intent: 'weak_inferred',
            };
          }),
        );
        tell(`${place}: ${Math.min(i + SITES_AT_ONCE, toRead.length)} of ${toRead.length} sites read`);
      }
    }
  };
  const map = (async () => {
    // A country given as a place is opened into its towns before the walk when the map cannot list it whole.
    // The places named take turns, town by town: "USA and UK" walks New York, London, Los Angeles, Birmingham..., so a count met early still spans every
    // place asked for (all of one country's towns were walked before the next, and a 200-lead hunt for the USA and UK came back with UK towns only, 2026-12-24).
    const groups = await Promise.all(
      queue.map(async p => {
        if (/,/.test(p)) return [p];
        const towns = await deps.towns(p).catch(() => []);
        if (!towns.length) return [p];
        opened.add(p);
        return towns;
      }),
    );
    queue.length = 0;
    for (let round = 0; groups.some(g => round < g.length); round++) for (const g of groups) if (round < g.length) queue.push(g[round]!);
    const running = new Set<Promise<void>>();
    while ((queue.length || running.size) && !done()) {
      while (queue.length && running.size < PLACES_AT_ONCE && !done()) {
        const place = queue.shift()!;
        walked++;
        const job = one(place).finally(() => running.delete(job));
        running.add(job);
        tell(place);
      }
      if (running.size) await Promise.race(running);
    }
    await Promise.all(running);
  })();
  await Promise.all([
    demand.catch((e: unknown) => void notes.push(`posts: ${(e as Error).message}`)),
    map.catch((e: unknown) => void notes.push(`map: ${(e as Error).message}`)),
  ]);

  const left = queue.length;
  const end = deps.signal.aborted
    ? 'Stopped by the person.'
    : saved >= target
      ? `Done: ${saved} new leads saved, the count asked for.`
      : `${saved} of ${target} new leads saved: every place and source given was read${left ? '' : ''}. More come from more places, other kinds of business or other demand words: call again with those (what is saved stays, nothing is found twice).`;
  return {
    text: [
      `hunt_leads · ${end}`,
      saved ? `Saved this call: ${saved} (${savedMail} with a published e-mail, ${saved - savedMail} reached through their post or site), by source: ${[...bySource].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', ')}. These counts are final: no need to list the book to count them.` : '',
      `Of these, ${asking} asked for it in a post of the last ${sinceDays} days (${askingMail} with a published e-mail${authorStats.read ? `; of ${authorStats.read} authors whose posts held no address, ${authorStats.profileMail} had one in their profile bio and ${authorStats.siteMail} on a website their profile links` : ''}, the rest reachable through their post); ${saved - asking} are businesses on the map that fit the offer but asked for nothing${saved - asking && asking < saved ? ' (if the person wants only people who asked, say so plainly and count only those, or call again with onlyAsking and more demand words)' : ''}.${asking - askingMail > 0 ? ` The ${asking - askingMail} without a published e-mail are saved with their post link and how to reach each (its route: reply under the post, a direct message, a contact form). Tell the person so, and offer to reach them in their own signed-in tabs: a reply or comment under each post, a direct message or connection request, or the site's contact form, each written from that buyer's own post and sent at the permission level the person set.` : ''}`,
      `${walked} places walked${left ? `, ${left} not reached` : ''}. They are in the lead book (leads list shows them); a sheet takes them with write_grid fromLeads true.`,
      notes.length
        ? `Not read: ${notes.slice(0, 8).join('; ')}${notes.length > 8 ? ` and ${notes.length - 8} more` : ''}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    isError: false,
  };
}
