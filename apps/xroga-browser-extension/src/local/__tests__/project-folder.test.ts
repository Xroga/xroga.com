import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { FolderError, safeSegments, writeInFolder, type FolderHandle } from '../project-folder';

function fakeDir(files = new Map<string, string>(), prefix = ''): FolderHandle & { files: Map<string, string> } {
  const dir = {
    name: 'root', files,
    getDirectoryHandle: async (n: string) => fakeDir(files, prefix + n + '/'),
    getFileHandle: async (n: string) => ({ createWritable: async () => { let buf = ''; return { write: async (d: unknown) => { buf += typeof d === 'string' ? d : new TextDecoder().decode(d as Uint8Array); }, close: async () => { files.set(prefix + n, buf); } }; } }),
  };
  return dir as never;
}

describe('project folder', () => {
  it('accepts plain relative paths and creates sub-folders', async () => {
    const root = fakeDir();
    expect(await writeInFolder(root, 'reports/2026/summary.md', '# hi')).toBe('reports/2026/summary.md');
    expect(root.files.get('reports/2026/summary.md')).toBe('# hi');
  });
  it('refuses every way out of the folder', () => {
    for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:\\Windows\\x', '\\\\server\\share\\x', 'a//b/..', '', 'a/./b', 'con.txt', 'a/aux', 'name.', 'a:b', 'x\0y'])
      expect(() => safeSegments(bad), bad).toThrow(FolderError);
  });
  it('writes nothing for a refused path', async () => {
    const root = fakeDir();
    await expect(writeInFolder(root, '../escape.txt', 'x')).rejects.toMatchObject({ code: 'BAD_PATH' });
    expect(root.files.size).toBe(0);
  });
});
