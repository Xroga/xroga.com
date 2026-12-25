# Batch 2: code read of Appsmith, ToolJet, Budibase (2026-12-13)

Ideas only; nothing copied (ToolJet AGPL, Budibase GPL, Appsmith Apache).

## Read
- Appsmith: `WidgetQueryGenerators/PostgreSQL/index.ts` (whole), outline and cycle handling of `workers/common/DataTreeEvaluator/index.ts` (not all 2,119 lines).
- ToolJet: `AppBuilder/_stores/slices/DependencyClass.js` (whole).
- Budibase: `backend-core/src/security/permissions.ts` (whole), the automation step list, input coercion in `automations/automationUtils.ts` (first part).
- Not read: the rest of the three repositories.

## Taken
- New build check (`browserBuilder/guards.ts`): a value pasted into a SQL statement is a problem to repair. Appsmith's generated queries do this; a built app must not.
- records-and-admin skill: page plus total from one query shape, allow-listed sort column, parameters, never write the key, derived values computed one way with no cycles.
- teams-and-api-access skill: ordered permission levels checked on every server call; typed conversion of form and automation input.

## Still open
- No in-house browser runtime to replace WebContainer beyond the existing Express, Flask and FastAPI preview.
- Live end-to-end check of each batch 2 idea.
