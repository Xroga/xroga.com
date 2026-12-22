/**
 * Whether a build request in a chat changes the build before it or starts a separate product. The model has read the whole
 * message, in any language, and says which; no wording is looked at here. An earlier build is never overwritten: a change
 * makes a new build that starts from its files.
 */
export function continuesEarlierBuild(plannedTarget: 'new' | 'earlier' | undefined): boolean {
  return plannedTarget !== 'new';
}

/**
 * The build a request changes, among the builds of a chat (oldest first): none when it is a separate product. The model
 * names the build by its number when it was shown several; with no usable number the newest is the one changed.
 */
export function chooseEarlierBuild(ids: readonly string[], plannedTarget: 'new' | 'earlier' | undefined, plannedRef: number | undefined): string | undefined {
  if (!ids.length || !continuesEarlierBuild(plannedTarget)) return undefined;
  return (plannedRef !== undefined && ids[plannedRef - 1]) || ids[ids.length - 1];
}

/** Numbered lines for the planner, so that it can say which build a request is about. Only when there is a choice to make. */
export function buildIndexNote(ids: readonly string[], describe: (id: string) => string | undefined): string | undefined {
  if (ids.length < 2) return undefined;
  const lines = ids.map((id, at) => `${at + 1}. ${describe(id) ?? 'a build whose details are no longer kept'}`);
  return `Builds made in this chat, oldest first:\n${lines.join('\n')}`;
}
