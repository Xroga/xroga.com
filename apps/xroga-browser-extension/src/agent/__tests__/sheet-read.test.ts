import { describe, expect, it } from 'vitest';
import { readSheet, sheetExportUrl } from '../sheet-read';

const reply = (body: string, type = 'text/csv') => (async () => new Response(body, { headers: { 'content-type': type } })) as typeof fetch;
const url = 'https://docs.google.com/spreadsheets/d/abc_1-2/edit#gid=7';

describe('read_sheet', () => {
  it('builds the export address only for a Google Sheet', () => {
    expect(sheetExportUrl(url, 'A1:B2')).toBe('https://docs.google.com/spreadsheets/d/abc_1-2/export?format=csv&gid=7&range=A1%3AB2');
    expect(sheetExportUrl('https://docs.google.com.evil.test/spreadsheets/d/x/edit')).toBeNull();
    expect(sheetExportUrl('https://example.com/spreadsheets/d/x')).toBeNull();
  });
  it('numbers the rows and can continue from one', async () => {
    const r = await readSheet(url, { fromRow: 2 }, reply('a,b\n1,2'));
    expect(r.text).toContain('2| 1,2');
    expect(r.text).not.toContain('1| a,b');
  });
  it('says so when Google answers with a sign-in page', async () => {
    expect((await readSheet(url, {}, reply('<html>', 'text/html'))).ok).toBe(false);
  });
});
