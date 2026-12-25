/** What a call of the `pdf` tool is about, for its approval question. Apart from the work itself, so it stays light. */
export const PICTURE = /\.(?:png|jpe?g)$/i;

/** F1, F2 for documents and P1, P2 for pictures, in the order given; ids the caller chose are kept. */
export function numbered(given: unknown): Record<string, string> {
  if (given && typeof given === 'object' && !Array.isArray(given)) return Object.fromEntries(Object.entries(given).map(([id, path]) => [id.toUpperCase(), String(path)]));
  let documents = 0, pictures = 0;
  return Object.fromEntries((Array.isArray(given) ? given : given ? [given] : []).map(String).map((path) => [PICTURE.test(path) ? `P${++pictures}` : `F${++documents}`, path]));
}

export const describePaperCall = (args: Record<string, unknown>): string => {
  const names = Object.values(numbered(args.files ?? args.path)).join(', ');
  return args.job === undefined ? `Read ${names}` : `Make ${args.to ? String(args.to) : 'new files beside it'} from ${names}. The originals stay as they are`;
};
