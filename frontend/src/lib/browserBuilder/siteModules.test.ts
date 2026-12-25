import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { sitePage } from './browserCheck';

const run = (files: Record<string, string>) => {
  const page = sitePage(files)!, out: unknown[] = [], window: Record<string, unknown> = {};
  for (const [, tag, code] of page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) if (tag!.includes('module')) vm.runInNewContext(`(function(){'use strict';${code}\n})()`, { window, out, Promise });
  return { page, out };
};
const html = (scripts: string) => `<!DOCTYPE html><html><head></head><body><p>Hi</p>${scripts}</body></html>`;

test('a plain site can split its script into modules, each written once and before what needs it', () => {
  const { page, out } = run({
    'index.html': html('<script type="module" src="js/main.js"></script><script type="module">import { twice } from "./js/tools.js"; out.push(twice(5));</script>'),
    'js/main.js': `import Box, { twice as double, LIMIT } from './tools.js';\nimport * as words from './words.js';\nimport {\n  hello,\n  bye\n} from "./words.js";\nout.push(double(LIMIT), new Box().n, words.hello(), hello(), bye);`,
    'js/tools.js': `import { bye } from './words.js';\nexport const LIMIT = 4;\nexport function twice(n) { return n * 2; }\nexport default class Box { constructor() { this.n = bye.length; } }`,
    'js/words.js': `const hello = () => 'سلام';\nlet bye = 'bye';\nexport { hello, bye };\nexport * from './more.js';`, 'js/more.js': 'export const { a, b: [c] } = { a: 1, b: [2] };\nexport default 3;',
  });
  assert.deepEqual(out, [8, 3, 'سلام', 'سلام', 'bye', 10]); assert.equal(page.split('return n * 2').length, 2);
  const main = page.slice(page.indexOf('const { default: Box')); assert.equal(main.slice(0, main.indexOf('out.push(double')).split('\n').length, 7);
});

test('what cannot be joined is left as it was: other sites, circles and files that are missing', () => {
  const far = html('<script type="module">import x from "https://x.example/x.js"; import { y } from "./gone.js";</script>');
  assert.equal(sitePage({ 'index.html': far }), far);
  assert.match(sitePage({ 'index.html': html('<script type="module" src="a.js"></script>'), 'a.js': "import './b.js';", 'b.js': "import './a.js';" })!, /import '\.\/b\.js';/);
  assert.match(sitePage({ 'index.html': html('<script>var a = "import x from \'./a.js\'";</script>'), 'a.js': 'var q = 1;' })!, /var a = "import x/);
});
