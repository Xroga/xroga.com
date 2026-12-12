# RFC-002: Connect my computer

Status: in progress, not released. The Windows helper, the Connect button, the three modes and the AI task loop are built and passed a local end-to-end run (real panel, helper and model; stand-in for the signed-in API). Not yet checked: the signed-in route, and Chrome connecting from https://xroga.com to the local helper.

## Shape

- The reader pastes one line into PowerShell. It runs `frontend/public/connect/windows.ps1`; nothing is installed.
- The Xroga page talks to the helper directly on `127.0.0.1`. No Xroga server relays files or commands.
- The agent loop stays in the Xroga page, as in RFC-001. The server only makes the billed model call. The helper
  only runs tools. This adds no second orchestrator.

## Authority

- Pairing key made by the signed-in page and passed in the pasted line. Every request needs it, an allowed
  `Origin` and the exact `Host`.
- The helper holds the mode and enforces it. `approved` is set by the page only after the person presses Allow.

| Mode | Reading | Create, edit, move | Delete, stop a process | Commands |
| --- | --- | --- | --- | --- |
| Accept edits (`ask`) | runs | asks | asks | asks |
| Auto | runs | runs | asks | a few exact status commands run, all others ask |
| Full access | runs | runs | runs | run, except bulk-destructive ones, which ask |

In every mode: credential stores are not opened by the file tools; whole system and personal folders are not
deleted or moved; deleted files go to the Recycle Bin.

## Known limits

- A command can reach anything the Windows account can. The path rules bind the file tools, not commands, and the
  destructive-command check can be worded around. Full access therefore trusts the model with the account.
- Text read from files and pages is untrusted and can try to instruct the model. This is the main risk of Full
  access and needs an adversarial test before release.
- Commands do not run with administrator rights. macOS and Linux helpers are not written. No screen, mouse or
  keyboard control yet.

## Incident, 2026-12-08

The first guard listed protected folders on one line with `+`, which PowerShell joins into one string, so it
matched nothing. A test aimed a delete at the real user folder; Windows refused the operation and a scan found no
user folder changed. Rule since: destructive tests run only against a made-up user folder inside a temporary one.

## Sources studied

modelcontextprotocol/servers filesystem, Desktop Commander MCP (MIT), LocalForge MCP (MIT). Ideas only; no code
copied. `openwebide/openwebide` does not exist at that address. OpenHands and the other listed repositories are
not audited yet.

## Rollback

The helper is a static file and the button is not built. Remove the file; closing the window ends any session.

## Update 2026-12-08: Full access, no caps, and screen control

Owner decision: Full access runs everything without asking, including recursive deletion by command. This replaces the earlier row that still asked for bulk-destructive commands. What stays in every mode: file tools do not open known password and key folders (their contents would go to the model), and the delete and move tools refuse a whole drive, system folder or personal folder. A command run in Full access is bound by neither.

No step limit per task and no file-size limit on reading; the Stop button and the plan balance end a task. Added `open` for programs, files, folders and web addresses.

Screen, mouse and keyboard control is **not** included. A version using Windows UI Automation, SendInput and screen capture was written, and Microsoft Defender blocked the whole helper (`HackTool:PowerShell/EmpireGetScreenshot.C`). We do not disguise code to pass a security product or ask people to weaken it. It needs a signed native helper, reviewed by the vendor if flagged, which is a separate owner decision (certificate cost).

Studied for control design (no code copied): glass (MIT), open-agent (MIT), desktop-mcp (no licence file), lcxl-remote-desk-web (Apache-2.0). NexaDesk (AGPL) and DirectGate (GPL) are ideas only.


## Update 2026-12-08: working inside program windows

Added `windows`, `screen`, `click`, `type` and `keys`, using Windows UI Automation and SendKeys. Windows are read as controls and text; there is no screen capture, mouse dragging or drawing. In Auto and Accept edits, click, type and keys ask first. Password boxes are not read. Keys are sent only after the named window itself has the focus, because one program can own several windows. Verified on Windows 11 with a test form, driven by the production model. Windows sometimes refuses to bring a window forward; the call then fails without typing.

