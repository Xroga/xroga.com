# Batch 5: every ability of the 20 repositories, and what became of it (25 December 2026)

Each repository was read from its file list, manual pages, option lists and the code behind the abilities named here, not executed and
not read line by line. **Built** means Xroga's own code; no donor code was copied and none of the projects is a dependency.
**Here** means Xroga already had it. **Not used** gives the exact reason. **Open** is useful, possible and not done.

File names without a folder are in `frontend/src/lib/video/`. "Shop part", "3D shop part" and "orders part" are the files
`browserBuilder/shopHelper.ts` and `browserBuilder/shopDesk.ts`, written into a build that imports them. Skills are in `backend/src/ai/builderSkills.ts`.

## Media

### 81 ControlNet (Apache-2.0)
| Item | Outcome |
|---|---|
| Canny, HED, M-LSD, anime line guides; scribble and fake scribble | **Built** as finished pictures: edges, sketch, cartoon (`pixels.ts`) |
| Depth and normal pictures | **Built**: depth by a model on the device (`seeing.ts`), surface picture (`pixels.ts`) |
| Human pose | **Built**: body positions and a drawn skeleton (`seeing.ts`), repetitions counted (`reps.ts`) |
| Segmentation colours | **Built** differently: one subject or one marked thing is cut out. A full map with a colour for 150 kinds is **not used**: the UniFormer weights are for research data only |
| Picture from words steered by such a guide; several guides at once; guess mode | **Not used**: 5.7 GB per guide for an older picture model. Redrawing an own photo with adjustable change takes its place |
| Low-memory mode | **Built** as an idea: one model at a time, tiled decoding, carrying on after the graphics chip stops |
| Training, dataset tool, moving control to other checkpoints | **Not used**: needs a training computer |

### 82 Ultralytics (AGPL-3.0: no code or weights may enter Xroga)
| Item | Outcome |
|---|---|
| Finding 80 everyday things | **Built** with another model, RF-DETR nano, Apache-2.0 (`seeing.ts`) |
| Tracking, counting across a line or in an area, heat picture, table, marked video | **Built** (`watch.ts`, `track.ts`) for anything that moves in front of a still camera |
| Object blurring, also of all faces, people or cars without pointing at them | **Built** (`found.ts`); photo and video tried in Chrome |
| Workout monitoring | **Built**: squats, press-ups and the like (`reps.ts`); rules tested, no film of a real exercise tried |
| Object cropping | **Built** as crop, subject cut-out and following crop |
| Queue and parking counts | **Built**: up to 24 named areas and 24 lines in one run, with who came in, how long, the most at once and how much of the time it was in use. Only what moves is seen, so cars parked the whole time are not counted |
| Speed and distance | **Not used**: metres cannot be known from an ordinary film without a measured reference. With a length the person gives (`scale`): **Built**, as an estimate for things as far away as that length |
| Security alarm, live camera, similarity search in a photo collection | **Built**: a card in the answer watches a camera or a shared window, rings, notifies and keeps a picture and clip while the page is open; photos are found by words or likeness. An email is only prepared; the person sends it. Watching with the page closed: needs a server |
| Classification, oriented boxes, segment-all, training, export, benchmarks, edge devices | **Not used**: they serve people who train models |

### 83 rembg (MIT)
| Item | Outcome |
|---|---|
| Background removal; edge refinement; colour cleaned from the edge; mask only; new background; camera turn respected | **Built** (`cutout.ts`, `stills.ts`), with ISNet-type and SAM-type models on the device for hard pictures |
| Removing what a point or box marks (`sam`) | **Built** (`pick`) |
| Folder at a time | **Built**: one change to many pictures |
| Video frames through a pipe | **Built** for a plain coloured background (key). Hair-fine cut-out in video: **Built** (`matting.ts`), about 3 seconds per picture on an ordinary laptop, and the time left is shown |
| Clothes separated by kind; paid services (BRIA, withoutBG, Atlas) | **Not used**: unclear or paid commercial licences; paid services need keys and spending |
| Server, Docker | **Not used**: Xroga works in the person's browser |

### 84 OpenCV (Apache-2.0)
| Module | Outcome |
|---|---|
| imgproc: filters, edges, warps, histograms, thresholds | **Built** as looks, sharpening, calming, levels, page straightening, equalised tones |
| photo: inpainting, denoising, exposure fusion | **Built** (`pixels.ts`, new `stack.ts`: exposures, sharpness, noise, passers-by). Recovering a true HDR file: **Not used**, no output format here shows it |
| stitching, video (flow, background, tracking), video stabilisation | **Built** (`pixels.ts`, `track.ts`, `watch.ts`, `steady.ts`) |
| calib: lens bending | **Built** with one adjustable amount. Exact calibration with a chessboard, stereo, point clouds: **Not used**, needs special photos and has no result a person asked for here |
| objdetect: QR and barcodes | **Built**; ArUco and AprilTag markers: **Built**, made, read and used to measure flat things in a photo. Recognising who a face belongs to: **Not used** on purpose, identity stays private |
| dnn, highgui, videoio, flann, core | **Not used**: programming tools without a result of their own |

