# Handoff: computer agent (remote computers)

Date: 2026-12-26. From the database-call review on branch `claude/db-call-reviews-6fd7b4`.


The database-call review (branch `claude/db-call-reviews-6fd7b4`) covered the computer agent's database calls. No tenant-scoping bug was found. Two follow-ups belong to the computer agent and are not done:

### 1. The `approved` flag on a queued step comes from the owner's browser
- `POST /api/computer/devices/:device/jobs` accepts `{ tool, args, approved }` (`backend/src/routes/computerDevices.ts`, `step` schema). The server stores `approved` and passes it unchanged to the computer in `poll` (`backend/src/ai/computerDevices.ts`).
- Today the browser sets it only after the person clicks Allow, and the helper on the computer enforces its own mode. The server itself has no record of that approval.
- Wanted: the server should not treat this flag as authority (INV-03, INV-06). Options: record the approval server-side through the canonical approval boundary and set `approved` from that record, or drop the field and let the helper always ask unless its own local mode allows the tool. Add a test showing that a request body saying `approved: true` alone cannot skip an approval.
- Also listed in `docs/xroga/evidence/security-rereview-20261224/FINDINGS.md` (follow-up 3).

### 2. No staged database test for the device-key path
- `backend/src/ai/computerDevices.test.ts` uses an in-memory store. `supabaseDeviceStore` (`backend/src/ai/computerDeviceStore.ts`) and the `computer_device_agent` global exception have no test against a real database.
- Wanted: an isolated database test showing that a device key reaches only its own device's queued and running steps, and that a revoked device is refused.

### Review records added (for reference)
In `docs/xroga/security/caller-reviews.json`:
- `backend/src/routes/computer.ts`: owner side SCOPED_BOUNDARY; agent side NARROW_EXCEPTION (`computer_device_agent`).
- `backend/src/ai/computerDeviceStore.ts`: NARROW_EXCEPTION (one store for both sides).
- `frontend/src/lib/computer/folder.ts` and `store.ts`: NOT_PERSISTENCE (`Array.from` byte-to-hex only).

These are manual review records, not a structured security certificate.
