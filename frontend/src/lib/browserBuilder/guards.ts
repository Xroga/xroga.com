/**
 * Problems that running a build does not show: unreadable settings files, and a secret key written into the code,
 * which everyone who opens the app could read.
 */
import type { BuildFiles } from './loop';

const SECRETS = /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|sk_live_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|xox[baprs]-[A-Za-z0-9-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sb_secret_[A-Za-z0-9_-]{20,}/g;

export function staticProblems(files: BuildFiles, base: BuildFiles = {}): string[] {
  const problems: string[] = [];
  for (const [name, body] of Object.entries(files)) {
    if (body === base[name]) continue;
    if (/\.json$/i.test(name) && !/(^|\/)(tsconfig|jsconfig)[^/]*\.json$|(^|\/)\.vscode\//i.test(name)) {
      try { JSON.parse(body); } catch { problems.push(`${name} is not valid JSON.`); }
    }
    const before = new Set(base[name]?.match(SECRETS) ?? []);
    if ((body.match(SECRETS) ?? []).some((found) => !before.has(found))) problems.push(`${name} has a secret key written into it. Remove it; secrets must never be in code the app ships.`);
  }
  return problems;
}
