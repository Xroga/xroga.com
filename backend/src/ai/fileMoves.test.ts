import assert from 'node:assert/strict';
import test from 'node:test';
import { acrossRepository, usesOfRemoved } from './acrossRepository.js';
import { builderStepSchema, builderStepMessages, lookInRepository, lookupGaps, outlineOf, readBuilderStep, readParts } from './browserBuilderStep.js';
import { readFileChanges, relinked } from './fileMoves.js';

const move = (moves: Array<[string, string]>, files: Record<string, string>) => {
  const map = new Map(moves), paths = new Set(Object.keys(files));
  return Object.fromEntries(Object.entries(files).map(([path, body]) => [map.get(path) ?? path, relinked(body, path, map.get(path) ?? path, map, paths)]));
};

test('imports follow a moved file, and the moved file still finds its own', () => {
  const after = move([['src/lib/cart.ts', 'src/shop/basket.ts'], ['src/ui/index.tsx', 'src/view/index.tsx']], {
    'src/lib/cart.ts': "import { db } from './db';\nimport css from '../style.css';\nimport React from 'react';\nexport const cart = 1;",
    'src/lib/db.ts': "export const db = 1;",
    'src/style.css': "@import './base.css';\n.a { background: url(img/a.png) }",
    'src/ui/index.tsx': "import { cart } from '../lib/cart';",
    'src/app.tsx': "import { cart } from './lib/cart.js';\nimport { ui } from './ui';\nconst later = () => import('@/lib/cart');\nexport * from './lib/db';",
  });
  assert.equal(after['src/shop/basket.ts'], "import { db } from '../lib/db';\nimport css from '../style.css';\nimport React from 'react';\nexport const cart = 1;");
  assert.equal(after['src/view/index.tsx'], "import { cart } from '../shop/basket';");
  assert.equal(after['src/app.tsx'], "import { cart } from './shop/basket.js';\nimport { ui } from './view';\nconst later = () => import('@/shop/basket');\nexport * from './lib/db';");
  assert.equal(after['src/style.css'], "@import './base.css';\n.a { background: url(img/a.png) }");
});

test('pages and Python modules follow too', () => {
  const page = move([['script.js', 'js/app.js'], ['about.html', 'pages/about.html']], {
    'index.html': '<a href="about.html#team">About</a><script src="script.js"></script><a href="https://x.y/about.html">x</a>',
    'about.html': '<link href="styles.css"><a href="/index.html">Home</a>', 'script.js': '', 'styles.css': '',
  });
  assert.equal(page['index.html'], '<a href="pages/about.html#team">About</a><script src="js/app.js"></script><a href="https://x.y/about.html">x</a>');
  assert.equal(page['pages/about.html'], '<link href="../styles.css"><a href="/index.html">Home</a>');
  const python = move([['app/tools/mail.py', 'app/send/mailer.py']], {
    'app/main.py': 'from app.tools.mail import send\nfrom .tools.mail import send as s\nimport os\n', 'app/tools/mail.py': 'from .base import Base\nfrom app.config import KEY\n', 'app/tools/base.py': '', 'app/config.py': '',
  });
  assert.equal(python['app/main.py'], 'from app.send.mailer import send\nfrom .send.mailer import send as s\nimport os\n');
  assert.equal(python['app/send/mailer.py'], 'from ..tools.base import Base\nfrom app.config import KEY\n');
});

const files = { 'src/a.ts': "import { b } from './b';\nexport const a = b;\n", 'src/b.ts': 'export const b = 1;\n', 'src/old.ts': 'export const old = 1;\n' };

test('a reply moves and deletes files, and may edit the moved one in the same breath', () => {
  const read = readBuilderStep('write', 'Tidied up.\n\n```move\nsrc/b.ts -> src/lib/b.ts\n```\n\n```remove\nsrc/old.ts\n```\n\n```ts path=src/b.ts\n<<<<<<< SEARCH\nexport const b = 1;\n=======\nexport const b = 2;\n>>>>>>> REPLACE\n```\n', files);
  assert.ok(read && 'files' in read);
  assert.deepEqual(read.files, { 'src/a.ts': "import { b } from './lib/b';\nexport const a = b;\n", 'src/lib/b.ts': 'export const b = 2;\n' });
  assert.deepEqual(read.removed?.sort(), ['src/b.ts', 'src/old.ts']);
  assert.equal(read.report, 'Tidied up.');
  assert.equal(read.unapplied, undefined);
});

