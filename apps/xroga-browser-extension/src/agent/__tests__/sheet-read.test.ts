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
  it('keeps quoted cells whole and names error cells', async () => {
    const r = await readSheet(url, { range: 'B3:C9' }, reply('"a,b",x\r\n1,#REF!\r\n'));
    expect(r.text).toContain('1| "a,b",x');
    expect(r.text).toContain('C4 #REF!');
    expect(r.text).toContain('2 lines');
  });
  it('says so when Google answers with a sign-in page', async () => {
    expect((await readSheet(url, {}, reply('<html>', 'text/html'))).ok).toBe(false);
  });

  it('does not send the empty margin of a read: blank rows below the data and blank columns to its right', async () => {
    const r = await readSheet(url, { range: 'A1:F20' }, reply(`Qty,Price,Line,,,\n2,5,10,,,\n3,4,12,,,\n${',,,,,\n'.repeat(17)}`.trimEnd()));
    expect(r.text).toContain('2| 2,5,10');
    expect(r.text).not.toContain('2,5,10,,');
    expect(r.text).not.toContain('5| ,');
    expect(r.text).toContain('3 lines');
    expect(r.text).toContain('17 empty rows after row 3');
  });
  it('keeps a blank row or column that sits inside the data', async () => {
    const r = await readSheet(url, {}, reply('a,,c\n,,\nx,,z'));
    expect(r.text).toContain('1| a,,c');
    expect(r.text).toContain('2| ,,');
    expect(r.text).toContain('3| x,,z');
  });
});
