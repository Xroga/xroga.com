# From Batch 4 to the developer of the computer agent

None of the computer agent's or the extension's code was changed. This says what is ready to be called and what to connect.

## 1. PDFs on the person's computer: ready to be called

`runPaperRequest(request, files)` in `frontend/src/lib/papers/make.ts` runs in the page, needs nothing installed and knows nothing of the chat.

- `files`: `{ F1: Uint8Array, P1: Uint8Array }`, the bytes the agent read from disk.
- `request`: one entry of `readPaperRequests(answer).requests` (`papers/requests.ts`), which reads the model's block strictly.
- Result: `[{ name, type, data, notes, pages }]`. Write each under a new name; never over the original without the person's yes.
- Errors are plain sentences: give them back to the model as the action's result.

What the model has to know is `paperSkillFor` in `backend/src/ai/paperSkill.ts`.

To connect: an action such as `{"tool":"pdf","files":{"F1":"C:\\...\\a.pdf"},"job":{...},"to":"C:\\...\\b.pdf"}` that reads the files, calls the function, writes the result and reads its size back. A folder of files is a loop over it.

Tested: the function, in Node and Chromium. Not tested: any call from the agent.

## 2. Playbooks for computerSkills.ts

Written from the projects' documentation, NOT tried on a computer. Commands and licences have to be checked on the first real run.

    { id: 'local-image-video', title: 'Pictures and Video Made by This Computer', when: 'generate create image picture art photo video animation film scene text to video image to video comfyui diffusers stable diffusion local ai model graphics card',
      body: `First read info: graphics card, its memory and free disk space. Under 6 GB of graphics memory only small pictures are realistic and video is not: say so and offer Blender, title cards or a connected service. Look for ComfyUI that is already there (http://127.0.0.1:8188 or :8000, GET /system_stats) before installing anything. Installing it and a model takes many gigabytes: name the size, the model, its licence and whether commercial use is allowed, and get a yes first. Download models only from their publisher, in .safetensors form, never .ckpt or .pt, which can run code. Custom nodes are programs: install one only when the work needs it and after a yes. Run a workflow through its API: POST /upload/image for a source picture, POST /prompt with {"prompt": workflow in API format}, then read GET /history/<id> until it has outputs or an error, and fetch each with GET /view. Take the node names and allowed values from GET /object_info instead of memory. Start with a small, short test, look at it with see, then make the full size. Keep prompt, seed and workflow beside the file so one shot can be made again. Long films are short shots joined with ffmpeg, with the last frame of one as the first of the next. Out of memory: smaller size or fewer frames, not a repeat. Keep the server on 127.0.0.1.` },
    { id: 'many-documents', title: 'Many or Scanned Documents', when: 'pdf scan scanned ocr folder documents papers archive extract tables text searchable mineru grobid thousands invoices',
      body: `Look at a few files first: text that can be selected needs no recognition. For a few files use the pdf action. For a large pile of scans use an installed OCRmyPDF or Tesseract with the language of the documents, or MinerU (mineru -p <in> -o <out>) when layout, formulas and tables matter and the computer is strong enough; for references and sections of scientific papers GROBID in Docker (POST /api/processFulltextDocument). Name download sizes and licences and get a yes before installing. Write results to a new folder, keep a list of finished files so that a stop loses nothing, let one bad file fail alone, and compare totals and page counts of a sample with the originals before saying it is done.` },
    { id: 'code-rewrite', title: 'One Change Across a Whole Project', when: 'rename replace refactor migrate every place whole project codebase many files pattern ast-grep codemod',
      body: `Commit or copy the project first. Use the language's own rename when an editor or server offers it. For a pattern use ast-grep, which matches code and not text: ast-grep run -p '<pattern>' -r '<replacement>' -l <language> shows the changes, and -U writes them. Read the list, write, then run the type check and tests, and search for the old name in strings and settings, which it does not touch.` }

## 3. Scheduled work

`scheduled-automation` covers jobs on the computer. Jobs over connected apps belong to `businessAutomations` (connected-apps session). A second scheduler was not built (INV-02).

## 4. Order with the other batches

Blender and 3D: Batch 6's note `batch6-computer-agent-blender.md`. Small pictures made in the browser: Batch 5. `local-image-video` is for work too large for the browser.
