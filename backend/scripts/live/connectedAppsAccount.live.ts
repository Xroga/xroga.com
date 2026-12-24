// Live read test on ONE owner's own connected apps, through Xroga's own client (search -> read, parallel, chained).
// Run from backend/: tsx scripts/live/connectedAppsAccount.live.ts <env-file> <owner-user-uuid> [out.json]
// Reads only. Prints counts and shapes, never the owner's content. Missing key or owner = BLOCKED.
import fs from 'node:fs';

const [envPath, ownerId, outPath] = process.argv.slice(2);
const env = envPath && fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const key = env.match(/^COMPOSIO_API_KEY=(.*)$/m)?.[1]?.trim();
if (!key || !ownerId) { console.log(JSON.stringify({ state: 'BLOCKED', reason: !key ? 'COMPOSIO_API_KEY missing' : 'owner id missing' })); process.exit(2); }
process.env.COMPOSIO_API_KEY = key;

const { createTenantContext } = await import('../../src/security/tenantContext.js');
const client = await import('../../src/services/integrations/composioClient.js');
const actor = createTenantContext({ userId: ownerId, via: 'persisted_owner' });

const shape = (value: unknown): string => Array.isArray(value) ? `array(${value.length})` : value && typeof value === 'object' ? `object{${Object.keys(value).slice(0, 8).join(',')}}` : typeof value;
const required = (tool: { inputSchema?: Record<string, unknown> }) => Array.isArray((tool.inputSchema as { required?: unknown })?.required) ? (tool.inputSchema as { required: string[] }).required : [];
const findValue = (value: unknown, names: string[], depth = 0): string | undefined => {
  if (!value || typeof value !== 'object' || depth > 6) return undefined;
  for (const [k, v] of Object.entries(value)) { if (names.includes(k) && typeof v === 'string' && v) return v; const nested = findValue(v, names, depth + 1); if (nested) return nested; }
  return undefined;
};
const step = async <T>(name: string, run: () => Promise<T>) => { const t = Date.now(); try { const value = await run(); return { name, ok: true, ms: Date.now() - t, value }; } catch (error) { const e = error as { message?: string; code?: string }; return { name, ok: false, ms: Date.now() - t, error: `${e.code ?? ''} ${e.message ?? String(error)}`.trim().slice(0, 240) }; } };

const report: Record<string, unknown> = { at: new Date().toISOString(), owner: ownerId.slice(0, 8) + '…' };
const session = await step('create read session', () => client.createReadOnlyComposioSession(ownerId, actor));
report.session = { ok: session.ok, ms: session.ms, error: session.error };
if (!session.ok || !session.value) { console.log(JSON.stringify({ state: 'FAIL', ...report }, null, 2)); process.exit(1); }
const sessionId = session.value.session_id;

const connected = await step('list connected apps', () => client.listConnectedComposioToolkits(ownerId, { sessionId, mode: 'read' }, actor));
report.connected = connected.ok ? (connected.value as Array<{ toolkit: string }>).map(item => item.toolkit) : connected.error;

// A plain-language request per app, long on purpose (no length gate), naming the app the way a person would.
const longContext = 'I am preparing the weekly review for the team and want to double-check everything before the meeting. '.repeat(8);
const requests: Record<string, string> = {
  googlesheets: `${longContext}Please list my Google Sheets spreadsheets so I can pick the right one.`,
  googledocs: `${longContext}Please find my Google Docs documents so I can see what is there.`,
  canva_mcp: `${longContext}Please list my Canva designs.`,
  gmail: `${longContext}Please check my Gmail inbox for the latest emails.`,
  googlecalendar: `${longContext}Please read my Google Calendar events for this week.`,
  slack: `${longContext}Please list my Slack channels.`,
  notion: `${longContext}Please search my Notion pages.`,
  github: `${longContext}Please list my GitHub repositories.`,
  hubspot: `${longContext}Please list my HubSpot contacts.`,
  linear: `${longContext}Please list my Linear issues.`,
  googledrive: `${longContext}Please list my Google Drive files.`,
  jira: `${longContext}Please list my Jira issues.`,
};
const apps = (Array.isArray(connected.value) ? (connected.value as Array<{ toolkit: string }>).map(item => item.toolkit) : []).filter(app => requests[app]);

// Every app at the same time: search, then the first read tool that needs no arguments, then a chained read using an id from the first.
const started = Date.now();
const perApp = await Promise.all(apps.map(async app => {
  const search = await step('search', () => client.searchComposioTools(ownerId, { query: requests[app], sessionId, mode: 'read' }, actor));
  const result = search.value as Awaited<ReturnType<typeof client.searchComposioTools>> | undefined;
  const tools = (result?.tools ?? []).filter(tool => tool.toolkit === app && tool.risk === 'read');
  const row: Record<string, unknown> = { app, search: { ok: search.ok, ms: search.ms, error: search.error, readTools: tools.length, named: result?.explicitlyRequestedToolkit, guidance: Boolean(result?.guidance), skill: Boolean(result?.skill) } };
  const first = tools.find(tool => required(tool).length === 0);
  if (!first) { row.read = { ok: false, error: 'no read tool without required arguments in the search result', tools: tools.map(tool => tool.slug).slice(0, 8) }; return row; }
  const read = await step('read', () => client.executeComposioReadTool(ownerId, { sessionId, useCase: requests[app], toolSlug: first.slug, arguments: {}, tenantContext: actor }));
  const data = (read.value as { data?: unknown; error?: string } | undefined);
  row.read = { tool: first.slug, ok: read.ok && !data?.error, ms: read.ms, error: read.error ?? data?.error?.slice(0, 200), data: shape(data?.data) };
  const id = findValue(data?.data, ['spreadsheetId', 'spreadsheet_id', 'documentId', 'document_id', 'id']);
  const follow = tools.find(tool => tool.slug !== first.slug && required(tool).length === 1 && /(id)$/i.test(required(tool)[0]));
  if (id && follow) {
    const chained = await step('chained read', () => client.executeComposioReadTool(ownerId, { sessionId, useCase: requests[app], toolSlug: follow.slug, arguments: { [required(follow)[0]]: id }, tenantContext: actor }));
    const chainedData = chained.value as { data?: unknown; error?: string } | undefined;
    row.chained = { tool: follow.slug, ok: chained.ok && !chainedData?.error, ms: chained.ms, error: chained.error ?? chainedData?.error?.slice(0, 200), data: shape(chainedData?.data) };
  }
  return row;
}));
report.parallelMs = Date.now() - started;
report.apps = perApp;

// The read capability must refuse a change even when asked directly.
const blocked = await step('mutation refused', () => client.executeComposioReadTool(ownerId, { sessionId, useCase: 'delete it', toolSlug: 'GOOGLESHEETS_DELETE_SHEET', arguments: {}, tenantContext: actor }));
report.mutationRefused = !blocked.ok && /MUTATION_BLOCKED|not available/i.test(blocked.error ?? '');

const allReadsOk = perApp.length > 0 && perApp.every(row => (row.read as { ok?: boolean })?.ok);
const result = { state: allReadsOk && report.mutationRefused ? 'PASS' : 'FAIL', ...report };
console.log(JSON.stringify(result, null, 2));
if (outPath) fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
process.exit(result.state === 'PASS' ? 0 : 1);
