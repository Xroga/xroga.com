/**
 * A long paste travels as a file so the message box stays readable. It is still the person's own message: read as an
 * attached file it was taken for material, and what it asked for was not done (reported 2027-01-01).
 */
const PASTED = /^Pasted text(?: \d{1,3})?\.md$/;
/** The most of all pastes together that joins a request. */
const MOST = 200_000;

export const isPasted = (name: string | undefined) => PASTED.test(name ?? '');

const decoded = (url: string): string | undefined => {
  const parts = /^data:([^,]*?)(;base64)?,([\s\S]*)$/i.exec(url);
  if (!parts) return undefined;
  try { return parts[2] ? Buffer.from(parts[3]!, 'base64').toString('utf8') : decodeURIComponent(parts[3]!); } catch { return undefined; }
};

/** The request with what was pasted into it, and the files that are left. A paste that cannot be read stays a file. */
export function withPasted<T extends { url: string; name?: string }>(request: string, attachments: readonly T[] | undefined, keepAsFile: (text: string) => boolean = () => false) {
  const pasted: Array<{ name: string; text: string }> = [];
  const rest: T[] = [];
  let room = MOST;
  for (const file of attachments ?? []) {
    const text = isPasted(file.name) ? decoded(file.url) : undefined;
    if (text?.trim() && text.length <= room && !keepAsFile(text)) { room -= text.length; pasted.push({ name: file.name!, text }); }
    else rest.push(file);
  }
  if (!pasted.length) return { request, rest: attachments as T[] | undefined, pasted };
  const said = pasted.map((one) => `What I pasted into the message (${one.name}), part of my request:\n${one.text}`).join('\n\n');
  return { request: [request.trim(), said].filter(Boolean).join('\n\n'), rest: rest.length ? rest : undefined, pasted };
}
