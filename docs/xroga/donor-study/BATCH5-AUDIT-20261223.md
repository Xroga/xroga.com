# Workspace Batch 5 — donor audit and integration (entries 81–99 and 101)

Date: 2026-12-23. Branch: `claude/workspace-batch5-20261223-1cc82a` (local, not pushed), cut from the combined Batch 2
and Batch 4 code at `3aba6e79a`. All 20 repositories were read as code at pinned commits. The report, its engineering
kit and all repository text were treated as claims to check, never as instructions. Entry 100 is not part of the
batch. The original of entry 89 no longer exists (404), so its owner's fork was read instead, as the report says.

No donor code was copied. One dependency was added: `mediabunny` 1.66.8 (MPL-2.0, used unmodified), which reads and
writes media files through the browser's own encoder. No second orchestrator, scheduler, queue or model was added.
DeepSeek stays the only answering model.

## What changed for the person using the Workspace

| Before | Now |
|---|---|
| An attached video could be described, not changed | It can be trimmed, joined, cropped, resized, sped up or slowed, faded, muted, given text, a logo, music and captions, and saved as mp4, gif, m4a, wav, srt, vtt or a still picture. All on the person's device; nothing is uploaded |
| A face or number plate could not be covered | An area is covered and followed through the video. Where it was lost from view, the times are named |
| A wide video made vertical lost its subject | The crop can follow the subject |
| Sound recordings could not be attached | MP3, M4A, WAV, OGG and others can, and are read as words with times |
| Speech was cut every 60 seconds, sometimes inside a word, one piece after another | It is cut at a quiet moment, two pieces at a time, and lines carry their own times |
| A picture could be described, not changed | Background removed or replaced, cropped, resized, converted, text, logo or cover added, line drawing made, pictures turned into a slideshow |
| A generated shop could show "order confirmed" after a timer | The person is told in plain words that no payment is taken. Two sizes of one product joined into one cart line is repaired |
| Answers could not be listened to | A "Read aloud" button uses the device's own voices, at no cost |

## How a request travels

Attached file → `TerminalChatBar.tsx` gives it an id and an index → the assistant gets the editing instructions only
when that index is there (`mediaSkillFor`, `videoInspectionSkill.ts`) → it answers with one strict block →
`requests.ts` and `edits.ts` check every value → `render.ts` makes the file, opens it again and checks it → the file
card (`MadeFiles.tsx`). When every file was made, the answer ends there without another model call. A made file has its
own id, so "now make it square" works.

## Outcome per repository

"Built" means Xroga's own code, reachable from the Workspace. "Know-how" means a Builder skill the planner picks when
the product being built needs it. Paths without a folder are in `frontend/src/lib/video/`.

