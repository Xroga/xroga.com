"use client";
/** Who can be named with "@" in the Workspace composer. Read once, the first time someone types "@". */
import { useEffect, useState } from "react";
import { WORKFORCE_ON, workforce, type Overview } from "./api";

export interface Mentionable { name: string; title: string }

export function useMentionables(wanted: boolean): Mentionable[] {
  const [list, setList] = useState<Mentionable[] | null>(null);
  useEffect(() => {
    if (!WORKFORCE_ON || !wanted || list) return;
    workforce<Overview>("/").then((data) => {
      const active = data.employees?.filter((e) => e.status === "active") ?? [];
      setList(active.length ? [{ name: "team", title: "Your whole AI team" }, ...active.map((e) => ({ name: e.name, title: e.title }))] : []);
    }).catch(() => setList([]));
  }, [wanted, list]);
  return list ?? [];
}
