import assert from 'node:assert/strict';
import test from 'node:test';
import { recolor, refont, themeColors } from './theme';

const files = {
  'index.html': '<head><link rel="stylesheet" href="styles.css"></head><body><a href="#add" style="color: #f00">Add</a></body>',
  'styles.css': ':root { --main: #FF0000; }\n.a { background: linear-gradient(#ff0000, #112233); border: 1px solid #11223380; }',
  'script.js': 'const c = "#ff0000";',
};

test('colours are listed by use and changed everywhere a style holds them, never in links or scripts', () => {
  assert.deepEqual(themeColors(files), ['#ff0000', '#112233']);
  const red = recolor(files, '#ff0000', '#00ff00')!;
  assert.match(red['styles.css']!, /--main: #00ff00.*[\s\S]*gradient\(#00ff00, #112233\)/);
  assert.match(red['index.html']!, /href="#add" style="color: #00ff00"/);
  assert.equal(red['script.js'], files['script.js']);
  assert.match(recolor(files, '#112233', '#000000')!['styles.css']!, /solid #00000080/);
  assert.equal(recolor(files, '#999999', '#000000'), undefined);
});

test('a font is set once for the page and replaced when chosen again', () => {
  const once = refont(files, 'index.html', 'Classic')!;
  const twice = refont(once, 'index.html', 'Technical')!;
  assert.equal(twice['styles.css']!.match(/font chosen/g)!.length, 1);
  assert.match(twice['styles.css']!, /monospace/);
});
