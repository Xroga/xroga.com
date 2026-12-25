import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acrossRepository, usesOfRemoved } from './acrossRepository.js';

const files = (value: Record<string, string>) => Object.entries(value).map(([path, content]) => ({ path, content }));

test('files that still bring in a removed name are found through their imports, also through an index file', () => {
  const repo = files({
    'src/money.ts': 'export const other = 1;',
    'src/index.ts': "export * from './money';",
    'src/cart.ts': "import { price } from './money';\nprice();",
    'src/till.ts': "import { price as p } from './index';\np();",
    'src/shop.ts': "import * as money from './money';\nmoney.price();",
    'src/apart.ts': "import { other } from './money';\nconst price = 2;",
    'src/own.ts': "import { price } from './mine';\nimport { other } from './money';",
    'src/mine.ts': 'export const price = 3;',
    'app/tax.py': 'from app.rates import (\n  vat,\n  duty,\n)\nvat()',
    'app/rates.py': 'duty = 1',
  });
  const found = usesOfRemoved(repo, [{ path: 'src/money.ts', name: 'price' }, { path: 'app/rates.py', name: 'vat' }]);
  assert.deepEqual(found.map((item) => [item.name, item.files.sort()]), [['price', ['src/cart.ts', 'src/shop.ts', 'src/till.ts']], ['vat', ['app/tax.py']]]);
  assert.deepEqual(usesOfRemoved(repo, [{ path: 'src/money.ts', name: 'price' }], { 'src/cart.ts': '', 'src/shop.ts': '', 'src/till.ts': '' }), [], 'files already changed count as they are now');
});

test('a project that exists only in the browser is changed like a repository', () => {
  // a.ts was shown to the model, and is sent as it was before this change.
  const held = { 'a.ts': 'export function total() {}', 'b.ts': "import { total } from './a';\ntotal();", 'c.ts': 'const total = 1;' };
  const done = acrossRepository([], { renames: [['total', 'sum']], rewrites: [] }, new Set(['a.ts']), held);
  assert.deepEqual(done.after, { 'b.ts': "import { sum } from './a';\nsum();" });
  assert.match(done.notes.join(), /c\.ts/);
});
