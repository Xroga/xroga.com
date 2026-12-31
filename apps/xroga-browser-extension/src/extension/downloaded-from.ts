/** The web address the newest download with this file's name came from; undefined when it is not a download with one. */
export async function downloadedFrom(fileAddress: string): Promise<string | undefined> {
  const last = fileAddress.split(/[\\/]/).pop() ?? '';
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    /* a bare % in a name */
  }
  if (!name) return undefined;
  const items = await chrome.downloads?.search({ orderBy: ['-startTime'], limit: 100 }).catch(() => []);
  const item = items?.find(d => d.filename.split(/[\\/]/).pop()?.toLowerCase() === name.toLowerCase());
  return [item?.finalUrl, item?.url].find(u => /^https?:/i.test(u ?? ''));
}
