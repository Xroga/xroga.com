# Blender and 3D models: hand-over for the computer agent

From the Workspace Batch 6 session, 2026-12-23, for the developer who owns the computer agent. The owner asked that
everything about Blender from the Batch 6 repositories is left to you, and that you test it on your own laptop.
Nothing in the computer agent was changed.

**Not tested in Blender.** It is not installed on the PC this was written on. `touching.mjs` is tested (it is Xroga's own
code from the Workspace); `check_model.py` has never been run. Treat it as a first draft.

Source studied: blender/blender at `fd544825489ae00bc60451a5adcd85de71648eef` (exporter, scripting guides, tests).
Blender is GPL: the facts below are in our own words and no code was copied. Do not paste its code into Xroga. Running
the person's own installed Blender from a script is fine.

## What the agent should be able to do

1. Find the installed Blender and its version, and say plainly when there is none.
2. Write one Python script per model, run it without a window, read its result, mend the cause, run it again.
3. Prove every joint on the final surfaces, export, open the export in an empty file and compare.
4. Say it is done only when that passes. Otherwise name the open joint and the distance.

    blender --background --factory-startup --python-exit-code 1 --python make.py -- --out C:/path/model.glb

`--factory-startup` keeps the person's own settings and add-ons out. `--python-exit-code 1` makes an error in the script
fail the command; without it Blender ends as if all went well. What follows `--` is for the script.

## What breaks models without a word

Found in the exporter and the scripting guides. Each is a rule for the skill and a case for its tests.

| # | What happens | What to do |
|---|---|---|
| 1 | The glTF exporter does **not** apply modifiers by default. Mirrored halves, bevels and arrays are missing in the file | `export_apply=True`. It drops shape keys, so for a face with expressions apply the modifiers yourself |
| 2 | A place read right after it was set is the old one: `matrix_world` is worked out later | `bpy.context.view_layer.update()` before every measurement |
| 3 | `obj.data` is the mesh before modifiers | Measure `obj.evaluated_get(depsgraph)` |
| 4 | A mesh being edited is out of step with `obj.data` | Leave edit mode first, or write the bmesh back |
| 5 | A new object may not get the name asked for (taken, or too long): `Leg` becomes `Leg.001` | Keep the object itself, not its name; check names at the end |
| 6 | Keeping a vertex, bone or list item while its list grows, or across a mode change or undo, crashes Blender | Fetch it again, or keep the index |
| 7 | Operators (`bpy.ops`) work on the selection and fail with "context is incorrect" when there is no window | Make data with `bpy.data` and `bmesh`; where an operator is needed use `context.temp_override` |
| 8 | Python threads crash Blender | One thread |
| 9 | Renaming, hiding or deleting while looping over `bpy.data` or a collection skips items or crashes | Loop over a copy: `list(...)` |
| 10 | `argparse` and others call `sys.exit`, which closes Blender at once | Save first |
| 11 | A path that starts with `//` means "beside the .blend file" and Python does not understand it | `bpy.path.abspath` |
| 12 | A mesh with no faces is left out of the export; only a warning says so | Compare the parts after opening the export |
| 13 | A normal picture plugged in without a Normal Map node is not exported as one; empty pictures are dropped; colours made by procedural nodes are not carried over | Bake procedural colours to a picture; check materials after opening the export |
| 14 | Several pictures feeding one texture: only the first one's settings are kept. A texture may turn only around Z | Bake them together |
| 15 | Area lights and similar are not supported; cameras and lights are not exported unless asked | Do not count on the scene's light in a .glb |
| 16 | More than four bones on a point: the strongest four are kept. A skinned mesh must have its armature as parent | Limit weights to four and normalise before exporting |
| 17 | Mixed interpolation, or keys at different times in one channel, makes the exporter bake the animation | Expect more keys, not different motion; compare the length in seconds |
| 18 | A wrong index in a hand-made mesh does not raise an error | `mesh.validate(verbose=True)` gives True when it had to mend something: treat that as a fault |
| 19 | Blender has Z up, glTF Y up; the exporter turns it and the importer turns it back | Compare sizes after importing, in Blender's axes |

## Building a model that holds together

- One table of measures at the top. Every place is worked out from it: seat height sets the top of the legs. When a joint
  is open, mend the measure, never push the part by eye.
- Each part is a named, closed mesh. Let joined parts overlap by a millimetre or two.
- For printing in one piece join them with a boolean union and check that no edge has other than two faces.
- Apply scale before a bevel, before joining and before a boolean: they work in the object's own measures.
- Moving parts get their origin at the hinge, and are checked at rest and at both ends of the movement.
- Characters: the body as one mesh; hair, eyes and clothes are separate and are checked against the body.
- A scene of several objects has groups on purpose. Name each group and check inside it.

## Files here

- `check_model.py`: checks parts, joints, size and mesh faults, exports, opens the export again and compares. Prints one
  JSON line that begins with `XROGA_MODEL`, and ends with code 1 on any fault.
- `touching.mjs`: the check the Workspace uses in the browser, tested there. It needs no Blender: it compares the surfaces
  of parts, given as triangles, and gives the gap and the move that closes it.

## Skill entry, ready to paste into `backend/src/ai/computerSkills.ts`

```ts
  { id: 'blender-3d', title: 'Making and Checking 3D Models', when: 'blender 3d model mesh render glb gltf stl obj print chair character scene rig animation export',
    body: `Find Blender and its version first; say so when there is none. Work by script, not by clicking: blender --background --factory-startup --python-exit-code 1 --python make.py. Put all measures at the top and work every place out from them. Make parts through bpy.data and bmesh, keep the objects themselves and not their names, one named closed mesh per part, scale applied. Run view_layer.update() before measuring and measure evaluated objects. Prove each joint by comparing surfaces; when one is open mend the measure that caused it. Export with export_apply=True, open the .glb in an empty file, and compare parts, triangles, materials, size and animations. Render one still and look at it. Say it is done only when all of that passes; otherwise name the open joint and the distance.` },
```

## Tests to run on your laptop

1. The kit's chair script: it must pass.
2. The same chair with one leg 2 cm short: it must fail, naming the leg and the gap.
3. A mirrored part with the modifier not applied: exported without `export_apply` it must fail on size or triangles.
4. A part with no faces; two parts with one name; a script with an error in its last line: each must end with code 1.
5. A rigged figure and a two-part hinge: length of the animation and bones kept after opening the export.
