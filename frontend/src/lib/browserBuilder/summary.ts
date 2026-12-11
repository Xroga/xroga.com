import type { BuildSession } from './loop';

const bullets = (items: readonly string[]) => items.map((item) => `- ${item.replace(/\n+/g, ' ')}`).join('\n');
// The same icon marks every Xroga answer is written with, so this is drawn like one.
const part = (mark: string, title: string, items: readonly string[]) => (items.length ? `### {${mark}} ${title}\n${bullets(items)}` : '');

/**
 * What the person is told when a build stops: what was made, what was tried, and what was not. Written from the
 * session itself, so it is there even when the model wrote no words of its own, and claims nothing untried.
 */
export function buildSummary(session: BuildSession): string {
  const changed = Object.keys(session.files).filter((name) => session.base?.[name] !== session.files[name]);
  if (!changed.length) return '';
  const failures = session.check?.failures ?? [];
  const finished = session.status === 'done' && !failures.length;
  const files = `${changed.length} ${changed.length === 1 ? 'file' : 'files'}`;
  const verb = session.base ? 'Updated' : 'Built';
  // A lead-in such as "Here are the files:" was written before the work, so it does not report on it.
  const said = session.report?.trim() ?? '';
  const own = said.endsWith(':') ? '' : said;
  const opening = own
    || (finished ? `**${verb} ${files}** for your request.` : `**Partly done.** ${verb} ${files}, but the work is not finished.`);
  const steps = session.plan.filter((step) => step.id !== 'check');
  return [
    opening,
    // The model's own words already say what was made; the plan stands in when it said nothing.
    own ? '' : part('hammer blue', finished ? 'What was done' : 'Done so far', steps.filter((step) => finished || step.status === 'done').map((step) => step.title)),
    finished ? '' : part('list-todo orange', 'Not done yet', steps.filter((step) => step.status !== 'done').map((step) => step.title)),
    part('circle-check green', 'Tested', session.check?.checked ?? []),
    part('triangle-alert red', 'Problems left', failures),
    part('info violet', 'Not checked', session.check?.unchecked ?? []),
    finished ? '' : 'Send a message to carry on from these files.',
  ].filter(Boolean).join('\n\n');
}
