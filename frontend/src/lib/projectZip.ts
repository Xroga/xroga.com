/** A project's files are packed into one download inside the reader's browser; nothing is sent anywhere. */
import { changedArchive, openedProject } from './uploadedProject';

export interface ZipFile { path: string; content: string }

/** A path inside the archive: forward slashes, and never one that could land outside the folder it is opened in. */
export function zipPath(path: string): string {
  return path.replace(/\\/g, '/').split('/').filter(part => part && part !== '.' && part !== '..' && !/^[a-z]:$/i.test(part)).join('/');
}

export const zipName = (project: string) => (project.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project') + '.zip';

export async function projectZip(files: readonly ZipFile[]): Promise<Uint8Array> {
  const JSZip = (await import('jszip')).default;
  const archive = new JSZip();
  for (const file of files) { const path = zipPath(file.path); if (path) archive.file(path, file.content); }
  return archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** `upload` names the ZIP the project came in, which is then handed back with the changes in it. */
export async function downloadProject(project: string, files: readonly ZipFile[], upload?: string, removed?: readonly string[]): Promise<void> {
  const own = openedProject(upload);
  const bytes = own ? await changedArchive(own, Object.fromEntries(files.map(file => [zipPath(file.path), file.content])), removed) : await projectZip(files);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = own ? own.name : zipName(project);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The page with its styles and scripts inside it, as one file that opens anywhere (Onlook's HTML export). */
export function downloadPage(name: string, html: string): void {
  if (!html) return;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = zipName(name).replace(/\.zip$/, '') + '.html';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
