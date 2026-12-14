/** A short form of the helper's computer map for the model; the whole map is asked for with the "map" tool. */
let text = '';

const names = (list: unknown, name: (item: never) => unknown) => (Array.isArray(list) ? list.map(item => name(item as never)).filter((n): n is string => typeof n === 'string' && n.length > 0) : []);

export function rememberMap(result: unknown): void {
  const map = (result ?? {}) as { projects?: unknown; programs?: unknown; folders?: unknown };
  const fit = (head: string, items: string[], room: number) => {
    let used = head.length;
    const shown = items.filter(item => (used += item.length + 2) <= room);
    return shown.length ? `${head} ${shown.join(', ')}${shown.length < items.length ? ` and ${items.length - shown.length} more` : ''}` : '';
  };
  const projects = fit('Project folders:', names(map.projects, (p: string) => p), 420);
  const programs = fit('Installed programs:', names(map.programs, (p: { name?: string }) => p.name), 250);
  const found = [projects, programs].filter(Boolean).join('\n');
  text = found ? `${found}\nThe "map" tool gives the rest and where each program is.` : '';
}

export const describeMap = (): string => text;
