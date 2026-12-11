import type { BuildSession } from './loop';

const bullets = (items: readonly string[]) => items.map((item) => `- ${item.replace(/\n+/g, ' ')}`).join('\n');
// The same icon marks every Xroga answer is written with, so this is drawn like one.
const part = (mark: string, title: string, items: readonly string[]) => (items.length ? `### {${mark}} ${title}\n${bullets(items)}` : '');

/** What a project is made with, read from its files. Names are written plainly so their logos are drawn. */
const MADE_WITH: ReadonlyArray<[RegExp, string]> = [[/\.(tsx|jsx)$/i, 'React'], [/\.tsx?$/i, 'TypeScript'], [/\.(m?js|jsx)$/i, 'JavaScript'], [/\.py$/i, 'Python'], [/\.html?$/i, 'HTML'], [/\.css$/i, 'CSS'], [/\.sql$/i, 'Supabase'], [/\.php$/i, 'PHP']];

/** The headline figures, as the stat tiles every answer uses. */
function figures(session: BuildSession, changed: readonly string[]): string {
  const lines = changed.reduce((sum, name) => sum + (session.files[name]?.replace(/\n$/, '').split('\n').length ?? 0), 0);
  const failures = new Set((session.check?.failures ?? []).map(inPlainWords)).size;
  const passed = session.check?.checked.length ?? 0;
  return ['```stats', `{files blue} Files: ${changed.length}`, `{code violet} Lines of code: ${lines.toLocaleString('en-US')}`,
    ...(session.check ? [`{circle-check green} Checks done: ${passed}`, failures ? `{triangle-alert red} Problems: ${failures}` : '{shield-check green} Problems: 0'] : []), '```'].join('\n');
}

/** A check's finding in everyday words. The technical text is kept further down for those who want it. */
export function inPlainWords(failure: string): string {
  const lacking = /^The package (\S+) could not be loaded/.exec(failure)?.[1];
  if (lacking) return `A building block the app needs (${lacking}) could not be downloaded, so parts of the screen may stay empty.`;
  if (/^(Uncaught )?(\w*Error)\b/.test(failure)) return 'The app hit a coding error while it was opening, so some or all of the screen may be blank.';
  if (/ imports .+, which was never written/.test(failure)) return 'One part of the app points to a file that was not written yet.';
  return failure;
}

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
  const made = MADE_WITH.filter(([kind]) => changed.some((name) => kind.test(name))).map(([, name]) => name);
  return [
    opening,
    figures(session, changed),
    made.length ? `Made with **${made.join(', ')}**` : '',
    // The model's own words already say what was made; the plan stands in when it said nothing.
    own ? '' : part('hammer blue', finished ? 'What was done' : 'Done so far', steps.filter((step) => finished || step.status === 'done').map((step) => step.title)),
    finished ? '' : part('list-todo orange', 'Not done yet', steps.filter((step) => step.status !== 'done').map((step) => step.title)),
    part('circle-check green', 'Tested', session.check?.checked ?? []),
    part('triangle-alert red', 'What is not working yet', [...new Set(failures.map(inPlainWords))]),
    part('info violet', 'Not checked', session.check?.unchecked ?? []),
    failures.some((text) => inPlainWords(text) !== text) ? part('wrench blue', 'Technical details', [...new Set(failures.map((text) => '`' + text.replace(/`/g, "'").replace(/^Uncaught /, '') + '`'))]) : '',
    finished ? '' : `### {arrow-right-circle blue} What to do next\n${failures.length ? 'Send **fix the problems** and I will repair them in these files.' : 'Send **continue** and I will finish the remaining steps from these files.'}`,
  ].filter(Boolean).join('\n\n');
}
