# Repository integration register

Written 2026-12-24. One entry per repository of the client-finding kit and its replacements. It says what was taken, where it runs, and what is missing.

**How to read it**

- *Taken as an idea* is the rule: code was written here. Two libraries run as themselves: Readability (in the bundle) and Transformers.js (loaded on first use). The base is Nanobrowser. AGPL sources gave ideas only.
- *Read* names the files studied. **No repository was read line by line in full.**
- *Reached by* is the tool the model calls. Every tool here is registered in `src/extension/run-manager.ts` and offered to the model on each run; the path is model → `loop.ts` → tool → the file named.
- *Checked live* means a run against real sites with the real model. "Tests only" means automated tests, and no live proof.
- No repository added a package to `package.json` for this work, so start-up size is unchanged by it. No speed gain is claimed per repository: none was measured on its own.

**What the live runs of 24 Dec 2026 showed**

- An earlier 200-lead run saved 200 leads, only 11 with an e-mail. Job adverts nobody had judged were being counted as buyers in the ads hunt; that is fixed (`collectPosts`), so honest counts are now much lower.
- Forum replies were saved as the buyer; now the person who opened the thread is.
- 25 Dec 2026, video editing, signed out, search engines at rest, 3 minutes: 10 buyers, every one dated inside the 14 days asked for, 3 with a published e-mail (2 profiles, 1 own site). The run before it reported 25 buyers with 1 e-mail, but 11 of those had no date, some were old, and undated buyers were never looked up. Dates are now read from the page's hidden time and from post ids (`enrich.ts`, `hunt-web.ts`).
- Bing answered this automated test browser with unrelated filler, and Google, Ecosia, Mojeek and Startpage refused the connection as automated. Filler is now recognised and the engine left alone. **Search in the person's own Chrome was not tested.**
- LinkedIn, Facebook groups, X and Reddit need a signed-in person. **They were not tested**, and they are where most direct buyers post.
- The web look-up of a buyer's address (`email-finder.ts`) ran on 6 buyers with every search engine at rest, so it found 0. It is proven by automated tests only.
- Reading communities from their own newest topics (`hunt-web.ts`, `boardTopics`) works live (91 topics from one round); it has not yet produced a buyer.

## 1. [Sellbird](https://github.com/ethanplusai/sellbird)

- **Revision:** `b9787e43dd06f75fb000b42aab8cd611fd93abb4` · **Licence:** AGPL-3.0
- **Read:** `pipeline.py` (stages, profile queue)
- **Capability:** Discovery, reading and contacting are separate stages; an unfinished stage is a queue, not a loss
- **Runs in:** `src/agent/hunt-job.ts` (rounds, pending leads), `src/agent/leads.ts` (`enrich`), `src/agent/contact-fast.ts`
- **Reached by:** hunt_leads, leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** —

## 2. [Twenty](https://github.com/twentyhq/twenty)

- **Revision:** `168ef02ba1ed386668d9a0a21fc15b45752cbdde` · **Licence:** AGPL-3.0 and commercial parts
- **Read:** merge service, find-duplicates query runner
- **Capability:** Duplicate detection by several identifying fields, apart from merging
- **Runs in:** `src/agent/leads.ts` (`leadIndex`, `sameLead`), `src/agent/data-ops.ts` (`entities`)
- **Reached by:** leads, data_ops
- **Checked live:** tests only
- **Missing:** No undo of a merge

## 3. [EspoCRM](https://github.com/espocrm/espocrm)

- **Revision:** `c80a25415db954f0e16000e1fefda9ebece57c4c` · **Licence:** AGPL-3.0
- **Read:** `ConvertService.php`
- **Capability:** A lead moves through stages without losing its history
- **Runs in:** `src/agent/leads.ts` (stages, notes), `src/agent/outreach.ts`
- **Reached by:** leads, outreach
- **Checked live:** tests only
- **Missing:** No separate account and deal records: a browser extension is not a CRM

## 4. [Metascraper](https://github.com/microlinkhq/metascraper)

- **Revision:** `c7132c3ab59465116bfd1efdbba216dd91392f3a` · **Licence:** MIT
- **Read:** `packages/metascraper/src/index.js`
- **Capability:** The author of a post is not the publisher of the page
- **Runs in:** `src/agent/author-contacts.ts`
- **Reached by:** hunt_leads, find_opportunities
- **Checked live:** yes, runs: 24 Dec 2026, in the same hunt 7 buyers without an address in their post were read: 1 had an e-mail on their own website, 0 in their profile
- **Missing:** —

