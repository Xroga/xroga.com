import { messageOf } from './places';
import type { BuildSession } from './loop';

const bullets = (items: readonly string[]) => items.map((item) => `- ${item.replace(/\n+/g, ' ')}`).join('\n');
// The same icon marks every Xroga answer is written with, so this is drawn like one.
const part = (mark: string, title: string, items: readonly string[]) => (items.length ? `### {${mark}} ${title}\n${bullets(items)}` : '');

/** What a project is made with, read from its files. Names are written plainly so their logos are drawn. */
const MADE_WITH: ReadonlyArray<[RegExp, string]> = [[/\.(tsx|jsx)$/i, 'React'], [/\.tsx?$/i, 'TypeScript'], [/\.(m?js|jsx)$/i, 'JavaScript'], [/\.py$/i, 'Python'], [/\.html?$/i, 'HTML'], [/\.css$/i, 'CSS'], [/\.sql$/i, 'SQL'], [/(^|\/)wrangler\.(toml|jsonc?)$/i, 'Cloudflare Workers'], [/\.php$/i, 'PHP']];

const USES: ReadonlyArray<[RegExp, string]> = ([['react-router(?:-dom)?', 'React Router'], ['@supabase/supabase-js', 'Supabase'], ['tailwindcss', 'Tailwind CSS'], ['express', 'Express'], ['hono(?:/[\\w-]+)?', 'Hono'], ['(?:io)?redis', 'Redis'], ['flask', 'Flask'], ['fastapi', 'FastAPI'], ['firebase(?:/\\w+)?', 'Firebase'], ['(?:@stripe/)?stripe(?:-js)?', 'Stripe'], ['framer-motion', 'Framer']] as const)
  .map(([name, shown]) => [new RegExp(`(?:from\\s+|require\\(\\s*)["']${name}["']|^from ${name} import|^import ${name}\\b`, 'm'), shown]);

/** Each technology's own site, so its logo is drawn beside its name. */
const HOME: Record<string, string> = { React: 'react.dev', TypeScript: 'www.typescriptlang.org', JavaScript: 'www.javascript.com',
  Python: 'www.python.org', HTML: 'html.spec.whatwg.org', CSS: 'www.w3.org', 'React Router': 'reactrouter.com', Supabase: 'supabase.com', Hono: 'hono.dev', Redis: 'redis.io', 'Cloudflare Workers': 'workers.cloudflare.com',
  'Tailwind CSS': 'tailwindcss.com', Express: 'expressjs.com', Flask: 'flask.palletsprojects.com', FastAPI: 'fastapi.tiangolo.com' };
const logoed = (name: string) => (HOME[name] ? `[${name}](https://${HOME[name]})` : name);

/** Hosts that only deliver files or name a standard: they are not a company the app works with. */
const PLUMBING = /(^|\.)(w3\.org|schema\.org|example\.(com|org)|localhost|esm\.sh|unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com|app\.local)$/i;

/** Every outside company the files link to, as links, so each is shown with its own logo whoever it is. */
function services(files: readonly string[]): string {
  const hosts = files.join('\n').match(/(?<=https:\/\/)(?:[a-z0-9-]+\.)+[a-z]{2,}/gi) ?? [];
  const sites = [...new Set(hosts.map((host) => host.toLowerCase().replace(/^www\./, '')).filter((host) => !PLUMBING.test(host)))];
  return sites.length ? `Links to ${sites.map((site) => `[${site}](https://${site})`).join(', ')}` : '';
}

/** Something to know, such as the terms a package comes with: it was looked at, so it is not called unchecked. */
const ADVICE = /\) (?:has terms of its own|asks you to|does not allow commercial|limits what kind of business)/;

/** What was looked at and found wanting: it was checked, so it is not called unchecked either. */
const SEEN = /^Seen when it was looked at/;

/**
 * A page has a part the check cannot reach only when it signs people in, keeps data on a server or sends something there.
 * Reading a public photograph or model is not that, and saying "not checked" for it made finished sites look untested.
 */
