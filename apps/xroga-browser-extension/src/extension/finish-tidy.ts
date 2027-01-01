// What stays when a task has ended, however it ended. Only tabs Xroga opened itself are ever closed: the person's own tabs (the one the task started in, and the
// ones they shared) stay open, and are only taken out of the task's coloured group. A tab Xroga opened stays only when the person has claimed it (pinned) or it holds
// typed text that was not sent, which closing would lose. Documents the task wrote into are saved by their own editors; their addresses are given back so they can be shown.
export interface TaskTab {
  id: number;
  url: string;
  active: boolean;
  pinned: boolean;
  /** 'agent' is a tab Xroga opened; 'start' and 'user' are the person's own. */
  origin: 'start' | 'user' | 'agent';
  /** Typed text on the page that has not been sent. */
  draft?: boolean;
}

/** Editors and mail: what a task writes its result into, and what saves itself. */
export const RESULT_DOC = /^https:\/\/(docs\.google\.com\/(spreadsheets|document|presentation)\/|mail\.google\.com\/|outlook\.(live|office)\.com\/|[^/]*\.sharepoint\.com\/|onedrive\.live\.com\/|www\.notion\.so\/|airtable\.com\/)/i;

export function tidyPlan(tabs: TaskTab[]): { close: number[]; activate?: number; documents: string[] } {
  const close = tabs.filter(t => t.origin === 'agent' && !t.pinned && !t.draft);
  // The view goes back to where the task was asked from when the tab in front is one of those that go.
  const home = tabs.find(t => t.origin === 'start') ?? tabs.find(t => t.origin === 'user');
  const activate = close.some(t => t.active) ? home?.id : undefined;
  return { close: close.map(t => t.id), documents: close.filter(t => RESULT_DOC.test(t.url)).map(t => t.url), ...(activate === undefined ? {} : { activate }) };
}
