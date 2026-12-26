# 3D models for the computer agent, with or without Blender

From the Batch 6 session. No computer agent file was changed: this is what its developer has to connect.

## What is ready

`node scripts/xroga/make-shape.mjs plan.json out.glb out.stl out.3mf out.obj` makes real, closed 3D files from a short JSON plan.
It needs Node 18 or newer and nothing else. `node scripts/xroga/make-shape.mjs --standalone make-shape.mjs` writes the
same tool as one file that can be put on the person's computer. It is the engine the chat and Builder use
(`frontend/src/lib/model3d/shape.js`), so one plan gives the same object everywhere.

- The plan's words are in `SHAPE_SKILL` in `backend/src/ai/shapeSkill.ts` (sizes in millimetres, z up).
- It prints one line of JSON: size, volume, triangles, `openEdges` for each part and `notes` (what could not be made).
- Exit code 0: every part is closed. 1: a part has an opening, or the plan could not be made. 2: wrong use.
- `text`, `picture` and `file` shapes need a browser; here each gives a note instead. Use the chat for them.

## To connect

1. Add a skill to `computerSkills.ts` that is chosen for 3D, STL, GLB, printing and Blender requests. Suggested body:

   > For one object, part or figure write a plan and make the files with the make-shape tool; look at `notes` and `openEdges`
   > before saying it is done. Use Blender only when it is installed and the request needs it: sculpting, simulation, hair,
   > a rendered film with its light, or a file the person already has as .blend. Then import the .glb the tool made and go on from there.

2. Put the standalone file where the agent's tools can run it. It asks for no network and no rights beyond reading the
   plan and writing the named files.
3. To go on in Blender: `blender --background --python import_glb.py -- out.glb out.blend` (beside this file).

## Tested

The tool was run here on three plans (car, phone stand, desk fan): every part closed, the files read back by Xroga's own
readers with the same measures. **`import_glb.py` was not run: Blender is not installed here.** The agent itself was not tried.
