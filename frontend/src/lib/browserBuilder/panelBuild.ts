/** The build whose files the side panel is showing, so its Deploy tab can save and publish that build. */
let current: string | undefined;
const listeners = new Set<() => void>();
export const panelBuild = {
  get: () => current,
  set: (id: string | undefined) => { current = id; listeners.forEach((listen) => listen()); },
  subscribe: (listen: () => void) => { listeners.add(listen); return () => { listeners.delete(listen); }; },
};

/** A build that has not passed its check has files to read but nothing to open yet, so no preview is offered. */
let waiting = false;
export const previewWaits = {
  get: () => waiting,
  set: (value: boolean) => { if (waiting === value) return; waiting = value; listeners.forEach((listen) => listen()); },
  subscribe: panelBuild.subscribe,
};