Later the same day: added `mouse` (click, double, right, move, scroll, drag), used only when the point shows the named window, and `look`, which reads a window's words with the Pointframe command line tool (MIT). It is downloaded on first use at version 6.7.201 with a fixed SHA-256, with its usage reporting off; the picture is deleted after reading. It is not code-signed. In Auto and Accept edits both ask first.

## Update 2026-12-09: one-click connect, folder access, one permission picker

- "Connect my computer" downloads a plain-text `.cmd` file holding the pairing key. Opened once, the helper also registers `xroga-computer:` for the current Windows user, so the same button can start it later after the browser asks. The clicked address is not passed to the command. Disconnect removes the registration and the stored file. A website still cannot start anything on its own.
- A reader may instead share one folder through the browser's File System Access API (files only, permanent delete).
- The chat bar picker (Auto, Accept edits, Full access) sets both the helper mode and the connected-app policy. Full access (`no_ask`, never a default, confirmed once) asks only about money.
- New tools: copy, zip, unzip, document, processes, endprocess, clipboard, window, wait.

- Sight (2026-12-09): `see` sends a JPEG of one named window, or the main screen, to the model with the next step only; it is not stored. `mouse` x,y are pixels of that picture and return a fresh one. `see` needs approval outside Full access.

## Update 2026-12-09: answering commands, recording, Mac and Linux

- `input {id, text}` writes one line to a command Xroga started. Needs approval except in Full access.
- `record {seconds, path?}` records the main screen to .mp4 (Pointframe, no sound). Needs approval except in Full access.
- `connect/unix.py` (Python standard library only) speaks the same protocol on Mac and Linux: files, documents,
  processes, clipboard, commands. No window, picture, mouse or recording tools there. It is started by pasting one line
  into Terminal, because those systems do not run a downloaded script on a double click.
- Commands are passed to PowerShell as ordinary quoted text (not encoded), so errors come back as plain words.
- Verified on Windows 11 and on Ubuntu (WSL). Not verified on a Mac.
- Not built: a live remote desktop (needs a cloud relay: a new control plane with running cost, so a separate decision),
  administrator prompts, the lock screen, and typing passwords or payment details.

## Update 2026-12-09: the computer is part of the Workspace chat

- No separate computer panel or transcript. A message sent while a computer is connected runs as an ordinary Workspace
  turn: same messages, thinking view and history. Each tool call is an activity row.
- The model's first reply may be `{"workspace":true}`, which hands the message to the ordinary answer path.
- "Connect my computer" in the permission menu starts the download at once. A card appears only while connecting or
  when an action needs Allow.

## Update 2026-12-13: startup places, no pasted line on Windows

- Outside Full access, both helpers ask before write, edit, move, copy or unzip into a place whose files later run by
  themselves (Startup folder, PowerShell and shell profiles, launch agents, git hooks and git config). `run` was
  already asked. Full access is unchanged.
- The "copy a command" fallback for Windows is removed (owner: no pasted PowerShell). Mac and Linux still need one
  Terminal line; a web page cannot start a helper there.
- The connect card says to press Allow when the browser asks, and says so plainly when the browser has blocked it.
- Not verified: a real Chrome permission prompt from https://xroga.com, a signed-in run, a real Mac or Linux PC.

### 2026-12-13: one-step controls (from the computer-agent repository study)

The Windows helper can now act on a control by the name written on it (`click {window, name}`), walk a menu (`click {window, menu}`), set a tick box or section to a wanted state, and fill the box beside a label. Approval is unchanged: these are `click` and `type`, which still ask outside full access. Ideas were taken from xa11y and Touchpoint (MIT) and pywinauto (BSD); no code was copied.

### 2026-12-13: replay of a task that worked

`routines.ts` keeps the actions of a task that finished complete, on this browser only, wiped with the user cache. The same request (same words) runs them through the same permission checks before the model is asked; the model then checks the result once. A failed or no-effect step ends the replay and forgets it. Not kept: deletions, stopping programs, picture clicks, other workers, and runs whose names or text came from what was found that day. Idea: OpenAdapt (MIT); no code copied.
