/** Each new file the reply names with path=, said once, as the reply arrives in pieces. */
export function liveFiles(say: (path: string) => void): (delta: string) => void {
  let tail = '';
  const said = new Set<string>();
  return (delta) => {
    tail += delta;
    const lines = tail.split('\n');
    tail = lines.pop()!.slice(-500);
    for (const line of lines) {
      const path = /^\s*`{3,}.*?\bpath=["']?([^\s"'`]{1,200})/.exec(line)?.[1];
      if (path && !said.has(path)) { said.add(path); say(path); }
    }
  };
}

/**
 * The same, for a listener that is given the whole text so far each time (the early-text channel does that), so a
 * file's name is said while it is being written and not once at the end.
 */
export function liveFilesFromWhole(say: (path: string) => void): (whole: string) => void {
  const feed = liveFiles(say);
  let seen = 0;
  return (whole) => {
    if (whole.length < seen) seen = 0;
    feed(whole.slice(seen));
    seen = whole.length;
  };
}
