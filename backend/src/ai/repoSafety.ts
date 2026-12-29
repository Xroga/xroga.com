/** The few things in someone else's repository that would harm whoever installs or runs what was copied, without their
 *  knowing. Deliberately narrow: security, hacking-defence and system tools hold shell commands, payload examples and
 *  key handling as their ordinary work, and must stay usable. Only hidden code and an install step that silently
 *  fetches and runs something count. It cannot prove a repository safe. Reading a repository is never stopped by it. */

/** A long encoded text that is decoded and run at once: the usual way a payload is hidden. Short ones are ordinary. */
const HIDDEN: readonly RegExp[] = [
  /\b(?:eval|new\s+Function|Function)\s*\(\s*(?:atob\s*\(\s*|Buffer\.from\s*\(\s*)['"`][A-Za-z0-9+/=]{200,}/,
  /\bexec\s*\(\s*(?:base64\.b64decode|bytes\.fromhex)\s*\(\s*b?['"][A-Za-z0-9+/=]{200,}/,
];

/** What an install step, which runs by itself, has no honest reason to do. */
const AT_INSTALL = /\b(?:curl|wget)\b[^|]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:curl|wget)\b[^|]*\|\s*(?:node|python3?)\b|\|\s*iex\b|invoke-expression|\s-(?:e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{40,}|\bnode\s+(?:-e|--eval)\b.*(?:base64|atob|child_process)/i;

/** Why a file must not be copied, or nothing when it is not clearly harmful. */
export function harmIn(path: string, body: string): string | undefined {
  if (/(^|\/)package\.json$/.test(path)) {
    try {
      const scripts = (JSON.parse(body) as { scripts?: Record<string, unknown> }).scripts ?? {};
      if (['preinstall', 'install', 'postinstall'].some((name) => AT_INSTALL.test(String(scripts[name] ?? '')))) return 'installing it silently downloads or runs hidden code';
    } catch { return undefined; }
  }
  return HIDDEN.some((sign) => sign.test(body)) ? 'it runs code that has been hidden by encoding' : undefined;
}