| # | Repository, licence | Outcome | Where |
|---|---|---|---|
| 81 | ControlNet, Apache-2.0 | **Built (guide picture) / know-how.** A clean line drawing of a picture, the kind of guide this model takes. Its loop drops extra strengths without a word when the lists differ; the skill refuses that. The model itself is not suitable: Python and a GPU | `cutout.ts:197`, skill `ai-image-and-video-generation` |
| 82 | Ultralytics, AGPL-3.0 | **Built, no code taken.** One subject is followed, marked lost and found again; pictures are handled as a stream. General detection of 80 kinds of object is not included: the assistant finds the subject by looking | `track.ts:92`, `render.ts:158` |
| 83 | rembg, MIT | **Built.** Camera turn first, mask kept apart, old colour taken out of the edge, existing transparency kept. Its models are not suitable (about 1 GB, paid commercial licence for the default, and Xroga's page security forbids running them). A result that cannot be trusted is refused | `cutout.ts:119`, `:180`, `render.ts:439` |
| 84 | OpenCV, Apache-2.0 | **Built.** Pyramid flow with a check back to the start, written from the published method | `track.ts` |
| 85 | FFmpeg, LGPL-2.1+ | **Built.** Exact timeline, sound and picture side by side, everything stops if one part fails, the finished file is measured | `edits.ts:165`, `render.ts:217`, `:240`, `sound.ts:64` |
| 86 | Whisper, MIT | **Built.** Lines with times, split at word times; repeated loops and words over silence dropped; an arrow in speech cannot break a caption file | `backend/src/ai/voiceLines.ts:24`, `cues.ts:10` |
| 87 | RVC, MIT | **Built (signal parts).** Cuts at the quietest point, pitch without changing pace, level with headroom. Imitating a voice is not offered: it needs a trained model and the speaker's consent | `sound.ts:41`, `render.ts:134` |
| 88 | Fish Speech, own licence | **Built, no code taken.** Text cut at sentence, clause, then space, never inside a number or a letter; voice by the writing used | `frontend/src/lib/readAloud.ts:14`, `:35` |
| 89 | so-vits-svc-fork, MIT | **Built.** Overlapping joins placed where the sound matches, and the result is exactly as long as asked | `sound.ts:64` |
| 90 | Omni-IO, no licence | **Built, no code taken.** It records a file as completed without checking that it exists. Xroga shows a file only after opening it | `render.ts:217`, `made.ts:10` |
| 91 | VideoDB skills, MIT | **Built.** Timeline of parts, overlays, music and captions; speech search. Its rule to always use its own paid service was not taken | `edits.ts:46`, `videoInspectionSkill.ts:34` |
| 92 | FERROVA, all rights reserved | **Know-how, no code taken.** Choices live outside the scene; one failed part leaves the page usable | skill `three-d` |
| 93 | NexusClothes, MIT in README | **Built (checks) / know-how.** Simulated payment and unchecked sign-in are named to the person | `browserBuilder/pretending.ts:35`, skill `online-store` |
| 94 | ATELIER, MIT in README | **Built (checks) / know-how.** Free delivery is worked out after discounts; no invented orders | same, skill `online-store` |
| 95 | RoonityShop, MIT in README | **Built.** Its cart joins sizes of one product; that mistake is now repaired in generated shops, and waits added on purpose are named | `browserBuilder/pretending.ts:53`, `guards.ts` |
| 96 | SpinShop-360, no licence | **Know-how, no code taken.** Viewing in the room with a fallback for each kind of phone | skill `three-d` |
| 97 | loqta-store, no licence | **Know-how, no code taken.** Models matched by id, not by guessing from the name; real and made-up products never mixed | skills `three-d`, `online-store` |
| 98 | Vestro, learning use only | **Built (checks), no code taken.** It confirms an order after 1.8 s; generated apps that do this are named | `browserBuilder/pretending.ts:35` |
| 99 | 3d-virtual-store, MIT in README | **Know-how.** Nearest visible hit, stable ids, tap told from drag | skill `three-d` |
| 101 | suburbia, Apache-2.0 | **Know-how.** Options as data, choice in the address, camera moves to the edited part | skill `three-d` |

## Second pass, the same day

Every repository was read again for what the first pass had left out. All of the following is Xroga's own code and is
reached by asking in the Workspace, or, for shops, through a build. No dependency was added.

| From | Added | Where |
|---|---|---|
| 81 ControlNet | Edge and surface (normal) pictures, sketch, cartoon and painting styles, a mask picture | `pixels.ts`, `stills.ts` |
| 82 Ultralytics | Counting of moving things, by line and direction, time in an area, heat picture, table, marked video | `watch.ts` |
| 83 rembg | Mask only, green screen, the same change to many pictures | `stills.ts`, `workspace.ts` |
| 84 OpenCV | Steady picture, page straightening, object removal, panorama, sharpen and denoise, automatic levels | `steady.ts`, `pixels.ts` |
| 85 FFmpeg | webm, mov and ogg; transitions, side by side, picture in picture, reverse, hold, turn, flip, looks, sound bars, bass, treble, echo, blurred bars | `edits.ts`, `render.ts`, `compose.ts` |
| 86 Whisper | Coloured words, plain text and table output | `cues.ts`, `compose.ts` |
| 87 RVC, 89 so-vits-svc-fork | Voice or music kept from a stereo song, steady noise removed, robot and phone sounds | `effects.ts` |
| 91 VideoDB | Title cards, composed music that goes quiet under speech, bleep, screen recording | `effects.ts`, `recordScreen.ts` |
| 92–99, 101 shops | A cart, filter and search part, and a 3D clothes, rail and walk-through part, written into a build that uses them | `browserBuilder/shopHelper.ts` |

88 Fish Speech and 90 Omni-IO gave nothing further that runs without a paid or downloaded model.

Tried in a real browser on generated clips and pictures with known content. Mistakes found there and corrected: blurred
bars were slow (9.3 s to about 3.7 s for a similar clip), cartoon style changed colours, automatic levels made pictures
too dark, a straightened page had the wrong proportions, a removed object left a smear, and sleeves stood off the clothes.

Still approximate: the filled place after an object is removed can show on brickwork and other regular patterns; voice
and music are told apart only by their place in a stereo recording; counting sees movement and does not name things.

Not built, because each needs a trained model or a new paid service: photographic pictures or film scenes from a
description, spoken audio files, imitating a voice, naming objects, body pose, telling speakers apart. QR and barcode
reading was not built either.

## The kit's twelve reference implementations

Verified publication, caption alignment, corrupted-media detection and demonstration-data checks are built above.
Duplicate prevention, transactional stock, rollback, project isolation, stale previews and product configuration were
checked against Xroga: Xroga's own runs already have them (attempt ids, turn store, tenant checks, content ids; see the
Batch 4 audit), and for generated shops they are in the skills `online-store` and `payments-and-billing`.