## 5. [Extruct](https://github.com/scrapinghub/extruct)

- **Revision:** `d24f5414fd32c874989492ebd04cb1deb6d7d04e` · **Licence:** BSD-3-Clause
- **Read:** `extruct/_extruct.py`
- **Capability:** Each structured-data syntax is read alone, so one broken block does not hide the others
- **Runs in:** `src/agent/contacts.ts`, `src/browser-control/core/page-data.ts`
- **Reached by:** find_contacts, page data
- **Checked live:** yes, runs: 24 Dec 2026, in the same hunt 7 buyers without an address in their post were read: 1 had an e-mail on their own website, 0 in their profile
- **Missing:** RDFa is not read

## 6. [jsonld-streaming-parser](https://github.com/rubensworks/jsonld-streaming-parser.js)

- **Revision:** `8f4988df0513b0ced4c35231316fe9f0297a677b` · **Licence:** MIT
- **Read:** `lib/JsonLdParser.ts`
- **Capability:** `sameAs` links of a person or firm as identity evidence
- **Runs in:** `src/browser-control/core/page-data.ts` (JSON-LD), `src/agent/author-contacts.ts`
- **Reached by:** find_contacts, page data
- **Checked live:** tests only
- **Missing:** No streaming parser: pages are read whole and are small, so it would add size and no speed

## 7. [tldts](https://github.com/remusao/tldts)

- **Revision:** `2dba77d4f3e4c6bfd2cba221c824248e19f1ec60` · **Licence:** MIT; suffix data MPL-2.0
- **Read:** `packages/tldts/index.ts`, `suffix-trie.ts`
- **Capability:** Group hosts by the site that owns them
- **Runs in:** `src/agent/contacts.ts` (registrable host), `src/browser-control/core/host-pacer.ts`
- **Reached by:** find_contacts
- **Checked live:** tests only
- **Missing:** Approximate: no full public suffix list, so rare suffixes and hosted subdomains can be grouped wrongly

## 8. [Cytoscape.js](https://github.com/cytoscape/cytoscape.js)

- **Revision:** `74bc7328f536883bbe36f09637c79ecbaa34864f` · **Licence:** MIT
- **Read:** `bfs-dfs.mjs`
- **Capability:** Shortest evidence path from post to author to profile to contact
- **Runs in:** `src/agent/author-contacts.ts` (linked profiles, source page kept)
- **Reached by:** hunt_leads
- **Checked live:** yes, runs: 24 Dec 2026, in the same hunt 7 buyers without an address in their post were read: 1 had an e-mail on their own website, 0 in their profile
- **Missing:** No graph view

## 9. [RSSHub](https://github.com/DIYgod/RSSHub)

- **Revision:** `58c7dcc0420117559587fd1894e495fcec4ab07f` · **Licence:** AGPL-3.0
- **Read:** `lib/middleware/cache.ts`
- **Capability:** Two readers of one address share one read
- **Runs in:** `src/agent/opportunities.ts` (`pending`, `kept`)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** Its site routes are not copied (AGPL)

## 10. [FreshRSS](https://github.com/FreshRSS/FreshRSS)

- **Revision:** `6692bb393d209ec2d0a23afa88ddaf27f33498c2` · **Licence:** AGPL-3.0
- **Read:** `app/Models/Feed.php`
- **Capability:** A Retry-After holds back only the feed that sent it
- **Runs in:** `src/agent/source-health.ts`
- **Reached by:** hunt_leads (maps, profiles)
- **Checked live:** tests only
- **Missing:** The rest period is not kept across a browser restart

## 11. [feedparser](https://github.com/kurtmckee/feedparser)

- **Revision:** `a22c5521cbb109871f1a2318948581901bd47e26` · **Licence:** BSD-2-Clause
- **Read:** `http.py`, `api.py`
- **Capability:** A damaged feed still gives its good entries
- **Runs in:** `src/agent/opportunities.ts` (`readFeed`, entry by entry)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** tests only
- **Missing:** Only UTF-8 feeds

## 12. [Readability](https://github.com/mozilla/readability)

