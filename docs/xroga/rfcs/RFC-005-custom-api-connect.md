# RFC-005: Connect a custom API

Status: built; on by default (owner decision 2026-12-25), switched off everywhere with `XROGA_CUSTOM_API=off` (the rollback).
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

The signed-in person submits: a name, a base URL, an optional OpenAPI 3 / Swagger 2 spec (JSON or YAML, pasted or a
public `https` link), how the key is sent (Bearer, a named header, a query parameter, Basic, OAuth 2 client credentials,
or none) and the key (for OAuth 2: token address, client id, client secret, optional scope). An optional daily call
limit can be set; there is none by default.

- The base URL must be a public `https` URL with no user, password or port (`publicHttpsUrl`).
- A spec link is fetched credential-free through `boundedPublicGet` (10 MiB, 30 s). YAML is read with the `yaml` library
  (eemeli/yaml, ISC, already in the lock) with a small alias cap.
- Up to 1000 operations are kept; there is no limit on how many APIs a person connects. JSON, form and text request
  bodies and header parameters are supported (never an `Authorization` header from a spec). Without a spec, four generic operations are offered (read, create, change, delete
  a path under the base URL).
- Each call is classed again from its own words (`effectiveCustomOperation`), when it is prepared and again before it runs.
  Every string at any depth is read, percent-decoding is repeated, and text in braces (GraphQL) counts. Without a
  description: a money word in the path or a money verb anywhere is refused; every other write is `unsure`; a GET reads
  unless it deletes, sends or pays. With a description, the call's values (path, query and header values, body values)
  can only raise the declared class; GraphQL, RPC and command operations always ask and all their text counts. A word with
  a money word inside it (CREATECHARGE, REFUNDED) and a call too large to read whole are `unsure`.
- A described operation's own name and path are read again on every call, so a withdrawal, deposit or joined money word
  (CREATECHARGE) is caught even in an operation saved earlier. A body field named for money (refund, refund_amount,
  charge_now) makes the call `unsure`; ordinary field names such as order or email do not.
- Money also goes by other names: top-up (one word or two), funding, fund, donate, tip, disburse, remit, settle, cash-out
  and redeem count as money. A write whose body, query or path field is named amount, currency, price, total, fee, cost,
  balance or wallet is `unsure`. In an ordinary described operation free body text such as a note titled "Pay rent" is
  `unsure` rather than refused; a money word in the path, query or header values is still refused.
- One operation over its own size budget is left out and the rest of the description still reads.
- `unsure` asks every time, even for a person who chose to be asked only about money (`no_ask`); `money` is not offered.
- A description is read against one budget (20,000 nodes and 256 KiB per operation, 500,000 nodes for the file, 12 MiB
  stored), so `$ref`s that repeat into each other cannot grow without bound; a description over it is refused.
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

Without a spec, the class comes from each exact call (its address, and fields such as `action` or `method`): payments are refused
and every change asks, because nothing says it is an everyday one. The person's own APIs answer in place of a connected app only
when the request names them, or names no other app and shares a telling word with the operation.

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
4. The call is counted on the row; a daily limit applies only if the person set one (compare-and-set).
5. `enforceEgress` writes its receipt (`SERVER_REGISTERED`, the exact binding) and the permit is consumed.
6. Only then is the key opened from the vault and attached by the adapter. DNS is resolved once and pinned
   (`admitPublicTarget`); private, loopback and link-local addresses are refused; redirects are followed only on the same
   scheme, host and port, at most 5 (the key must not reach another origin); 60 s deadline; 5 MiB response, 1 MiB body.
   For OAuth 2 a token is fetched from the saved token address (client credentials) for each call; that request has its
   own egress receipt (purpose `custom-api-oauth-token`) recorded before the permit is used; secret and token are both
   scrubbed from the result.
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
- Egress: new fixed-origin credentialed adapter, DNS-pinned, same-origin redirects only.
- Cost/billing: no new charges; existing model reservation; daily call cap.

## Rollout and rollback

- Rollout: apply the migration, then set `XROGA_CUSTOM_API=on` for one environment. Owner approval required.
- Rollback: unset the flag. Discovery, registration and dispatch all refuse when it is off; stored rows stay sealed and
  unused. The table can be dropped later; nothing else references it.

## Known gaps (not PASS)

- Live check (2026-12-23, `backend/scripts/custom-api-live-check.ts`) passed 20/20 against the real Swagger Petstore
  (YAML spec by link, header key, read, create, delete) and httpbin (Bearer key received and hidden in the echo, query,
  same-site redirect followed, off-site redirect refused, 404 text). Stand-ins: in-memory table and receipts, the
  operation picked by the script instead of the selector model. Routes (21/21 over HTTP), the migration in Postgres (23/23)
  and the form in a browser were also checked: `docs/xroga/evidence/custom-api/e2e-report-20261223.md`. Not yet run in the
  deployed app with the real database and a signed-in user.
- OAuth 2 is client credentials only (no browser sign-in flow); the token is fetched per call, not cached.
- File uploads (binary bodies) are not sent from chat.
- Money operations are excluded rather than offered with a spend binding. Kept on purpose: the authority layer requires a
  spend binding for them (INV-07), and offering them without one would mislabel a payment as another action.
