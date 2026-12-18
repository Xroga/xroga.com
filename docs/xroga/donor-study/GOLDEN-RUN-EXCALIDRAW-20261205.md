# Golden run: Excalidraw red rectangle and blue ellipse (2026-12-05)

The owner watched this run and approved its speed and accuracy as the standard for every canvas editor.

| | Before | After |
|---|---|---|
| Agent wall time | 409-491 s | 152 s (2 min 32 s on screen) |
| Model turns | 29-37 | 10 |
| Result | correct but late | correct, one batch per step, one check |

Causes removed: fractions in pixel fields drawing at the page corner; batch steps refused for spelling (look-only batch, `ref` outside `target`, steps without `tool`);
re-sending already-run steps after a partial failure; zoom keys mid-drawing; recolouring after drawing; clearing everything to fix one shape; unrelated skill and MCP hints.

Guard: `canvas-args.test.ts`, `batch-plan.test.ts`, `task-memory.test.ts`, `skill-triggers.test.ts`. A change that moves this task above about 15 turns is a regression.
