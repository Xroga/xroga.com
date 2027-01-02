"use client";
/** The "@name" requests of this tab. Kept apart from the view so the Workspace layout can tell there is something to show. */
import { create } from "zustand";
import { ASKED, type Asked } from "./send";

const KEY = "xroga:team-thread";
const save = (asked: Asked[]) => { window.sessionStorage.setItem(KEY, JSON.stringify(asked)); return { asked }; };

export const useTeamThread = create<{ asked: Asked[]; drop: (projectId: string) => void }>((set) => ({
  asked: [],
  drop: (projectId) => set((state) => save(state.asked.filter((one) => one.projectId !== projectId))),
}));

if (typeof window !== "undefined") {
  window.addEventListener(ASKED, (event) => useTeamThread.setState((state) => save([...state.asked, (event as CustomEvent<Asked>).detail].slice(-12))));
}

/** Read after the page has taken over from the server's rendering, so the two never disagree. */
export function restoreTeamThread() {
  if (useTeamThread.getState().asked.length) return;
  try { useTeamThread.setState({ asked: JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]") as Asked[] }); } catch { /* nothing kept */ }
}