- **Revision:** `ab4027a8b37669745016869a37a504727992b2ba` · **Licence:** Apache-2.0
- **Read:** `Readability.js`
- **Capability:** Article text from a page
- **Runs in:** `src/browser-control/core/vendor/readability-source.ts` (**the library itself, with its notice**)
- **Reached by:** read, page data
- **Checked live:** earlier releases
- **Missing:** —

## 13. [Transformers.js](https://github.com/huggingface/transformers.js)

- **Revision:** `87805fb5be2eed9b7a857b824720a7ceb0bdf284` · **Licence:** Apache-2.0
- **Read:** `zero-shot-classification.js`
- **Capability:** Models on the device
- **Runs in:** `src/extension/speech.ts`, `embed-render.ts`, `image-render.ts` (**the library, loaded on first use**)
- **Reached by:** speech, search by meaning, image upscaling
- **Checked live:** earlier releases
- **Missing:** Not used to judge buyers: the language model judges them

## 14. [MiniSearch](https://github.com/lucaong/minisearch)

- **Revision:** `a8bcf33828a1aa35de8f0334c7396a756f5737ce` · **Licence:** MIT
- **Read:** `src/MiniSearch.ts`
- **Capability:** Prefix, fuzzy and weighted search
- **Runs in:** `src/store/conversation-search.ts`
- **Reached by:** conversation search
- **Checked live:** tests only
- **Missing:** The lead book is filtered, not full-text searched

## 15. [Fuse.js](https://github.com/krisk/Fuse)

- **Revision:** `c93ed10df0716a35260b762b3fd8346a3c0896c8` · **Licence:** Apache-2.0
- **Read:** `src/core/computeScore.ts`
- **Capability:** Fuzzy matches are candidates, never identity
- **Runs in:** Nothing taken: `conversation-search.ts` and `data_ops` already cover it
- **Reached by:** —
- **Checked live:** —
- **Missing:** No typo-tolerant company matching

## 16. [Chrono](https://github.com/wanasit/chrono)

- **Revision:** `59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87` · **Licence:** MIT
- **Read:** `src/chrono.ts`
- **Capability:** Relative dates count from the moment of the request
- **Runs in:** `src/agent/task-spec.ts` (`windowDays`)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** Reads time windows, not every date phrase

## 17. [Nanobrowser](https://github.com/nanobrowser/nanobrowser)

- **Revision:** `09ffdf47e53b1f2b35ccc815fbc83c56f266965f` · **Licence:** Apache-2.0
- **Read:** `src/agent/loop.ts`, `guards.ts`
- **Capability:** The base of this extension
- **Runs in:** whole extension
- **Reached by:** every tool
- **Checked live:** every live run
- **Missing:** —

## 18. [Playwright](https://github.com/microsoft/playwright)

- **Revision:** `2f0ecd695e14ee0ea228030fe382326150d27805` · **Licence:** Apache-2.0
- **Read:** `server/frames.ts`
- **Capability:** A page is ready when its own document has drawn, not when a request ends
- **Runs in:** `src/browser-control` (own implementation); Playwright's Chromium runs the live tests
- **Reached by:** navigate, wait
- **Checked live:** every live run
- **Missing:** —

## 19. [Cockatiel](https://github.com/connor4312/cockatiel)

- **Revision:** `90457f5f066de747f70c3df89d897b23ef11195e` · **Licence:** MIT
- **Read:** `RetryPolicy.ts`, `CircuitBreakerPolicy.ts`
- **Capability:** Retry with a growing pause; a failing host rests while others go on
- **Runs in:** `src/agent/source-health.ts`; one retry in `opportunities.ts`
- **Reached by:** hunt_leads, find_opportunities
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** —

## 20. [p-queue](https://github.com/sindresorhus/p-queue)

- **Revision:** `7f272ab5ff2254c0dc2537b7977e88ede1cd55e8` · **Licence:** MIT
- **Read:** `source/index.ts`
- **Capability:** A cancelled task stops its work and frees its place
- **Runs in:** `src/agent/ptc.ts` (`CallScheduler`), `src/extension/parallel-workers.ts`
- **Reached by:** run_code, delegate
- **Checked live:** earlier evals
- **Missing:** —

## 21. [Dexie](https://github.com/dexie/Dexie.js)

- **Revision:** `c293506814563ee55b5b2f5075370f271c7af87e` · **Licence:** Apache-2.0
- **Read:** `src/classes/table/table.ts`
- **Capability:** Work is saved as it is found, not at the end
- **Runs in:** `src/agent/leads.ts` (each batch saved during the hunt); `idb` for conversations
- **Reached by:** leads, hunt_leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** The lead book is one record, written whole on each save

