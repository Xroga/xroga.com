/**
 * The account's own services in a build. The model only ever writes placeholders; real values are put in on this
 * device when the build is shown, downloaded or saved, so they are never sent to the model.
 */
import type { BuildFiles } from './loop';

export interface SupabasePublic { url?: string; publicKey?: string }

export const usesSupabase = (files: BuildFiles) => Object.values(files).some((body) => body.includes('__SUPABASE_URL__'));

export function withSupabase(files: BuildFiles, project: SupabasePublic): BuildFiles {
  if (!project.url || !project.publicKey) return files;
  return Object.fromEntries(Object.entries(files).map(([name, body]) => [name,
    body.split('__SUPABASE_URL__').join(project.url!).split('__SUPABASE_ANON_KEY__').join(project.publicKey!)]));
}

/** A repository name from the request: plain letters, digits and dashes. */
export const repositoryName = (request: string) => request.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'xroga-build';