test('only taking files away is a change of its own; what cannot be done is said', () => {
  const only = readBuilderStep('write', '```remove\nsrc/old.ts\n```', files);
  assert.deepEqual(only, { files: {}, removed: ['src/old.ts'] });
  const wrong = readBuilderStep('write', '```remove\nsrc/none.ts\nsrc/far.ts\n```\n```move\nsrc/a.ts -> src/b.ts\nsrc/b.ts -> ../up.ts\n```', files, '- src/far.ts\n  export const far', true);
  assert.ok(wrong && 'files' in wrong);
  assert.equal(wrong.removed, undefined);
  assert.equal(wrong.unapplied?.length, 4);
  assert.match(wrong.unapplied!.join('\n'), /src\/none\.ts is not among the files[\s\S]*src\/far\.ts was not shown to you[\s\S]*a file is already there[\s\S]*not a path that can be used/);
  assert.deepEqual(readFileChanges('```move\n- `a b.ts` → `c d.ts`\n```').moves, [['a b.ts', 'c d.ts']]);
});

const branch = [...Object.entries(files).map(([path, content]) => ({ path, content })),
  { path: 'src/far.ts', content: "import { b } from './b';\nimport { old } from './old';\nexport function far() {\n  return b;\n}\n" }, { path: 'src/other.ts', content: "import { old } from 'old';\n" }];

test('a move reaches the importers that were never shown, and an edit reaches a file seen only in part', () => {
  const reply = readBuilderStep('write', '```move\nsrc/b.ts -> src/lib/b.ts\n```\n```ts path=src/far.ts\n<<<<<<< SEARCH\n  return b;\n=======\n  return b + 1;\n>>>>>>> REPLACE\n```', files, '- src/far.ts', true);
  assert.ok(reply && 'files' in reply && reply.everywhere);
  const done = acrossRepository(branch, reply.everywhere, new Set(Object.keys(files)));
  assert.deepEqual(done.problems, []);
  assert.deepEqual(done.after, { 'src/far.ts': "import { b } from './lib/b';\nimport { old } from './old';\nexport function far() {\n  return b + 1;\n}\n" });
  assert.match(acrossRepository(branch, { renames: [], rewrites: [], edits: [{ path: 'src/far.ts', search: 'nothing like it', replace: '' }] }, new Set()).problems[0]!, /src\/far\.ts was not made: the SEARCH lines are not in the file/);
});

test('what still imports a deleted file is found', () => {
  assert.deepEqual(usesOfRemoved(branch, [{ path: 'src/old.ts', name: '*' }]), [{ path: 'src/old.ts', name: '*', files: ['src/far.ts'] }]);
  assert.deepEqual(usesOfRemoved(branch, [{ path: 'src/old.ts', name: '*' }, { path: 'src/far.ts', name: '*' }]), []);
});

const long = 'export class Store {\n  save(row) {\n    return db.put(row);\n  }\n}\n' + Array.from({ length: 9_000 }, (_, i) => `export const item${i} = ${i};`).join('\n') + '\nexport function last() {\n  return "needle";\n}\n';

test('a file too long to give whole is mapped, read by its parts and searched', () => {
  const repo = [{ path: 'src/big.ts', content: long }, { path: 'src/s.ts', content: 'needle' }];
  const given = lookInRepository(repo, ['src/big.ts'], ['needle']);
  assert.deepEqual(Object.keys(given), ['src/s.ts']);
  assert.match(lookupGaps(repo, [], given, ['src/big.ts'], []), /too large to show whole \(\d+ lines\)[\s\S]*export class Store {2}\[1-5\]\n {4}save\(row\)/);
  const parts = readParts(repo, given, ['src/big.ts#Store.save', 'src/big.ts:1-1', 'src/none.ts#x'], ['needle']);
  assert.match(parts, /src\/big\.ts#Store\.save \(lines 2-4 of/);
  assert.match(parts, /src\/big\.ts:1-1 \(lines 1-1 of/);
  assert.match(parts, /src\/none\.ts is not in the repository/);
  assert.match(parts, /src\/big\.ts#last \(lines[\s\S]*return "needle"/);
  assert.equal(readParts([{ path: '.env', content: 'KEY=1' }], {}, ['.env:1-2'], []).includes('KEY=1'), false);
});

test('the map names every file before it details any of them', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ path: `src/f${i}.ts`, content: long }));
  const outline = outlineOf(many, ['z/last.bin'], 3_000);
  assert.equal([...outline.matchAll(/^- /gm)].length, 31);
  assert.ok(outline.length <= 3_100);
});

test('the model is told how to move, delete and read a part', () => {
  const step = builderStepSchema.parse({ step: 'write', attempt: crypto.randomUUID(), request: 'x', plan: ['x'], files, repository: true, outline: '- src/far.ts' });
  const text = JSON.stringify(builderStepMessages(step));
  assert.match(text, /opening line is remove/);
  assert.match(text, /opening line is move/);
  assert.match(text, /read: <path>#<name>/);
});
