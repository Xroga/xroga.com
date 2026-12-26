import assert from 'node:assert/strict';
import test from 'node:test';
import { findSymbol, rankedBySymbol, symbolNotes } from './symbolIndex.js';

const repo = [
  { path: 'src/cart.ts', content: 'import { price } from "./price";\nexport function addToCart(item) {\n  return price(item);\n}\n' },
  { path: 'src/price.ts', content: 'export const price = (item) => item.cost;\nexport type Price = number;\n' },
  { path: 'app/main.py', content: 'def checkout(cart):\n    return price(cart)\n\nclass Order:\n    pass\n' },
  { path: 'style.css', content: '.hero {\n  color: red;\n}\n' },
  { path: 'node_modules/x/index.js', content: 'function price() {}' },
];

test('finds where a name is defined apart from where it is used', () => {
  const report = findSymbol(repo, 'price');
  assert.deepEqual(report.definitions.map((hit) => `${hit.path}:${hit.line}`), ['src/price.ts:1']);
  assert.deepEqual(report.references.map((use) => use.path).sort(), ['app/main.py', 'src/cart.ts']);
});

test('reads functions, classes and styles in several languages', () => {
  assert.equal(findSymbol(repo, 'addToCart').definitions[0]?.path, 'src/cart.ts');
  assert.equal(findSymbol(repo, 'checkout').definitions[0]?.path, 'app/main.py');
  assert.equal(findSymbol(repo, 'Order').definitions[0]?.line, 4);
  assert.equal(findSymbol(repo, '.hero').definitions[0]?.path, 'style.css');
});

test('a name inside another name is not a hit, and installed packages are skipped', () => {
  assert.equal(findSymbol([{ path: 'a.ts', content: 'const priceList = 1;' }], 'price').references.length, 0);
  assert.ok(!findSymbol(repo, 'price').references.some((use) => use.path.startsWith('node_modules')));
});

test('the notes put definitions first and ignore sentences', () => {
  const notes = symbolNotes(repo, ['price', 'how does the cart work']);
  assert.match(notes, /defined at src\/price\.ts:1/);
  assert.doesNotMatch(notes, /how does/);
  assert.deepEqual(rankedBySymbol(repo, 'price')[0], 'src/price.ts');
});

test('the files the rest of the project relies on rank first, however deep they sit', async () => {
  const { rankedByUse } = await import('./symbolIndex.js');
  const repo = [
    { path: 'README.md', content: 'hello' },
    { path: 'src/deep/core/money.ts', content: 'export function formatPrice(n: number) { return n.toFixed(2); }' },
    { path: 'src/cart.ts', content: "import { formatPrice } from './deep/core/money';\nexport function cartTotal() { return formatPrice(1); }" },
    { path: 'src/checkout.ts', content: "import { formatPrice } from './deep/core/money';\nimport { cartTotal } from './cart';\nformatPrice(cartTotal());" },
    { path: 'src/page.ts', content: "import { cartTotal } from './cart';\nimport { formatPrice } from './deep/core/money';\nformatPrice(cartTotal());" },
    { path: 'src/unused.ts', content: 'export function lonely() { return 1; }' },
  ];
  const rank = rankedByUse(repo);
  const order = [...rank].sort((a, b) => b[1] - a[1]).map(([path]) => path);
  assert.equal(order[0], 'src/deep/core/money.ts');
  assert.equal(order[1], 'src/cart.ts');
  assert.equal(rank.get('src/unused.ts'), 0);
});
