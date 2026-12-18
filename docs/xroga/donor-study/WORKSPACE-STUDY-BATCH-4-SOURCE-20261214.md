# Batch 4, source pass (2026-12-14)

The owner asked for batch 4 to be read in depth. Earlier passes read mostly guides. This pass read selected source files
(clones without checkout, read from git). It is **not** every file: these ten hold about 190,000 files.

| Repository | Source read this pass | Built | Where |
| --- | --- | --- | --- |
| ClickHouse/ClickHouse (Apache-2.0) | `src/Common/NamePrompter.h` | "Did you mean" for a wrong column or skill name | extension `agent/suggest.ts`, `data-ops.ts`, `loop.ts` |
| dbt-labs/dbt-core (Apache-2.0) | generic test macros: unique, not_null, accepted_values, relationships | `data_ops` `check` step; builder guidance | extension `data-ops.ts`, `builderSkills.ts` |
| duckdb/duckdb (MIT) | CSV sniffer: dialect, header and type detection (outline) | `data_ops` `profile` step (column types, leading zeros, unclear dates) | extension `data-ops.ts` |
| cloudflare/workers-sdk (MIT/Apache-2.0) | `workers-utils/src/retry.ts` | one retry of a busy public read | extension `xroga/plugins.ts` |
| airbytehq/airbyte (ELv2 parts, read only) | `RetryPolicyFactory.kt`, Salesforce error handler | same retry (idea only) | |
| redis/redis (RSAL/SSPL/AGPL, read only) | `src/gcra.c` header and parameters | builder guidance for rate limits, in our own words | `builderSkills.ts` |
| neondatabase/neon (Apache-2.0) | `proxy/src/rate_limiter/limit_algorithm/aimd.rs` | builder guidance for adaptive concurrency | `builderSkills.ts` |
| hasura/graphql-engine (Apache-2.0) | `Eventing/EventTrigger.hs` (batch claim, locked events) | builder guidance for job claiming | `builderSkills.ts` |
| Infisical/infisical (MIT core) | file list of secret scanning; the rules come from the external scanner, so none were in the repo to copy | own patterns for more secret key formats | `browserBuilder/guards.ts` |
| docker/compose (Apache-2.0) | file list; `dependencies.go` is no longer at that path | nothing new this pass | |

Not wired into the computer agent: that code is owned by a parallel session.
Not verified on a live run: the new `data_ops` steps and name hints have unit tests only.
