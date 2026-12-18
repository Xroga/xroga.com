import { describe, expect, it } from 'vitest';
import { readDocx } from '../office-read';
import { ZipFile } from '../zip-read';
import { buildZip } from '../zip-write';

const enc = (s: string) => new TextEncoder().encode(s);
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

async function docx(files: Record<string, string>): Promise<ZipFile> {
  const entries = Object.entries(files).map(([name, data]) => ({ name, data: enc(data) }));
  return new ZipFile(await buildZip(entries));
}

describe('docx footnotes and endnotes', () => {
  it('marks the reference in the body and lists the note text under the same marker', async () => {
    const zip = await docx({
      'word/document.xml': `<?xml version="1.0"?>\n<w:document ${W}><w:body><w:p><w:r><w:t>Revenue grew 12%</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:t> last year.</w:t></w:r><w:r><w:endnoteReference w:id="1"/></w:r></w:p></w:body></w:document>`,
      'word/footnotes.xml': `<?xml version="1.0"?>\n<w:footnotes ${W}><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> Source: audited 2025 report, p. 4.</w:t></w:r></w:p></w:footnote></w:footnotes>`,
      'word/endnotes.xml': `<?xml version="1.0"?>\n<w:endnotes ${W}><w:endnote w:id="1"><w:p><w:r><w:t>Figures in USD.</w:t></w:r></w:p></w:endnote></w:endnotes>`,
    });
    const text = await readDocx(zip);
    expect(text).toContain('Revenue grew 12%[^2] last year.[^e1]');
    expect(text).toContain('## Footnotes\n[^2]: Source: audited 2025 report, p. 4.');
    expect(text).toContain('## Endnotes\n[^e1]: Figures in USD.');
    expect(text).not.toMatch(/\[\^0\]/);
  });
  it('adds nothing when the file has no notes, or only separators', async () => {
    const zip = await docx({
      'word/document.xml': `<?xml version="1.0"?>\n<w:document ${W}><w:body><w:p><w:r><w:t>Plain.</w:t></w:r></w:p></w:body></w:document>`,
      'word/footnotes.xml': `<?xml version="1.0"?>\n<w:footnotes ${W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote></w:footnotes>`,
    });
    expect(await readDocx(zip)).toBe('Plain.');
  });
});
