import assert from 'node:assert/strict';
import test from 'node:test';
import { dependentNotes, dependents, testsFor } from './codeMap.js';

const file = (path: string, content = '') => ({ path, content });

test('direct and second-step users are found, through relative, .js and alias imports', () => {
  const repo = [
    file('src/lib/price.ts'),
    file('src/lib/cart.ts', "import { price } from './price.js';"),
    file('src/app/page.tsx', "import { cart } from '@/lib/cart';"),
    file('src/app/far.tsx', "import Page from './page';"),
    file('src/other.ts', "import x from 'price';"),
  ];
  assert.deepEqual(dependents(repo, ['src/lib/price.ts']), [{ target: 'src/lib/price.ts', files: ['src/lib/cart.ts', 'src/app/page.tsx'] }]);
});

test('python imports and index files are followed', () => {
  const repo = [
    file('app/models/__init__.py'), file('app/models/user.py'),
    file('app/api.py', 'from app.models import user'), file('app/models/admin.py', 'from .user import User'),
    file('web/ui/index.ts'), file('web/main.ts', "export * from './ui';"),
  ];
  assert.deepEqual(dependents(repo, ['app/models/user.py'])[0]!.files.sort(), ['app/api.py', 'app/models/admin.py']);
  assert.deepEqual(dependents(repo, ['web/ui/index.ts'])[0]!.files, ['web/main.ts']);
});

test('an ambiguous alias and an unused file say nothing; a cycle ends', () => {
  assert.equal(dependentNotes([file('a/x.ts'), file('b/x.ts'), file('c.ts', "import '@/x';")], ['a/x.ts']), '');
  assert.deepEqual(dependents([file('a.ts', "import './b';"), file('b.ts', "import './a';")], ['a.ts'])[0]!.files, ['b.ts']);
});

test('the tests of a file are those that import it and those named after it, when the name is its own', () => {
  const repo = [file('src/cart.ts'), file('src/cart.test.ts'), file('test/flow.test.ts', "import '../src/cart';"), file('a/util.py'), file('b/util.py'), file('test_util.py'), file('Pay.java'), file('PayTest.java')];
  assert.deepEqual(testsFor(repo, ['src/cart.ts', 'a/util.py', 'Pay.java', 'src/cart.test.ts']), [{ target: 'src/cart.ts', files: ['test/flow.test.ts', 'src/cart.test.ts'] }, { target: 'Pay.java', files: ['PayTest.java'] }]);
  assert.match(dependentNotes(repo, ['src/cart.ts']), /used by test\/flow\.test\.ts[\s\S]*Tests that cover it[\s\S]*src\/cart\.test\.ts/);
});

test('files nothing imports or names are listed, and started or named ones are not', async () => {
  const { unusedFiles } = await import('./codeMap.js');
  assert.deepEqual(unusedFiles([
    { path: 'src/main.ts', content: "import { a } from './used';\nconst page = 'loaded-by-path';" }, { path: 'src/used.ts', content: 'export const a = 1' },
    { path: 'src/old-cart.ts', content: 'export const b = 1' }, { path: 'src/old-cart.test.ts', content: "import './old-cart'" },
    { path: 'src/loaded-by-path.ts', content: '' }, { path: 'app/shop/page.tsx', content: '' }, { path: 'vite.config.ts', content: '' },
  ]), ['src/old-cart.ts']);
});

test('functions nobody names are listed, and one that is named anywhere is not', async () => {
  const { unusedNames, unusedNotes } = await import('./codeMap.js');
  const project = [
    { path: 'src/main.ts', content: "import { total } from './cart';\ntotal();" },
    { path: 'src/cart.ts', content: 'export function total() { return round(1); }\nfunction round(n: number) { return n; }\nexport const oldTotal = (n: number) => n;\nexport class Coupon {}\nexport const RATE = 2;' },
    { path: 'src/plugins.json', content: '{"use":"Coupon"}' }, { path: 'lib/tax.py', content: 'def rate():\n    return 1\n\ndef _old():\n    return rate()\n' }, { path: 'lib/run.py', content: 'from lib.tax import rate\nrate()' },
  ];
  assert.deepEqual(unusedNames(project), [{ path: 'src/cart.ts', name: 'oldTotal', line: 3 }, { path: 'lib/tax.py', name: '_old', line: 4 }]);
  assert.match(unusedNotes(project), /oldTotal in src\/cart\.ts, line 3/);
});
