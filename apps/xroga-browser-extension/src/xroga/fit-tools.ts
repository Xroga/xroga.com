// Holds a model request's tool list to what the server accepts (64 per request) by dropping the tools a task needs LEAST, never by position: cutting the list
// at its first N entries silently removed tools that sit late in it (the image maker, the document maker, file saving) and sent the model improvising on other
// websites. Nothing here is lost for good: a dropped tool's job is still reachable (plugin_read / plugin_act, find_skill, http_get).

export const SERVER_TOOL_LIMIT = 64;

/** Dropped first, in this order: specialised or developer tools most runs never call. Everything not listed is kept. */
const DROP_FIRST = [
  'record_demo', 'export_workflow', 'known_sites', 'site_map', 'site_scan', 'lighthouse', 'run_repository', 'change_repository', 'python_repl',
  'plugin_chain', 'plugin_connect', 'plugin_action_search', 'transcribe', 'chapters', 'media', 'convert_media', 'record_screen', 'webmcp', 'knowledge',
  'macro', 'find_free_times', 'parse_screen', 'find_image', 'find_color', 'ocr', 'save_skill', 'table', 'data_ops', 'browser_data', 'delegate', 'mcp',
] as const;

function nameOf(tool: unknown): string {
  const t = tool as { name?: unknown; function?: { name?: unknown } } | null;
  return String(t?.function?.name ?? t?.name ?? '');
}

/** The list itself when it fits; otherwise the same list, in the same order, without the least-needed tools until it fits. */
export function fitTools<T>(tools: readonly T[], limit = SERVER_TOOL_LIMIT): T[] {
  if (tools.length <= limit) return [...tools];
  const drop = new Set<string>();
  let over = tools.length - limit;
  for (const name of DROP_FIRST) {
    if (over <= 0) break;
    if (tools.some(t => nameOf(t) === name)) { drop.add(name); over--; }
  }
  const kept = tools.filter(t => !drop.has(nameOf(t)));
  // Still over (an unusually long list of app tools): the tail goes, so the built-ins and the first tools keep their place.
  return kept.slice(0, limit);
}
