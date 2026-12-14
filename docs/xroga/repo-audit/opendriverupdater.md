# OpenDriverUpdater/OpenDriverUpdater

- Commit: f40bde2
- Licence: MIT
- Coverage: **partial** (read 2026-12-15). Not complete.
- Read: DriverResolverService.cs 20-266; PnpUtilInstaller.cs exit codes
- Not read: scanner, catalog source, signature validator, trust evaluator

## Capabilities seen
Only PCI, USB and audio devices are searched; generic inbox devices skipped; older-by-date candidates rejected; pnputil exit codes

## For Xroga
Built: older catalog results are marked; restart and nothing-to-do results are named.
