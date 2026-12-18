import { parseNativeWorkbook } from '../../../backend/src/ai/nativeOfficeContent';

/**
 * Which files a finished answer can honestly become. Ordinary answers, however long, offer none:
 * a file is delivered when the person asked for one, and a spreadsheet the model wrote is itself a file.
 */
export function offeredDownloads(text: string): Array<'xlsx' | 'docx' | 'pdf'> {
  return parseNativeWorkbook(text) ? ['xlsx', 'docx', 'pdf'] : [];
}
