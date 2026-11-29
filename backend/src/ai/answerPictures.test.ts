import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectPictures, pagePictures, pictureInstruction, resolvePictureBlocks } from './answerPictures.js';

const page = 'https://support.example.com/fix/network';
const html = `<html><head><title>Fix a network adapter</title>
<meta property="og:image" content="/img/hero.jpg"></head><body>
<img src="/logo.png" alt="Company logo image" width="400">
<img src="/img/device-manager.png" alt="Device Manager with Network adapters expanded" width="800" height="500">
<img data-src="https://cdn.example.com/step2.webp?w=900&amp;v=2" alt="Right-click the adapter &amp; choose Update driver">
<img src="/img/tiny.png" alt="A very small decoration" width="40">
<img src="/img/noalt.png">
<img src="/img/brand.png" alt="Microsoft">
<img src="http://insecure.example.com/a.png" alt="An insecure picture address">
<img src="https://127.0.0.1/a.png" alt="A private network address picture">
<img src="/img/chart.svg" alt="A vector drawing of the network">
</body></html>`;

test('only described, large, public https pictures are taken from a page', () => {
  assert.deepEqual(pagePictures(html, page).map(picture => [picture.url, picture.about]), [
    ['https://support.example.com/img/device-manager.png', 'Device Manager with Network adapters expanded'],
    ['https://cdn.example.com/step2.webp?w=900&v=2', 'Right-click the adapter & choose Update driver'],
    ['https://support.example.com/img/hero.jpg', 'Fix a network adapter'],
  ]);
});

test('a failing page is skipped and pictures get stable ids', async () => {
  const pictures = await collectPictures(['https://down.example.com/x', page], async url => {
    if (url.includes('down')) throw new Error('unavailable');
    return { bytes: Buffer.from(html), contentType: 'text/html; charset=utf-8', finalUrl: url, statusCode: 200 };
  });
  assert.deepEqual(pictures.map(picture => picture.id), ['pic-1', 'pic-2', 'pic-3']);
  assert.match(pictureInstruction(pictures), /pic-1: Device Manager/);
  assert.equal(pictureInstruction([]), '');
});

test('cards show only offered pictures', async () => {
  const pictures = pagePictures(html, page).map((picture, i) => ({ ...picture, id: 'pic-' + (i + 1) }));
  assert.equal(resolvePictureBlocks('```cards\n# A\n@ pic-1\n- x\n# B\n@ https://evil.example.com/t.png\n@ pic-99\n```\n@mention stays\n', pictures),
    '```cards\n# A\n@ https://support.example.com/img/device-manager.png\n- x\n# B\n```\n@mention stays\n');
  assert.equal(resolvePictureBlocks('```cards\n# A\n@ https://evil.example.com/t.png', []), '```cards\n# A\n');
});

test('private and insecure page addresses are refused before any connection', async () => {
  assert.deepEqual(await collectPictures(['https://127.0.0.1/a', 'https://localhost/a', 'http://example.com/a', 'https://10.0.0.8/a']), []);
});

test('only offered ids become pictures; typed addresses never survive', async () => {
  const pictures = pagePictures(html, page).map((picture, i) => ({ ...picture, id: 'pic-' + (i + 1) }));
  const answer = 'Step 1\n\n```pictures\npic-1: Open **Device Manager** | here\nhttps://evil.example.com/steal?x=1 | no\npic-9: unknown\npic-1: again\n```\n\nDone\n\n```pictures\nhttps://evil.example.com/p.png | x\n```\n';
  assert.equal(resolvePictureBlocks(answer, pictures),
    'Step 1\n\n```pictures\nhttps://support.example.com/img/device-manager.png | Open Device Manager here | ' + page + '\n```\n\nDone\n\n');
  assert.equal(resolvePictureBlocks('~~~~ Pictures\nhttps://evil.example.com/p.png | x\n~~~~', pictures), '');
  assert.equal(resolvePictureBlocks('```pictures\nhttps://evil.example.com/open | x', []), '');
  assert.equal(resolvePictureBlocks('Plain ```text``` stays', []), 'Plain ```text``` stays');
  assert.equal(resolvePictureBlocks('1. Step\n   ```pictures\n   pic-2: screen\n   ```\n2. Next', pictures),
    '1. Step\n   ```pictures\n   https://cdn.example.com/step2.webp?w=900&v=2 | screen | ' + page + '\n   ```\n2. Next');
});
