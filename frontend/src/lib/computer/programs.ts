/**
 * The installed programs a message names, found on the computer before the first step, so the agent goes straight to a
 * program instead of spending steps on finding out whether and where it is installed. It matches the names the computer
 * itself reports; no program is known here.
 */
export interface Program { name: string; at: string }

export function programsIn(result: unknown): Program[] {
  const list = (result as { programs?: unknown } | null | undefined)?.programs;
  return Array.isArray(list) ? (list as Program[]).filter(one => typeof one?.name === 'string' && one.name) : [];
}

const words = (text: string) => text.toLowerCase().match(/\p{L}[\p{L}\p{N}+#]{2,}/gu) ?? [];

/** Programs whose name shares a word with the message, the closest first. */
export function namedPrograms(programs: readonly Program[], text: string, limit = 5): Program[] {
  const said = new Set(words(text));
  return programs
    .map(program => { const name = [...new Set(words(program.name))]; return { program, share: name.filter(word => said.has(word)).length / Math.max(1, name.length) }; })
    .filter(one => one.share > 0)
    .sort((a, b) => b.share - a.share || Number(Boolean(b.program.at)) - Number(Boolean(a.program.at)))
    .slice(0, limit).map(one => one.program);
}

export function describePrograms(programs: readonly Program[]): string {
  return programs.length ? `Installed programs that may be the ones the message names (no need to look for them): ${programs.map(one => one.at ? `${one.name} in ${one.at}` : one.name).join('; ')}`.slice(0, 600) : '';
}
