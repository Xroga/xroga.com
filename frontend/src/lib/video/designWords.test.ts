import assert from 'node:assert/strict';
import test from 'node:test';
import { wantsCodeRead, wantsNewMedia } from './pictures';

test('a request for a picture, design, code or voice is recognised, and a page or app about one is not', () => {
  for (const text of ['Make a poster for my bakery', 'create a QR code for https://example.com', 'Design a logo for Aurum', 'generate an image of a fox in snow', 'I need a business card', 'read this aloud: hello', 'मेरे लिए पोस्टर बना दो', 'ایک پوسٹر بنا دو', 'crea un logo para mi tienda', '设计一张海报', 'poster bana do', 'make a product shot of a perfume bottle', 'give me a 4K wallpaper of mountains'])
    assert.equal(wantsNewMedia(text), true, text);
  for (const text of ['Build a QR code generator', 'create a photo gallery app', 'Build a website with a logo', 'make an image editor', 'What is a poster?', 'create a page with images', 'Fix my React component', 'Write a report on image compression', 'make a button with an icon'])
    assert.equal(wantsNewMedia(text), false, text);
  assert.equal(wantsCodeRead('what does this QR say?'), true);
});
