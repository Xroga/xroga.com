// What stays when a task has ended, however it ended. Only tabs Xroga opened itself are ever closed: the person's own tabs (the one the task started in, and the
// ones they shared) stay open, and are only taken out of the task's coloured group. A tab Xroga opened stays when it holds the result (a document or mail, or a page
// where something was sent, deleted or uploaded), when the person has claimed it (pinned), or when it holds typed text that was not sent, which closing would lose.
// The addresses of documents are given back so they can be shown.
export interface TaskTab {
  id: number;
  url: string;
  active: boolean;
  pinned: boolean;
  /** 'agent' is a tab Xroga opened; 'start' and 'user' are the person's own. */
  origin: 'start' | 'user' | 'agent';
  /** Typed text on the page that has not been sent. */
  draft?: boolean;
  /** Something was typed, sent, deleted or uploaded there. */
  kept?: boolean;
}

/** Editors and mail: what a task writes its result into, and what saves itself. */
export const RESULT_DOC = /^https:\/\/(docs\.google\.com\/(spreadsheets|document|presentation)\/|mail\.google\.com\/|outlook\.(live|office)\.com\/|[^/]*\.sharepoint\.com\/|onedrive\.live\.com\/|www\.notion\.so\/|airtable\.com\/)/i;

/** A results page: searching or filtering there makes nothing worth keeping. */
const SEARCH_PAGE = /^https:\/\/([^/]*\.)?(google\.[a-z.]+\/search|bing\.com\/search|duckduckgo\.com\/|search\.yahoo\.com\/|youtube\.com\/results)|[?&](q|query|search|s|k|keyword|search_query)=/i;

/** Tools that put something into a page. A click or a key alone is not one: it is how pages are read through too, and what it sends is caught as a submit. */
const EDITS = new Set(['type', 'set', 'fill_form', 'upload', 'write_grid', 'canvas', 'drag', 'submit_each', 'macro', 'site_action', 'menu_path', 'run_script_console']);

/** Whether a call that worked put something into its page: a page that saves by itself has no submit to catch. */
export function editsPage(tool: string, input: unknown): boolean {
  if (EDITS.has(tool)) return true;
  if (tool !== 'batch') return false;
  const steps = (input as { steps?: Array<{ tool?: unknown; name?: unknown }> } | null | undefined)?.steps;
  return Array.isArray(steps) && steps.some(step => EDITS.has(String(step?.tool ?? step?.name)));
}

export function tidyPlan(tabs: TaskTab[]): { close: number[]; activate?: number; documents: string[] } {
  const result = (t: TaskTab) => RESULT_DOC.test(t.url) || (!!t.kept && !SEARCH_PAGE.test(t.url));
  const close = tabs.filter(t => t.origin === 'agent' && !t.pinned && !t.draft && !result(t));
  // The view goes back to where the task was asked from when the tab in front is one of those that go.
  const home = tabs.find(t => t.origin === 'start') ?? tabs.find(t => t.origin === 'user');
  const activate = close.some(t => t.active) ? home?.id : undefined;
  return { close: close.map(t => t.id), documents: tabs.filter(t => t.origin === 'agent' && RESULT_DOC.test(t.url)).map(t => t.url), ...(activate === undefined ? {} : { activate }) };
}
