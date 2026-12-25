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

| neon | a change that removes data is told to the user; a required column with no default is repaired | unit tests |
| dbt-core, dbt-adapters | `tests/*.sql` data checks run in the preview | headless Chrome |
| airbyte | `xroga-data`: paged APIs, CSV, row checks, merge by key | unit tests; row checks and CSV in headless Chrome |
| duckdb, ClickHouse | `xroga-sql`: analytical SQL in the built app (DuckDB) | headless Chrome |
| hasura | `xroga-rest`: list filters, sort, paging, count and per-user row permissions | headless Chrome |
| cloudflare/workers-sdk | D1 from schema.sql, asset-first pages, single-page and 404 fallback | headless Chrome (fallbacks not run) |
| docker compose | services wait until Redis or Postgres is healthy | unit test; `docker compose up` not run |
| infisical | a secret under a public prefix is refused; `.env` is ignored by git | unit tests |

### Second round: the items listed as not built

| From | Builder feature | Proof |
| --- | --- | --- |
| neon | database changes run on a throwaway Postgres or SQLite with a row in each earlier table; a failure is repaired | headless Chrome, run frame policy |
| hasura | `xroga-graphql`: query and change each table, with row permissions | headless Chrome |
| infisical | `xroga-keys`: the server holds the secret key, the page calls a proxy | headless Chrome (no-key answer), unit |
| dbt-core | `xroga-models`: models with ref() built in order | headless Chrome |
| airbyte | `syncRows`: incremental loading with a saved cursor | headless Chrome (basic load) |
| duckdb | load uploaded files and addresses | CSV, JSON and Parquet rows in headless Chrome (Parquet through hyparquet) |
| docker compose | several services under services/ run together in the preview | headless Chrome |
| cloudflare/workers-sdk | R2 buckets | headless Chrome |

Chat and builder prompts name these. Not checked: whether the model uses them well on real requests.
Source read: workers-sdk asset-worker handler, dbt relationships test, Hasura operator names. Not a full reading of these repositories.
Outside an app builder, so not built: Xroga hosting databases, GraphQL engines or secret vaults as services of its own.

### Third round, from reading the capability definitions (file maps of all ten; command, binding, metadata and macro lists)

| From | Builder feature | Proof |
| --- | --- | --- |
| workers-sdk | Durable Objects, queues, scheduled jobs | headless Chrome |
| redis | streams, blocking list reads | headless Chrome (stream), unit |
| hasura | related rows, totals, change events | headless Chrome |
| dbt | incremental models, snapshots, seeds | headless Chrome |
| airbyte | append and replace sync, new-column report | Node test |
| duckdb | export to CSV | headless Chrome |

Released 2026-12-14 as `54188ded`. No signed-in real build has been run on it.

### Fourth round (2026-12-15): the remaining items, released as `9e980209`

| From | Builder feature | Proof |
| --- | --- | --- |
| redis | strings, hashes, sets, lists, sorted-set ranges, consumer groups, places (geo), bits, vector sets, pattern messages | unit tests |
| cloudflare/workers-sdk | Workflows, service bindings, rate limits, Vectorize, Analytics Engine, Hyperdrive, email, version metadata bindings; Workers AI says it runs only after publishing | unit test |
| airbyte | JSON Lines, XML and gzip reading; parent-child reads | unit test |
| ClickHouse | funnels, retention, correlation, quantiles, peak-keeping chart sampling | unit test |
| dbt-core | source freshness, metrics defined once, model lineage | unit tests |
| hasura | guarded custom actions on the data API | unit test |
| infisical | several keys per service that rotate on refusal | unit test |

These replace the earlier "not built" rows for those items. Still not built, and why: Hasura remote schemas, Neon restore-to-a-time
and read replicas, Docker image features, and Infisical's hosted vault are features of a running database or secrets
service that Xroga does not host; airbyte's OAuth per source is covered by connected apps.
