import assert from 'node:assert/strict';
import test from 'node:test';
import { dependentNotes, dependents } from './codeMap.js';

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
