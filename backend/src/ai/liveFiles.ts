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
