import assert from 'node:assert/strict';
import test from 'node:test';
import { describeFiles, filesIn, rememberFiles, setFilesOwner, steadily } from './files';

const data = new Map<string, string>();
const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };

test('files the tools report are remembered for the next message and the next chat', () => {
  const output = ['SAVED WINDOWS: C:\\Users\\a\\Downloads\\Xroga\\Windows\\w.esd (4.4 GB). Use it as -Image.',
    '19:59:01 DONE: 90 drivers in C:\\Users\\a\\Downloads\\Xroga\\Windows\\drivers-1. Give this to Write.', 'D:\\not\\reported'].join('\r\n');
  const found = filesIn('run', {}, { output });
  assert.deepEqual(found, ['C:\\Users\\a\\Downloads\\Xroga\\Windows\\w.esd', 'C:\\Users\\a\\Downloads\\Xroga\\Windows\\drivers-1']);
  assert.deepEqual(filesIn('write', { path: '/home/a/notes.md' }, {}), ['/home/a/notes.md']);
  setFilesOwner('u', store);
  rememberFiles(found);
  assert.match(describeFiles(), /w\.esd[\s\S]*drivers-1[\s\S]*system index/);
  setFilesOwner('someone-else', store);
  assert.doesNotMatch(describeFiles(), /w\.esd/);
});

test('the computer is described in the same words for a whole task, and again when a drive comes or the connection changes', () => {
  const tell = steadily();
  let told = 0;
  const say = (now: string) => tell(now, () => `told ${told += 1}`);
  const one = (free: number) => `true|auto||{"drives":[{"name":"C:\\\\","freeBytes":${free},"totalBytes":5}]}`;
  assert.equal(say(one(100)), 'told 1');
  assert.equal(say(one(99)), 'told 1');
  assert.equal(say(one(99).replace(']', ',{"name":"E:\\\\","freeBytes":1}]')), 'told 2');
  assert.equal(say(one(99).replace('true', 'false')), 'told 3');
});