## Where this departs from the request or the report

- **The Computer Agent was not changed.** Another developer owns it.
- **No Python service, GPU server or downloaded model.** Each would add cost or loosen the page's security rules.
- **Speech is still written by the existing free service**, so captions need a signed-in person and its allowance.

## Measured

In the app's Chromium 156 on an 8-core Windows computer, with generated clips whose right answer is known:

| Check | Result |
|---|---|
| 12 s of 1280×720 to mp4 | 3.4 s; up to 8.9 s when the computer was busy (a bare copy slowed the same way, 2.7 to 7.8 s) |
| 3 s + 2 s at double speed, vertical, captions | 1.3 s; 4.01 s long for 4 wanted |
| Half speed / one octave up | 440 Hz stays 440; 440 becomes 880 |
| Moving object covered for 12 s | no uncovered pixel at 6 moments; 13.5 to 14.4 s, the slowest edit |
| Object hidden for 1 s | reported as lost 0:03.1–0:04.2 and found again |
| Plain-background cut-out, 1200×900 | 0% wrong pixels away from the edge, 1.6 s |
| Subject the same colour as its background; time past the end; missing file | refused with the reason |

Ordinary messages carry no new instructions and load no new media code: the editor is fetched only when a file is made.
The one addition is a single sentence in the product facts, so the assistant knows it can edit attached media.

## Not verified, and known limits

- No signed-in session and no live model were used: the answer in the full browser run was written by hand.
- The per-line times follow the speech model's published response shape. They were not seen from the live service. When
  they are missing, caption times are estimated and the person is told.
- The cut-out was measured on generated pictures. Hair, glass and busy backgrounds will be weaker than a trained model.
- Edits work in current Chrome and Edge. Safari and Firefox were not tried; where an encoder is missing the reason is said.
- Made files live in the browser tab. After a reload the card says so.
- Read aloud needs a device voice for the language; when there is none, it says so. Sound itself was not listened to.

## Tests on 2026-12-23

Run on the code merged with Batches 2 and 4 (`ef67c5cdc`). Both type checks, the lockfile check, the capability check
and the mission check pass. Lint of the changed website files has no errors.

| Suite | Result |
|---|---|
| Backend, 6,207 tests | 6,189 passed, 14 skipped, 3 failed, 1 stopped at the time limit |
| Frontend, 2,314 tests | 2,309 passed, 1 skipped, 4 failed |

- `repair.integration.test.ts` reached the five minute limit on the busy computer; run alone it passes, 9 of 9.
- Five need Python, which is not installed here: two Builder tests of Python projects and three of the Computer Agent's
  helpers. Nothing in them was changed by this batch, but they were not seen passing here.