## 22. [Google Workspace samples](https://github.com/googleworkspace/browser-samples)

- **Revision:** `e365a5428ccbbe1ac231fcbe2f0ae48803ac4be7` · **Licence:** Apache-2.0
- **Read:** `sheets_append_values.js`, quickstart
- **Capability:** A write is proved by reading it back
- **Runs in:** `src/agent/grid-write.ts` (`verifyGrid`)
- **Reached by:** write_grid
- **Checked live:** not run on a real Google Sheet with the current build
- **Missing:** —

## 23. [Google APIs Node client](https://github.com/googleapis/google-api-nodejs-client)

- **Revision:** `6140e1c641672fd52a86515259c7bc90f9769494` · **Licence:** Apache-2.0
- **Read:** `sheets/v4.ts`
- **Capability:** After an unclear write, read before writing again
- **Runs in:** `src/agent/grid-write.ts` (`occupiedCells`, `nextEmptyRow`)
- **Reached by:** write_grid
- **Checked live:** not run on a real Google Sheet with the current build
- **Missing:** The Sheets API is not used: the extension types in the person's own tab, so no Google permission is needed

## 24. [TanStack Virtual](https://github.com/TanStack/virtual)

- **Revision:** `98eb1a5f977892eaa388d1e63c1ce0c3c6ccbf5b` · **Licence:** MIT
- **Read:** `virtual-core/src/index.ts`
- **Capability:** Counts and exports come from all records, not from the rows drawn
- **Runs in:** `src/agent/leads.ts` (`csv`, counts)
- **Reached by:** leads
- **Checked live:** tests only
- **Missing:** The panel does not virtualise long lists

## 25. [p-memoize](https://github.com/sindresorhus/p-memoize)

- **Revision:** `2822ff68ddecfef0abbddb8b52295f6d2f012fa4` · **Licence:** MIT
- **Read:** `index.ts`
- **Capability:** Calls in flight are shared; failures are not kept
- **Runs in:** `src/agent/opportunities.ts` (`pending`, `kept`)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** —

## 26. [p-map](https://github.com/sindresorhus/p-map)

- **Revision:** `0efc93a561d6b6953153eca1b610d3cf3488a95d` · **Licence:** MIT
- **Read:** `index.js`
- **Capability:** One failed item does not fail the batch
- **Runs in:** `src/agent/hunt-job.ts`, `author-contacts.ts`
- **Reached by:** hunt_leads
- **Checked live:** yes, runs, low yield: 24 Dec 2026, founder's offer, search engines at rest, 3 min: about 1,670 posts judged, 8 buyers, 1 saved with a published e-mail, 6 saved as pending
- **Missing:** —

## 27. [node-lru-cache](https://github.com/isaacs/node-lru-cache)

- **Revision:** `189e9686eee140799bcaa57e67126c34535468a6` · **Licence:** BlueOak-1.0.0
- **Read:** `src/index.ts` (skimmed)
- **Capability:** Bounded caches
- **Runs in:** `src/browser-control/core/tools/search-gate.ts` (200 answers, 15 minutes)
- **Reached by:** web_search
- **Checked live:** earlier evals
- **Missing:** Oldest entry leaves first, not least recently used

## 28. [rss-parser](https://github.com/rbren/rss-parser)

- **Revision:** `394178530e87fa010efc6e8d5dd4e801715c5e63` · **Licence:** MIT
- **Read:** `lib/fields.js`, `lib/parser.js`
- **Capability:** Author, post link, full text and dates from RSS and Atom
- **Runs in:** `src/agent/opportunities.ts` (`readFeed`)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** tests only
- **Missing:** Podcast and media fields are left out on purpose

## 29. [FeedSmith](https://github.com/macieklamberski/feedsmith)

- **Revision:** `f3d796e49d5f1cecccba0d21606c05d4a730d274` · **Licence:** MIT
- **Read:** `feeds/rss`, `feeds/atom`, `feeds/json` (structure and person fields)
- **Capability:** Author e-mail in a feed; JSON Feed
- **Runs in:** `src/agent/opportunities.ts` (`readFeed`, `jsonFeed`)
- **Reached by:** find_opportunities, hunt_leads
- **Checked live:** tests only
- **Missing:** OPML lists and namespace aliases are not read

