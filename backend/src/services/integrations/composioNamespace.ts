import { createHash } from 'node:crypto';

/** Pure namespace policy shared by the actual provider adapter and its
 * frontend contract tests. Never imports server custody or database clients. */
export function xrogaCustomUserToken(userId: string): string {
  return createHash('sha256').update(userId.trim()).digest('hex').slice(0, 12);
}
export function xrogaCustomToolkitPrefix(userId: string): string {
  return `custom_xroga_${xrogaCustomUserToken(userId)}_`;
}
export function canUserAccessComposioToolkit(userId: string, toolkitSlug: string): boolean {
  const clean = toolkitSlug.trim().toLowerCase();
  if (clean === 'composio' || clean.startsWith('composio_') || clean === 'code_interpreter' || clean === 'codeinterpreter') return false;
  return !clean.startsWith('custom_') || clean.startsWith(xrogaCustomToolkitPrefix(userId));
}
export function canUserAccessComposioToolSlug(userId: string, toolSlug: string): boolean {
  const clean = toolSlug.trim().toLowerCase();
  return !clean.startsWith('custom_') || clean.startsWith(xrogaCustomToolkitPrefix(userId));
}

/**
 * Users see Xroga, never the connector provider behind it. Provider-authored text (an error reason, execution
 * guidance) and error codes pass through this before they can reach a response, card, model prompt or log a
 * user can read. The provider stays an internal name in server code.
 */
export function xrogaBrandedText(text: string): string {
  return text
    .replace(/\bCOMPOSIO_(?=[A-Z])/g, 'XROGA_CONNECT_')
    .replace(/\bhttps?:\/\/(?:[a-z0-9-]+\.)*composio\.dev\S*/gi, 'Xroga Connect')
    .replace(/\bcomposio(?:\.dev)?(?:'s)?\b/gi, (match) => (/'s$/i.test(match) ? "Xroga Connect's" : 'Xroga Connect'));
}

/** "COMPOSIO_TRIGGER_CREATE_FAILED" is shown to clients as "XROGA_CONNECT_TRIGGER_CREATE_FAILED". */
export function xrogaBrandedCode(code: string): string {
  return code.replace(/^COMPOSIO(?=_|$)/, 'XROGA_CONNECT');
}
