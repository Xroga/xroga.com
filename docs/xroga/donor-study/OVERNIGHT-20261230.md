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

## Second list (creative, engineering, office and discovery), same day

"Method" means the computer agent is given the facts and commands when a request needs them, and uses the program or library on the person's own computer. It does not mean Xroga ships, installed or ran that program. "Ran here" means it was installed and run on the development PC (no NVIDIA card).

| Repository | How Xroga has it | State |
|---|---|---|
| modelcontextprotocol/registry | `mcptool.mjs find` searches it; `add` keeps a server after the person agrees | Ran against the live registry |
| lastmile-ai/mcp-agent | Patterns already covered by the agent loop | No code taken |
| OpenUSD, MaterialX, OpenColorIO, OpenEXR, OpenTimelineIO, manifold, trimesh | Method `3d-exchange` | pip install ran here; USD, timeline, boolean and mesh checks ran |
| OpenImageIO, OpenSubdiv, Alembic, Open3D | Method `3d-exchange` | pip install ran here; not exercised |
| openvdb, assimp | Method `3d-exchange`, through Blender or an installed Assimp | pip has no Windows wheel |
| Infinigen | Method `natural-worlds` | Not run: needs Linux, Mac or WSL2 |
| NVIDIA Warp | Method `natural-worlds` | Ran here on the processor |
| Kandinsky 6, Kandinsky Video SR | Method `generated-video` | Not run: needs NVIDIA |
| CadQuery | Method `cad-engineering` | Ran here: STEP and STL with checked size |
| FreeCAD, OpenSCAD, KiCad, OCCT, Sverchok | Method `cad-engineering` | Not installed or run here |
| ParaView, VTK, ITK, Chrono, FEniCSx, OpenFOAM, Gazebo, ROS 2 | Method `science-compute` | VTK installed here; none exercised |
| QGIS, GDAL, PROJ | Method `maps-geodata` | pyproj ran here; QGIS not installed |
| Krita, GIMP, Inkscape | Method `image-and-design-tools` (already there) | Not run here |
| Natron, Kdenlive, MLT, libopenshot, Audacity, Ardour, LMMS, ComfyUI, InvokeAI | Method `studio-programs` | Not run here; winget does not carry Natron, Ardour or InvokeAI |
| LibreOffice, ONLYOFFICE, Pandoc, Tesseract | Method `office-documents` | Pandoc ran here through pypandoc; others not run |
| threestudio, AnimStudio | Not wired: research framework with mixed model licences; AGPL editor | Left out |
| img2threejs, three-gpu-pathtracer, JoltPhysics, Game-Anything | Builder side, with the creative engine session | Not part of this change |

A tool server added with `mcptool.mjs add` asks the person in every permission mode. The check reads the command, so a renamed copy of the client is not caught.

## Third list (video, materials, hair, motion, reconstruction and finishing), same day

| Repository | How Xroga has it | State |
|---|---|---|
| Kim2091/patina-toolset | Ready tool server `materials` (pinned commit), method `pbr-materials` | **Passed**: 26 tools listed; a layered copper material with every map rendered on Intel Iris Xe |
| xinntao/Real-ESRGAN | Method `finishing`, official Windows release | **Passed**: 256 to 1024 pixels on Iris Xe, 16 s |
| RenderKit/oidn | Method `finishing`, official Windows release | **Passed** on the processor: picture error cut from 0.0099 to 0.0021. The GPU path did not start here |
| perfanalytics/pose2sim | Method `motion-capture` | **Incomplete**: installs and imports (1.5 GB); no video processed |
| open-mmlab/mmpose | Named in `motion-capture` | Not run; needs mmcv |
| Wan-Video/Wan2.2 | Method `generated-video` | **Not run**: smallest model wants 24 GB of NVIDIA memory; this PC has none |
| OpenMOSS/MOVA | Method `generated-video` | **Not run**: 12 GB NVIDIA and about 77 GB of memory at the least |
| alla2001/material-painter, Calla-Ji/materialcreator | Named in `pbr-materials` with their releases | Not run; Material Painter is GPL-3.0, run only |
| thekesslereffect/groomlab, WebODM/OpenSplat | Catalogue only (`repos.mjs`) | Not built: no ready download; OpenSplat is AGPL |
| gaoypeng/3dcodebench | Catalogue only | Not run: needs a model key of its own |

First signed-in Workspace job (copper material, release 5ed8b93d): **passed** for the files (six maps at 1024 and a lit sphere, reading as aged copper). Found: it went on polishing for 48 minutes without exporting (stopped and asked; wording fixed so deliverables are saved first), it cloned the repository and used its command line instead of the ready tool server, and the chat listed the files but showed no picture (open). No result has yet been compared with the six reference videos.