- Kept on purpose (not limits but protections): the key stays sealed, each person sees only their own APIs, private and
  local addresses are refused, delete/sending/sharing always ask, and redirects never carry the key to another site.

## GraphQL, 2026-12-25

An address that looks like GraphQL is asked for its own actions (`customApiGraphql.ts`); no description is needed. Queries are reads. Each change is classed by its own words, also when the API groups
changes under a name. A change that does not say what it does, because the API did not describe it or its result can hold more changes, asks as administrative,
and is refused when it holds money words. What a change gives back may not hold fields with arguments or action names. Rollback: `XROGA_CUSTOM_API` off, as before.

## Address alone, extra keys, sign-in, 2026-12-25

- The description is looked for at the address itself, then in the public directory. Nothing found: the API still works by path.
- `moreKeys`: one per line, `Name: value` for a header, `name=value` for the address. Sealed together with the key; values of 12 characters or more are removed from answers. Names that
  steer the connection are refused. Lines with `name=value` also go to the sign-in address, for services that want an audience.
- After connecting, one harmless read tells whether the key is refused (401). It never blocks saving.
- The client id and secret are sent as a header, then in the form, then as JSON, each only after the one before was refused. The token is found under its usual names, also inside another field.
- Client credentials tokens are now kept in memory for as long as the service says, so the gap "fetched per call" above is closed.
- Signed requests, a user name and password exchanged for a token, and sign-in in the browser: see the next section. Rollback: `XROGA_CUSTOM_API` off, as before.

## More ways of signing in, XML, and a mailbox, 2026-12-25

Migration `20261225090000_custom_api_sign_in.sql`: seven more values of `auth_style`, and the columns `needs_sign_in` and `sign_in_revision`. Additive. Apply it before the code that uses it.

- `password`: a user name and password are traded for a token at the address the person gave. `jwt`: a signed statement, sent as it is or traded for a token; a key file can be pasted whole.
  `aws`, `oauth1`, `signature`: every request is signed; the last one by a recipe the person copies from the manual of the API. A recipe is text with fixed places, never code.
- `browser`: OAuth 2 with PKCE. The addresses come from the description of the API or from what the service publishes (RFC 8414, 9728); where the service allows it Xroga registers itself (RFC 7591).
  The state is good once, for its owner, for 15 minutes. Tokens are sealed; of two renewals at the same moment one is kept (`sign_in_revision`).
  When the API is removed, Xroga forgets the tokens first and then tells the service (RFC 7009), for at most 5 seconds; the removal never depends on it.
- XML answers become data, and XML bodies are written as the description says.
- `mailbox`: not a web API. IMAP and SMTP through `imapflow`, `nodemailer` and `postal-mime`. The person gives an address and a password; the servers are found from the domain or typed.
  - Encryption with a checked certificate is required on every connection, also after STARTTLS. The address is looked up once and must be public. Only the ports 993, 143, 465, 587 and 2525.
  - The password goes only to servers under the name of the mail domain, of the provider that receives its mail (its registrable domain, by the public suffix list), or that the person typed.
  - Actions: search, read, list folders, save a draft, mark, move, delete, send. Sending and deleting are of the class "asks". Deleting moves to the trash; nothing is erased. Reading does not mark as read.
  - The path is the one of every own API: owner lookup, plan, approval, count, egress receipt (naming the sending server for a send), permit, and only then the key.
  - An unclear end of a send is told as unclear, never tried again by itself.
- Going back to code from before: these rows stay sealed. That code does not know the new styles, attaches no key to a request and gets an error; the person cannot use the row until the newer code is back.

Files, added 2026-12-25 (ninth pass): a mail is sent or drafted with files attached in the chat, and the attachments of a mail are opened. An own API takes files in a form or as the whole body
(up to 25 MB each, 50 MB in a request), and a file it answers with is handed over for download. The files are part of the approved plan by name and fingerprint; they are looked up before the permit is used, so a missing
file means that nothing happened. A word in place of a file is refused. Text read from files passes the same secret filter as every tool result.

Requests and answers, same day: a form writes its lists and objects the way the description says (`metadata[order]=7`, as Stripe wants), a body described in parts is one set of fields, compressed answers are unpacked within
the size limit, and an answer in another alphabet is read by the name it gives. An API connected before this keeps the actions as they were saved; connecting it again brings the form styles.

Not covered: Microsoft mailboxes (Microsoft takes no passwords; Outlook is a connected app). No real account of any service was used in the checks.

## Approval and reading rules carried over from the independent review (2026-12-26)

- A change runs unasked only when every word of its name, path and summary is a known harmless action or thing. Anything else
  is 'unsure' and asks every time. So are text in another script, unknown path words and command calls.
- A GET named for spending (buy, sell, swap, stake, upgrade, placing a bet, bid, order or trade) asks.
- YAML is read in a worker with a time limit (20 s pasted, 5 s found) and a memory limit, two at a time.
- One person connects at most 10 APIs in 10 minutes.
