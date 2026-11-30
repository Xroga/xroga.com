"use client";

import type { FlowBox, FlowStep } from "@/lib/flowSteps";
import { brandColor, withBrandMarks } from "@/lib/brandMarks";
import { appLogo, appName } from "@/lib/appLogos";
import { connectorPath, type Box } from "@/lib/flowLinks";
import { SourceLogo } from "@/components/terminal/SourceLogo";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch, RotateCcw } from "lucide-react";
import { AnswerIcon } from "./answer-icon";

type Offset = { x: number; y: number };

/** The product's own logo: drawn locally when we carry it, otherwise its website's icon, otherwise its initial. */
function AppLogo({ domain }: { domain: string }) {
  const local = appLogo(domain), name = appName(domain);
  return (
    <span className="xv-node-logo" title={name} role="img" aria-label={name}>
      {local ? <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true" fill={brandColor(local.hex) ?? "#16181d"}><path d={local.path} /></svg>
        : <SourceLogo domain={domain} size={18} fallback={<b aria-hidden="true">{name.charAt(0)}</b>} />}
    </span>
  );
}

/**
 * A flow drawn as connected nodes, one level per step and parallel steps side by side. Each node shows the real logos
 * of the apps it names and can be dragged; the connections follow it. Before the page measures the nodes (and without
 * scripts) it reads as the same ordered list of steps.
 */
export function FlowRows({ steps }: { steps: FlowStep[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<Record<string, Offset>>({});
  const [links, setLinks] = useState<string[]>();
  const drag = useRef<{ key: string; pointer: number; x: number; y: number; from: Offset; limit: { left: number; right: number; up: number; down: number } } | null>(null);

  const measure = useCallback(() => {
    const root = stage.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const levels: Box[][] = [];
    for (const node of root.querySelectorAll<HTMLElement>("[data-node]")) {
      const rect = node.getBoundingClientRect(), level = Number(node.dataset.level);
      (levels[level] ??= []).push({ left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height });
    }
    setLinks(levels.slice(1).flatMap((next, i) => (levels[i] ?? []).flatMap(from => next.map(to => connectorPath(from, to)))));
  }, []);

  useEffect(() => { measure(); }, [measure, moved, steps]);
  useEffect(() => {
    if (!stage.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [measure]);

  const start = (key: string) => (event: React.PointerEvent<HTMLDivElement>) => {
    // A finger scrolls the page unless it takes the node by its handle.
    if (event.button !== 0 || (event.pointerType === "touch" && !(event.target as HTMLElement).closest("[data-handle]"))) return;
    const node = event.currentTarget.getBoundingClientRect(), area = stage.current!.getBoundingClientRect(), from = moved[key] ?? { x: 0, y: 0 };
    drag.current = { key, pointer: event.pointerId, x: event.clientX, y: event.clientY, from,
      limit: { left: from.x - (node.left - area.left), right: from.x + (area.right - node.right), up: from.y - (node.top - area.top), down: from.y + (area.bottom - node.bottom) } };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
    const next = { x: within(active.from.x + event.clientX - active.x, active.limit.left, active.limit.right), y: within(active.from.y + event.clientY - active.y, active.limit.up, active.limit.down) };
    setMoved(current => ({ ...current, [active.key]: next }));
  };
  const end = () => { drag.current = null; };
  const nudge = (key: string) => (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
    if (!step) return;
    event.preventDefault();
    setMoved(current => ({ ...current, [key]: { x: (current[key]?.x ?? 0) + step[0]!, y: (current[key]?.y ?? 0) + step[1]! } }));
  };

  const node = (box: FlowBox, level: number, branch: number, icon: boolean) => {
    const key = level + "-" + branch, at = moved[key];
    return (
      <div key={key} dir="auto" data-tone={box.tone} data-apps={box.apps ? true : undefined} data-node data-level={level} data-moved={at ? true : undefined} tabIndex={0}
        aria-label={box.parts.join(" to ") + ". Drag or use arrow keys to move."}
        style={at ? { transform: `translate(${at.x}px, ${at.y}px)` } : undefined}
        onPointerDown={start(key)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={nudge(key)}>
        <span className="xv-node-mark" data-handle>
          {box.apps?.length ? box.apps.map(domain => <AppLogo key={domain} domain={domain} />)
            : <AnswerIcon icon={box.icon} tone={box.tone} size={16} fallback={icon ? <span className="xv-flow-number" aria-hidden="true"><GitBranch size={14} /></span> : <span className="xv-flow-number" aria-hidden="true">{level + 1}</span>} />}
        </span>
        <p>{box.parts.map((part, j) => <span key={j}>{j ? <i aria-label="then">→</i> : null}<strong>{box.apps ? part : withBrandMarks(part) ?? part}</strong></span>)}</p>
        {box.detail ? <small>{box.detail}</small> : null}
      </div>
    );
  };

  return (
    <div className="xv-canvas" ref={stage} data-live={links ? true : undefined}>
      {links ? <svg className="xv-links" aria-hidden="true" focusable="false">
        <defs><marker id="xv-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" /></marker></defs>
        {links.map((d, i) => <path key={i} d={d} markerEnd="url(#xv-arrow)" />)}
      </svg> : null}
      <ol>
        {steps.map((step, i) => <li key={i} data-branches={step.also ? step.also.length + 1 : undefined}>
          {step.also
            ? <span className="xv-flow-branches">{[step, ...step.also].map((box, j) => node(box, i, j, true))}</span>
            : node(step, i, 0, false)}
        </li>)}
      </ol>
      {Object.keys(moved).length ? <button type="button" className="xv-canvas-reset" onClick={() => setMoved({})}><RotateCcw size={13} aria-hidden="true" />Reset layout</button> : null}
    </div>
  );
}
