import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareAttachments } from './attachments.js';

function pdf(text: string) {
  const stream = `BT /F1 18 Tf 50 700 Td (${text}) Tj ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let file = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(file.length); file += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`;
  return file;
}

test('an uploaded PDF is read, however small', async () => {
  const url = 'data:application/pdf;base64,' + Buffer.from(pdf('Total due: 482 dollars.')).toString('base64');
  const prepared = await prepareAttachments([{ url, name: 'invoice.pdf', mimeType: 'application/pdf' }]);
  assert.match(prepared.documents[0]!.text, /Total due: 482 dollars\./);
});
