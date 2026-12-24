// The security policy of the extension's own pages and worker, for the product build and the test build alike.
//
// connect-src is the whole web, as the extension's site access is. It used to name about thirty hosts, and Chrome refused every other request before it
// left the computer: the installed extension could not read Reddit, any forum, the forum directory or one business's website in the background, so each
// fell back to a full tab (10 to 20 s instead of about 1 s) or came back as "not read". The test build had no such list, so every live test passed while
// people saw sites "blocked" (proved with the installed build in Chromium, 2026-12-24). Both builds take the policy from here so they cannot differ again.
// What the list also did by accident, keeping these requests off the person's own computer and network, is now done on purpose where addresses are
// chosen (run-manager's `reachable`, url-policy's isPrivateHost). Scripts still run only from the extension itself.
export const CONNECT_SRC = "connect-src 'self' blob: data: https: http:";

export const extensionPagesPolicy = (workspaceOrigin: string): string =>
  `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; img-src 'self' data: https://logos.composio.dev ${workspaceOrigin}; ${CONNECT_SRC}; base-uri 'none'; form-action 'none'`;
