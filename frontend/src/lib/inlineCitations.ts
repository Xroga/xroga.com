/** True when the written answer already shows where its facts came from. */
export function showsSourcesInline(text: string): boolean {
  return /\[\d{1,3}\]|\]\(https?:\/\/|(?<![\w/])https?:\/\/[^\s)]+/.test(text);
}