const NEEDS_SERVER = /fetch\(\s*["'`]\/(?!\/)|supabase|firebase|WebSocket|XMLHttpRequest|<form[^>]*\baction=|type=["']password|method\s*:\s*["'`](?:post|put|patch|delete)|\b(?:sign|log)[ -]?in\b/i;

/** What was tried and how it went, as one table. */
function checks(passed: readonly string[], broken: readonly string[], untried: readonly string[], better: readonly string[] = []): string {
  const rows = [...broken.map((text) => ['{triangle-alert red} Problem', text]), ...passed.map((text) => ['{circle-check green} Passed', text]), ...untried.map((text) => [ADVICE.test(text) ? '{info violet} Note' : SEEN.test(text) || better.includes(text) ? '{info violet} Still to improve' : '{info violet} Not checked', text])];
  return rows.length ? `### {shield-check blue} Checks\n| Result | What |\n| --- | --- |\n${rows.map(([mark, text]) => `| ${mark} | ${text!.replace(/\|/g, '\\|').replace(/\n+/g, ' ')} |`).join('\n')}` : '';
}

/** A check's finding in everyday words. The technical text is kept further down for those who want it. */
export function inPlainWords(problem: string): string {
  const failure = messageOf(problem);
  const lacking = /^The package (\S+) could not be loaded/.exec(failure)?.[1];
  if (lacking) return `A building block the app needs (${lacking}) could not be downloaded, so parts of the screen may stay empty.`;
  if (/^(Uncaught )?(\w*Error)\b/.test(failure)) return 'The app hit a coding error while it was opening, so some or all of the screen may be blank.';
  if (/ imports .+, which was never written/.test(failure)) return 'One part of the app points to a file that was not written yet.';
  // Where the test stood when it failed is for the repair, not for the reader.
  if (/^On screen when it failed:/.test(failure)) return '';
  const check = /^The check [“"](.+?)[”"] failed/.exec(failure)?.[1];
  if (check) return `This did not work yet: ${check}.`;
  if (/^Opening .+ answered \d{3}/.test(failure) || /^Downloading .+ answered \d{3}/.test(failure)) return 'A link or button led to something that is not there.';
  const dead = /^Nothing happens when [“"](.+?)[”"]/.exec(failure)?.[1];
  if (dead) return `The “${dead}” button does nothing yet.`;
  const broke = /^Using [“"](.+?)[”"] raised/.exec(failure)?.[1];
  if (broke) return `Pressing “${broke}” caused an error.`;
  if (/^Illegal |is not (a function|defined)|Cannot (read|set) propert|blob:|Unexpected token/.test(failure)) return 'The app hit a coding error.';
  return failure;
}

/**
 * How a build ended, for the model that reads the next message in the same chat: what still fails, what was already
 * repaired and what was left, so that "fix it" carries on from there instead of starting again.
 */
export function buildOutcome(session: BuildSession): string {
  const short = (list: readonly string[]) => list.slice(0, 8).map((item) => item.replace(/\s+/g, ' ').slice(0, 300)).join(' | ');
  const failures = session.check?.failures ?? [];
  const left = session.plan.filter((step) => step.status !== 'done' && step.id !== 'check').map((step) => step.title);
  return [
    session.status === 'cancelled' ? 'It was stopped before it was finished; going on with it is a change to this build.'
      : session.status === 'needs_reader' ? `It stopped and is waiting for the person${session.question ? `: ${short([session.question])}` : '.'}`
        : session.status !== 'done' ? 'It is still being worked on.'
          : failures.length ? 'It finished with problems.' : !session.check?.checked.length && session.check?.unchecked.length ? 'It finished, but nothing could run it, so it is untested.' : 'It finished and passed the checks that could be run.',
    failures.length ? `Still failing: ${short(failures)}` : '',
    session.repairs ? `Repair rounds already made: ${session.repairs}.` : '',
    session.unapplied?.length ? `Changes that did not reach the files: ${short(session.unapplied)}` : '',
    session.status !== 'done' && left.length ? `Not done yet: ${short(left)}` : '',
  ].filter(Boolean).join(' ');
}

/**
 * What the person is told when a build stops: what was made, what was tried, and what was not. Written from the
 * session itself, so it is there even when the model wrote no words of its own, and claims nothing untried.
 */
export function buildSummary(session: BuildSession): string {
  const changed = Object.keys(session.files).filter((name) => session.base?.[name] !== session.files[name]);
  const gone = (session.removed ?? []).filter((name) => session.base?.[name] !== undefined && session.files[name] === undefined);
  if (!changed.length && !gone.length) return '';
  const failures = session.check?.failures ?? [];
  const finished = session.status === 'done' && !failures.length;
  // Checks that still did not pass after repair: the build stops here, and it is not called complete.
  const unresolved = session.check?.unresolved ?? 0;
  const files = `${changed.length || gone.length} ${(changed.length || gone.length) === 1 ? 'file' : 'files'}`;
  const verb = !changed.length ? 'Removed' : session.base ? 'Updated' : 'Built';
  // A lead-in such as "Here are the files:" was written before the work, so it does not report on it.
  const said = session.report?.trim() ?? '';
  const own = said.endsWith(':') ? '' : said;
  const opening = own
    || (finished ? `**${!changed.length ? `${verb} ${files}` : `${verb} ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? ` and ${changed.length - 6} more` : ''}`}.**` : `**Partly done.** ${verb} ${files}, but the work is not finished.`);
  const steps = session.plan.filter((step) => step.id !== 'check');
  // Languages come from the file names, libraries from what the files ask for.
  const code = Object.values(session.files).join('\n');
  const made = [...MADE_WITH.filter(([kind]) => changed.some((name) => kind.test(name))).map(([, name]) => name),
    ...USES.filter(([kind]) => kind.test(code)).map(([, name]) => name)].filter((name, at, all) => all.indexOf(name) === at);
  // "Outside services, sign-in and saved data" is only worth saying when the code reaches for one.
  const untried = (session.check?.unchecked ?? []).filter((item) => !/^Outside services, sign-in/.test(item) || NEEDS_SERVER.test(Object.entries(session.files).filter(([name]) => !/(^|\/)xroga-/.test(name)).map(([, body]) => body).join('\n')));
  const better = session.check?.improve ?? [];
  // What was looked at and found wanting, or is only worth knowing, was not left unchecked.
  const skipped = untried.some((item) => !ADVICE.test(item) && !SEEN.test(item) && !better.includes(item));
  return [
    opening,
    // Said by Xroga itself: the model's own words may still speak of pictures.
    session.noPhotos ? '**No photos were made.** You chose not to download the picture model, so where a photo belongs there is a drawing or an empty space. Ask again and choose Download for real pictures.' : '',
    made.length ? `Made with ${made.map(logoed).join(', ')}` : '',
    services(changed.map((name) => session.files[name]!)),
    gone.length ? `Removed: ${gone.slice(0, 20).map((name) => '`' + name + '`').join(', ')}${gone.length > 20 ? ` and ${gone.length - 20} more` : ''}` : '',
    // The model's own words already say what was made; the plan stands in when it said nothing.
    // A finished build's steps are already shown ticked in the plan above; listing them again was a second copy of the same story.
    own || finished ? '' : part('hammer blue', 'Done so far', steps.filter((step) => step.status === 'done').map((step) => step.title)),
    finished ? '' : part('list-todo orange', 'Not done yet', steps.filter((step) => step.status !== 'done').map((step) => step.title)),
    checks(session.check?.checked ?? [], [...new Set(failures.map(inPlainWords))].filter(Boolean), untried, better),
    finished || failures.length ? '' : `### {arrow-right-circle blue} What to do next\nSend **continue** and I will finish the remaining steps from these files.`,
    !finished ? '' : unresolved ? `**Built, with ${unresolved} ${unresolved === 1 ? 'check' : 'checks'} still not passing.** Ask me to fix ${unresolved === 1 ? 'it' : 'them'} and I will try another way.` : untried.length && !session.check?.checked.length ? '**Built, but not run.** Nothing here could run it, so it is untested; why is listed above.' : skipped ? '**Built, and it passed every check that could be run.** What was not checked is listed above.' : untried.length ? '**Built, and every check passed.** What is noted above is for you to know.' : '**Complete.**',
  ].filter(Boolean).join('\n\n');
}
