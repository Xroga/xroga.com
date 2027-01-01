# Handover: Xroga Builder mode game and creative engine (1 January 2027)

For the next Claude Code developer. You start with no history: read this first, then `AGENTS.md` (its rules are mandatory).

## 1. Your job

Make Xroga's Builder mode a universal, AAA-level game and creative studio. A person types one prompt and gets a finished,
rich, playable game (or film, animation, 3D scene, showpiece website) in the browser, on an ordinary laptop, for any genre,
any art style and any language. Later prompts improve it without breaking it.

The owner's rating of Xroga's own output on 30 December was **about 40-50% of the target**. Much was built since, but the
new work has **not been judged in real Workspace builds**. That is the first thing to do.

## 2. Quality bar to match

Compare renders with reference frames (the owner has them in a private zip) and check these:

- **Dense world:** layered vegetation, rocks, props, decals, people, traffic. Never an empty flat ground.
- **Light and air:** warm directional light, sun shafts, fog depth, haze and bloom, soft shadows, ambient occlusion,
  one colour grade per world, wet or rough-varied PBR surfaces.
- **Water and sky:** see-through shallows, shore foam, real reflections, big skies, aurora, snow, rain.
- **First person:** detailed hands, weapon or handlebars with working gauges, camera shake, motion blur, sense of speed.
- **HUD made for that game:** combo score, minimap, ammo, health, key prompts, title card.
- **Creatures and people:** clean silhouette, correct surface per family (coat, hide, scales, feathers; never fur on
  everything), eyes, hair, cloth, posed and animated.
- **Effects:** trail ribbons, sparks, debris, smoke, particles tied to actions.
- **Film:** write the story and shot list first, lock a character sheet, one idea per beat, cut between wide, follow,
  detail and close-up, review every take frame by frame.

Reference types: wet industrial-deck shooter, ruined castle with god rays, dogs with fur in a meadow with a pond, dragon
flight through a mossy forest, lava boss fight, snow island with aurora, autumn samurai, rainy city street, motocross,
flying carpet over water, skateboard with trick combos, jungle dinosaur shooter.

Accept a result only when you have **seen it and played it**. A build that compiles, or a title screen that loads, is not
done. Also measure frame rate and load time, on mains power.

Known weak spots: cube-like leaf clumps and flat foliage cards up close, boxy stairs and props, stiff people with weak
faces, no crowds, empty far distance, unreadable creatures, lion, tiger and shark shapes, overlapping HUD.

## 3. How the engine is put together

| Part | Where |
|---|---|
| Model steps, prompts, art-director look-over | `backend/src/ai/browserBuilderStep.ts` |
| Skills the planner can choose | `backend/src/ai/builderSkills.ts` |
| Ready game kits the model can call (what each does, its limit) | `backend/src/ai/builderGameKits.ts` |
| Skill index of public skills (916) | `backend/src/data/skills.json` |
| Server route | `backend/src/routes/browserBuilder.ts` |
| Build loop, self-look, repairs | `frontend/src/lib/browserBuilder/loop.ts` |
| Running and checking the page | `runner.ts`, `programs.ts`, `browserCheck.ts` |
| Modules written into a user's project | `frontend/src/lib/browserBuilder/helpers*.ts` |
| Game engine source (about 40,000 lines) | `frontend/src/lib/game/` |
| Film engine | `frontend/src/lib/film/` |
| Website scenes and effects | `frontend/src/lib/site/` |
| Download of real 3D models to the user's computer | `frontend/src/lib/models/` |

Edit the sources in `lib/game`, then regenerate the packed helper files with `node scripts/xroga/write-shape-helper.mjs`
(film: `write-film-helper.mjs`; wildlife, weather, geology, plants: `vendor-*.mjs`). Never edit a generated helper by hand.

What the engine has, by file in `lib/game`:

- **Whole worlds or games:** `openworld`, `city`, `quarter`, `jungle`, `interior`, `colony`, `arena`, `ocean`, `dunes`,
  `canyon`, `space`, `nightdrive`, `skate`, `platform2d`, `runner3d`, `shooter`, `fighter`, `supercar`.
- **Land and nature:** `worldplan`, `world`, `terrain`, `landscape`, `terraform`, `flora`, `lush`, `plantkit`,
  `geologykit`, `weatherkit`, `wildlifekit` (329 animals), `atmosphere`, `daysky`.
- **Creatures and people:** `beasts`, `creatures`, `animals`, `animalkit`, `sculpted`, `humans`, `figures`, `face`,
  `rig`, `rigged`, `mocap`, `motion`, `puppet` (2D bones), `crowd3d`.
