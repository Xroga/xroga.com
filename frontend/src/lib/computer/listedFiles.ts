/** Read, watched or edited in its own program. Anything else is reached through its folder, never started from a button. */
const OPENS = /\.(png|jpe?g|webp|gif|bmp|svg|mp4|webm|mov|mkv|mp3|wav|ogg|glb|gltf|blend|stl|obj|fbx|usdz|pdf|txt|md|csv|json|docx|xlsx|pptx|html?)$/i;

export interface ListedFile { path: string; name: string; folder: string; label?: string; opens: boolean }

/** One full path per line, optionally "| what it is". Lines that are not a path on this computer are left out. */
export function listedFiles(text: string): ListedFile[] {
  const seen = new Set<string>();
  return text.split('\n').flatMap(line => {
    const [raw = '', ...label] = line.split('|');
    const path = raw.trim().replace(/^["'`]|["'`]$/g, '');
    // A drive or the root, never another machine on the network.
    if (!/^(?:[a-z]:[\\/]|\/(?!\/))[^<>"*?]+$/i.test(path) || seen.has(path)) return [];
    seen.add(path);
    const cut = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
    const name = path.slice(cut + 1);
    if (!name) return [];
    const folder = path.slice(0, cut) || '/';
    return [{ path, name, folder: /^[a-z]:$/i.test(folder) ? `${folder}\\` : folder, label: label.join('|').trim() || undefined, opens: OPENS.test(name) }];
  });
}
