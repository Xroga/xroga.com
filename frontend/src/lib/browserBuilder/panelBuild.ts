/** The build whose files the side panel is showing, so its Deploy tab can save and publish that build. */
let current: string | undefined;
const listeners = new Set<() => void>();
export const panelBuild = {
  get: () => current,
  set: (id: string | undefined) => { current = id; listeners.forEach((listen) => listen()); },
  subscribe: (listen: () => void) => { listeners.add(listen); return () => { listeners.delete(listen); }; },
};

/** Until the code is written there is nothing to open. Once it is, the preview shows while testing goes on. */
let waiting = false;
export const previewWaits = {
  get: () => waiting,
  set: (value: boolean) => { if (waiting === value) return; waiting = value; listeners.forEach((listen) => listen()); },
  subscribe: panelBuild.subscribe,
};

/** A build still being tested or repaired; its files are not yet for rearranging by hand. */
let working = false;
export const buildWorking = {
  get: () => working,
  set: (value: boolean) => { if (working === value) return; working = value; listeners.forEach((listen) => listen()); },
  subscribe: panelBuild.subscribe,
};
