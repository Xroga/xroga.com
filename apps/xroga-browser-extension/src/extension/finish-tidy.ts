// What stays when a task has succeeded. Only tabs Xroga opened itself are ever closed: the person's own tabs (the one the task started in, and the ones they shared)
// stay open, and are only taken out of the task's coloured group. Where the result was written into a document, that document stays and Xroga's other tabs go.
// Where there is no such document, the tab the person is looking at and every page the summary names stay.
export interface TaskTab {
  id: number;
  url: string;
  active: boolean;
  pinned: boolean;
  /** 'agent' is a tab Xroga opened; 'start' and 'user' are the person's own. */
  origin: 'start' | 'user' | 'agent';
}

/** Editors and mail: what a task writes its result into. */
const RESULT_DOC = /^https:\/\/(docs\.google\.com\/(spreadsheets|document|presentation)\/|mail\.google\.com\/|outlook\.(live|office)\.com\/|[^/]*\.sharepoint\.com\/|onedrive\.live\.com\/|www\.notion\.so\/|airtable\.com\/)/i;

const named = (url: string, summary: string): boolean => {
  const bare = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  return bare.length > 3 && summary.includes(bare);
};

export function tidyPlan(tabs: TaskTab[], summary: string): { close: number[]; activate?: number } {
  const documents = tabs.filter(t => RESULT_DOC.test(t.url));
  const keep = (t: TaskTab) =>
    t.origin !== 'agent' || t.pinned || RESULT_DOC.test(t.url) || named(t.url, summary) || (documents.length === 0 && t.active);
  const close = tabs.filter(t => !keep(t));
  // The view moves to the result when the tab in front is one of those that go.
  const activate = close.some(t => t.active) ? documents[documents.length - 1]?.id : undefined;
  return { close: close.map(t => t.id), ...(activate === undefined ? {} : { activate }) };
}
