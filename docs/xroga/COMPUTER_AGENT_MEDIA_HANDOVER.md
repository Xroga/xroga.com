# Media for the computer agent: ready to connect

For the developer of the computer agent. None of the agent's or the extension's code was changed by Batch 5, so today the
agent **cannot** make or edit media through Xroga's engine. This is what is ready and what is left to do.

## What is ready

`runMediaTool(args, link, signal)` in `frontend/src/lib/video/mediaWorker.ts`. It has the form of `runBuildTool` and
answers `{ok:true,result}` or `{ok:false,error}`. It runs the same engine as chat and Builder, in the page, with nothing to install.

    args = { files?: ["C:\\clips\\a.mp4"], requests: [ ...the entries chat puts in its xroga-video block... ], save_to?: "C:\\out" }

- `files` are opened first and answered as `opened: [{id:"V1", name, path}]`. Ids are given in order, so when the agent does not
  know them yet it calls once with `files` only and then with `requests`.
- `made` lists each file with size, length and an id that a later request may use. `found` is what a look at a video told.
- Nothing is written to the computer without `save_to`. `failed` says in plain words what did not work, also a file that was made but not saved.

## What to connect

1. `store.ts`, where the tools are told apart: `name === 'media' ? runMediaTool(args, mediaLink, toolSignal) : ...`.
2. `mediaLink.write`: `args => helper('/tool', { tool: 'write', args, approved }, toolSignal)`. Pieces are 3 MB, below the 12 MB of one call.
   Keep the approval of `write`; it must not be passed over because the tool is called `media`.
3. `mediaLink.read`: the bytes of a file as a `File` with its type. The helper's `read` gives text only, so this **needs a new helper
   action** that reads bytes in pieces. Without it, `files` is refused with a plain sentence and everything else works.
4. `mediaLink.onMade`: put the cards on the answer as `madeFiles`, as chat does, so the person gets the player and download.
5. `COMPUTER_TOOLS` in `backend/src/ai/computerStep.ts`: add `media`, with a line such as:

       media {files?, requests, save_to?}   makes and edits video, sound, pictures, designs, QR codes and voices in this browser, with nothing to install

   and give the model `mediaEditingSkill` and `creativeSkill` from `backend/src/ai/videoInspectionSkill.ts` when the request is about
   media, as a skill in `computerSkills.ts`, not in every step: they are long.

## Which tool for which work

| Work | Best done by |
|---|---|
| Cut, join, captions, titles, music, voice, designs, short promo films | `media` |
| 3D animation, long or cinematic films, physics | Blender (Batch 6's note `batch6-computer-agent-blender.md`) |
| Large image or film models on a strong graphics card | ComfyUI (Batch 4's `local-image-video` text) |
| Recording the screen, then editing it | the agent's `record`, then `media` once `read` exists |

A voice from `speak` plus a Blender film: make the voice with `save_to`, then let Blender or `media` join them.

## Requests that now reach the agent

The planner reads every message and says whether a finished picture, sound or video is wanted (`goalContract.media`), in any language
and wording. Work inside a program on the connected computer is left out of that, so it goes to the agent. Without a connected computer,
chat offers what it can make itself.

## Added on 25 December 2026

The same `requests` now also cover made sounds, written music, mp3, flac, animated png, lossless cuts, sheets, splitting, automatic covering
of faces, joined photos, counted repetitions and films up to 8K. Nothing new has to be connected for them. Two things to know:

- Large films are written to the browser's own disk and may take minutes. Pass `onProgress` on to the person: it carries the time left.
  A stopped film carries on when the same request is sent again, so do not start the agent's step over with changed settings.
- Colour tables (`.cube`) and subtitle files (srt, vtt, ass) in `files` are answered with their own name as id: use it as
  `look.lut` or `lines`.
- One request may return several files (`split`, `each`) or a zip. `made` lists all of them.

## Added on 26 December 2026

- `find` searches photos by words, likeness, doubles or groups. Open the photos with `files` first, then name their ids in `in`. It never deletes or moves
  anything: moving files on the disk stays the agent's own step, with its approval.
- `see` with `markers` reads ArUco and AprilTag markers and measures; `transcript` with `speakers` names the voices of a meeting.
- `camera` only makes a card. The person has to press start in the page, so do not wait for a result.
- `speak` with voice `me` opens a window in which the person reads numbers aloud. It fails with a plain sentence if they close it.

## Tested

The worker's rules by `mediaWorker.test.ts` (opening, saving in pieces, refusal, stopping). The worker with the real engine in Chrome:
a 5 s film of a title, a picture and music in 3 s. **Not tested:** any call from the agent, and any write to a real disk.