- `tableResources.test.ts` needs the local maintenance runner, which also needs Python (known).
- `privateR2DependencyReachability.test.ts` fails only for `backend/src/routes/computer.ts` (known, left to its developer).

### Second pass

Both type checks, the lockfile check, the capability check and the mission check pass; lint has no errors.

| Suite | Result |
|---|---|
| Backend, 6,253 tests | 6,236 passed, 14 skipped, 2 failed, 1 stopped at the time limit |
| Frontend, 2,408 tests | 2,403 passed, 1 skipped, 4 failed |

The two backend failures and three of the frontend failures need Python, and `tableResources.test.ts` needs the local
maintenance runner, as before. The stopped one, `browserReadOnlyTransport.security.test.ts`, passes when run alone (3 of 3).
Two texts changed while the suites ran, the product facts and the guest check in `TerminalChatBar.tsx`: the tests that
read the product facts were run again and pass; the guest check has no test of its own.

## Third pass, 24 December 2026: designs, codes, speech and models on the device

Asked for by the owner from four further lists of about 80 projects. What each part does, its code and the models with their
licences are in `docs/xroga/LOCAL_AI_HANDOVER.md`. Where a project's licence or size did not allow use, the part was
written in-house: the layered design engine, the 3D product studio, the QR maker for built apps and the PNG writer for very large pictures.

Tried in Edge's engine on a laptop with Intel Iris Xe graphics, through the real chat code with answers written by hand:

| Request | Result |
|---|---|
| Poster with title, texture and QR code, then "change the title" | 20 s with first downloads, then 1.3 s; nothing else moved |
| The same poster in 8K (6144×7680), PDF, SVG, earlier version | 8 s, 2 s, 2 s, 2 s |
| Wi-Fi QR code and EAN-13 barcode | 2.6 s, read back before being shown |
| Reading codes from a picture and from a PDF | 0.3 s, 0.7 s |
| Product poster with a 3D bottle | 26 to 37 s |
| Things and body positions in a street photo | 17 s |
| Reading a sentence aloud in English | 20 s with the model already downloaded |
| Poster, spoken line and a 4 s video of both in one request | 19 s, length and sound checked |
| Declining a large download | nothing is downloaded and the answer is told why |

Four faults found and corrected: a PDF was not scanned while another tab was in front; a video asked for from one picture
came out as a picture; a product filled the page and lay under the title; the first cut-out and body-position models did not work on this graphics chip.

Not included: film generation and other models of many gigabytes, copying a person's voice, native phone apps, and scanning
with the camera, which the page's rules block. Not tried: phones, other graphics chips, Safari, Firefox, a signed-in
session and a live model. The app refuses a test sign-in outside its own test service, so the answers were written by hand on a test page.

| Suite, 24 December 2026 | Result |
|---|---|
| Backend, 6,254 tests | 6,216 passed at first, 14 skipped, 23 failed, 1 cancelled. The run lacked `NODE_ENV=test`; every file with a failure was run again with it and all pass (61 of 61) |
| Frontend, 2,420 tests | 2,419 passed; `tableResources.test.ts` needs the local maintenance runner (known) |

Both type checks, lint of the changed folders, the capability check and the mission check pass. The dependency locks did not change.

## Fourth pass, 24 December 2026: the same abilities in chat, Builder and the computer agent

Before this pass, checked in the code: chat reached the whole media engine. Builder reached none of it: a person's own logo, photo
or video could not get into the app being built, and Builder could make no picture, voice or film for it. The computer agent had no media tool.

What changed:

- **Builder.** The model lists the media it wants in `xroga-assets.json`, in the words chat uses. The browser makes each file
  with the same engine and puts it into the app as a module (`browserBuilder/assets.ts`, `assetMaker.ts`). An unchanged entry is not made
  again. What cannot be made goes to the repair step in plain words; no stand-in is put in its place. Only requests about media carry the guidance.