### 85 FFmpeg (LGPL-2.1+; some filters GPL)
593 filters were gone through by name; many are the same filter for another graphics chip, or measuring tools for engineers.
| Group | Outcome |
|---|---|
| Cut, join, speed 0.1–100 with even pitch, reverse, loop, there and back, hold, still, turn, flip, straighten, crop, scale, pad with blur, stack, overlay, picture in picture | **Built** (`edits.ts`, `render.ts`) |
| xfade | **Built**: 17 changes between shots |
| Colour: eq, hue, curves-like looks, grey, sepia, negate, vignette, blur, sharpen, noise as film grain, colorhold, posterize, pixelate, rgb shift, tilt-shift, midway equalising, lagfun trail, minterpolate | **Built** (`extras.ts`, `render.ts`). In-between pictures are blended, not newly invented |
| v360 to a flat view, lens correction, cropdetect, thumbnail choice, tile sheet, drawtext, delogo, chroma key, deshake | **Built** |
| subtitles and ass | **Built**: srt, vtt, burned in with colours and word timing; attached srt, vtt and ass files are read whole; ASS scripts keep their own look when burned in: styles, places, turning, moving, fading, karaoke, clips, drawings, embedded fonts |
| Sound: volume, fades, bass, treble, compressor, gate, de-esser, click repair, echo, rooms, chorus, flanger, tremolo, vibrato, pan, widen, mono, one side, low and high cut, loudness (EBU R128) with true limits, noise reduction, silence removal, crossfade, ducking | **Built** (`sounds.ts`, `effects.ts`, `sound.ts`) |
| showwaves, showspectrum and circles | **Built** |
| Made sources: tones, noise, silence | **Built** wider: 33 sounds and written music with 15 instruments and drums |
| Outputs | **Built**: mp4, mov, webm, gif, animated png, mp3, m4a, flac, wav, ogg, jpg, png, webp, pictures as zip, sheets, tags with cover, file under a wished size, split by time, lossless cut |
| ffprobe | **Built** (`info`: format, sizes, rates, tags, loudness) |
| LUT files (.cube), deinterlacing, animated webp | **Built**: `look.lut`, `deinterlace`, format `awebp` |
| Rare input formats (avi with old codecs, wmv, flv, dvd) | **Not used**: the browser has no decoder; loading FFmpeg itself would mean 30 MB, licence duties and slow work. The answer says so |
| Live streaming out, capture cards, hardware variants, VMAF/PSNR tools, encryption, Dolby and DTS | **Not used**: no browser access, engineers' tools, or patented formats |

### 86 Whisper (MIT)
| Item | Outcome |
|---|---|
| Speech to text with times, 99 languages, language found by itself, word times, prompts against wrong names, repeated-loop and silence guards | **Built / Here** (`backend/src/ai/voiceLines.ts`, `cues.ts`), plus a model on the device |
| txt, vtt, srt, tsv, json | **Built** (table as csv) |
| Translation into English | **Built** wider: into any language through the answer, then as captions |
| Speakers told apart (not in Whisper) | **Built** |
| Language list and names | **Here** |

### 87 RVC (MIT), 89 so-vits-svc-fork (MIT)
| Item | Outcome |
|---|---|
| Vocals and instruments apart; pitch change; noise removal; loudness kept; chunking at quiet places | **Built** (`split`, `sound.ts`, `effects.ts`) |
| A song or voice in another person's voice; live voice change; training; index; checkpoint mixing | **Not used**: needs a trained model of a person's voice, their recorded consent and hours on a strong graphics card. This is the one large ability of these two not offered |
| Robot, phone and other changed voices | **Built** |

### 88 Fish Speech (research licence: no commercial use without a contract)
| Item | Outcome |
|---|---|
| Text to speech, long texts, several speakers in one file, speed | **Built** with Supertonic, 31 languages, 10 voices, on the device (`hearing.ts`); lines can start at given times, which also allows dubbing |
| Emotion and tone tags, drama with many roles | **Not used**: the model and its licence. Several voices, pauses and speed take part of its place |
| Copying a voice from a short sample | **Not used**: as above |
| Server, SGLang, web page | **Not used**: needs a rented graphics computer |

