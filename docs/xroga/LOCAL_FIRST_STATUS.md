# Browser Operator local-first status (V19)

Labels: **built+tested** = unit/integration tested in this repo; **not built** = still open. Nothing here is "live-verified in Chrome" unless stated.

## What runs on the device now (built+tested)
- Browser work: NanoBrowser in the person's own Chrome (unchanged).
- Worker results: long results are stored in the device's Origin Private File System (4 MB checksummed chunks, SHA-256 verified on read) with an IndexedDB manifest (`idb`, already the extension's database layer). The job table in `chrome.storage.local` holds only a preview and a reference. If the device refuses (quota), the full text stays in the table; nothing is dropped. (`src/local/content-store.ts`)
- Persistence: the extension asks the browser for persistent storage at start; usage/quota come from `navigator.storage.estimate()` (`storageUsage()`).
- Workers: one shared background window per parent with a tab per worker (no window per worker). Capacity adapts to measured hardware and worker outcomes (`src/extension/capacity.ts`); no fixed count.
- Server transport only: text too long to send inline is chunk-uploaded to the server so the model can read it; it is deleted when the run ends and after one day. The device keeps its own copy of worker results.

## What stays remote and why
- Model inference (Zurelay, DeepSeek 1214) via the existing server route. The shared Zurelay key is not in the extension (checked: key is read only from Secret Manager by the API).
- Only the prompt and the context for the current step are sent.

## Real Chromium check (12-19, headless, built extension loaded unpacked)
The real `LocalContentStore` (OPFS + IndexedDB) run inside the extension's own service worker (`fixtures/local-store/`): 19.5 MB of mixed UTF-8 text (accents, emoji, CJK) stored as 5 checksummed chunks in 759 ms, read back in 227 ms, byte-for-byte equal; preview, listing and removal worked; a removed item reads as NOT_FOUND. Browser reported quota 65 GB (this PC); `persist()` was refused in the headless temporary profile (a normal profile may grant it; the store works either way).
The worker job table moved from `chrome.storage.local` to IndexedDB (one record per job, one-time migration from the old key, cleared by Delete everything together with stored results). Unit-tested; not yet driven through a real multi-worker run in Chrome.

## Project folder (built+tested, 12-19)
- Settings > Data > Project folder: choose one folder once (File System Access picker, used directly; `browser-fs-access` was not added because it only wraps this call and adds a dependency for no gain on desktop Chrome). Access is limited to that folder, can be revoked in the page, and is re-checked on every use. Paths are validated (no `..`, no absolute or drive paths, no reserved names); writes commit atomically on close. When a folder is chosen, long worker results are also mirrored there as `xroga-results/<run>/<id>.txt` (best effort).

## Decisions made on evidence (not left open)
- **Streaming the model call: not connected, on purpose.** Measured against Zurelay with the real model on 12-19: with `stream_options.include_usage` the usage receipt does arrive (so billing could be settled), but the provider holds the reply until generation is nearly done: a tool-call turn delivered its first tool delta 3.47 s in and finished at 3.54 s; a 12-line text reply sent its first byte at 6.46 s and finished at 7.66 s. Early dispatch could save about 0.1 s on tool turns and about 1 s on long text, at the cost of rewriting the extension's agent loop and the server's per-turn billing. The server keeps its verified single-response mode (`completionResponseMode`) until a provider that streams earlier is in use. The decoder (`toolCallStream.ts`) stays ready and tested.
- **Run lease: kept for turn, finish, resume, extend and approval-required actions.** The lease is also the fence for the run's spend counters and replay guard (INV-07); in the product these calls are already sequential per run. What was parallel and now needs no lease: connected-app reads (durable operations, any number at once), searches and public reads, and content uploads.
- **DuckDB-Wasm, Pyodide, SQLite-WASM: not adopted.** The extension already has an in-browser table and data engine (`agent/data-ops.ts`, `agent/table-store.ts`, office readers) that works on local data without upload. No benchmark shows a task it cannot do; each runtime adds many MB. Add one only when a concrete task fails for lack of it.
- **Native host: no second helper.** The "Connect computer" helper (`frontend/public/connect/windows.ps1`, RFC-002) is another session's open work: a localhost PowerShell helper with a pairing key, origin and host checks. It is not signed and is not part of the extension. A Native Messaging host would be a second helper for the same job; it should be considered only if RFC-002's helper is retired. Not built here.
- **Per-tool display trims (for example CSV views cut at 200,000 characters)** remain in individual agent tools; they bound what is shown to the model in one tool result, not what is stored. Whole content is in the run's local entries.

