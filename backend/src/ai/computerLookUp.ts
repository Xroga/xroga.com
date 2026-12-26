/** The Builder's public look-ups for work on a computer: package documentation, exact web API calls, open-source projects, known services and the public web. */
import { isApiLine, readApiSpecs } from './apiSpecs.js';
import { readOpenSource } from './openSource.js';
import { readPackageDocs } from './packageDocs.js';

export async function lookUpForComputer(lines: readonly string[], get: typeof fetch = fetch, searchWeb: (list: readonly string[]) => Promise<string> = async () => ''): Promise<string> {
  const docs: string[] = [], open: string[] = [], web: string[] = [], odd: string[] = [];
  for (const line of lines.map((one) => one.trim()).filter(Boolean)) {
    const [, kind, about] = /^(docs|open|web)\s*:\s*(\S[\s\S]*)$/i.exec(line) ?? [];
    // The database and checks of a Builder project are not part of a computer task.
    if (!kind || !about || (/^docs$/i.test(kind) && /^(?:database|checks)\b/i.test(about))) odd.push(line);
    else (/^docs$/i.test(kind) ? docs : /^web$/i.test(kind) ? web : open).push(about);
  }
  const quiet = (work: Promise<string>) => work.catch(() => '');
  const found = (await Promise.all([
    quiet(readApiSpecs(docs.filter(isApiLine), get)), quiet(readPackageDocs(docs.filter((line) => !isApiLine(line)), get)), quiet(readOpenSource(open, get)), quiet(searchWeb(web)),
  ])).filter(Boolean);
  if (odd.length) found.push(`Not looked up: ${odd.join('; ')}. A line starts with "web:", "docs:" or "open:".`);
  return found.join('\n\n');
}