### 90 Omni-IO (no licence: ideas only)
| Item | Outcome |
|---|---|
| Understanding and making pictures, sound, video, documents, slides, sheets, 3D and code in one request | **Here** through chat and Builder; media of one request can use each other by name |
| Independent parts at the same time, dependent ones in order, only failed ones again | **Built / Here**: failed files are named and only those are made again |
| Asset register and reuse | **Built**: ids V, P, D, with earlier versions of designs |
| Expert notes for video and posters | **Built** as know-how: hook, one idea per shot, clear last card, exact words kept, few assets |
| Scenarios (teaching, events, job application, social posts, office, game assets) | **Here / Built**: no fixed scenario list on purpose; the model decides from the request |
| Film scenes from words | **Built in our own way**: made pictures with real depth, a camera moving through them, voice, music and captions. People in them do not act: that needs paid services (Wan 2.7 and others), the owner's decision |

### 91 VideoDB skills (MIT)
| Item | Outcome |
|---|---|
| Clips, highlight reels, supercuts, vertical versions, thumbnails | **Built** |
| Timeline with music, voice-over, text, logos, word-by-word captions, resolution | **Built** |
| Search by what is said or shown, answers with times, counting | **Built** for attached files |
| Subtitles, transcripts, translation, dubbing | **Built**; dubbing is a new voice at the old times, not lip-synchronous |
| Screen recording | **Built** (`recordScreen.ts`) |
| Links to YouTube and the like | **Not used**: a browser page may not read them, and most sites forbid copying |
| Live cameras with alerts, a bot that joins meetings, a searchable library kept on a server | **Built on the person's device**: camera card; "Record a meeting" records the shared tab and the microphone, and the minutes name the speakers by voice; a photo folder is searched on the device. A bot that joins by itself, or watching with the page closed, needs a server: owner's decision |

## Shops and 3D stores

| # | Item | Outcome |
|---|---|---|
| 92 FERROVA (all rights reserved, ideas only) | Rail with inertia and swinging clothes, inspecting and turning, colours, scroll shots of the camera, keyboard | **Built** in the 3D shop part (`createRail`, `makeGarment`, `createCameraMoves`) |
| | Nine kinds of garment and nine fabrics | **Built**: fourteen kinds, with coat, denim jacket, biker jacket with zips, shirt, polo, sweater and shorts; fabric textures from `design/textures.ts` by picture |
| | Loading counter, cursor label, toast, list beside the 3D view, fallback without WebGL | **Here** as rules in skills `three-d`, `animated-sites` |
| 93 NexusClothes (MIT in README) | Catalogue, filters, cart, languages, steps of checkout, animated hero | **Built** (shop part) and skills |
| | Sign-in and payment that only pretend | **Not used**; such code is named to the person (`pretending.ts`) |
| 94 ATELIER (MIT in README) | Cart, save for later, coupons, free delivery, tax after discount, wishlist, search with recent terms, related products, filters in the address | **Built** (shop part) |
| | Countdown | **Built** honestly: to a real end; its daily restart is **not used** |
| | Order steps, history, tracking needed before shipping, no way back after delivery | **Built** (orders part) |
| | Stock kept aside and given back, purchase receipts, history of moves, warning when low | **Built** (orders part); several warehouses: **Built** (`place`, `moveStock`) |
| | Returns, revenue, best sellers, new and returning buyers, unpaid, export | **Built** (orders part). Returned money is worked out, never sent by itself |
| | Roles, drafts and archive, support tickets with deadlines, campaigns, page editor, audit log, webhooks | **Here** as skills `teams-and-api-access`, `support-desk`, `referrals-and-discounts`, `saas` rules; written per app |
| | Data: 20 collection names, 14 business rules, test list, order of tables | Rules **built** into the parts and their tests; sample products **not used**, made-up goods never stand in a real shop |
| | Kafka, ClickHouse, microservices | **Not used**: far too heavy for the shops people ask for |
| 95 RoonityShop (MIT in README) | Same shop abilities, admin pages, app-like install, 3D shirt | **Built / Here**; its cart mistake is repaired in generated shops |
| 96 SpinShop 360 (no licence) | 3D product, colours, view in the room, own model upload, wishlist, orders | **Built** (`arLink`, `createCart`) and skill `three-d`; reading .glb files belongs to Batch 6 |
| 97 Loqta (no licence) | Arabic right to left, model matched by id, demo goods marked, reduced motion, clear errors | **Here** as rules; right-to-left text drawn right in designs and films |
| 98 Vestro (learning only) | Live search, search by picture, similar products | **Built** (`mainColours`, `alikeByColour`, `related`); its order "confirmed" by a timer is **not used** and named |
| 99 3d-virtual-store (MIT in README) | Walking, sprint, shelves, pointing and picking, thumb control on phones | **Built** (`createWalk`) |
| | Bloom and shadows in corners | **Not used** by default: too heavy for weak devices |
| 101 suburbia (Apache-2.0) | Board configurator with textures and metal colours, camera to the edited part, choice in the address | **Built** (`createCameraMoves`, `xroga-3d.js` choices) |
| | Falling boards in the footer, hand-drawn lines, video loaded on tap | **Here** as rules; physics library only when asked |
| | Its pictures, names, logo | **Not used**: brand material |

