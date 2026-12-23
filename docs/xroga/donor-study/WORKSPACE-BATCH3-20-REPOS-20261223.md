# Workspace Batch 3 (repositories 41 to 60): what each one gave Xroga

2026-12-23. Every repository was cloned at the commit named in the research kit, except 53, whose 3,992 descriptions are
indexed in the kit and read live. **Reading was of the core source files named below, not of every file.** The kit indexes
every file; that index is a map, not a reading. No donor code was copied: every piece is Xroga's own code, written from the method.

## What was wrong in Xroga, found by comparing

| Fault | Evidence | Now |
| --- | --- | --- |
| Package documentation came back empty for most packages, with a heading that looked answered | Xroga's own function run live: `stripe`, `gsap`, `@supabase/supabase-js`, `next` gave 61 to 79 characters. The npm registry now leaves the readme out | Read from the files the package ships: readme, documentation pages, types. The same questions give 8,703, 11,104, 9,585 and 22,343 characters, for the current or a named version |
| Ordinary code that builds a header (`'Bearer ' + token`) counted as a secret key, so the whole Builder step was refused | The guard run on 15 lines of ordinary code | A closing quote, `%s`, a placeholder of x letters and a class name such as `sk-cube-grid` hold no key. A literal key in the same code is still refused (tests both ways) |
| A sample key in documentation that was looked up had the next step refused | The look-up's notes were not cleaned; chat's were | Notes and linked pages are cleaned the same way as in chat |
| Repository secrets were left out by file name only | `SECRET_FILE` | A file whose text holds a key is left out and named, so it is neither shown nor rewritten |
| Arguments for a connected app were not compared with the tool's schema | `validateArguments` checked size and unsafe keys only | Every problem is told to the model at once, with the closest field name, before the app is called |
| A large tool schema was cut in the middle of its JSON, hiding required fields | `schemaPreview: raw.slice(...)` | Always whole JSON: words go first, required fields last |
| `alter table users drop email` gave no warning of lost data (Postgres does not need the word COLUMN) | Both SQL reviewers | Both know it, and updates of every row, and statements built for EXECUTE; quoted text no longer sets a warning off |

## Per repository

| # | Repository | Licence | Read | Gave Xroga |
| --- | --- | --- | --- | --- |
| 41 | oomol-lab/open-connector | Modified Apache with commercial terms: ideas only | lazy schemas, execution target, action search, validation, part of its MCP server | All problems of an argument set told at once; whole compact schemas |
| 42 | Anil-matcha/open-agent-connector | Apache-2.0 | action runner | Schema check before any side effect. Its replay and changed-payload rules are already in Xroga's approval digests |
| 43 | NangoHQ/nango | Elastic 2.0: ideas only | start of the token refresh service | Nothing new: one shared refresh and a credential revision are already there |
| 44 | PrefectHQ/fastmcp | Apache-2.0 | tool search | Search over a catalogue that is indexed once |
| 45 | mcp-use/mcp-use | MIT | session base class, file list of its code mode | Nothing built: running model-written scripts needs an RFC (INV-02) |
| 46 | modelcontextprotocol/inspector | MIT, moving to Apache-2.0 | list salvage, output validation | A bad entry in a list is skipped, not the whole list; sign-in discovery follows the MCP rules |
| 47 | github/github-mcp-server | MIT | push files, start of scopes | Nothing new: one tree, one commit is already there |
| 48 | supabase-community/supabase-mcp | Apache-2.0 | SQL confirmation, destructive SQL | The SQL warnings above |
| 49 | UsefulSoftwareCo/executor | MIT | event worker, schedule worker | Nothing new: the minute tick with leases does this |
| 50 | tarunjandra/agent-tools-mcp-hub | MIT | registry against folders (59 tools, 47 listed) | `lookupWiring.test.ts`: a look-up offered to the model must be read, carried by the browser and taken by the route, and every skill must have rules |
| 51 | punkpeye/awesome-mcp-servers | MIT | list format | Already searched; kept |
| 52 | Wellux/awesome-mcp-connectors | CC0 | list format | Added to the MCP search |
| 53 | APIs-guru/openapi-directory | CC0 | kit index and the live list | APIs found by what they do (title, description, category), not only by provider name |
| 54 | public-apis/public-apis | MIT | list format | Already searched; kept |
| 55 | yamadashy/repomix | MIT | file safety, start of packager | Files with keys in their text are left out |
| 56 | maxgfr/codeindex | MIT | ranking, part of edits, delta and test map | Code search by weighted fields, word forms, near spellings, tests after code; a plain "not there"; parts of files too long to show. Edit matching and dependents already there |
| 57 | AbinashBalaraman/repo-to-skill | MIT | router, part of spec validation, skill writer | A repository's profile: commands, versions needed, required and optional settings by name only |
| 58 | javiermorron/repo-radar-mcp | MIT | scoring | Repositories ordered by fit, use, upkeep and licence, with the reasons |
| 59 | joshrotenberg/skillet | MIT or Apache-2.0 | search, part of version resolution | `open: skill <kind of work>` finds a published skill and reads it |
| 60 | upstash/context7 | MIT | tool arguments, part of API and tools | Documentation for a named version; a value's form put right without changing its meaning |

## Built

- `ai/textRank.ts`: one ranking for code, APIs, servers, types and repositories.
- `ai/packageDocs.ts`, `ai/directories.ts`, `ai/openSource.ts`: documentation, APIs, MCP servers, skills, repositories. When GitHub's sixty anonymous requests an hour are used up, the file list is read from jsDelivr.
- `services/integrations/toolArguments.ts`: used by connected-app reads and actions, in chat and in the Builder. A name, recipient or amount is never guessed. The model is asked again once; after that the app answers, as before.
- Connect Apps: "Find a service by name" fills in a server's address and its way of signing in. A server whose publisher proved the domain with that name comes first, and every result names its publisher. A lookalike domain can still match, so the person is asked to check it. The exact review before anything is registered is unchanged.

## Not done, and why

- Running model-written scripts on a server (45, 49): needs an RFC and a safe place to run.
- 101 backend modules are reached by no running code (`ai/skillRegistry.ts`, `ai/black-hole/*` and others). Listed by a script, not removed: some are command-line or migration tools, or are held dormant on purpose by tests.
- These directories serve the Builder. Chat uses its own web search; it gains from the argument checks, whole schemas, the key guard and Connect Apps.
- Signed-in runs in the live product: held until all batches are finished, as the owner asked.