## Mobile (12-19, partly built)
`src/extension/platform.ts` detects mobile / no-windows browsers; workers there open as background tabs of the current window instead of separate windows (unit-tested; desktop behaviour unchanged). Not built: a Firefox-for-Android package, and any route for Chrome for Android (it cannot run extensions). Not tested on any phone.

## Firefox for Android build tried (12-19)
`wxt build -b firefox` compiles (MV2, 77 MB) but is not usable: the browser-control layer drives pages through `chrome.debugger` (CDP), which Firefox does not have; the manifest still lists Chrome-only permissions (`debugger`, `sidePanel`, `offscreen`, `tabGroups`); Firefox for Android has no sidebar for `sidebar_action`; no Gecko add-on id is set. Making it work means replacing the page-control layer with a WebExtension-only one, which is a separate project, not a packaging step. Nothing was published.

## Reliability audit (12-19)
Checked: model and run requests carry no clock of ours (only the short sign-in/status calls keep 85 s); a workspace tab closing does not stop a direct-device run; unfinished runs are restored at worker start with an alarm; a connection cut resumes the run from its checkpoint; a timed-out model request is retried by the model path until the person stops it.
Changed: two hidden give-up rules removed. (1) A run cut by a lost connection was auto-resumed at most 5 times in total; now only 5 quick repeats in a row (cut again within 10 minutes of the last resume) wait for the person, and a run that held longer starts counting again. (2) A timed-out run was auto-resumed at most twice; now it keeps resuming with a pause that grows to one minute. Unit-tested; not seen in a real PC-shutdown or sign-out test.
Not verified: tab-leave and sign-out behaviour in a signed-in Chrome.

## V15 effort ladder (12-19, implemented and unit-tested; not seen in a live signed-in run)
`src/xroga/effort.ts`: a task starts at none; the request can raise the start (full-effort wording, English and Hindi, starts at max; advanced/in-depth/diagnostic wording starts at high; speed and politeness words change nothing); two failed attempts in a row go to high, two more to max; a stall steps up one level; the level is kept until the task ends, then the next task starts again from its own request. A resumed task keeps its level and count (stored per conversation). Unreachable pages, sign-in, permission, challenge, quota and provider errors never count as failures. No extra model call; the server still decides what effort it allows and sets spend and room. This replaces the earlier rule that wording never changes effort and the old "back to none after one calm turn". Cost: a run that escalated stays slower for the rest of that task.

## Sellbird study (12-19)
Studied `ethanplusai/sellbird` at `b9787e43dd06f75fb000b42aab8cd611fd93abb4` (v0.5.0, AGPL-3.0-only; shallow clone in a scratch folder, not in this repository). Read in full: the spec, README-level docs, `fit.py`, the skills list; skimmed: module sizes and layout. NOT read file by file: `collectors/*`, `agents/*`, `tests/`. No Sellbird code, prompt or skill text was copied; everything below is Xroga's own.
Mapped: fit scoring with reasons (already in `leads rank`); buyer type, sourced signals, stated budget and reach route per lead (new); list filters on intent, buyer and e-mail (new); source-spread warning when one site supplies most leads (new); platform etiquette check for Reddit and LinkedIn drafts (new); reply and objection handling skill (new); client skill now treats any person or business as a client and picks sources from the service. Already present: lead book with provenance and dedupe, e-mail provenance labels, outreach log and stop-on-reply/opt-out, never-sends rule.
Added after: sales profile (`leads profile`, stored on the device), funnel analytics (`leads funnel`), decision-maker extraction from company pages (`people.ts`, shown by `find_contacts`, only pairings the page itself makes), reply checking through the person's own mail tab (skill), client hunts always offered workers (`router.ts`), a code reminder when the plan goes stale. Not built: a cohort query over many observations, a mailbox connector that reads replies without a tab, signed events, inbound form-mail capture, SMS (needs the person's provider account and stored consent), posting to social sites (draft and approval only). Nothing here ran in a signed-in Chrome.