## What stays open, by use

Everything that can run on the person's own device is built. What is left cannot, and costs money every month:

1. Film in which people and things truly act from a description: needs rented video models or a large graphics card. The owner decides.
2. Watching a camera, or joining a meeting, while no Xroga page is open: needs a server that stays on. The owner decides.
3. Sending an alarm by email without the person pressing send: against the approval rule, so not built.
4. Imitating somebody else's voice, and recognising who a face belongs to: left out on purpose. A person can use their own voice after reading fresh numbers aloud.

## Added on 26 December 2026: original films and a studio for any object

The owner asked that any film or design be made from a plain prompt, not only from footage or fixed sets. Code: `frontend/src/lib/film/`, written into builds as
`xroga-film.js`; the model is told in the builder skill `original-films`.

| From | Item | Outcome |
|---|---|---|
| 90, 91 | Film scenes from words, with characters who act | **Built** as original animation, drawn or 3D: any creature, person or object designed as parts, soft parts melted into one bending skin, walking, flying, swimming, dancing and more, custom movement by keys, mouths that follow voices. It is modelled animation, not photographic actors |
| 90, 91 | Camera, shots, scenery, weather, music, effects, voices, captions, MP4 | **Built**: saved frame by frame at exact times, so a weak device only takes longer |
| 90 | 3D asset from words, GLB | **Built**: `showObject` turns, recolours, takes apart, pictures and exports any designed object |
| 92 | Garments modelled from flat pattern pieces | **Built** generally: shape `pillow` blows up any outline; the fourteen ready garments stay |

This pass re-read the READMEs of all twenty repositories. It did not re-read their source line by line; the rows above and earlier in this file stand as they are.

Tried: a three-shot 3D film and a flat film from hand-written descriptions in Chrome (11.8 s at 1280x720 saved in 3.2 s), and the object studio.
**Not tried:** a film written by the live model, spoken lines from xroga-assets in a film, a film of several minutes, phones, Safari, Firefox, the computer agent (its code is another developer's and was not changed).

Added after that, the same day, in the same library:

| Item | Outcome |
|---|---|
| Motion graphics: moving words, counters, bar, line, pie and ring charts, shapes, drawn lines and icons, name bars, pictures, bursts, keys for place, size, turn and visibility | **Built** (`graphics.js`); a graphics film tried in Chrome |
| Cinema finish: glow, colour grades, vignette, grain, wide bars, motion blur and finer pixels when saving | **Built** (`finish.js`); the blur and finer pixels make saving slower and can be turned off |
| Acting: brows and mouth that show happy, sad, angry, surprised and scared, looking at another character, holding a thing | **Built** (`acting.js`); looking at another was tested by rule, not watched in a film |
| Saving a file from inside the Workspace preview | **Fixed**: the sealed preview could not download, so "Save video" (and any built tool's download) did nothing there; the file is now handed to a Download button in the Workspace, and the sandbox is unchanged. A film was built, shown and saved through the real run frame and its policy on a local trial server, not on the live site |

A further pass over the twenty, the same day, for what could still be built on the person's own device:

| From | Item | Outcome |
|---|---|---|
| 90 | Game assets from words | **Built**: GLB with a skeleton and looping movements (read back with three's loader in Chrome, walk moved the bones), STL for 3D printing (not opened in a slicer), and a transparent sprite sheet with its frame list (`assets.js`) |
| 87, 89 | Changed voices in films | **Built**: deep, high, child, giant, robot, telephone, radio, echo, hall on any spoken line (`voices.js`); tested by signal, not listened to. Still nobody else's voice |
| 85 | Changes between shots | **Built**: ten in films (`joins.js`); fade and circle watched |
| 91 | Subtitle file and poster from a film | **Built**: `film.captions('srt'|'vtt')`, `film.picture(seconds)` |

Two faults in the film work were found and repaired: jumps in drawn films went downwards, and a sky written as one colour stopped the film.