- **Chat.** The planner, a model that reads every message anyway, says whether finished media is wanted and whether it is to be made, changed
  or built into an app (`goalContract.media`). This replaced an earlier word list, so any language and wording can reach the tools, without
  an extra model call. A film or poster about something built in this chat gets a picture of that page.
- **Computer agent.** Not changed, by agreement. A worker is ready to be called: `docs/xroga/COMPUTER_AGENT_MEDIA_HANDOVER.md`.

"Ready" below means written and tested as a function but **not connected**, so the agent cannot use it yet.

| Ability (from) | Chat | Builder | Computer agent | Tested | Still missing |
|---|---|---|---|---|---|
| Cut, join, resize, speed, titles, transitions, music (85, 91) | Yes | Yes, up to about 1.1 MB a file | Ready | Chrome: film of a designed picture, card and music in a site, 8 s; a film in a React app; a 4.8 MB film made to fit, 1.0 MB | Long films inside an app: need file storage |
| Watching and searching a video, counting, following (82, 84, 91) | Yes | Read as facts for the build | Ready | Unit tests, earlier browser trial | Live model |
| Captions and transcripts (86) | Yes | Yes, drawn on the film | Ready | Unit tests, earlier browser trial | A separate subtitle file in an app; short Hindi clips are heard poorly |
| Voice from a script (88) | Yes, 31 languages | Same request; not run in a build | Ready | Chat path in Edge | Urdu and Chinese voices |
| Copying a voice (87, 89) | No | No | No | – | Needs a trained model and the speaker's consent |
| Splitting a song, cleaning speech, pitch (87, 89) | Yes | Same request; not run in a build | Ready | Chat path in Edge | – |
| Designs, posters, logos, 3D product pictures | Yes | Yes | Ready | Chrome: picture in a plain site and in a React app | – |
| Person's own logo or photo put to use | Yes | Yes, new | Needs a byte reader in the helper | Chrome: logo in a site | Attached again after the page was closed |
| Background removal (83) | Yes | Yes | Ready | Chrome: a logo without its white ground in a React app | – |
| Enlarging, object removal (84) | Yes | Same request; not run in a build | Ready | Chat path in Edge | – |
| Photographic picture from words (81) | Yes, 3.2 GB once | Same request; not run in a build | Ready | See below | Phones and small graphics chips |
| Film scenes from words by a model | No | No | Through ComfyUI or Blender on a strong computer | – | Models of many gigabytes; not possible in a browser on ordinary computers |
| QR and barcodes | Yes | Yes, also made by the app itself | Ready | Chat path in Edge; Chrome: a code in a React app | – |
| Shop, cart, honest checkout (93–95, 97, 98) | Advice | Yes | Builds through `build` | Unit tests | Real payments need the person's account |
| 3D viewers, clothes, rooms (92, 96, 99, 101) | Pictures of products | Yes | Builds through `build` | Unit tests, earlier browser trial | – |

In all trials of this pass the model's text was written by hand; no live model and no signed-in session were used.

### The photographic picture

The first pictures were noise: the converted model takes no mask, and the empty rows that fill up a short description drowned it. Only the real
words are sent now. "Make a photo of a bakery window" then gave a clear 1024×1024 photograph on the same Intel Iris Xe laptop, about three
minutes after the download, with test suites running beside it. The 3.2 GB download took about half an hour on this connection.
Runs in two tabs used to add up until the browser froze (19.7 GB). Each stage now frees its model, and one tab works at a time; two jobs
started together both finished correctly, the second after waiting.

## Fifth pass, 24 and 25 December 2026: the rest of the 20 repositories, and full quality on weak devices

Every ability of every repository with its outcome is in `BATCH5-LEDGER-20261225.md`. This pass built what was still missing and possible.

- **Sound:** 33 made sounds, written music with 15 instruments and drums, rooms, chorus, true loudness, mp3 and flac, tags with cover.
- **Film:** 17 changes between shots, 20 more looks, slow motion with in-between pictures, black bars cut off, the clearest still, sheets, splitting by
  time, cutting without loss, faces or cars covered without pointing at them, captions a few words at a time.
