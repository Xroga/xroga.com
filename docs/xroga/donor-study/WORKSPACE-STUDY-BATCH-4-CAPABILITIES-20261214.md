# Batch 4 capability study (2026-12-14)

Method: each repository's module and command lists, plus selected feature documents and source files. **Not** every line or every document.
"Have" means Xroga already did it before this pass; that judgement comes from Xroga's own tool list and builder guidance, not from a real signed-in run.

| Repository | Capability | Xroga |
| --- | --- | --- |
| duckdb | type detection, column summary | built (profile) |
| duckdb | PIVOT, window functions, union of lists | built this pass (pivot, window, append) |
| duckdb | joins, group and aggregate, CSV output | have |
| duckdb | full SQL over files, Parquet, extensions | not built: the extension has `python_repl` and `run_repository` |
| ClickHouse | best N per group (LIMIT BY), median | built this pass |
| ClickHouse | computed columns | built this pass (derive) |
| ClickHouse | correlation, funnels, retention, quantile sketches, sampling for charts | not built; `python_repl` can compute them |
| ClickHouse | misspelled name suggestion | built (batch 4, first pass) |
| dbt-core | unique, not empty, accepted values, relationships tests | built (check) |
| dbt-core | snapshots of change | have (reconcile) |
| dbt-core | models, lineage, semantic layer | not applicable: needs a warehouse project |
| airbyte | follow pages | built this pass (`http_get` pages, same host only) |
| airbyte | retry a busy service | built (once) |
| airbyte | incremental reading by newest date | builder guidance added |
| airbyte | partitioned and parent-child reads, XML/JSONL/gzip decoding | not built |
| airbyte | stored API keys and OAuth per source | not built: connected apps cover signed-in sources |
| hasura | row permissions per role | have (builder guidance: row level security) |
| hasura | event triggers, actions, remote schemas, instant API | not built: a hosted server product |
| neon | branch before a destructive change | builder guidance added |
| neon | scale to zero, restore to a time, read replicas | not applicable: database service features |
| redis | rate limit, job queue | builder guidance (first pass) |
| redis | cache with expiry and clearing | builder guidance added |
| redis | streams, pub/sub, sorted sets, vector sets | have partly (live updates guidance); no Redis service is run |
| infisical | leaked secret patterns | built (builder guard) |
| infisical | agent vault: an agent uses a key without seeing it | not built: would need a key store and a proxy. Worth a design of its own |
| infisical | secret rotation, dynamic secrets, approvals for secrets | not applicable now |
| docker compose | health checks, start order | builder guidance added |
| docker compose | run several services together | not built: the builder preview runs one app |
| workers-sdk | local run, templates, logs, rollback | have partly (preview and versions); no Workers deploy |

For the computer agent session: infisical's agent-vault pattern and dbt-style checks on any file it edits.

## Builder features built after the owner's correction (the extension is owned by another developer)

| From | Builder feature | Proof |
| --- | --- | --- |
| redis | `redis` and `ioredis` apps run in the preview (in memory) | unit tests and headless Chrome |
| cloudflare/workers-sdk | Cloudflare Worker and Hono apps run in the preview, with variables, KV and public files | unit tests and headless Chrome |
| docker compose, infisical | server downloads add `.env.example`, and `compose.yaml` when Redis or Postgres is used (beside the existing Dockerfile) | unit tests; `docker compose up` not run |
| infisical | leaked-key check | unit tests |

Still open in the builder: analytics over large files (duckdb, ClickHouse), data tests that run (dbt), API importers (airbyte), database branching (neon), ready APIs from tables (hasura), D1 for Workers.
