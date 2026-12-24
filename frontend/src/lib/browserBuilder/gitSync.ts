type Files = Readonly<Record<string, string>>;

/** Brings in what changed on the repository without losing the person's own edits.
 *  `base` is what was last read from the repository. A file changed on both sides stays as the person has it, and is named. */
export function pullMerge(base: Files, mine: Files, remote: Files, removed: readonly string[] = []) {
  const files: Record<string, string> = {};
  const conflicts: string[] = [];
  const changed: string[] = [];
  for (const name of new Set([...Object.keys(mine), ...Object.keys(remote)])) {
    const was = base[name], here = mine[name], there = remote[name];
    // Taken away here, in this request or one before it: the branch still has it until this is saved.
    if (here === undefined && removed.includes(name)) { if (was !== undefined && there !== undefined && there !== was) conflicts.push(name); continue; }
    // A file the repository no longer lists is left alone: the reading may have been a part of a large repository.
    const take = there === undefined || here === there || there === was ? here : here === was ? there : (conflicts.push(name), here);
    if (take !== undefined) files[name] = take;
    if (take !== here) changed.push(name);
  }
  return { files, base: { ...base, ...remote }, conflicts, changed };
}

/** Another branch: its files, with only the person's own edits carried across. Nothing else follows from the old branch. */
export function switchMerge(base: Files, mine: Files, remote: Files, removed: readonly string[] = []) {
  const files: Record<string, string> = Object.fromEntries(Object.entries(remote).filter(([name]) => !removed.includes(name) || mine[name] !== undefined));
  const conflicts: string[] = [];
  for (const name of Object.keys(mine)) {
    if (mine[name] === base[name] || mine[name] === remote[name]) continue;
    if (remote[name] !== undefined && remote[name] !== base[name]) conflicts.push(name);
    files[name] = mine[name]!;
  }
  return { files, base: { ...remote }, conflicts, changed: Object.keys(remote).filter((name) => files[name] !== mine[name]) };
}
