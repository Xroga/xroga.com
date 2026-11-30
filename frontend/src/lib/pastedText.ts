/** A pasted passage this long travels as a file, so the message box and the conversation stay readable. */
export const PASTE_AS_FILE_CHARS = 5_000;
const PASTED_NAME = /^Pasted text(?: \d{1,3})?\.md$/;

export const isPastedText = (file: { name?: string }) => PASTED_NAME.test(file.name ?? '');

export const PASTED_TEXT_REQUEST = 'Read my pasted text and do what it asks. If it asks for nothing, summarize it.';

/** The file for a long paste, or nothing when the text is short enough to stay in the box. */
export function pastedTextFile(text: string, attached: ReadonlyArray<{ name: string }>): File | undefined {
  if (text.length < PASTE_AS_FILE_CHARS || !text.trim()) return;
  const taken = new Set(attached.map(file => file.name));
  let name = 'Pasted text.md';
  for (let i = 2; taken.has(name); i += 1) name = `Pasted text ${i}.md`;
  return new File([text], name, { type: 'text/markdown' });
}
