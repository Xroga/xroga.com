import { parseNativeWorkbook } from '../../../backend/src/ai/nativeOfficeContent';

/** Which files a finished answer can honestly become. Short chat replies offer none. */
export function offeredDownloads(text: string): Array<'xlsx' | 'docx' | 'pdf'> {
  const sheet = Boolean(parseNativeWorkbook(text));
  const documentLike = sheet || text.length > 600 || /^ {0,3}#{1,3} /m.test(text) && text.length > 200;
  return documentLike ? [...(sheet ? ['xlsx' as const] : []), 'docx', 'pdf'] : [];
}