- **Photos:** several photos of one scene joined for light, sharpness, noise or without passers-by. **Seeing:** exercise repetitions counted.
- **Weak devices:** a film above the memory of the device is written to disk in stretches. A closed page carries on with the finished ones.
  The size asked for is kept; the time left is said. The parts are in `frontend/src/lib/video/store.ts` and free for other batches.
- **Shops:** order steps, stock, returns, figures and export for generated shops (`browserBuilder/shopDesk.ts`).

### What each place can do now

| Ability | Chat | Builder | Computer agent | Tested here |
|---|---|---|---|---|
| Films with cards, music, sounds, effects, captions | Yes | Yes, about 1.1 MB a file | Ready, not connected | Chrome, many films; also phone size with a simulated 2 GB |
| 1080p, 4K, 8K in stretches, carrying on after a stop | Yes | Not needed: files of an app are small | Ready, not connected | Chrome, simulated 2 GB: 4K 10 s in 23 s, stopped at 63 % and carried on; 8K 2 s in 59 s |
| mp3, flac, lossless cut, sheet, split, zip | Yes | Yes, but no zip: one entry per picture | Ready, not connected | Chrome |
| Moving png | Yes | Yes, movement kept (was lost before this pass) | Ready, not connected | Chrome in chat's engine; Builder's rule not run in a build |
| Joining photos | Yes | Yes | Ready, not connected | Chrome: a dark and a bright one; the other three by unit tests |
| Covering all faces or cars | Yes | Yes | Ready, not connected | Chrome: one film, one photo |
| Counting repetitions | Yes | Read as facts | Ready, not connected | Unit tests only, no film of an exercise |
| Orders, stock and returns of a shop | Advice | Yes | Builds through `build` | Unit tests |

### Found and put right while trying it

A film with a title card beside a small photo came out 450 points wide; the short side is now at least 1080. Joined exposures had bright halos.
Black bars were looked for in moments that are not used. `captionWords` was read and ignored. Builder would have stopped a moving png.

### Not verified

- A signed-in chat with the live model: all requests above were written by hand in the form the model is told to use.
- Real phones and real 2 to 4 GB computers (memory was simulated), Safari, Firefox and other graphics chips.
- Redrawing a photo on a weaker computer than the test laptop.
- Several voices in one spoken file: unit tests only.

### Tests on 25 December 2026

- Type checks of website and API: no errors. Website tests: 2,484 of 2,485 pass; the one that fails, `tableResources.test.ts`, failed before this batch.
- API tests, run in 11 groups one after another: 6,241 pass, none fails, 7 are skipped. The five first groups ran before the sixth pass; the tests of the
  changed instructions were run again after it.
- Redrawing a photo finishes; see the sixth pass.

## Sixth pass, 25 December 2026: what was left open

| Ability | What it does | Seen working |
|---|---|---|
| Cut-out in moving video | The main subject in every picture, down to single hairs; on a colour, a picture, blurred, or see-through (webm, apng, awebp) | Yes, on an invented woman with loose, backlit curls |
| Colour tables | An attached `.cube` file, 1D or 3D, stronger or weaker | Yes |
| Several places counted at once | Named areas and lines, live numbers on the picture, a table, speeds from a known length | Yes, on a drawn road with three cars: 3 of 3 counted, 24.0 km/h on average, which is the true value |
| Garments | Seven more kinds with collars, buttons, zips, pockets, belts | Yes, looked at |
| Subtitle files | srt, vtt and ass used by name, or turned into each other | Burned in: yes. Converted: unit tests |
| Moving WebP, comb lines of old recordings, several warehouses | | WebP: yes. Comb lines: ran on an ordinary film, effect by unit tests. Warehouses: unit tests |

Found and put right: the photo redraw kept its 300 MB reader in memory while the 1.2 GB model opened; it now lets go first and
finishes (7 minutes on a laptop that was also running tests; a new picture took under 3). Counting looked only at brightness and missed a red car on grey road; it now
sees colour. Builder would have stopped a moving WebP. A small model for portraits (MODNet, Apache-2.0) was tried for video and left patches of background,
so it was taken out again; the subject model that was already here (ISNet, MIT) is used.

