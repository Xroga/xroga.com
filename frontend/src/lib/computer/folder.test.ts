import assert from 'node:assert/strict';
import test from 'node:test';
import { folderTool, type FileHandle, type FolderHandle } from './folder';

function file(name: string, initial: Blob | string = ''): FileHandle {
  let data = new Blob([initial]);
  return {
    kind: 'file', name,
    getFile: async () => data,
    createWritable: async () => {
      let next: Blob | string = '';
      return { write: async value => { next = value; }, close: async () => { data = new Blob([next]); } };
    },
  };
}

function folder(name: string, children: (FileHandle | FolderHandle)[] = []): FolderHandle {
  const entries = new Map(children.map(child => [child.name, child]));
  const get = <T extends FileHandle | FolderHandle>(child: string, kind: T['kind'], make: (() => T) | undefined): T => {
    let found = entries.get(child);
    if (!found && make) entries.set(child, found = make());
    if (!found || found.kind !== kind) throw new Error(`${child} not found`);
    return found as T;
  };
  return {
    kind: 'directory', name,
    getDirectoryHandle: async (child, options) => get<FolderHandle>(child, 'directory', options?.create ? () => folder(child) : undefined),
    getFileHandle: async (child, options) => get<FileHandle>(child, 'file', options?.create ? () => file(child) : undefined),
    removeEntry: async child => { if (!entries.delete(child)) throw new Error(`${child} not found`); },
    values: async function* () { yield* [...entries.values()]; },
  };
}

const sample = () => folder('Work', [file('prices.txt', 'Tea: 10'), file('old.tmp', 'x'), folder('Photos', [file('a.jpg', 'same')]), file('b.jpg', 'same')]);
const names = async (root: FolderHandle, path = '') => ((await folderTool(root, 'full', 'list', { path }, false)).result as { entries: { name: string }[] }).entries.map(entry => entry.name).sort();

test('edits, organises and deletes inside the chosen folder', async () => {
  const root = sample();
  assert.equal((await folderTool(root, 'auto', 'edit', { path: 'prices.txt', old: '10', new: '12' }, false)).ok, true);
  assert.equal((await folderTool(root, 'auto', 'read', { path: 'prices.txt' }, false) as { result: { text: string } }).result.text, 'Tea: 12');
  assert.equal((await folderTool(root, 'auto', 'move', { path: 'b.jpg', to: 'Photos/b.jpg' }, false)).ok, true);
  assert.deepEqual(await names(root, 'Photos'), ['a.jpg', 'b.jpg']);
  assert.deepEqual((await folderTool(root, 'auto', 'duplicates', {}, false)).result, { duplicates: [['Photos/a.jpg', 'Photos/b.jpg']] });
  assert.equal((await folderTool(root, 'full', 'delete', { path: 'old.tmp' }, false)).ok, true);
  assert.deepEqual(await names(root), ['Photos', 'prices.txt']);
});

test('each mode asks for its own actions', async () => {
  const root = sample();
  assert.equal((await folderTool(root, 'auto', 'delete', { path: 'old.tmp' }, false)).needsApproval, true);
  assert.equal((await folderTool(root, 'ask', 'write', { path: 'new.txt', text: 'a' }, false)).needsApproval, true);
  assert.equal((await folderTool(root, 'ask', 'read', { path: 'prices.txt' }, false)).ok, true);
  assert.deepEqual(await names(root), ['Photos', 'b.jpg', 'old.tmp', 'prices.txt']);
  assert.equal((await folderTool(root, 'ask', 'delete', { path: 'old.tmp' }, true)).ok, true);
});

test('stays inside the folder, never overwrites on a move and has no commands', async () => {
  const root = sample();
  for (const path of ['../secret', 'C:/Windows', '~/x']) assert.equal((await folderTool(root, 'full', 'read', { path }, false)).ok, false);
  assert.equal((await folderTool(root, 'full', 'move', { path: 'b.jpg', to: 'prices.txt' }, false)).ok, false);
  assert.equal((await folderTool(root, 'full', 'delete', { path: '' }, false)).ok, false);
  assert.match((await folderTool(root, 'full', 'run', { command: 'dir' }, false)).error!, /full computer access|Name a file/);
});
