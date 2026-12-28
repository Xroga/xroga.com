import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workspaceRequest } from '../bridge';
import { resetServerSearch, serverSearch } from '../web-search';

vi.mock('../bridge', () => ({
  contentApi: async () => undefined, workspaceRequest: vi.fn() }));
const asked = vi.mocked(workspaceRequest);

describe('serverSearch', () => {
  beforeEach(() => {
    resetServerSearch();
    asked.mockReset();
  });

  it('returns web results once per question', async () => {
    asked.mockResolvedValue({ results: [{ title: '', url: 'https://a.example', snippet: ' two\n lines ' }, { url: 'ftp://no' }] });
    const first = await serverSearch('run', 'q');
    expect(first).toEqual([{ title: 'https://a.example', url: 'https://a.example', snippet: 'two lines' }]);
    expect(await serverSearch('run', 'q')).toBe(first);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it.each([404, 403, 401])('answers nothing on failure and stops asking a server that refuses the route (%i)', async status => {
    asked.mockRejectedValue(Object.assign(new Error('missing'), { status }));
    expect(await serverSearch('run', 'q')).toBeUndefined();
    expect(await serverSearch('run', 'other')).toBeUndefined();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
