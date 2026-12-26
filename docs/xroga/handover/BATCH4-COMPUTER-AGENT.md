# From Batch 4 to the developer of the computer agent

The owner asked on 2026-12-25 for the PDF tool to be connected, so section 1 is done on the Batch 4 branch. The rest is still a proposal and none of it was put into the computer agent.

## 1. PDFs on the person's computer: connected as the `pdf` tool

- `frontend/src/lib/computer/papers.ts` (the work) and `paperCall.ts` (the sentence of the approval question) are new files.
- Small connections: `store.ts` (just before `save_build`), `agent.ts` (`describeCall`), `narration.ts`, `proof.ts`, `saveBuild.ts` (`toBase64` exported, as in the live version) and `backend/src/ai/computerStep.ts` (name and two description lines after `document`).
- How it works: one `run` encodes the files into temporary text, `read` brings it to the page in pieces, SHA-256 proves it whole, the page's document engine makes the new files and `write` saves them. Nothing is uploaded or installed. A taken name gets a number, originals stay, the temporary text is removed, also after a failure. The helper programs did not change, so open connections keep working.
- Approval is the one `run` already has, asked once with every file named.
- When merging with the newer computer agent, keep both sides: the only line both change is the list `COMPUTER_TOOLS`, which needs `'pdf'` added after `'document'`.
- Not there: another computer over the internet (`on`), a shared folder, and recognition of scanned pages.
- Tested with real PowerShell commands on Windows (`papers.test.ts`). Not tested: macOS and Linux commands on those systems, and a run with the real model.

## 2. Playbooks for computerSkills.ts

Written from the projects' documentation, NOT tried on a computer. Commands and licences have to be checked on the first real run.

    { id: 'local-image-video', title: 'Pictures and Video Made by This Computer', when: 'generate create image picture art photo video animation film scene text to video image to video comfyui diffusers stable diffusion local ai model graphics card',
      body: `First read info: graphics card, its memory and free disk space. Under 6 GB of graphics memory only small pictures are realistic and video is not: say so and offer Blender, title cards or a connected service. Look for ComfyUI that is already there (http://127.0.0.1:8188 or :8000, GET /system_stats) before installing anything. Installing it and a model takes many gigabytes: name the size, the model, its licence and whether commercial use is allowed, and get a yes first. Download models only from their publisher, in .safetensors form, never .ckpt or .pt, which can run code. Custom nodes are programs: install one only when the work needs it and after a yes. Run a workflow through its API: POST /upload/image for a source picture, POST /prompt with {"prompt": workflow in API format}, then read GET /history/<id> until it has outputs or an error, and fetch each with GET /view. Take the node names and allowed values from GET /object_info instead of memory. Start with a small, short test, look at it with see, then make the full size. Keep prompt, seed and workflow beside the file so one shot can be made again. Long films are short shots joined with ffmpeg, with the last frame of one as the first of the next. Out of memory: smaller size or fewer frames, not a repeat. Keep the server on 127.0.0.1.` },
    { id: 'many-documents', title: 'Many or Scanned Documents', when: 'pdf scan scanned ocr folder documents papers archive extract tables text searchable mineru grobid thousands invoices',
      body: `Look at a few files first: text that can be selected needs no recognition. For a few files use the pdf action. For a large pile of scans use an installed OCRmyPDF or Tesseract with the language of the documents, or MinerU 4 (mineru-kit parse <file> -o <file>.md) when layout, formulas and tables matter and the computer is strong enough; for references and sections of scientific papers GROBID in Docker (POST /api/processFulltextDocument). Name download sizes and licences and get a yes before installing. Write results to a new folder, keep a list of finished files so that a stop loses nothing, let one bad file fail alone, and compare totals and page counts of a sample with the originals before saying it is done.` },
    { id: 'code-rewrite', title: 'One Change Across a Whole Project', when: 'rename replace refactor migrate every place whole project codebase many files pattern ast-grep codemod',
      body: `Commit or copy the project first. Use the language's own rename when an editor or server offers it. For a pattern use ast-grep, which matches code and not text: ast-grep run -p '<pattern>' -r '<replacement>' -l <language> shows the changes, and -U writes them. Read the list, write, then run the type check and tests, and search for the old name in strings and settings, which it does not touch.` }

## 3. Scheduled work

`scheduled-automation` covers jobs on the computer. Jobs over connected apps belong to `businessAutomations` (connected-apps session). A second scheduler was not built (INV-02).

## 4. Order with the other batches

Blender and 3D: Batch 6's note `batch6-computer-agent-blender.md`. Small pictures made in the browser: Batch 5. `local-image-video` is for work too large for the browser.
