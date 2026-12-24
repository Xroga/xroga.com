import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareAttachments } from './attachments.js';

/** A small real PDF with one line of words, or none, on each page. */
function pdf(pages: string[]): string {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, n) => `${4 + n * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((words, n) => {
    const drawn = words ? `BT /F1 12 Tf 72 700 Td (${words}) Tj ET` : '';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + n * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objects.map((object, n) => { const start = out.length; out += `${n + 1} 0 obj\n${object}\nendobj\n`; return start; });
  const list = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${list}\n%%EOF`;
  return `data:application/pdf;base64,${Buffer.from(out, 'latin1').toString('base64')}`;
}

test('each page of a PDF is named with its own words, so an answer can cite the page', async () => {
  const { documents } = await prepareAttachments([{ url: pdf(['Rent is 900', '', 'Notice is two months']), name: 'lease.pdf' }]);
  const text = documents[0]!.text.replace(/\n+/g, '\n');
  assert.equal(text, '[Page 1]\nRent is 900\n[Page 3]\nNotice is two months\n[no readable text on page 2: a picture, a scan or an empty page. Say so if the answer may be there.]');
});

test('a scan without words is still said to be a scan', async () => {
  const prepared = await prepareAttachments([{ url: pdf(['', '']), name: 'scan.pdf' }]);
  assert.equal(prepared.documents[0]!.chars, 0);
  assert.match(prepared.documentBlock, /scanned PDF with no extractable text/);
});
