import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { around, findPart, outlineLines, partAsked, partsHolding, partsOf, readPart } from './symbolParts.js';

const shop = `import { db } from './db';

/** Adds up. */
export function total(
  items: Item[],
  rate = 0.2,
): number {
  const inner = () => 1;
  return items.length;
}

export class Cart<T> extends Base {
  private items: T[] = [];
  constructor(readonly owner: string) {
    super();
  }
  async add(item: T): Promise<void> {
    if (!item) return;
    this.items.push(item);
  }
  onChange = (item: T) => {
    this.add(item);
  };
}

export const api = {
  list: async () => db.all(),
  save(row: Row) {
    return db.put(row);
  },
};
const one = 1;
`;

test('a file is read as its definitions with those inside them', () => {
  const parts = partsOf(shop);
  assert.deepEqual(parts.map((part) => [part.name, part.line, part.end]), [['total', 4, 10], ['Cart', 12, 24], ['api', 26, 31], ['one', 32, 32]]);
  assert.deepEqual(parts[1]!.parts.map((part) => part.name), ['constructor', 'add', 'onChange']);
  assert.deepEqual(parts[2]!.parts.map((part) => part.name), ['list', 'save']);
  assert.equal(around(parts, 18)?.name, 'Cart.add');
  assert.equal(findPart(parts, 'Cart.add')?.line, 17);
  assert.match(outlineLines(parts, 20).join('\n'), /export class Cart<T> extends Base {2}\[12-24\]\n {4}constructor/);
});

test('Python, Go, C# and SQL are read by the same rule', () => {
  assert.deepEqual(partsOf('class A(Base):\n    def run(self):\n        return 1\n\n    @staticmethod\n    def stop():\n        pass\n\ndef main():\n    pass\n').map((part) => [part.name, part.end, part.parts.map((one) => one.name)]), [['A', 7, ['run', 'stop']], ['main', 10, []]]);
  assert.deepEqual(partsOf('func (r *Repo) Save(x int) error {\n\treturn nil\n}\n\ntype Repo struct {\n\tdb int\n}\n').map((part) => [part.name, part.end]), [['Save', 3], ['Repo', 7]]);
  assert.deepEqual(partsOf('namespace Shop\n{\n    public class Cart\n    {\n        public int Total(int a)\n        {\n            return a;\n        }\n    }\n}\n')[0]!.parts[0]!.parts.map((part) => [part.name, part.line, part.end]), [['Total', 5, 8]]);
  assert.deepEqual(partsOf('create table if not exists orders (\n  id int\n);\ncreate policy own on orders\n  for select using (true);\n').map((part) => part.name), ['orders', 'own']);
});

test('one part is given with its comment, by name or by lines, and says where it stands', () => {
  assert.match(readPart('src/shop.ts#total', shop, 9_000), /^src\/shop\.ts#total \(lines 3-10 of 33\)\.\n```\n\/\*\* Adds up\. \*\/\nexport function total\([\s\S]*\n}\n```$/);
  assert.match(readPart('src/shop.ts:12-13', shop, 9_000), /lines 12-13 of 33\)\.\n```\nexport class Cart/);
  assert.match(readPart('src/shop.ts#nothing', shop, 9_000), /defines nothing named nothing\. It holds:\n {2}export function total/);
  const cut = readPart('src/shop.ts:1-33', shop, 120);
  assert.match(cut, /It goes on; ask for src\/shop\.ts:(\d+)-/);
  assert.equal(partAsked('src/shop.ts'), undefined);
});

test('a search in a long file gives the parts that hold the text, each once', () => {
  const found = partsHolding('src/shop.ts', shop, 'items', 9_000);
  assert.equal([...found.matchAll(/^src\/shop\.ts[#:]\S+ \(lines/gm)].length, 3);
  assert.match(found, /#total/);
  assert.match(found, /#Cart\.add/);
});

test('the copy the page uses is this one', () => {
  const same = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(same('../../../frontend/src/lib/symbolParts.ts'), same('./symbolParts.ts'));
});
