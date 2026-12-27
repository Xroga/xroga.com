/** Public GitLab repositories, beside GitHub's: the same listing and file reading. Only gitlab.com's public addresses are asked.
 *  A GitLab repository is written "gitlab:group/project" inside Xroga, so it is never mistaken for a GitHub one. */

export const GITLAB_PREFIX = 'gitlab:';
const ADDRESS = /^(?:(?:https?:\/\/)?(?:www\.)?gitlab\.com\/|(?:ssh:\/\/)?git@gitlab\.com[:/])/i;
const PART = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,199}$/;

export interface GitlabNamed { repo: string; version: string; file?: string }

/** A GitLab address as copied from the browser: groups may be nested, and "/-/" ends the project's own path. */
export function gitlabNamed(line: string): GitlabNamed | undefined {
  const said = line.trim();
  if (/\s/.test(said) || !ADDRESS.test(said)) return undefined;
  const [project = '', inside = ''] = said.replace(ADDRESS, '').replace(/[?#].*$/, '').replace(/\/+$/, '').split('/-/');
  const parts = project.replace(/\.git$/i, '').split('/');
  if (parts.length < 2 || !parts.every((part) => PART.test(part))) return undefined;
  const [kind, version, ...path] = inside.split('/');
  const file = /^(?:tree|blob|raw)$/.test(kind ?? '') ? path.join('/') : '';
  return { repo: GITLAB_PREFIX + parts.join('/'), version: /^(?:tree|blob|raw)$/.test(kind ?? '') && version ? version : 'HEAD', ...(file ? { file } : {}) };
}

const api = (repo: string) => `https://gitlab.com/api/v4/projects/${encodeURIComponent(repo.slice(GITLAB_PREFIX.length))}`;

export const gitlabFileAddress = (repo: string, version: string, path: string) =>
  `${api(repo)}/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(version)}`;

/** Every file of a repository, a hundred to a page, up to three thousand. */
export async function gitlabTree(ask: (address: string) => Promise<Response | undefined>, repo: string, version: string): Promise<string[] | undefined> {
  const files: string[] = [];
  for (let page = 1; page <= 30; page++) {
    const response = await ask(`${api(repo)}/repository/tree?recursive=true&per_page=100&page=${page}&ref=${encodeURIComponent(version)}`);
    if (!response) return page === 1 ? undefined : files;
    const listed = (await response.json()) as Array<{ path: string; type: string }>;
    files.push(...listed.filter((item) => item.type === 'blob').map((item) => item.path));
    if (listed.length < 100) break;
  }
  return files;
}
