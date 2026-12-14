# RFC: reaching a person's own computers through the existing backend (2026-12-14)

**Asked by the founder:** no separate relay and no paid network service; each computer connects out to Xroga, and the
workspace sends it steps.

**What it is not.** Not a second agent or orchestrator (INV-02): the same agent loop and the same helper on the computer
do the work. The new part only carries one step to a computer and its answer back.

**Path.** Web agent → `POST /api/computer/devices/:id/jobs` (signed in) → row in `xroga_computer_jobs` → the computer's
connector (`cloud.ps1` / `cloud.py`) asks `POST /api/computer/agent/poll` with its own key → it hands the step to the
helper on 127.0.0.1 → `POST /api/computer/agent/result` → the web agent reads it once.

**Authority.** The owner comes from the verified session (INV-05). A computer's key is 256 random bits, stored only as a
hash, shows one device and can only take and answer that device's steps (registered exception
`computer_device_agent`). Adding or removing a computer always asks the person, in every mode. The helper's own approval
rules still apply to each step. Removing a computer, or closing its window, ends access.

**What is kept (INV-09).** Who ran which tool on which computer, and when. Arguments and results are emptied once
delivered. A step is handed over once; if the computer restarts during it, it is reported as unknown, never re-run.

**Known limits.** Whoever controls the person's Xroga account can reach their added computers: that is the feature, and
why adding one is a separate approval. Commands and results pass through Xroga's server (not end-to-end encrypted).
No direct peer-to-peer (WebRTC) path yet. Steps start within about 10 seconds when idle, then about a second.

**Cost.** Short polls, no held connections: about 9,000 requests a day per connected computer.

**Schema.** `20261214120000_computer_devices.sql`, additive. **Off switch:** `XROGA_COMPUTER_CONNECT=off`.
**Rollback:** previous API revision and web deployment; the two tables can then be dropped.
