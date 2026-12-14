# lostindark/DriverStoreExplorer

- Commit: f507cad
- Licence: GPL-2.0
- Coverage: **partial** (read 2026-12-15). Not complete.
- Read: DSEForm.cs 1174-1260; ConfigManager.cs 74-104
- Not read: NativeDriverStore.cs, PNPUtil.cs, DismUtil.cs bodies

## Capabilities seen
Old = not the newest version and no device uses it; boot-critical excluded; flags newer dates; removes absent devices

## For Xroga
Built: boot-critical drivers are never cleaned up. Open: absent-device cleanup.
