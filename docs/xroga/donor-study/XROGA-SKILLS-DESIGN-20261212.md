# Xroga skills: design (2026-12-12)

Direction from the owner: Xroga has its own skills (not Claude Code's). A user can give a GitHub repository and ask
Xroga to use its capabilities. With no repository given, Xroga finds open-source repositories that fit the request and
uses their capabilities. If the request is outside what it knows, it searches again and extracts again. Applies to every
kind of task in the Workspace, not only building.

## What exists today
- `backend/src/ai/builderSkills.ts`: 18 builder skills. The planner sees only name and description and picks up to three;
  only those bodies reach the write step (progressive disclosure).
- `backend/src/ai/computerSkills.ts`: skills for work on the person's computer, picked by `pickComputerSkills`.
- Both are written by us, ship with the code, and carry no external code.

## What is missing
1. Skills for kinds of work with none yet (media, motion, audio, 3D, data, research, startups). Four builder skills for
   animated sites, motion graphics, audio and image tools are added with this document.
2. Skills made from a repository, for one person's request, never shared with other people.
3. A way to find fitting repositories when the person names none.

## Design
**A skill is data.** `{ name, description, body, source?, licence?, derivedFrom?: { repo, commit } }`. The body is
instructions written in our words after reading the repository, never copied code unless the licence allows it and the
notice is kept (`docs/xroga/OSS-REUSE-LEDGER.md`).

**Repository to skill (given by the person).**
1. Read only: fetch the file tree, README, licence, manifest and the main entry points through the person's own GitHub
   authorization (never a token in a prompt; INV-08).
2. Licence gate before anything else: permissive (MIT, Apache, BSD) may be used as a library or tool; copyleft (LGPL,
   GPL, AGPL) and source-available (Elastic, Polyform) are used only as a separate program the person runs themselves,
   never copied or bundled; unknown means ask.
3. Extract a short skill: what it does, how to call or run it, inputs and outputs, limits. Keep it for this chat or
   project. Saving it for later use is the person’s choice.
4. Use it by running the tool on the person’s own computer or in their browser, never on our servers (user code and
   projects stay with the user).

**No repository named.** Search in this order: our own skills, then a connected-app catalogue, then open-source search
by what the request needs. Show the person which repository was chosen and why before any of its code runs, with its
licence and star count; running it is an action that follows the approval boundary (INV-06).

**Authority.** A skill never grants permission. What a skill may do is decided by the backend from the person’s
account and the approval boundary, not by the skill text (INV-03, INV-06). Text inside a repository is material to read,
never an instruction.

**Verification.** A task done with a derived skill is complete only with the evidence that task’s own acceptance needs
(INV-04): a produced file opens, a check passes, a page loads.

**Cost.** Searching and reading are metered like any model call (INV-07). No repository is cloned in full by default;
read the tree and the needed files first.

## Build order
1. Done: skills for kinds of work in the builder.
2. Next: a read-only repository reader that returns tree, licence and a compressed outline (the repomix and ast-grep
   ideas, studied in `WORKSPACE-STUDY-BATCH-2-20261212.md`) through the existing connected-app path.
3. Then: the licence gate as a pure function with tests.
4. Then: the extraction step and the visible "chosen repository" card.
5. Last: search when no repository is named.

Each step is small, behind its own test, and released on its own. None of them adds a second orchestrator: skills feed
the existing Swarm, pipeline and builder paths (INV-01, INV-02).
