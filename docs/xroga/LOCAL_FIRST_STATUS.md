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

## Not built (open)
- User-selected project folder export (`browser-fs-access`): no UI yet.
- Native Messaging host / signed local host: not built; the existing "Connect computer" helper belongs to another session and was not audited here.
- DuckDB-Wasm, Pyodide lazy modules; SQLite-WASM (not adopted: IndexedDB via `idb` already covers task metadata; no benchmark shows a need).
- Durable local operation queue in IndexedDB (worker table is still in `chrome.storage.local`; results are not).
- Mobile adapters. Matrix below is from documentation, **not tested on devices**.

## Mobile capability matrix (documentation only, untested)
| Platform | Extension API | Local storage | Files | Status |
|---|---|---|---|---|
| Desktop Chrome/Edge | yes | IndexedDB + OPFS | File System Access picker | supported (this build) |
| Android Chrome | no extension support planned (Chromium group, Oct 2026) | n/a | n/a | needs a different adapter |
| Android other browsers / companion app | unverified | app sandbox | Storage Access Framework | not built |
| iOS | Safari Web Extension only | app sandbox | document picker | not built |
