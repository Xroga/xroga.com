# Batch 4 (data and infrastructure), read 2026-12-12

Method: sparse, blob-less clones (the repos hold tens of thousands of files and the PC has about 14 GB free), then the agent guides, READMEs and the docs that carry each project's working rules. ClickHouse could not be checked out on Windows because of long file names, so its guide and Claude files were read straight from git objects.

Depth, stated plainly: these are databases, engines and platforms. Their source code is C++, Rust, Haskell, Java and Go and has little to give a browser builder directly, so I read the engineering guides and the documents about how people are meant to work with them, not the engines. Redis and Neon were read at README level only.

## What was built from it

- `ai-features`: text from people and files stays out of the fixed instructions and is passed as quoted data; the answer comes in a fixed shape; a missing or malformed answer counts as a refusal; fixed instructions stay identical so they can be cached (Infisical).
- `security-review`: prefer well known packages, pin them, avoid releases from the last few days, no install scripts from unknown packages, list third-party packages with licences (Infisical, hasura).
- `server-and-api`: compose file with health checks, start order that waits, named volumes, env file with an example (docker/compose).
- `command-line-and-automation`: result to standard output, progress to standard error; passing output short, failure output whole (compose, dbt).
- `files-and-background-work`: incremental sync with a saved position, keyed writes, per-run counts, raw and derived data kept apart, key tests, DuckDB-WASM for large CSV or Parquet (airbyte, dbt, duckdb).
- `accounts-and-database`: each preview or test gets its own copy or branch of the data (neon).
- `debugging`: add one line to a short NOTES.md for non-obvious causes (ClickHouse learnings file).

## Already in Xroga, so nothing added

- A default-deny allowlist for commands that run without approval: the computer helper approves only exact whole-string read-only commands and everything else asks (ClickHouse hook idea).
- Asking for files by need, and BM25 ranking (workers-sdk and NexusAI style).

## Not taken

- Database engines, storage and query code: outside what a browser builder can run.
- Enterprise-licensed code in Infisical's `ee` folder and Airbyte's ELv2 parts: read only.
