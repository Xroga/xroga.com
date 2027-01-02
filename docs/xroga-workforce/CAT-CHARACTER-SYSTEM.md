# Cat characters

Each role has its own character id. A hired employee keeps it for good, so the same cat always looks the same.

## How they are made

Big soft plush faces with a coloured glow, their own clothes and head tilt, drawn as vectors in code (`CatFace.tsx`, `characters.ts`). They are original drawings for Xroga. The owner's reference pictures set the mood only; none of those characters is copied. There are no image or model files and no 3D library.

- Two families: cat-bots (dark screen face, glowing eyes) and furry cats.
- 32 looks are written by hand; every other role's look is built from its id, so it never changes. A look sets colours, eyes, mouth, ears, markings, accessories, clothes and tilt, and has a vibe shown on the card (Fancy, Spooky, Amazing, Crazy creative, Senior banker, Rockstar, Detective and so on).
- A test fails if two server characters look the same.

## Interaction

Eyes follow the pointer, the cat blinks and bobs, and it smiles when pointed at. With "reduce motion" set, nothing animates and the eyes stay still.

## States

Read only from real records (`states.ts`). The face changes and a small badge appears.

| State | When |
| --- | --- |
| Working | has a task running |
| In review | is reviewing the team's work |
| Planning | leads a project that is being planned |
| Waiting | waiting for an approval or for teammates |
| Just finished | finished a task in the last 10 minutes |
| Celebrating | that task completed a team project |
| Replying | while a chat reply is being written |
| Available, Paused, Retired | nothing running; a paused cat sleeps |

## Office

Team shows the staff in rooms by department, or as a chart of who reports to whom. There is no 3D office.
