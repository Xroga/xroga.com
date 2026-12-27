# Game work, 2026-12-27

Branch `claude/batch6-overnight`. The first thirteen kit commits' work is already on `main` (put there by another
session); everything under "Added later the same day" is on the branch only until pushed.

## Kits from the overnight run

Each kit is part of the built-in `xroga-game` helper and is described to the builder's model by the `game-kits` skill
(`backend/src/ai/builderGameKits.ts`), which a game being written receives.

| Kit | Call | Checked in headless Chrome | Frame time reported on Iris Xe, 720p | Known weakness |
| --- | --- | --- | --- | --- |
| Thirteen cars | `carFleet`, `carModels` | drive, city | not measured | city traffic not reviewed |
| Motorbike, first person | `bikeRide` | render, HUD | not measured | hands and arms are smooth |
| Canyon hover race | `canyonRace` | render | not measured | sand has little grain |
| Ocean, islands, sky | `oceanWorld` | boat, rings, four moods | 43 to 91 ms with the new boat on a busy machine; re-measure | close rocks blocky |
| Jungle shooter | `jungleWorld`, `firstPerson` | keys, reload, win, lose | about 34 ms | tree crowns clumpy |
| Boss arena and effects | `arenaBattle`, `effects` | spells, victory, touch size | 17 ms (GPU not confirmed) | hero and boss stiff |
| Creatures and dragon flight | `beast`, `dragonFlight` | animation, fire, flight | 29 to 41 ms | 2 to 4 s to build each creature |
| Skateboarding | `skateRun` | push, ollie, flip, grind, bail | about 27 ms | smooth mannequin face |
| Ant strategy | `colonyWar` | select, order, build, win | 22 to 53 ms | about 12 s first load |
| Fighting | `duel` | keys, hits, both stages | 33 to 36 ms | large people downloads |
| Open city | `openCity` | walk, drive, three missions | 115 ms on a busy machine | slow; people arrive late |
| 2D platformer | `sideScroller` | movement, boss, themes | capped at 30 fps headless | no full playthrough |
| Space combat | `spaceBattle` | keys, win, loss | 23 to 33 ms | dark cockpit |

Frame times are each helper's own reading while other work ran; they are not a clean benchmark.

## Added later the same day

| What | Call | Note |
| --- | --- | --- |
| Real people hosted by Xroga | `human` | Eleven Rocketbox people; load fell from about 31 s to about 1 s. |
| Player with recorded movement | `lifelikePlayer` | Walk, run, jump, sit, swim and more. Punches and climbing are keyframed; no weapon model; slight foot slide. |
| Speedboat | in `oceanWorld` | Modelled hull, deck and crew position. |
| Vegetation, sky, weather, finish | `lushLand`, `physicalSky`, `realLook` | Forest about 19 ms, or 10 ms at low quality. |
| Terrain, roads, traffic | `landscapeWorld` | 5 to 10 s to build and the page waits; one small canyon road fault. |
| Rainy night supercar race | `nightDrive` | Close to the reference picture; car less smooth, less spray, no distant valley. Hero car is CC BY 4.0 with credit on screen. |
| Looking at its own game | builder | Presses Play, pictures the game, and the same DeepSeek model judges it, up to three repairs. |

The builder now puts the kit list first in a game request. Before this the model ignored the kits and drew cones and
blocks.

## Third round: handbook and recordings

The gaps taken from the handbook, the screenshots and the recordings were people, cars, creatures, cities, interiors, a
desert journey with flowing cloth, and an endless runner.

- New: `cityQuarter`, `interior`, `duneJourney` with `clothSheet`, `endlessRunner`, `supercar`. Creatures got fur and
  better anatomy. Real people and arms replace the simple figures inside earlier games.
- The kit list is a registry (`backend/src/ai/builderGameKits.ts`): each entry names its functions, the requests it
  suits, how it was checked and its limit. A test checks that every named function exists. The registry does not yet
  carry versions or the handbook's discovered/analyzed/adapted/production statuses.
- Built with `deepseek-v4.1-flash-1214` from one sentence each: a desert journey (1 call), an escape room (2 calls),
  a detective city (3 calls) and an endless runner (3 calls). All four opened and ran. The runner's review suggested
  rebuilding the kit's props, the repair broke the page and the builder put the working draft back; the reviewer is now
  told not to do that. That instruction has not had a live build since.
- Seen in those builds: the model drew its own panels over a kit's own display (now told not to), and the detective
  wears modern sports clothes (there are no period costumes).
- Not done: flight over floating islands, image-to-game input, the handbook's B01-B24 benchmarks and before/after
  comparison, the parkbound study. The helpers building this round stopped at a usage limit, so interiors, the desert
  and the runner have no tests of their own, and frame rate was not measured for them.
- Matching the reference recordings is not claimed. Close views still show simple cabins, painted shop interiors,
  flat car fronts and leaf-card trees.

## Handbook V2: continuing a game

- A change such as "make it faster" now keeps the game recognised as a game: the kit list comes along and the model is
  told to keep the world, rules, controls and saved data. One live change to a built runner (night, metro only) edited
  a few lines and rebuilt nothing.
- Saved builds now ask the browser not to clear them when the disk fills (the browser may refuse; Firefox may ask).
- Already there before this: saving in the browser, resuming after a reload, stepping back through changes, stopping
  repeated failures, keeping the last working version.
- V2 asks for much more that was not built: a turn journal and project export with chat history, searchable memory
  across long projects, a diagnostic "doctor" with scene evidence, and its benchmark suites.

## Needed on the server

Self-review runs only where `ZURELAY_DEEPSEEK_VISION_VERIFIED=1` is set for the backend. Without it the step does
nothing and costs nothing. The new people, motion and car files are served by the website, so they work for built
games only after deployment.

## Tested with the model

Boat, jungle, street, race and forest games were built by the configured DeepSeek model from one-sentence requests
(the harness calls the model directly and stands in for the product's page check, picture and budget ledger).

- The look-at-itself step ran live. In the race it made three rounds of changes; in the forest games, one.
- The race used `nightDrive` and played with no errors.
- The forest used `lifelikePlayer` and the dense vegetation kits. Its first builds misused the player and sound
  functions (a missing `hero.move`, reversed walking, `audio.play` on the wrong sound object); the instructions now
  spell those functions out. The last wording change has not had a fresh model build.
- A broken self-review change is undone by the loop; a mistake already in the first draft is only caught if the page
  check reaches it.

Website build (201 pages), 111 backend builder tests, 644 frontend game and builder tests, both type checks and the
mission check passed on this branch.

## Not done

- No kit is registered as a separate `game.*` capability ID; they are one builder skill plus helper functions.
- Every full kit is a finished game of one kind. A request that mixes kinds still depends on the model writing the rest.
- Studio AAA quality is not reached.
- Skate, arena and jungle characters still use built bodies rather than the hosted people.
- Sound was not listened to; no phone or Safari test.
- Repositories were studied in part; none was read in full.

## Sources and rights

- Cars: `mcfletch/blender-vehicles`, CC0, commit `7298506`; its build scripts are not copied into Xroga.
- Night race hero car: "Car Concept", Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0.
- People and their movements: Microsoft Rocketbox, MIT. Poly Haven textures and models: CC0.
- Erosion and agent avoidance are ported from MIT and Apache-2.0 work named in the module headers; nothing is copied
  from GPL, AGPL or unlicensed code.