## 30. [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)

- **Revision:** `e018ed8b99eca2bef24dcd5299146e4e9ab002c4` · **Licence:** MIT
- **Read:** `ptc-runtime-node/src/execution.ts`, `pump.ts`, tool registry
- **Capability:** The model writes one program that calls many tools
- **Runs in:** `src/agent/ptc.ts`
- **Reached by:** run_code
- **Checked live:** earlier evals
- **Missing:** Its Node runtime is not used: programs run in a sandboxed page

## 31. [Crawlee](https://github.com/apify/crawlee)

- **Revision:** `07d815304ad14d317a6f75fcf64129e531450583` · **Licence:** Apache-2.0
- **Read:** `basic-crawler/src/internals/session-pool/session.ts`, `autoscaling/autoscaled-pool.ts` (parts), the request queue's rules
- **Capability:** A page counts as handled only once it was really read, so an interrupted hunt goes on; a site that refuses is left while the others continue
- **Runs in:** `src/agent/hunt-memory.ts`, `src/agent/hunt-pages.ts` (`closedTo`)
- **Reached by:** hunt_leads
- **Checked live:** the page reading and leaving refused sites ran live on 25 Dec 2026; going on after an interruption is proven by tests only
- **Missing:** Not a package here: it needs Node. Its browser-fingerprint and proxy rotation are left out on purpose, because they disguise automation

## 32. [Mozilla Readability](https://github.com/mozilla/readability)

- **Revision:** `ab4027a8b37669745016869a37a504727992b2ba` · **Licence:** Apache-2.0
- **Read:** Already in the bundle
- **Capability:** The readable text of an article without menus and adverts
- **Runs in:** `src/browser-control/core/vendor/readability-source.ts`, `page-data.ts`
- **Reached by:** read (article format)
- **Checked live:** earlier evals
- **Missing:** Nothing added this time

## 33. [Robots Parser](https://github.com/samclarke/robots-parser)

- **Revision:** `bcd8417ba1a1cc67f1e739e9e6a9f9701417c6ca` · **Licence:** MIT
- **Read:** `Robots.js`
- **Capability:** Reading robots.txt rules and site maps
- **Runs in:** Already covered by the site scan and site map tools
- **Reached by:** the site scan and site map tools
- **Checked live:** earlier evals
- **Missing:** Nothing taken: it repeats what exists

## 34. [NetBird](https://github.com/netbirdio/netbird)

- **Revision:** `5aa4de77655d4901cb08bd182e85abf5b0902276` · **Licence:** BSD-3-Clause; `management/`, `signal/`, `relay/` and `combined/` are AGPL-3.0
- **Read:** README and licence only
- **Capability:** A private network between a company's own computers
- **Runs in:** Not integrated
- **Reached by:** nothing
- **Checked live:** not applicable
- **Missing:** A browser extension cannot run a network interface, and it does not help to find clients

## 35. [ZeroOmega](https://github.com/zero-peak/ZeroOmega)

- **Revision:** `b288dbe0087c4e90a8393f0eec8e57ca69c90e36` · **Licence:** GPL-3.0
- **Read:** README and licence only
- **Capability:** Switching Chrome between proxies
- **Runs in:** Not integrated
- **Reached by:** nothing
- **Checked live:** not applicable
- **Missing:** GPL code cannot go into this product, and changing address to get past a site's block is not something Xroga does

## 36. [p-queue](https://github.com/sindresorhus/p-queue)

- **Revision:** `7f272ab5ff2254c0dc2537b7977e88ede1cd55e8` · **Licence:** MIT
- **Read:** `source/index.ts`
- **Capability:** A limit on how much runs at once
- **Runs in:** Already covered by `createGate` and the per-site pacer
- **Reached by:** hunt_leads and every parallel read
- **Checked live:** earlier evals
- **Missing:** Nothing taken: it repeats what exists

## 37. [IDB](https://github.com/jakearchibald/idb)

- **Revision:** `654c746bef13f9fe7f5871e03ac58015cebace5a` · **Licence:** ISC
- **Read:** `src/`
- **Capability:** Promises over the browser's database
- **Runs in:** Already a dependency (`idb` 8); the hunt's memory is small enough for `chrome.storage.local`
- **Reached by:** saved chats, tables and leads
- **Checked live:** earlier evals
- **Missing:** Nothing added this time
