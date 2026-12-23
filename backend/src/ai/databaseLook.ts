/**
 * The person's own Supabase project as it is today, for the Builder: which tables, columns and functions there are, and
 * what Supabase itself advises about safety and speed. Only its read-only addresses are used; no statement is run and no
 * row is read. One piece of advice about many tables is told once, with the places it holds for (the grouping of
 * Supabase's MCP server, Apache-2.0; written here, no code copied).
 */
import type { TenantContext } from '../security/tenantContext.js';

type Json = Record<string, unknown>;
export const isDatabaseLine = (line: string): boolean => /^database(?:\s|:|$)/i.test(line.trim());

const LEVELS = ['ERROR', 'WARN', 'INFO'];
export function groupedAdvice(lints: unknown): string[] {
  const groups = new Map<string, { level: string; title: string; about: string; fix: string; where: Set<string> }>();
  for (const lint of Array.isArray(lints) ? (lints as Json[]) : []) {
    if (!lint || typeof lint !== 'object') continue;
    const text = (key: string) => (typeof lint[key] === 'string' ? (lint[key] as string).replace(/\s+/g, ' ').trim() : '');
    const key = `${text('name')}|${text('level')}`;
    const group = groups.get(key) ?? { level: text('level'), title: text('title') || text('name'), about: text('description'), fix: text('remediation'), where: new Set<string>() };
    const at = lint.metadata as Json | undefined;
    const place = typeof at?.name === 'string' ? `${typeof at.schema === 'string' ? `${at.schema}.` : ''}${at.name}` : text('detail');
    if (place) group.where.add(place);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.title).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)).map((group) => {
    const where = [...group.where];
    return `- ${group.level ? `${group.level}: ` : ''}${group.title}${where.length ? ` (${where.slice(0, 12).join(', ')}${where.length > 12 ? ` and ${where.length - 12} more` : ''})` : ''}. ${group.about.slice(0, 400)}${group.fix ? ` ${group.fix}` : ''}`;
  });
}

/** The generated types without their helper part, which is the same in every project. */
export const tablesOnly = (types: string): string => (types.split(/\n(?=type DatabaseWithoutInternals|type DefaultSchema|export type Tables<)/)[0] ?? '').trim();

export interface DatabaseReads { types: () => Promise<string>; advice: (kind: 'security' | 'performance') => Promise<unknown> }

export async function describeDatabase(reads: DatabaseReads): Promise<string> {
  const [types, security, performance] = await Promise.all([reads.types().catch(() => undefined), reads.advice('security').catch(() => undefined), reads.advice('performance').catch(() => undefined)]);
  const advice = (kind: string, got: unknown) => {
    if (got === undefined) return `${kind} advice could not be read, so it is not known.`;
    const lines = groupedAdvice(got);
    return lines.length ? `${kind} advice from Supabase:\n${lines.join('\n')}` : `Supabase has no ${kind.toLowerCase()} advice for this project.`;
  };
  return [
    'The person’s own Supabase project as it is now. Use these exact table and column names, write supabase.sql as changes to what exists (never drop or empty anything that was not asked for), and follow advice that touches what you write.',
    types === undefined ? 'Its tables could not be read.' : `Its public tables, views, functions and enums as TypeScript types:\n${tablesOnly(types).slice(0, 60_000) || 'There are none yet.'}`,
    advice('Security', security), advice('Speed', performance),
  ].join('\n\n');
}

/** For the signed-in person's connected project; says plainly what to do when there is none. */
export async function readDatabase(context: TenantContext): Promise<string> {
  const { readUserSupabaseBundle, getUserProviderKey } = await import('../services/integrations/userProviderKeys.js');
  const { getSupabaseOAuthAccessToken } = await import('../services/integrations/supabaseAuth.js');
  const { supabaseProjectReads } = await import('../services/integrations/supabaseProvision.js');
  const [bundle, signedIn] = await Promise.all([readUserSupabaseBundle(context.userId).catch(() => null), getSupabaseOAuthAccessToken(context.userId).catch(() => null)]);
  const token = signedIn ?? await getUserProviderKey(context.userId, 'supabase_pat').catch(() => null);
  if (!bundle?.projectUrl || !token) return 'The person’s database could not be looked at: no Supabase project is connected with sign-in. They can connect one with Connect Apps. Do not guess at existing tables; write supabase.sql for new ones and say so.';
  return describeDatabase(supabaseProjectReads(token, bundle.projectUrl, context));
}
