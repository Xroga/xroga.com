# From Batch 4 to the developer of the computer agent

The owner asked on 2026-12-25 for the PDF tool to be connected, so section 1 is done on the Batch 4 branch. Section 2 followed on 2026-12-26, after the owner asked for all 20 repositories to be completed.

## 1. PDFs on the person's computer: connected as the `pdf` tool

- `frontend/src/lib/computer/papers.ts` (the work) and `paperCall.ts` (the sentence of the approval question) are new files.
- Small connections: `store.ts` (just before `save_build`), `agent.ts` (`describeCall`), `narration.ts`, `proof.ts`, `saveBuild.ts` (`toBase64` exported, as in the live version) and `backend/src/ai/computerStep.ts` (name and two description lines after `document`).
- How it works: one `run` encodes the files into temporary text, `read` brings it to the page in pieces, SHA-256 proves it whole, the page's document engine makes the new files and `write` saves them. Nothing is uploaded or installed. A taken name gets a number, originals stay, the temporary text is removed, also after a failure. The helper programs did not change, so open connections keep working.
- Approval is the one `run` already has, asked once with every file named.
- When merging with the newer computer agent, keep both sides: the only line both change is the list `COMPUTER_TOOLS`, which needs `'pdf'` added after `'document'`.
- Not there: another computer over the internet (`on`), a shared folder, and recognition of scanned pages.
- Tested with real PowerShell commands on Windows (`papers.test.ts`). Not tested: macOS and Linux commands on those systems, and a run with the real model.

## 2. Playbooks: connected in computerSkills.ts

`local-image-video`, `many-documents` and `code-rewrite` stand at the end of `COMPUTER_SKILLS` (69 now, the count in `computerStep.test.ts` too).
Written from the projects' documentation; none of the programs was installed or run. When merging with the newer computer agent, keep both
sides of the list and add up the count.

## 3. Scheduled work

`scheduled-automation` covers jobs on the computer. Jobs over connected apps belong to `businessAutomations` (connected-apps session). A second scheduler was not built (INV-02).

## 4. Order with the other batches

Blender and 3D: Batch 6's note `batch6-computer-agent-blender.md`. Small pictures made in the browser: Batch 5. `local-image-video` is for work too large for the browser.
