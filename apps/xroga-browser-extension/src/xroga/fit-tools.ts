import { capabilityEntries, matchCapabilities } from '@src/agent/capability-router';
// Holds a model request's tool list to what the server accepts (64 per request) by dropping the tools a task needs LEAST, never by position: cutting the list
// at its first N entries silently removed tools that sit late in it (the image maker, the document maker, file saving) and sent the model improvising on other
// websites. Nothing here is lost for good: a dropped tool's job is still reachable (plugin_read / plugin_act, find_skill, http_get).

export const SERVER_TOOL_LIMIT = 64;

/**
 * Never trimmed: a connected app works only with all of them. The server runs a change only for a tool that plugin_action_search listed,
 * so dropping the search while keeping plugin_act made every write fail while reads kept working (seen live 2026-12-29).
 */
export const CONNECTED_APP_TOOLS = ['plugin_search', 'plugin_read', 'plugin_action_search', 'plugin_act', 'plugin_chain', 'plugin_connect'] as const;

/** Dropped first, in this order: specialised or developer tools most runs never call. Everything not listed is kept. */
const DROP_FIRST = [
  'record_demo', 'export_workflow', 'known_sites', 'page_changes', 'site_map', 'site_scan', 'lighthouse', 'run_repository', 'change_repository', 'python_repl',
  'transcribe', 'chapters', 'media', 'convert_media', 'record_screen', 'webmcp', 'knowledge',
  'macro', 'find_free_times', 'parse_screen', 'find_image', 'find_color', 'ocr', 'save_skill', 'table', 'data_ops', 'sheets_requests', 'sheet_guard', 'browser_data', 'delegate', 'mcp',
] as const;

/** The tools this request fits (the capability router's reading of it), so a trim never removes what the request is about. */
export function protectedFor(request: string, tools: readonly unknown[]): Set<string> {
  const like = tools.map(t => {
    const x = t as { name?: unknown; description?: unknown; function?: { name?: unknown; description?: unknown } } | null;
    return { name: String(x?.function?.name ?? x?.name ?? ''), description: String(x?.function?.description ?? x?.description ?? '') };
  });
  const hits = matchCapabilities(request, capabilityEntries(like), { limit: 6 });
  return new Set(hits.map(h => h.call.split(' ')[0]!));
}

function nameOf(tool: unknown): string {
  const t = tool as { name?: unknown; function?: { name?: unknown } } | null;
  return String(t?.function?.name ?? t?.name ?? '');
}

/** The list itself when it fits; otherwise the same list, in the same order, without the least-needed tools until it fits. */
export function fitTools<T>(tools: readonly T[], limit = SERVER_TOOL_LIMIT, protect: ReadonlySet<string> = new Set()): T[] {
  if (tools.length <= limit) return [...tools];
  protect = new Set([...protect, ...CONNECTED_APP_TOOLS]);
  const drop = new Set<string>();
  let over = tools.length - limit;
  for (const name of DROP_FIRST) {
    if (over <= 0) break;
    // A tool this request fits is never the one dropped: the list is trimmed by what the request needs, not by a fixed order.
    if (protect.has(name)) continue;
    if (tools.some(t => nameOf(t) === name)) { drop.add(name); over--; }
  }
  const kept = tools.filter(t => !drop.has(nameOf(t)));
  // Still over (an unusually long list of app tools): the tail goes, so the built-ins and the first tools keep their place.
  if (kept.length <= limit) return kept;
  // Cut from the tail, skipping what this request fits.
  let cut = kept.length - limit;
  const out: T[] = [];
  for (let i = kept.length - 1; i >= 0; i--) {
    if (cut > 0 && !protect.has(nameOf(kept[i]))) { cut--; continue; }
    out.unshift(kept[i]!);
  }
  return out;
}
