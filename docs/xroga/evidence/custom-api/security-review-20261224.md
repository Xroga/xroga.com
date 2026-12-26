# Custom API: independent review of the outgoing calls (2026-12-24)

Reviewer: the connected-apps session, which did not write `customApi.ts`. Code-level review only; not a staged or production security certification.

## The two outgoing call points

1. `sendCustomApiRequest` (API calls and the OAuth 2 token request).
2. `boundedPublicGet` (reading an API description from a link).

## Findings

- **Public https only, DNS pinned.** Both call points use the shared, tested egress guard (`security/egress/urlPolicy`: `publicHttpsUrl` and `admitPublicTarget`). Every hop resolves once, refuses private, loopback and link-local addresses, and connects to the pinned address.
- **Redirects.** They are followed only on the same origin, at most `MAX_REDIRECTS` times. A redirect elsewhere comes back unfollowed, so the key never reaches another site.
- **The request stays on the saved API.** `buildCustomApiRequest` rebuilds the URL from the saved base URL. It refuses any request whose origin, or whose normalised path (after `..`), leaves the base path.
- **Header safety.**
  - Key header names are a strict token pattern.
  - Host, Cookie, Content-Length, Transfer-Encoding, Connection and proxy headers cannot be set.
  - Keys with CR, LF or NUL are refused.
- **Bounded.** Each call has a 60 s timeout. Responses are capped at 5 MiB, both by the declared length and by counting bytes as they arrive. Request bodies are capped at 1 MB. Compressed responses are refused.
- **Secrets.**
  - The key is sealed by `runtimeCredentialVault` and only the ciphertext is stored.
  - Any echoed copy is replaced with `[hidden]` before the model or the card sees the answer. This covers the plain, URL-encoded, base64 and JSON-escaped forms, and the OAuth client secret.
  - Errors carry no URL or key.
- **Tenant scope.**
  - Every read, update and revoke filters by `actor.userId`.
  - The table has RLS enabled and no `anon` or `authenticated` grants; only `service_role` can reach it.
- **Approval boundary.** A call records its destination, recipient and purpose (`custom-api-call`) for the canonical approval path, and is classified through `standingConsent`.

## Not covered

- Live staged egress proof against a real hostile DNS server.
- Applying the migration and turning `XROGA_CUSTOM_API` on, which remain release steps for the owner.
