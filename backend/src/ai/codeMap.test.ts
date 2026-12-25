import assert from 'node:assert/strict';
import test from 'node:test';
import { dependentNotes, dependents, testsFor } from './codeMap.js';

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

test('files of other languages are followed by their imports, their type names and their package', () => {
  const used = (repo: Array<{ path: string; content: string }>, target: string) => dependents(repo, [target])[0]?.files ?? [];
  assert.deepEqual(used([file('go.mod', 'module shop.io/app\n'), file('cart/total.go', 'package cart\nfunc Total() int { return tax() }'), file('cart/tax.go', 'package cart\nfunc tax() int { return 1 }'),
    file('api/serve.go', 'package api\nimport (\n\t"net/http"\n\t"shop.io/app/cart"\n)\nfunc Serve() { cart.Total() }'), file('api/other.go', 'package api\nfunc x() { y.Total() }')], 'cart/tax.go'), ['cart/total.go', 'api/serve.go']);
  assert.deepEqual(used([file('src/Pay.java', 'package a;\npublic final class Pay {}'), file('src/Shop.java', '// Pay is old\nclass Shop {}'), file('src/Desk.kt', 'class Desk(val pay: Pay)')], 'src/Pay.java'), ['src/Desk.kt']);
  assert.deepEqual(used([file('app/models/order.rb', 'class Order < Base\nend'), file('app/jobs/mail.rb', 'class Mail\n  Order.find(1)\nend')], 'app/models/order.rb'), ['app/jobs/mail.rb']);
  assert.deepEqual(used([file('app/Models/User.php', '<?php\nclass User {}'), file('app/Http/Home.php', '<?php\nuse App\\Models\\User;\nclass Home {}')], 'app/Models/User.php'), ['app/Http/Home.php']);
  assert.deepEqual(used([file('A.cs', 'public class Node {}'), file('B.cs', 'internal class Node {}'), file('C.cs', 'class Tree { Node n; }')], 'A.cs'), []);
  assert.deepEqual(used([file('src/main.rs', 'mod shop;\nuse crate::shop::cart::Cart;'), file('src/shop/mod.rs', 'pub mod cart;'), file('src/shop/cart.rs', 'pub struct Cart;')], 'src/shop/cart.rs').sort(), ['src/main.rs', 'src/shop/mod.rs']);
  assert.deepEqual(used([file('lib/math.h'), file('lib/math.c', '#include "math.h"'), file('main.c', '#include "lib/math.h"')], 'lib/math.c'), ['main.c']);
  assert.deepEqual(used([file('lib/ui/card.dart'), file('lib/main.dart', "import 'package:shop/ui/card.dart';")], 'lib/ui/card.dart'), ['lib/main.dart']);
});

test('python names over several lines and in a list are followed, and an import that is commented out is not', () => {
  const repo = [file('app/a.py'), file('app/b.py'), file('app/c.py'), file('run.py', 'from app import (\n    a,  # first\n    b,\n)\nimport os, app.c as c')];
  for (const target of ['app/a.py', 'app/b.py', 'app/c.py']) assert.deepEqual(dependents(repo, [target])[0]?.files, ['run.py'], target);
  assert.deepEqual(dependents([file('a.ts'), file('b.ts', "// import './a';")], ['a.ts']), []);
});

test('imports through the names a project gives its own folders and packages are followed, so a used file is not called unused', async () => {
  const { unusedFiles } = await import('./codeMap.js');
  const repo = [
    file('tsconfig.json', '{\n  // where things are\n  "compilerOptions": { "baseUrl": ".", "paths": { "@ui/*": ["web/components/*"], "config": ["web/settings.ts"], }, },\n}'),
    file('web/components/button.tsx', 'export const Button = 1;'), file('web/settings.ts', 'export const a = 1;'), file('web/helpers/money.ts', 'export const m = 1;'),
    file('packages/core/package.json', '{"name":"@acme/core","main":"dist/index.js","exports":{".":"./dist/index.js","./tax":{"import":"./dist/tax/rate.js"}}}'),
    file('packages/core/src/index.ts', "export * from './cart';"), file('packages/core/src/cart.ts', 'export const c = 1;'), file('packages/core/src/tax/rate.ts', 'export const r = 1;'),
    file('packages/core/src/plan/list.ts', 'export const l = 1;'), file('packages/core/src/leftover.ts', 'export const z = 1;'),
    file('web/main.tsx', "import { Button } from '@ui/button';\nimport { a } from 'config';\nimport { m } from 'web/helpers/money';\nimport { c } from '@acme/core';\nimport { r } from '@acme/core/tax';\nimport { l } from '@acme/core/plan/list';\nimport React from 'react';"),
  ];
  assert.deepEqual(unusedFiles(repo), ['packages/core/src/leftover.ts']);
  for (const path of ['web/components/button.tsx', 'web/settings.ts', 'web/helpers/money.ts', 'packages/core/src/index.ts', 'packages/core/src/tax/rate.ts']) assert.deepEqual(dependents(repo, [path], 1), [{ target: path, files: ['web/main.tsx'] }], path);
});

test('in other languages a function kept inside its file that nobody names is listed, and one a framework calls is not', async () => {
  const { unusedNames } = await import('./codeMap.js');
  const names = (path: string, content: string) => unusedNames([file(path, content)]).map((one) => `${one.name}:${one.line}`);
  assert.deepEqual(names('a.go', 'package a\n\nfunc main() { run() }\nfunc run() {}\nfunc old(x int) {}\nfunc Offered() {}\nfunc (c Cart) total() {}\n'), ['old:5']);
  assert.deepEqual(names('a.rs', 'pub fn open() { used(); }\nfn used() {}\nfn left() {}\nimpl Display for A {\n    fn fmt() {}\n}\n#[test]\nfn checks() {}\n'), ['left:3']);
  assert.deepEqual(names('A.java', 'class A {\n  public void go() { step(); }\n  private void step() {}\n  private List<String> forgotten(int a) { return null; }\n  @PostConstruct\n  private void begin() {}\n}\n'), ['forgotten:4']);
  assert.deepEqual(names('a.php', '<?php\nfunction gone() {}\nclass B {\n  public function shown() { $this->used(); }\n  private function used() {}\n  private static function stale() {}\n}\n'), ['gone:2', 'stale:6']);
  assert.deepEqual(names('A.cs', 'class A {\n  public void Go() { Step(); }\n  private void Step() {}\n  private async Task<int> Rest() { }\n}\n'), ['Rest:4']);
  assert.deepEqual(names('A.kt', 'class A {\n  fun go() = step()\n  private fun step() = 1\n  private suspend fun rest(a: Int) = 2\n}\n'), ['rest:4']);
  assert.deepEqual(names('a.swift', 'struct A {\n  func go() { step() }\n  private func step() {}\n  fileprivate func rest() {}\n}\n'), ['rest:4']);
  assert.deepEqual(names('a.dart', 'class A {\n  void go() { _step(); }\n  void _step() {}\n  Future<int> _rest() async { return 1; }\n}\n'), ['_rest:4']);
});