- **Look:** `realism`, `real`, `look`, `toonlook`, `fidelity`, `mirror`, `volume`, `mesh`, `nodes`, `clay`, `inspect`.
- **Play and physics:** `physics`, `jolt`, `play`, `combat`, `damage`, `fracture`, `brain`, `vehicle`, `ride`, `traffic`,
  `roadnet`, `road3d`, `wayfinding`.
- **Sound and film feel:** `sfx`, `sonic`, `speech`, `phonemes`, `sing`, `cinema`, `effects`, `trail`.

Also built: modelling a figure from one picture, auto-rigging two-legged and four-legged models, path-traced stills,
recording 3D films with sound, narration voices, written songs.

## 4. Repositories studied

- `docs/xroga/donor-study/creative-video-repos-20261230.md`: the owner's 14 game and 20 film repositories, what was added
  from each. 36 were cloned; **many have only been skimmed**.
- `docs/xroga/donor-study/creative-capability-table-20261230.md`: capability by capability, built or not.
- `docs/xroga/oss-capability-ledger.json`: 89 entries with licence and state.
- Other records in `docs/xroga/donor-study/` (overnight reports, computer-agent study).
- Main sources used: three.js, awesome-gamedev-agent-skills (Apache), Claude-Code-Game-Studios (MIT), material-maker
  (MIT), rigby2d, jsfxr, kokoro, Depth Anything V2 Small, three-gpu-pathtracer (MIT), animaJS, AllWeatherJS, Jolt,
  MPFB2 and MakeHuman assets (CC0 assets), CC BY animal models.

"Cloned" or "listed" does not mean "built". Check the table before claiming a capability.

**Licences:** copy only permissive code, keep its credits. For GPL, AGPL, custom or no licence, write Xroga's own version.
Three skills are marked non-commercial and should be removed or replaced (owner has not yet said yes):
`deepspot-m`, `what-if-oracle`, `vscode-extension-guide-en`.

## 5. Recent state

- Everything described here is on `main`. Website and API ran `main` code on 1 January.
- PR 1123 (`claude/funny-euler-320c2d`) is the game engine branch; its code reached `main`, the rest is record files.
- Recent additions: rich website scenes, real photographs, a studio car stage, asking again when a build reply is only a
  plan, remembering repairs for later builds, screen-fit checks, searching for libraries before motion and effects work.
- Other developers release often. **Before any release, check the live API release id and the live website commit, and
  merge them.** Some live releases came from branches that are not in `main` for a while.

## 6. Open problems, in order

1. Real Workspace builds on very different prompts (games in several genres and styles, a film, a showpiece website).
   Screenshot, play, record what is weak, fix the engine, repeat.
2. Performance: a heavy game once ran at about 3 fps on Intel Iris Xe. Causes fixed: fur as whole shell copies, a pond
   mirroring the scene every frame, auto-resolution ignoring very slow frames. Still open: about 40 ms a frame with all
   meshes hidden (suspect post effects and cloth), about 70 s to build procedural animals.
3. Hero animals: use the downloaded rigged CC BY models (22 files, about 52 MB shrunk) in the rigged-model loader with
   credit; they are not hosted yet. Keep procedural creatures for invented ones.
4. Characters: wire realistic rigged people (MPFB2) further; faces, hair and outfits are still weak.
5. Open the kits so the model can read, change and mix them; today it sees one description line per kit. Agreed with the
   owner as a direction.
6. Staged specialist sub-agents (map, detail, character), each checking its own work with pictures and short playtests.
   Agreed as a direction, not built.
7. Any-body rigging beyond two and four legs, volumetric smoke, crowds, street life, close-up rocks and foliage.

## 7. Rules that matter

- The model is DeepSeek V4.1 Flash (1214) through Zurelay. Do not propose replacing it; raise quality around it.
- No topic or keyword scripting, no fixed look. The prompt decides style and scope.
- No quality cut to save time or cost. No paid model services, user tokens, accounts or user graphics card.
- Never write "done" without seeing the result. Say what was not checked.
- Run backend tests with the model key unset, or they call the real model:
  `env -u ZURELAY_API_KEY NODE_ENV=test npx tsx --experimental-test-module-mocks --test "src/ai/builder*.test.ts" "src/ai/browserBuilder*.test.ts"`
- Type checks: `npx tsc --noEmit -p backend` and `npx tsc --noEmit -p frontend`.
- Several files are stored with CRLF line endings (`builderSkills.ts`, `browserBuilderStep.ts`): after a merge, search
  for conflict markers before committing.
