/**
 * What a command saved is measured by code, without the model asking for it: how the parts of a 3D scene meet, whether a
 * video plays, whether its sound fits. The checkers run on the computer (scenecheck.py, mediacheck.ps1 and .py) and close
 * with "CHECK RESULT chair.blend: 3 open". Which files they are is found by the helper, from any program that made them.
 */
const PLACES = 12;
const ROOM = 4_000;

/** The folders a task works in, from the full paths it has named, nearest first. */
export function placesOf(named: unknown[]): string[] {
  const found = new Set<string>();
  for (const text of named) {
    if (typeof text !== 'string') continue;
    const whole = /^(?:[a-z]:[\\/]|\/)[^\r\n'"<>|]*$/i.test(text) && !/[;&]/.test(text) ? [text] : [...text.matchAll(/(['"])((?:[a-z]:[\\/]|\/)(?:(?!\1)[^\r\n]|\1\1)*)\1|(?:^|[\s=(,])((?:[a-z]:[\\/]|\/(?=\w))[^\s'"<>|;,)]+)/gi)].map(match => match[2]?.replaceAll(match[1]!.repeat(2), match[1]!) ?? match[3]!);
    for (const path of whole) {
      const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
      // A name with an ending is a file, and its folder is meant.
      found.add(/\.\w{1,6}$/.test(path.slice(cut + 1)) ? path.slice(0, Math.max(cut, path[1] === ':' ? 3 : 1)) : path);
    }
  }
  return [...found].slice(0, PLACES);
}

/** The lines of a finished measurement, or nothing when it could not be made. The closing line always stays. */
export function linesOf(output: string): string | undefined {
  const lines = output.split(/\r?\n/).filter(line => line.startsWith('CHECK '));
  const last = lines.findLast(line => line.startsWith('CHECK RESULT '));
  return last && `${lines.filter(line => line !== last).join('\n').slice(0, ROOM)}\n${last}`.trim();
}

/** Whether a measurement names something to put right. */
export const faultsIn = (lines: string) => /^CHECK RESULT .+: \d+ open/m.test(lines);
