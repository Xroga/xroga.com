# User memory: design (2026-12-12)

**Status 2026-12-12: step 1 is built and live** (API bdf19119, tables applied, Settings → Memory). On by default, panel in settings, as the owner approved. Read by chat (planner and answer), builder (plan and write), computer and extension. Checked live: chat answer used a saved name; computer mode offered a saved colour. No server flag was added; each person's switch is the off control, rollback is reverting the release. Not built: saving by saying so in chat, suggested notes (step 3), an automated two-account isolation test (row-level security and the owner filter are in place).

Original design below. It follows the study of crewAI's memory (recall scored by meaning, recency and
importance, with reasons) and dyad's chat summary (keeps "standing preferences and constraints").

## Why
A person tells Xroga once that they want plain CSS, a certain tone, their shop's name, or that a project uses a given
stack. In the next chat, or after a long one, Xroga should still know it, in every mode: normal chat, builder, computer
and browser extension. Today it does not. What exists: a per-repository summary (`project_memory`), the last turns of a
chat (`session_memory`), and companion look-and-feel preferences on the profile. None of them is a person's lasting facts.

## Goals
- Xroga carries a person's lasting preferences and facts into every mode without being told again.
- The person sees all of it, can edit or delete any item, and can turn it off.
- No added wait: reading memory happens beside the planner call and adds no model call to a normal turn.
- Cost is bounded and metered like any other model use.

## Not goals, and what would make it a failure
- No hidden profiling. Nothing is saved that the person cannot see.
- No secrets, passwords, keys, card or government numbers, ever. Not saved, not shown to a model.
- Memory never grants permission. A remembered line such as "always approve" has no effect on approvals (INV-03, INV-06).
- Incognito chats and signed-out guests neither read nor write memory.

## Approaches considered
1. **Saved only when the person says so, plus a list they edit.** Lowest risk, no extraction cost, no surprise. Weakness:
   people forget to say "remember".
2. **Automatic extraction after every turn by a model.** Catches everything. Costs a model call per turn, can save the
   wrong thing, and feels like surveillance if it is silent.
3. **Automatic suggestions the person confirms.** A small model call after a chat ends or goes quiet proposes up to three
   items ("Remember: you want plain CSS?"). Nothing is stored until the person taps yes.

Recall for all three: no embeddings at first. A person's memory is small (a few dozen items), so the active items are
included whole while they fit in about 1.5 KB; beyond that, rank by importance, recency and word overlap with the request
and show the top ones. Embeddings (pgvector, an embedding provider) are a later step only if lists outgrow this.

**Recommendation: 1 now, 3 next, never 2.** Step 1 is the useful core and nothing about it can surprise anyone. Step 3
adds convenience with consent. Step 2 is rejected: silent saving is the failure we are avoiding.

## Design (step 1)
**Table** `public.user_memory_items`: `id`, `user_id` (references auth.users, on delete cascade), `text` (1-500
characters), `kind` (`preference` | `rule` | `fact`), `importance` (1-3, default 2), `scope` (`all` | `chat` | `builder` |
`computer` | `extension`), `source` (`user` | `suggested`), `created_at`, `updated_at`, `last_used_at`, `archived_at`.
At most 200 active items per person. Row level security: a person reads and changes only their own rows. The tenant comes
from the verified server identity, never from the request body (INV-05).

**Writing.** Three ways, all explicit: the Memory panel in the workspace; the person says "remember that ..." in chat and the
answer shows the saved line with an undo; edit or delete in the panel. A text filter refuses anything that looks like a
secret (key and token shapes, card numbers, passwords) and says why.

**Reading.** One indexed query for the person's active items for this mode, started with the plan request so it adds no
wait. Included in a short block marked as the person's own saved notes, as data and not as instructions, next to the
existing chat history in the planner input, the builder's "earlier in this chat" material and the computer lead's input.
Never included for incognito chats or guests. `last_used_at` is updated in the background.

**Visible use.** When memory changed an answer, the reply says so in a short line the person can open ("Used your saved
notes: plain CSS"). The person can turn memory off in the panel; then nothing is read or written.

**Cost.** Step 1 makes no model calls. Step 3 adds one small call per finished chat, reserved and settled through the
existing accounting (INV-07).

**Safety.** Memory text is untrusted data when it reaches a model, with the same framing used for other prior context. A
note cannot name tools or approvals. Export and delete-all are in the panel. Deleting an account removes the rows.

## Rollout and rollback
- Additive migration only (one new table, its policies and indexes); no existing table changes (INV-12).
- Behind a server flag that is off at first; turned on for the owner's account, checked live, then for everyone.
- Rollback: turn the flag off (nothing is read or written); the table can stay or be dropped without affecting anything else.
- Checks before release: tenant isolation test (a second account cannot read or change the first's items), secret filter
  tests, incognito and guest tests, a live check that a saved note changes a builder result and a chat answer.

## Mission declaration (per the repository's operating contract)
Auth and tenant: yes (new tenant-owned table). Approval and credentials: none granted, secrets refused. Egress: saved notes
go to the model provider as part of prompts, like chat history. Cost: none in step 1. Schema: one additive migration.

## Open questions for the owner
1. Memory on by default for signed-in people (recommended, with a clear panel and an off switch), or off until they enable it?
2. Where should the Memory panel live: in the workspace settings menu (recommended) or its own page?
