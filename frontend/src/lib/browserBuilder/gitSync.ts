type Files = Readonly<Record<string, string>>;

/** Brings in what changed on the repository without losing the person's own edits.
 *  `base` is what was last read from the repository. A file changed on both sides stays as the person has it, and is named. */
export function pullMerge(base: Files, mine: Files, remote: Files) {
  const files: Record<string, string> = {};
  const conflicts: string[] = [];
  const changed: string[] = [];
  for (const name of new Set([...Object.keys(mine), ...Object.keys(remote)])) {
    const was = base[name], here = mine[name], there = remote[name];
    // A file the repository no longer lists is left alone: the reading may have been a part of a large repository.
    const take = there === undefined || here === there || there === was ? here : here === was ? there : (conflicts.push(name), here);
    if (take !== undefined) files[name] = take;
    if (take !== here) changed.push(name);
  }
  return { files, base: { ...base, ...remote }, conflicts, changed };
}
