# Repository study, night of 2026-12-30

Scope: the repositories the owner listed for the Workspace, the Builder and the computer agent. Clones are on the
owner's PC in `Documents\xroga-repos-1230` (shallow, large files left out). "Built" means it is in Xroga's code and
tried; "used live" means Xroga calls the project's own published server or package, nothing copied.

| Repository | Licence | How Xroga has it now | Not done |
| --- | --- | --- | --- |
| Touchpoint | MIT | used live (`mcptool.mjs desktop`), tried on Windows | - |
| Windows-MCP | MIT | used live (`windows`), tool list tried | a full task with it |
| pywinauto | BSD | covered by the two above and the Windows helper | own use |
| playwright-mcp / playwright-cli | Apache-2.0 | used live (`browser`), tried | CLI not wired |
| OmniParser V2 | MIT parts | named in the app method, MIT weights only | not installed or run |
| OpenAdapt | MIT | ask before repeating a send or payment; record checks already in the agent | signed receipts, write-ahead log file |
| FastMCP, MCP TypeScript SDK, Inspector | Apache/MIT | SDK used by `ai/toolServers.ts`; `mcptool.mjs` lists and calls; FastMCP named for making servers | Inspector not run |
| OpenGame | Apache-2.0 | debug protocol faults in the `playtest` method | template skill evolution |
| Autopilot | Apache-2.0 | its four kinds of play in `playtest` | its editor plugin (own download and model key) |
| OpenGame character and UI servers | own terms | used live from chat, Builder and agent | - |
| Repomix | MIT | used live (`repository`) | - |
| mcp-for-blender, ue-mcp, unity-mcp | GPL/MIT | used live; Xroga's own `blendertool.py` | engines absent, untried |
| Threepipe, Ekza Studio | Apache/MIT | method facts for the agent | Builder library not added |
| ML-Agents, AYON (3), Kitsu, Zou | Apache/AGPL | `production` method | not installed or run |
| Rigger, mov2rig, reverse-animate-anything, UniRig | GPL/MIT | `rig-animate` method | none run; need NVIDIA 8 GB for UniRig |
| CRM, PartCrafter, SUPRA-Tex | MIT, part non-commercial | `picture-to-3d` method | none run; need a strong NVIDIA card |
| SpawnScene, gsplat, VGGT | MIT/Apache/own | `world-capture` method | none run |
| Tree Tools, TerraForge, LuxCore, BlendLuxCore | GPL/Apache | `world-capture` method | none run |
| Cedar | Apache-2.0 | not used: the download rule is enforced in both computer helpers' code | - |

Builder side of image-to-3D, rigging and asset libraries belongs to the creative engine session.

## State

- Not released and not pushed. Live is b6c307ca2.
- Downloads of 1 GB or more ask first in every permission mode, measured for web files, Hugging Face and Ollama.
  Not covered: pip, npm, git clone and downloads made inside a script. Installing programs under full access does
  not ask (the owner's full-access rule: money, keys, passwords).