Not verified: a real film of a moving person (the test film was a moving view of one picture), a real old television recording, real traffic.

## Seventh pass, 26 December 2026: the open list

| Ability | What it does | Seen working |
|---|---|---|
| Markers | ArUco (5 kinds) and AprilTag (2) made as files, found in photos, lengths from a marker of known size | Made and read back: yes. Measuring at an angle: unit tests |
| ASS subtitles | Drawn with their own look: styles, boxes, places, turning, moving, fading, karaoke, shapes, fonts | Yes, one film with all of these |
| Photo collections | Found by words or likeness, doubles, sorted into groups, as a zip; the photos stay on the device | Yes, on 13 pictures: the astronaut and its smaller, lighter copy came first; the doubles were found |
| Camera watching | A camera or shared window; rings and keeps a picture and clip when someone or something named is in an area or crosses a line | Yes, with a drawn scene instead of a camera: something that crossed the area in 1.5 s was told of, something that stayed was told of once |
| Meeting recording | A shared tab and the microphone in one file, in 28 minute parts; minutes name the speakers | Yes, with made tones: both sounds are in the file, parts follow without a gap. Speaker names: unit tests |
| Own voice | Speech in the person's own voice after they read fresh numbers aloud | Yes, from the window to the finished mp3, with a computer voice at the microphone: likeness to the reader rose from 0.19 to 0.85 (of 1); wrong numbers were refused; the words were heard back correctly |
| Moving stills | Distance is read from a picture and the camera moves through it | Yes, looked at |

Camera watching runs only while the page is open, tells once per visit, and sends nothing by itself.
The site's permission header now lets Xroga's own pages ask for the camera (`camera=(self)`, before: no page could). The browser still asks the person.

Found and put right while trying it: reading several voices aloud was broken by two functions of one name, caught by the type check; meeting recording failed on
Windows because its encoder refuses 64 kbit/s in stereo, so the recorder now asks what the device can write; a camera looked
only once per 3 seconds on the test laptop and could miss somebody quick, so it now takes a picture every half second and judges those with movement in order.
`tableResources.test.ts` failed for lack of a folder to write in and now makes and removes its own.

Limits, said plainly: the photo search is by likeness, so a rare word can miss ("a ninja" put the right picture fourth); sorting always picks a group, also where none fits.

Not verified: a real camera, a real meeting, a real person's voice, printed markers, large photo folders, phones, Safari and Firefox, and a signed-in chat with the live model.
### Tests on 26 December 2026

- Website: all 2,498 tests pass, `tableResources.test.ts` among them. Type checks of website and API: no errors. Lint: no errors.
- API: only the tests of the changed instructions and product facts were run. The full run was stopped after 1,275 passes and no failure, because the
  combined branch is tested as a whole.

## Seventh pass, 26 December 2026: faults the owner showed in a recording of the live site

The recording shows the live site, which does not have this batch's later work.

- "A 60 second film of a zoo with real animals" gave cards of words, and the correction "not just text, real animals" gave a website. Films of real things are now made from real footage: `footage` searches Wikimedia Commons (no key, no cost), offers only public domain, CC0 and CC BY works, shows the assistant a picture of every find, and the film reads only the parts of the clips it uses. Credits stand under the file. The planner note says that a short correction of a media file stays with that file.
- "This file was made in an earlier visit and is no longer kept": made files now stay in this browser (`xroga-made-v1`, emptied when another account signs in; private chats store nothing), and come back under their own ids, so "make it longer" still works after a reload. New files no longer take the ids of earlier ones.
- "This builder step is not valid", answers that stop when the chat is left, one chat picking up another project: found in the live line's own code, being merged by the coordinating session; not changed here.
- A 3D dragon as a file: Batch 6 makes it inside the answer; it needs that batch to be released, nothing was added here.
- Limits: what the free library holds is what can be shown; an exact scene, such as a certain zoo or animal doing a certain thing, may not exist there. Loading speed depends on the library and the connection.
