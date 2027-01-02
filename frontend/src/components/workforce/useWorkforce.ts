"use client";
/** One connection to the workforce API, used by /employees and by the Workspace panel. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspaceIdentity } from "@/components/layout/WorkspaceIdentityContext";
import { PREVIEW_URL, workforce, type Marketplace, type Overview } from "./api";

export type Call = <T = unknown>(path: string, method?: "GET" | "POST" | "PATCH" | "DELETE", body?: unknown, refresh?: boolean) => Promise<T>;
/** Fired after work is given from anywhere on the page, so every view re-reads at once. */
export const CHANGED = "xroga:workforce-changed";

export function useWorkforce(enabled: boolean, previewUser = "owner") {
  const identity = useWorkspaceIdentity();
  const signedIn = Boolean(PREVIEW_URL) || identity.status === "authenticated";
  const on = enabled && signedIn;
  const [market, setMarket] = useState<Marketplace | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const companyId = useRef("");
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const next = await workforce<Overview>(companyId.current ? `/?company=${companyId.current}` : "/", "GET", undefined, previewUser);
      if (turn !== latest.current) return;
      companyId.current = next.company?.id ?? "";
      setData(next);
    } catch (cause) { if (turn === latest.current) setError((cause as Error).message); }
  }, [previewUser]);

  const run = useCallback<Call>(async (path, method = "GET", body, refresh = true) => {
    try {
      setError("");
      return await workforce(path, method, body, previewUser);
    } catch (cause) {
      setError((cause as Error).message);
      throw cause;
    } finally {
      if (refresh && method !== "GET") void reload();
    }
  }, [previewUser, reload]);
  // The error is shown on the page, so a button that does not wait for the answer must not raise it a second time.
  const call = useCallback(<T,>(...args: Parameters<Call>) => {
    const answer = run<T>(...args);
    answer.catch(() => undefined);
    return answer;
  }, [run]) as Call;

  useEffect(() => {
    if (!on) return;
    companyId.current = "";
    setData(null);
    workforce<Marketplace>("/marketplace", "GET", undefined, previewUser).then(setMarket).catch((cause: Error) => setError(cause.message));
    void reload();
    const changed = () => void reload();
    window.addEventListener(CHANGED, changed);
    return () => window.removeEventListener(CHANGED, changed);
  }, [on, previewUser, reload]);

  const busy = data?.projects?.some((p) => p.status === "planning" || p.status === "running") ?? false;
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, busy ? 2000 : 20_000);
    return () => clearInterval(timer);
  }, [on, busy, reload]);

  const choose = useCallback((id: string) => { companyId.current = id; return reload(); }, [reload]);
  return { signedIn, market, data, error, setError, call, reload, choose };
}
