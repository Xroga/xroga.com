import assert from 'node:assert/strict';
import test from 'node:test';
import { dependentNotes, dependents } from './codeMap.js';

const file = (path: string, content = '') => ({ path, content });

test('users are found to the end of the chain, nearest first, through relative, .js and alias imports', () => {
  const repo = [
    file('src/lib/price.ts'),
    file('src/lib/cart.ts', "import { price } from './price.js';"),
    file('src/app/page.tsx', "import { cart } from '@/lib/cart';"),
    file('src/app/far.tsx', "import Page from './page';"),
    file('src/other.ts', "import x from 'price';"),
  ];
  assert.deepEqual(dependents(repo, ['src/lib/price.ts']), [{ target: 'src/lib/price.ts', files: ['src/lib/cart.ts', 'src/app/page.tsx', 'src/app/far.tsx'] }]);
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

test('a changed shared type reaches both apps that use the package, and not the app that does not', () => {
  const repo = [
    file('packages/shared/package.json', '{"name":"@acme/shared","main":"dist/index.js","exports":{".":{"types":"./dist/index.d.ts","import":"./dist/index.js"},"./money":"./src/money.ts"}}'),
    file('packages/shared/src/index.ts', "export * from './user';"), file('packages/shared/src/user.ts'), file('packages/shared/src/money.ts'),
    file('apps/web/page.tsx', "import type { User } from '@acme/shared';"), file('apps/admin/list.ts', "import { User } from '@acme/shared';"),
    file('apps/admin/pay.ts', "import { Money } from '@acme/shared/money';"), file('apps/docs/index.ts', "import x from '@acme/other';"),
  ];
  assert.deepEqual(dependents(repo, ['packages/shared/src/user.ts'])[0]!.files, ['packages/shared/src/index.ts', 'apps/web/page.tsx', 'apps/admin/list.ts']);
  assert.deepEqual(dependents(repo, ['packages/shared/src/money.ts'])[0]!.files, ['apps/admin/pay.ts']);
});

test('two packages with one name, and a broken manifest, are not guessed at', () => {
  const repo = [file('a/package.json', '{"name":"same"}'), file('a/index.ts'), file('b/package.json', '{"name":"same"}'), file('b/index.ts'), file('c/package.json', '{'), file('d.ts', "import 'same';")];
  assert.deepEqual(dependents(repo, ['a/index.ts', 'b/index.ts']), []);
});

test('an ambiguous alias and an unused file say nothing; a cycle ends', () => {
  assert.equal(dependentNotes([file('a/x.ts'), file('b/x.ts'), file('c.ts', "import '@/x';")], ['a/x.ts']), '');
  assert.deepEqual(dependents([file('a.ts', "import './b';"), file('b.ts', "import './a';")], ['a.ts'])[0]!.files, ['b.ts']);
});
