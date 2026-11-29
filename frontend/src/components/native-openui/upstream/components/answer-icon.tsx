"use client";

import type { AnswerMark } from "@/lib/answerMarks";
import React from "react";
import { Glyph } from "./glyph";
import catalog from "./lucide-catalog.json";

/** A coloured Lucide tile. An unknown icon name falls back to what the caller shows without one. */
export function AnswerIcon({ icon, tone, size = 18, fallback = null }: AnswerMark & { size?: number; fallback?: React.ReactNode }) {
  if (!icon || !Object.hasOwn(catalog.names, icon)) return <>{fallback}</>;
  return <span className="xv-icon" data-tone={tone} aria-hidden="true"><Glyph name={icon} size={size} /></span>;
}
