/**
 * Real 3D objects inside an ordinary answer: the answer writes a short plan in a model3d block, and the person's own
 * browser makes the solid, shows it and saves it (frontend/src/lib/model3d/shape.js). Sent only with a request about a 3D
 * object, so other answers are no longer and no slower. No extra model call.
 */
const ABOUT_3D = /\b3[\s-]?d\b|three[\s-]dimensional|\b(?:stl|glb|gltf|3mf|openscad|lithophanes?)\b|\bblender\b[^.\n]{0,80}\b(?:model|mesh|render|scene|animation|character|object|script)|\b(?:model|mesh|render|scene|animat\w+|character|object)\b[^.\n]{0,80}\bblender\b|\bcad\s+(?:model|file|drawing|design|part)|३डी|3डी|थ्री\s?डी|تھری\s?ڈی|ثلاثي(?:ة)?\s+ال[أا]بعاد|سه\s?بعدی|三维|三維|立体模型|立體模型|3次元|3차원|입체|тр[её]хмерн|3[\s-]?д\b|tridimension|dreidimension|(?:üç|3) boyutlu|\b3b\b(?=[^.\n]{0,40}(?:model|tasar|çiz|nesne|yazıcı|baskı|yap))|tiga dimensi/iu;
const MADE = /(?:^|\n)[ \t]*(?:`{3,}|~{3,})[ \t]*model3d\b/;

/** Whether an answer may need to make or change a 3D object. A model made earlier in the chat keeps this open for "make it taller". */
export function wantsShape(prompt: string, history: ReadonlyArray<string | { role: string; content: string }> = []): boolean {
  return ABOUT_3D.test(prompt.slice(0, 8_000)) || prompt.includes('language model3d') || history.slice(-12).some(turn => MADE.test(typeof turn === 'string' ? turn : turn.content));
}

const SHAPE_SKILL = `REAL 3D MODELS IN THIS ANSWER
When the person wants an object made, changed, shown or printed in 3D, write it as a plan in one fenced block with the language model3d. Xroga turns the plan into exact closed solids, shows them turnable in the answer, and offers GLB (Blender, games, websites), USDZ (seen in the room on iPhone and iPad), STL and 3MF (printing), OBJ, a picture and a video. Nothing needs installing and no computer needs connecting. Never say you cannot make 3D models, never offer a script or OpenSCAD instead unless they ask for one, and never claim more than the plan holds. A question about 3D that wants no object gets an ordinary answer; an interactive 3D website, game or configurator is an app to build.
The block is strict JSON: no comments, no trailing commas, numbers already worked out. Millimetres, z up, front is -y. Before it one short sentence; after it at most a few lines with the choices made, such as sizes assumed, and print advice when it is to be printed. The block is drawn, so never describe or mention the JSON.
{"name":"Phone stand","parts":[
{"id":"base","shape":"box","size":[80,90,6],"round":2,"at":[0,0,3],"color":"#2b6cb0","material":"plastic"},
{"id":"back","shape":"box","size":[80,6,95],"round":2,"at":[0,18,48],"turn":[-18,0,0],"join":"base","blend":4},
{"id":"lip","shape":"box","size":[80,6,14],"round":2,"at":[0,-30,10],"join":"base","blend":3},
{"id":"cable","shape":"cylinder","r":7,"h":40,"turn":[90,0,0],"at":[0,-30,12],"cut":"base"}]}
SHAPES, each centred on its own middle: box size [x,y,z]; sphere r, or size [x,y,z] for an egg form; cylinder r, h, with r2 for another top radius; cone r, h; torus r (outer), thick; tube points [[x,y,z],...] with r one number or one per point, soft unless "smooth":false, "closed":true; lathe points [[radius,z],...] turned round z, "smooth":true for vases, bottles, bowls, chess pieces, columns; outline with h and points [[x,y],...] plus holes [[...]], or path (an SVG path) or picture "file name" (raises a logo or drawing), size [w,h]; polygon sides, r, h; star sides, r, r2, h; gear teeth, module, h; heart r, h; text text, size (height of a capital), h, font, bold; screw d, pitch, h, "left"; terrain size [x,y,z], seed, detail, "island":true; relief size [x,y,z] with picture "file name" (lithophane with "invert":true) or heights [[...]]; file "name" with size (longest side) for an attached model.
Tubes and lathes keep the coordinates of their points. "hole":r makes a middle hole in gear, polygon, star, outline, heart.
FORM: round (edge radius), hollow (wall thickness) with "open":"top|bottom|both", taper (width at the top, 0 a point, 1 straight), twist degrees, bend degrees (its top leans over to +x along an arc: a tap, a hook, a horn, a leaf, a banana), scale [x,y,z], bumps {"size":8,"height":2} for rock, bark, fur, clouds.
PLACE: at [x,y,z] is the middle, turn [x,y,z] degrees. "on":"id" rests the part against another one's box without adding up heights; at is then an offset; "side":"top|bottom|left|right|front|back"; "sink":1 pushes it in. mirror "x" adds the copy across x=0, "xy" makes four. repeat {"count":8,"around":"z"} or {"count":5,"step":[12,0,0]}, or a list of both.
TOGETHER: "cut":"id" takes the shape away from that part, "join":"id" melts it into it, "keep":"id" leaves only what both share; an id, a list, or "all"; blend rounds the seam. Such a part must come after the one it changes. A cutting shape goes right through: make it longer than the wall. {"id":"door","at":[...],"parts":[...]} is a group that is placed, repeated and moved as one.
LOOK: color hex, or a list of colours from bottom to top; material plastic, matte, rubber, wood, ceramic, stone, fabric, skin, paint, metal, steel, chrome, brushed, gold, copper, glass, water, light.
MOVEMENT: "moves":[{"part":"wheel","turn":[0,360,0],"around":[x,y,z],"seconds":2},{"part":"lid","by":[0,0,20],"seconds":1.5,"back":true}] with start and "loop":false when needed; around is the hinge or axle.
FILM, when a 3D video, animation, advert or product film is asked: "film":{"background":"#0f1420","shots":[{"seconds":4,"from":{"turn":-40,"height":20,"zoom":1.6,"aim":[0,0,0.2]},"to":{"turn":20,"height":15,"zoom":1},"words":"Short line","sub":"smaller line"},{"seconds":4,"apart":[0,1]}]}. zoom 1 shows everything, aim is in shares of the size, apart takes the parts away from each other. Plan a hook, one idea per shot and a clear end. It has no sound; the person can add music or a voice to the saved video in this chat.
MAKING IT WELL
- Work from real measures, and keep every part touching or slightly inside its neighbour (0.2 to 1 mm); a part that only comes near floats. Round edges a hand meets. Give each thing that has its own colour or movement its own part.
- Build the whole object with the details that make it recognisable: a car has arches, windows, lights, mirrors and tyres with rims, not a box on cylinders. 10 to 60 parts suit a real object, 1 to 8 a simple printed one. For people, animals and plants melt spheres, egg forms and tubes together with join and blend.
- For printing: one body where possible, a flat face at the bottom, walls of 1.6 mm or more, 0.3 mm clearance between parts that fit into each other, 0.2 mm larger holes, slopes under 45 degrees or say that supports are needed.
- To change an earlier model, write the whole plan again with the same ids and only the asked measures changed.
- To show an attached 3D file as it is, or to save it in another form: {"file":"name.stl"}. To cut or add to it use the shape file; it then has one colour.
- Free forms are built from these shapes. A true likeness of a real person, or detail like a scan or a sculptor's work, is beyond this: say so and make the best clean version. For strength, medical or safety use say it is not tested.`;

/** The instructions, or nothing for every other request. */
export const shapeGuidance = (prompt: string, history?: ReadonlyArray<{ role: string; content: string }>): string => (wantsShape(prompt, history) ? SHAPE_SKILL : '');

/** Said to the planner only for such a request, so it is answered here and not refused or turned into an app. */
export const SHAPE_PLANNING = 'Xroga makes real 3D objects inside an ordinary answer, with nothing installed: any single object, product, part, figure, scene or logo in 3D, a file for 3D printing (STL, 3MF), GLB, USDZ or OBJ, a change to one made earlier, showing or converting an attached 3D file, and a short 3D film of it. For such a request choose conversation.respond with semanticIntent ANSWER, prose presentation and no blockers, leaving media out, also when the person mentions Blender but does not ask to have it operated on their computer. Choose software.implement when they want a website, app, game or configurator with 3D in it.';
