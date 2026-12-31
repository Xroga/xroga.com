/** Read, watched or edited in its own program. Anything else is reached through its folder, never started from a button. */
const OPENS = /\.(png|jpe?g|webp|gif|bmp|svg|mp4|webm|mov|mkv|mp3|wav|ogg|glb|gltf|blend|stl|obj|fbx|usdz|pdf|txt|md|csv|json|docx|xlsx|pptx|html?)$/i;

/** A part of a path that a computer would start rather than open as a folder, or would read as another name ("a.exe."). */
const STARTS = /(?:\.(?:exe|com|cmd|bat|scr|pif|cpl|msi|msp|ps1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|jar|app|sh|command|desktop|appimage)|[. ])$/i;

export interface ListedFile { path: string; name: string; folder: string; label?: string; opens: boolean }

/** One full path per line, optionally "| what it is". Lines that are not a path on this computer are left out. */
export function listedFiles(text: string): ListedFile[] {
  const seen = new Set<string>();
  return text.split('\n').flatMap(line => {
    const [raw = '', ...label] = line.split('|');
    const path = raw.trim().replace(/^["'`]|["'`]$/g, '');
    // A drive or the root, never another machine on the network, and no second ":" (a hidden stream of a file).
    if (!/^(?:[a-z]:[\\/](?![\\/])|\/(?![\\/]))[^<>"*?:]+$/i.test(path) || seen.has(path)) return [];
    // Only the name itself may be a program, and then it gets no Open button.
    if (path.split(/[\\/]/).slice(1, -1).some(part => STARTS.test(part))) return [];
    seen.add(path);
    const cut = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
    const name = path.slice(cut + 1);
    if (!name) return [];
    const folder = path.slice(0, cut) || '/';
    return [{ path, name, folder: /^[a-z]:$/i.test(folder) ? `${folder}\\` : folder, label: label.join('|').trim() || undefined, opens: OPENS.test(name) }];
  });
}