Second Sellbird pass (12-19, later): read in full `skills/` (qualification, signal playbook, objection handling, prospecting, LinkedIn, account navigation), the handler's intent set and its hard opt-out rule, `people.py` title matching and owner ranking, `fit.py`. Mapped natively: opt-out and threat detection in code that overrides the model's reply kind, and a closed answer stopping the company's other sequences (`outreach reply`, `hardKind`); send checks on spam wording, leaked instructions, address validity, lead-book membership, bounce and unverified state (`outreach check`); decision makers ranked by title with near-titles handled (`people.ts`); profile avoid-list applied in `leads rank`; qualification and signal-message skills, LAARC-style reply diagnosis. Permanent fixes: worker routing for any many-items collection request, plan steps settle as reported when a run succeeds, model stall time scaled to effort (none 90 s, high 150 s, max 240 s). Still not read line by line: `collectors/discover.py`, `profile.py`, `scout.py`, `sender.py`, `writer.py`, `tests/`.

## Not built, with reasons (decided, not forgotten)
- **Native Messaging host:** needs a signed binary and a registry entry; V19 forbids an unsigned `.cmd` bootstrapper and Defender-evasion, and nothing in the extension needs more than the browser APIs already used. Revisit only for a task that fails without it.
- **Whole-run lease removal:** the lease also protects spend accounting; removing it without a versioned run-state design risks double charges.
- **Streaming:** measured no gain with this provider (see above).

## V20/V21 client acquisition audit (12-19)
Already in the extension, reused: lead book (`leads`), `find_opportunities` (parallel public demand sources), `find_businesses`/`find_hiring`, `find_contacts` (own-tab and fast reader), `outreach` (drafts, cadence, never sends), the client-hunt skills, and the browser control/page tools that work any site in the person's own tabs. No code blocks LinkedIn, Reddit or any site by name.
Added: lead provenance (evidence, intent strength, published/observed dates, email source and verification label, contact page when no email), same-company merge by site across sources, and `leads rank` with the reasons for each score and what is missing. An address without a source page is stored as unverified. Skill text now says to work a named site in the person's tabs and to name the exact blocked action, never the whole site. Unit-tested (3 tests); not run against live Reddit/LinkedIn.
Native replacements for the donor repos (written here, no code copied, so their licences do not apply): Dedupe-style duplicate review (`leads duplicates`: names compared without legal endings, same site/phone/e-mail; `leads merge` only on request, keeps notes, messages, and any do-not-contact mark); Trafilatura-style article reading is done by the existing page read tool plus the skill's instruction to take company, date and the exact sentence; Crawlee/Scrapy-style crawling is the existing parallel tab and fast HTML readers; SearXNG-style multi-engine search is `web_search` in parallel; Twenty/Chatwoot/listmonk-style CRM, inbox and mailing are the lead book and `outreach` (which never sends). The client skill now tells Xroga to look in unlisted places (articles, blogs, vendor/partner pages, forums, launch posts, tenders, GitHub issues) and states no fixed source list.
Not done: a source-policy manifest registry, Crawlee/Crawl4AI/Trafilatura/Dedupe/Twenty/Chatwoot/listmonk adapters (each needs its own audited, pinned integration; the existing readers already cover page reading and contacts), and live multi-site Chrome benchmarks.

## Still open (real)
- Mobile adapters: none built; matrix below is from documentation only, not tested on devices.
- Signed-in and Chrome-reconnect checks against production: run by the owner in Chrome.

## Mobile capability matrix (documentation only, untested)
| Platform | Extension API | Local storage | Files | Status |
|---|---|---|---|---|
| Desktop Chrome/Edge | yes | IndexedDB + OPFS | File System Access picker | supported (this build) |
| Android Chrome | no extension support planned (Chromium group, Oct 2026) | n/a | n/a | needs a different adapter |
| Android other browsers / companion app | unverified | app sandbox | Storage Access Framework | not built |
| iOS | Safari Web Extension only | app sandbox | document picker | not built |
