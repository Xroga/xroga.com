# Computer-agent repository study, 2026-12-13

Depth: READMEs, licences and the tool or prompt files that define what each one can do. Not every file was read.

| Repository | Licence | Use | State in Xroga |
|---|---|---|---|
| xa11y/xa11y | MIT | act on a control by selector | built: click and type by name |
| Touchpoint-Labs/touchpoint | MIT | same, menus, Electron via CDP | built: by name; Electron flag in playbook; CDP backend not built |
| pywinauto/pywinauto | BSD-3 | menu path, state-aware controls | built: menu walk, on/off/open/closed, slider values; table cell tools not built |
| OpenAdaptAI/OpenAdapt, openadapt-flow | MIT | record once, replay without a model, check effects | built: replay of the same request (`routines.ts`); compiled checks per step not built |
| simular-ai/Agent-S | Apache-2.0 | reflection on loops, code worker | already present (repeat stops, scripts first) |
| conardli/easy-agent | MIT | PowerShell, read-only approval, checkpoints | already present |
| bytedance/UI-TARS-desktop | Apache-2.0 | screenshot action loop | already present (see, mouse); their vision model not used |
| andykr1k/OpenComputer | MIT | screen tools, region view | already present |
| showlab/computer_use_ootb | Apache-2.0 | GUI-model adapters | not used (model stays DeepSeek) |
| openinterpreter/openinterpreter | Apache-2.0 | terminal execution, sandbox | execution present; OS sandbox not built |
| taracodlabs/aiden | AGPL-3.0 | ideas only | added own scheduled-jobs playbook; others already covered |
| dagu-org/dagu | GPL-3.0 | ideas only | scheduling via Windows Task Scheduler playbook |
| asweigart/pyautogui | BSD-3 | pixel fallback | already present |
| selfonomy/duckagent | Apache-2.0 | runtime patterns | downloaded, not read |
| AOS, NOVA, Pan-Agent, WinGet, Playwright | - | - | first three not identified; WinGet already used; Playwright covered by the extension |

Built 12-13: table read and set, Chromium and Electron insides without restart, Mac and Linux screen, click, type and table, waiting for a file or program. Linux checked on a real GTK app (8 of 8); Chrome on Windows (7 of 7); Mac not run on a real Mac. Electron DevTools protocol not used.
