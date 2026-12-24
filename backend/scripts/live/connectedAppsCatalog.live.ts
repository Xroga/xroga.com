// Live check of Xroga Connect's public catalog through Xroga's own client (no user accounts, no user data).
// Run from backend/: tsx scripts/live/connectedAppsCatalog.live.ts <path-to-env-file> [out.json]
// Needs COMPOSIO_API_KEY in that env file. Missing key = BLOCKED, never a pass.
import fs from 'node:fs';

const [envPath, outPath] = process.argv.slice(2);
const env = envPath && fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const key = env.match(/^COMPOSIO_API_KEY=(.*)$/m)?.[1]?.trim();
if (!key) { console.log(JSON.stringify({ state: 'BLOCKED', reason: 'COMPOSIO_API_KEY missing' })); process.exit(2); }
process.env.COMPOSIO_API_KEY = key;

const client = await import('../../src/services/integrations/composioClient.js');
const TOP_APPS = ['gmail', 'googlecalendar', 'googledrive', 'googlesheets', 'slack', 'github', 'notion', 'linear', 'hubspot', 'jira'];

type Row = { app: string; ok: boolean; name?: string; auth?: string[]; tools?: number; reads?: number; writes?: number; destructive?: number; detailTool?: string; detailHasSchema?: boolean; triggers?: number; ms: number; error?: string };
const started = Date.now();
const rows: Row[] = await Promise.all(TOP_APPS.map(async app => {
  const t = Date.now();
  try {
    const [toolkit, firstPage, triggers] = await Promise.all([
      client.getComposioCatalogToolkit(app),
      client.listComposioCatalogTools(app, { limit: 50 }),
      client.listComposioTriggerTypes(app, { limit: 50 }).catch(() => ({ items: [], totalItems: 0 })),
    ]);
    const tools = [...firstPage.items];
    let cursor = firstPage.nextCursor;
    while (cursor) { const page = await client.listComposioCatalogTools(app, { limit: 50, cursor }); tools.push(...page.items); cursor = page.nextCursor; }
    const risk = (tool: { slug: string; tags?: string[]; risk?: string }) => tool.risk ?? client.classifyComposioToolRisk(tool.slug, tool.tags ?? []);
    const readTool = tools.find(tool => risk(tool) === 'read') ?? tools[0];
    const detail = readTool ? await client.getComposioToolDetails(readTool.slug) : undefined;
    return { app, ok: tools.length > 0, name: toolkit.name, auth: toolkit.authSchemes, tools: tools.length,
      reads: tools.filter(tool => risk(tool) === 'read').length, writes: tools.filter(tool => risk(tool) === 'write').length,
      destructive: tools.filter(tool => risk(tool) === 'destructive').length, detailTool: detail?.slug,
      detailHasSchema: Boolean(detail?.inputSchema && Object.keys(detail.inputSchema).length), triggers: triggers.totalItems ?? triggers.items.length, ms: Date.now() - t };
  } catch (error) { return { app, ok: false, ms: Date.now() - t, error: (error as Error)?.message?.slice(0, 200) }; }
}));

// The whole catalog, every page, so no app is hidden behind a page limit.
let catalogCount = 0, pages = 0, catalogError: string | undefined;
try { let cursor: string | undefined; do { const page = await client.listComposioCatalog({ limit: 250, cursor }); catalogCount += page.items.length; pages++; cursor = page.nextCursor; } while (cursor && pages < 40); }
catch (error) { catalogError = (error as Error)?.message?.slice(0, 200); }
let categories = 0; try { categories = (await client.listComposioCatalogCategories()).length; } catch { /* reported as 0 */ }

const result = { state: rows.every(row => row.ok) && !catalogError ? 'PASS' : 'FAIL', at: new Date().toISOString(), totalMs: Date.now() - started,
  catalog: { apps: catalogCount, pages, categories, error: catalogError }, apps: rows };
console.log(JSON.stringify(result, null, 2));
if (outPath) fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
process.exit(result.state === 'PASS' ? 0 : 1);
