# RFC-004: Connect a custom API

Status: proposed, built behind `XROGA_CUSTOM_API=on` (off everywhere by default). Not released, not deployed.
Required by INV-02 (new egress path), INV-08 (new secret type) and INV-06 (new consequential adapter).

## Problem

A person can connect catalogue apps and, with `XROGA_CUSTOM_MCP_EXECUTION`, their own MCP server. They cannot connect
an ordinary HTTP API of their own (a shop backend, an internal tool, a SaaS without a catalogue entry) with their own
key and then use it from the Workspace chat.

## Decision

A custom API is one more kind of connected app on the existing business read/action path. It is **not** a new
orchestrator, scheduler or agent loop (INV-01/INV-02):

| Step | Existing path used | What is new |
| --- | --- | --- |
| Planner chooses `business.read` / `business.action` and writes `appSearch` | `semanticRequestPlanner` | nothing |
| Candidate operations are listed | `readBusinessData` / `prepareBusinessAction` | the person's own custom API operations join the catalogue candidates |
| The model picks one operation and its arguments | the same selector models, same reservation (INV-07) | nothing; it picks from the spec's operations, never from trigger words |
| Exact plan, digest, one-use approval record | `BusinessActionPlan`, `business_action_confirmations` | toolkit `customapi_<digits>` |
| "Allow" card in chat / Full access | `BusinessActionConfirmationInline`, `runsWithoutAsking` | a consent class per operation |
| Dispatch after the claim | `executePreparedBusinessAction` → native adapter | `executeCustomApiPlan`, a fixed-origin credentialed adapter |

### Registration (Plugins → Custom)

The signed-in person submits: a name, a base URL, an optional OpenAPI 3 / Swagger 2 spec (JSON, pasted or a public
`https` link), how the key is sent (Bearer, a named header, a query parameter, Basic, or none) and the key.

- The base URL must be a public `https` URL with no user, password or port (`publicHttpsUrl`).
- A spec link is fetched credential-free through `boundedPublicGet` (1 MiB, 15 s).
- At most 60 operations are kept. Without a spec, four generic operations are offered (read, create, change, delete
  a path under the base URL).
- The key is sealed with the CredentialVault (`provider: custom-api`, `credentialType: api-key`, record and revision
  bound) before it is stored. The plain key is never returned, logged, put in a plan, a card, a model prompt or an error.
- Registering is the person's own explicit form action on their own account, like saving a provider key; it has no
  effect outside Xroga and needs no approval card. Removing it revokes the row; old approval records then fail closed.

### Operations and consent classes (INV-06)

Every operation gets a class from its HTTP method and the words of its own operation id, path and summary:

| Class | When | In chat |
| --- | --- | --- |
| `read` | GET/HEAD with no asking word | runs unless the app is set to "Always ask" (same as app reads) |
| `everyday` | POST/PUT/PATCH with no asking word | Full access runs it; other settings show the Allow card |
| `asks` | DELETE, or any method whose words say delete, send, message, email, notify, share, invite, publish, permission, role, member, key, token, deploy, run and similar (the existing `standingConsent` list) | always the Allow card, except the chat-bar "Full access" that asks only about money |
| `money` | words that say pay, charge, refund, transfer, purchase, order, checkout, invoice, payout, subscription | **not offered at all in this stage**: the authority layer requires a spend binding for financial classes and Xroga cannot know the amount of a third-party API call |

The class is computed on the server, written into the plan's `requiredScopes` (so it is digest-bound), and computed
again from the stored spec at dispatch; a mismatch refuses the call. A body argument that names other people or opens
access (`to`, `recipients`, `share_with`, `public: true`, an email address...) keeps asking, exactly as for apps.

These are safety words, not intent triggers: they can only make an operation ask more, never run more freely. The
model still chooses the operation from the spec.

### Isolation (INV-03 / INV-05)

`custom_api_connections` rows carry `user_id`; every read and write filters by the verified tenant from the request's
`TenantContext`, never a body or a model value. Toolkit ids are random digits, not secrets; possession of one grants
nothing because every lookup is owner-scoped. RLS is on and only `service_role` has table access.

### The egress path (INV-08)

`executeCustomApiPlan` runs only inside the claimed approval (`executeAuthorizedAction` permit):

1. The permit is asserted against the plan's exact provider, account (`customapi:<id>:<credential revision>`),
   operation, target digest and plan digest.
2. The row is loaded for the owner; it must be active and at the same credential revision.
3. The request is built only from declared parameters; path values are URL-encoded; the final URL must keep the base
   URL's origin and path prefix. Body at most 32 KiB.
4. A durable daily call counter is reserved (default 200 per API per day, compare-and-set on the row).
5. `enforceEgress` writes its receipt (`SERVER_REGISTERED`, the exact binding) and the permit is consumed.
6. Only then is the key opened from the vault and attached by the adapter. DNS is resolved once and pinned
   (`admitPublicTarget`); private, loopback and link-local addresses are refused; redirects are never followed (the key
   must not reach another origin); 15 s deadline; 256 KiB response.
7. Any occurrence of the key in the response is replaced before the result reaches the model or the card. Errors say
   only the status code, never the URL, headers, key or body.

### Cost (INV-07)

Model selection uses the existing reserved model dispatch. Xroga does not pay for the call itself (it is the person's
own API and key) and adds no spending authority. Network work is bounded per call (time, bytes, one attempt, no
retries) and per API per day (durable counter).

### What the person sees

Plain words and one button: "Change data in My Shop: create order", "Allow". Never JSON, code, the URL with the key or
the raw response; read results go through the existing readable result rows.

## Schema impact

New table `custom_api_connections` (migration `20261223120000_custom_api_connections.sql`), additive, unused while the
flag is off. No change to existing tables.

## Declared impacts

- Auth/tenant: owner-scoped table and lookups; no new role.
- Approval: existing confirmation records and card; no new grant type.
- Credentials: new vault credential type `custom-api/api-key`.
- Egress: new fixed-origin credentialed adapter, DNS-pinned, no redirects.
- Cost/billing: no new charges; existing model reservation; daily call cap.

## Rollout and rollback

- Rollout: apply the migration, then set `XROGA_CUSTOM_API=on` for one environment. Owner approval required.
- Rollback: unset the flag. Discovery, registration and dispatch all refuse when it is off; stored rows stay sealed and
  unused. The table can be dropped later; nothing else references it.

## Known gaps (not PASS)

- No live verification against a real third-party API yet; unit tests use a stub transport.
- YAML specs are not read (JSON only); OAuth-protected APIs are not supported (static keys only).
- Money operations are excluded rather than offered with a spend binding.
