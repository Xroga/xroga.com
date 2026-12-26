import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import { sitePage } from './browserCheck';
import { newBuildSession, runBuild } from './loop';
import { PLACES, WHERE, markInline, messageOf } from './places';
import { readPointer } from './pointer';
import { inPlainWords } from './summary';
import { readPreviewCheckReport } from '../previewCheck';

test('an error in compiled TypeScript is followed back to the line as it was written, and to who called it', () => {
  const files: Record<string, string> = {
    'src/List.tsx': 'interface Props {\n  rows: string[];\n}\n\nexport function List({ rows }: Props) {\n  return rows.map((row) => row);\n}\n',
    'src/App.tsx': "import { List } from './List';\n\ntype Rows = string[];\n\nexport default function App() {\n  return List({ rows: undefined as unknown as Rows });\n}\n",
  };
  const window = { __sources: files, __maps: {} } as Record<string, unknown>;
  window.window = window;
  window.document = { scripts: [] };
  const page = vm.createContext(window);
  vm.runInContext('\n\n\n\n' + PLACES.trim().replace(/^<script>|<\/script>$/g, ''), page);
  // Node counts a script's lines from its own start, as a page does.
  const load = (name: string, need: (spec: string) => unknown) => {
    const out = ts.transpileModule(files[name]!, { fileName: name, compilerOptions: { sourceMap: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
    (window.__maps as Record<string, string>)[name] = JSON.parse(out.sourceMapText!).mappings;
    const made = { exports: {} as Record<string, (props?: unknown) => unknown> };
    const make = vm.runInContext('(function(code){return new Function("require","module","exports",code)})', page) as (code: string) => (...given: unknown[]) => void;
    make(out.outputText.replace(/\/\/# sourceMappingURL=.*\s*$/, '') + (window.__mark as (name: string) => string)(name))(need, made, made.exports);
    return made.exports;
  };
  const list = load('src/List.tsx', () => ({}));
  const app = load('src/App.tsx', () => list);
  let error: unknown;
  try { app.default!(); } catch (caught) { error = caught; }
  assert.equal((window.__where as (error: unknown) => string)(error),
    '\nWhere: src/List.tsx line 6: return rows.map((row) => row); < called from src/App.tsx line 6: return List({ rows: undefined as unknown as Rows });');
  assert.equal((window.__where as (error: unknown) => string)({ stack: 'Traceback:\n  File "/home/pyodide/src/App.tsx", line 5, in x\n  File "/lib/flask/app.py", line 9, in y\nKeyError' }), '\nWhere: src/App.tsx line 5: export default function App() {');
  assert.equal((window.__where as (error: unknown) => string)(new Error('from a library')), '');
  assert.equal((window.__where as (error: unknown) => string)(undefined), '');
});

test('scripts are named after their files where a page is tried, and never in a page to download', () => {
  const files = { 'index.html': '<html><head></head><body><script src="a b.js"></script><script>go()</script><script type="application/json">{"a":1}</script></body></html>', 'a b.js': 'let a = 1;' };
  const tried = sitePage(files, undefined, true)!;
  assert.match(tried, /let a = 1;\n\/\/# sourceURL=xroga:\/\/\/a%20b\.js\n<\/script>/);
  assert.match(tried, /go\(\)\n\/\/# sourceURL=xroga:\/\/\/index\.html\*1\n<\/script>/);
  assert.match(tried, /<script type="application\/json">{"a":1}<\/script>/);
  assert.doesNotMatch(sitePage(files)!, /sourceURL|__where/);
  assert.equal(markInline('<script src="x.js"></script><p>', 'i.html'), '<script src="x.js"></script><p>');
});

test('the place goes to the repair and stays out of what the person reads', async () => {
  const failure = `Uncaught TypeError: x is undefined${WHERE}a.js line 3: x.y`;
  assert.equal(messageOf(failure), 'Uncaught TypeError: x is undefined');
  assert.equal(inPlainWords(failure), inPlainWords(messageOf(failure)));
  assert.equal(readPreviewCheckReport({ pressed: 1, quiet: [], failed: [{ name: 'Go', error: failure }], loadErrors: [failure] })!.failed[0]!.error, failure);
  assert.deepEqual(readPointer({ xrogaPointer: 'n', error: 'bad', at: '\nWhere: a.js line 1: b' }, 'n'), { error: 'bad\nWhere: a.js line 1: b' });
  assert.deepEqual(readPointer({ xrogaPointer: 'n', error: 'bad', at: 'do this instead' }, 'n'), { error: 'bad' });
  // The same fault on another line after a repair is still the same fault: the second try is told so and thinks harder.
  const efforts: string[] = [], given: string[] = [];
  let line = 0;
  const done = await runBuild(newBuildSession('1', 'x'), {
    plan: async () => ['x'], write: async () => ({ 'a.js': 'v0' }), save: async () => {},
    check: async () => ({ failures: line < 2 ? [`x is undefined${WHERE}a.js line ${++line}: x.y`] : [], checked: [], unchecked: [] }),
    repair: async (_r, _f, failures, effort) => { efforts.push(effort); given.push(failures.at(-1)!); return { 'a.js': 'v' + line }; },
  });
  assert.equal(done.status, 'done');
  assert.deepEqual(efforts, ['none', 'none'], 'more thinking only after the same problem has come back twice');
  assert.match(given[1]!, /a\.js line 2: x\.y$/);
});
