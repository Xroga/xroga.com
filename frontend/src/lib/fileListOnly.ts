/** A saved chat keeps which files a build touched and by how much, never their contents. */
export function fileListOnly(trail: unknown) {
  if (!Array.isArray(trail)) return undefined;
  return trail.slice(0, 200).filter((file) => file && typeof file.path === 'string')
    .map((file) => ({ path: String(file.path), before: '', after: '', added: Number(file.added) || 0, removed: Number(file.removed) || 0 }));
}
