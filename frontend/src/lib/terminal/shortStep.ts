/**
 * A command line as one short sentence for the list of steps. The whole command stays in the step's details;
 * this only drops what a reader skips: how the shell was started, folder paths and long addresses.
 */
const LIMIT = 72;

export function shortStep(text: string): string {
  const found = /^(Ran|Running) (.+)$/s.exec(text.trim());
  if (!found) return text;
  const [, verb, command] = found;
  let short = command!
    .replace(/\s+/g, ' ')
    .replace(/\b(?:powershell|pwsh)(?:\.exe)?(?: -(?:NoProfile|NonInteractive|NoLogo|ExecutionPolicy \w+))*(?: -(?:File|Command))?\s*/gi, '')
    // An address is named by its last part, or its site when it has none.
    .replace(/https?:\/\/([^\s/'"]+)([^\s'"]*)/gi, (_, host: string, path: string) => path.split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? host)
    // A folder path is named by the file or folder at its end.
    .replace(/(?:\$env:\w+|[A-Za-z]:|~)\\(?:[^\\\s'"]+\\)*([^\\\s'"]*)/g, '$1')
    .trim();
  if (!short) return text;
  if (short.length > LIMIT) short = `${short.slice(0, LIMIT - 1).trimEnd()}…`;
  return `${verb} ${short}`;
}
