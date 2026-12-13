# RFC: one task across two of a person's computers

Status: proposed, not built. Needs the founder's decision (it lets one computer act on another through our server).

## What works without it
`transfer` moves files between computers through the private bucket. The task on each computer is separate.

## Proposal
- Same loop, same tools. A call may carry `computer: "<name>"`. No second scheduler or agent.
- The other computer opts in once, by a switch on its own Xroga page ("Let my other computers use this one"), and
  must have that page open and its helper connected. Off by default.
- Relay: one table of pending calls (owner, target, tool, args, result, expires in minutes), API only, owner from the
  verified session. The target page polls, runs the call through its local helper, writes the result, row deleted.
- Authority stays on the target: its own permission mode applies and its Allow prompt appears on its own screen.

## Risk
Someone who takes over the Xroga account could reach an opted-in computer. Proposed guards: opt-in per computer,
a visible banner while in use, one click to stop, two-step sign-in required to turn it on, every call logged.

## Rollback
Additive table and routes; switch the feature off by environment variable, then drop the table.
