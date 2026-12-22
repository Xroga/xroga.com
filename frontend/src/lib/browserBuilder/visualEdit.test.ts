import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyVisualEdit, editInWords, readVisualEdit } from './visualEdit';
import { readPointer, withPointer } from './pointer';

const page = `<!DOCTYPE html>
<html>
<head><title>Shop</title><style>p > a { color: red }</style></head>
<body>
  <header id="top"><h1>Lamp shop</h1></header>
  <main>
    <section class="hero big"><h2>Bright lamps</h2><p>Warm &amp; cheap</p></section>
    <section><h2>About</h2><img src="a.png" alt="x"><p>We ship fast</p></section>
  </main>
  <script>document.title = '<b>' + 1;</script>
</body>
</html>`;
const hero = { path: [1, 0], tags: ['main', 'section'], className: 'big hero' };
const about = { path: [1, 1], tags: ['main', 'section'] };

test('changing words touches only that element, escaped', () => {
  const next = applyVisualEdit(page, { op: 'text', at: { path: [1, 0, 1], tags: ['main', 'section', 'p'] }, before: 'Warm & cheap', text: 'Warm <and> cheaper' })!;
  assert.equal(next, page.replace('Warm &amp; cheap', 'Warm &lt;and&gt; cheaper'));
});

test('words that differ from the file, or a part with children, are not guessed at', () => {
  assert.equal(applyVisualEdit(page, { op: 'text', at: { path: [1, 0, 1], tags: ['main', 'section', 'p'] }, before: 'Something drawn by script', text: 'x' }), undefined);
  assert.equal(applyVisualEdit(page, { op: 'text', at: hero, before: 'Bright lampsWarm & cheap', text: 'x' }), undefined);
});

test('a place whose names, id or class disagree is refused', () => {
  assert.equal(applyVisualEdit(page, { op: 'remove', at: { path: [1, 0], tags: ['main', 'div'] } }), undefined);
  assert.equal(applyVisualEdit(page, { op: 'remove', at: { path: [0], tags: ['header'] } }), undefined, 'id missing');
  assert.equal(applyVisualEdit(page, { op: 'remove', at: { path: [1, 0], tags: ['main', 'section'] } }), undefined, 'class missing');
});

test('moving a section after another keeps every other byte', () => {
  const next = applyVisualEdit(page, { op: 'move', at: hero, to: about, where: 'after' })!;
  const i = next.indexOf('<h2>About'), j = next.indexOf('<h2>Bright');
  assert.ok(i > 0 && j > i, 'hero now follows about');
  assert.equal(next.length, page.length);
  assert.ok(next.includes('<script>document.title = \'<b>\' + 1;</script>'));
  assert.equal(applyVisualEdit(next, { op: 'move', at: { path: [1, 1], tags: ['main', 'section'], className: 'hero big' }, to: { path: [1, 0], tags: ['main', 'section'] }, where: 'before' }), page);
});

test('a part cannot be moved into itself', () => {
  assert.equal(applyVisualEdit(page, { op: 'move', at: hero, to: { path: [1, 0, 0], tags: ['main', 'section', 'h2'] }, where: 'after' }), undefined);
});

test('insert and delete', () => {
  const added = applyVisualEdit(page, { op: 'insert', at: { path: [0], tags: ['header'], id: 'top' }, where: 'after', kind: 'button' })!;
  assert.match(added, /<\/header>\n  <button type="button">Button<\/button>\n  <main>/);
  const removed = applyVisualEdit(page, { op: 'remove', at: about })!;
  assert.ok(!removed.includes('About'));
  assert.match(removed, /<\/section>\n  <\/main>/);
});

test('what the frame sends is checked field by field, and the edit tools ride in every preview', () => {
  assert.equal(readVisualEdit({ op: 'insert', at: hero, kind: '<script>' }), undefined);
  assert.equal(readVisualEdit({ op: 'remove', at: { path: [1], tags: ['Main"'] } }), undefined);
  assert.deepEqual(readPointer({ xrogaPointer: 'n', edit: { op: 'remove', at: about, scroll: 40 } }, 'n'), { edit: { op: 'remove', at: about }, scroll: 40 });
  assert.match(withPointer('<head></head>', 'n'), /xrogaEdit/);
  assert.match(editInWords({ op: 'move', at: hero, to: about, where: 'after' }), /move the section/);
});

test('code and styles are never changed from the page', () => {
  assert.equal(applyVisualEdit(page, { op: 'remove', at: { path: [2], tags: ['script'] } }), undefined);
  assert.equal(applyVisualEdit(page, { op: 'move', at: about, to: { path: [2], tags: ['script'] }, where: 'after' }), undefined);
});
