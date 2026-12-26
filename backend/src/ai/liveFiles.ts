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

/**
 * What each file holds so far, passed on as it is written: for a listener given the whole text each time, the new part
 * of every file since the last call. A file is the text between its opening line (with path=) and its closing line.
 * Nothing is invented: this is the model's own text, cut at the line it has reached.
 */
export function liveContent(say: (path: string, add: string) => void): (whole: string) => void {
  const sent = new Map<string, number>();
  return (whole) => {
    const lines = whole.split('\n');
    let path: string | undefined;
    let body: string[] = [];
    const flush = (done: boolean) => {
      if (!path) return;
      // The last line may be half written, so only whole lines are passed on until the file closes.
      const text = (done ? body : body.slice(0, -1)).join('\n') + (done || body.length > 1 ? '\n' : '');
      const before = sent.get(path) ?? 0;
      if (text.length > before) { say(path, text.slice(before)); sent.set(path, text.length); }
    };
    for (const line of lines) {
      if (!path) {
        const opened = /^\s*`{3,}.*?\bpath=["']?([^\s"'`]{1,200})/.exec(line)?.[1];
        if (opened) { path = opened; body = []; }
        continue;
      }
      if (/^\s*`{3,}\s*$/.test(line)) { flush(true); path = undefined; body = []; continue; }
      body.push(line);
    }
    flush(false);
  };
}
