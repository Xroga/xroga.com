# Repository integration status (measured 2026-12-16)

Source: `docs/xroga/oss-capability-ledger.json` (89 rows). Licence, decision and ledger status are as recorded there. "Wiring" was measured today by following imports from the shipped entry points (extension `entrypoints/`, the API start file, the web app pages).

## Summary

| Group | Result |
|---|---|
| A. Code is reachable from a shipped entry point | 68 rows (the 10 with an index built by a script or a bundled file included) |
| B. Incorrectly wired | none found by the import trace |
| C. Has product code that nothing imports | none among ledger rows |
| No product code (reference, test or rejected) | 21 rows |
| D. Duplicates | no second agent loop or browser runtime; several repositories were merged into the same files |
| E. Missing coordination | no single registry object; tools, skills (`find_skill`, `read_skill`) and app tools (`plugin_search`) each disclose on demand |
| F. Overhead and restrictions | see `EXTENSION-SPEED-REPORT-20261216.md` |
| G. New in this audit | see the same report |

Limit of this check: a reachable import shows the code ships and can be called. It does not show that the model chose it in a real run, and no per-repository overhead was measured. Rows marked REJECT that list files record an idea that was rewritten, as the ledger notes.

| Repository | Licence | Decision | Ledger status | Wiring |
|---|---|---|---|---|
| [nanobrowser/nanobrowser](https://github.com/nanobrowser/nanobrowser) | Apache-2.0 | ALREADY IMPLEMENTED | ALREADY PRESENT | no product code |
| [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser) | Apache-2.0 | ALREADY IMPLEMENTED | CODE INTEGRATED | reachable |
| [dylansantwani/openbrowser](https://github.com/dylansantwani/openbrowser) | MIT | ALREADY IMPLEMENTED | CODE INTEGRATED | reachable |
| [Tencent/BrowserSkill](https://github.com/Tencent/BrowserSkill) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [browser-use/browser-harness](https://github.com/browser-use/browser-harness) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [alibaba/page-agent](https://github.com/alibaba/page-agent) | MIT | ALREADY IMPLEMENTED | BEHAVIOR-COMPARED | no product code |
| [derpx06/webgenie](https://github.com/derpx06/webgenie) | Apache-2.0 | REJECT | CODE INTEGRATED | no product code |
| [openbrowse-ai/openbrowse](https://github.com/openbrowse-ai/openbrowse) | MIT | ADAPT CODE | CODE INTEGRATED | no product code |
| [browserbase/stagehand](https://github.com/browserbase/stagehand) | MIT | TEST REFERENCE | CODE INTEGRATED | reachable |
| [browser-use/browser-use](https://github.com/browser-use/browser-use) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | Apache-2.0 | TEST REFERENCE | CODE INTEGRATED | no product code |
| [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp) | Apache-2.0 | TEST REFERENCE | CODE INTEGRATED | no product code |
| [microsoft/playwright](https://github.com/microsoft/playwright) | Apache-2.0 | TEST REFERENCE | ALREADY PRESENT | no product code |
| [AliSharjeell/OpenBUA](https://github.com/AliSharjeell/OpenBUA) | none | REJECT | REBUILT (idea) | no product code |
| [anomalyco/browse](https://github.com/anomalyco/browse) | MIT | ALREADY IMPLEMENTED | ALREADY PRESENT | no product code |
| [uiuing/browser-agent](https://github.com/uiuing/browser-agent) | MIT | ADAPT CODE | INTEGRATED/UNIT | reachable |
| [jeet-dhandha/agent-webbridge](https://github.com/jeet-dhandha/agent-webbridge) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [pinchtab/pinchtab](https://github.com/pinchtab/pinchtab) | MIT | TEST REFERENCE | CODE INTEGRATED | no product code |
| [motailab/open-browser-agent](https://github.com/motailab/open-browser-agent) | Apache-2.0 | TEST REFERENCE | BEHAVIOR-COMPARED | no product code |
| [web-infra-dev/midscene](https://github.com/web-infra-dev/midscene) | MIT | ADAPT CODE | CODE INTEGRATED (PARTIAL) | reachable |
| [microsoft/OmniParser](https://github.com/microsoft/OmniParser) | CC-BY-4.0 | ADAPT CODE | CODE INTEGRATED | reachable |
| [bytedance/UI-TARS](https://github.com/bytedance/UI-TARS) | Apache-2.0 | REJECT | BEHAVIOR-COMPARED | no product code |
| [bytedance/UI-TARS-desktop](https://github.com/bytedance/UI-TARS-desktop) | Apache-2.0 | REJECT | CODE INTEGRATED | reachable |
| [A9T9/RPA](https://github.com/A9T9/RPA) | AGPL-3.0 | REJECT | BEHAVIOR-COMPARED | no product code |
| [fabricjs/fabric.js](https://github.com/fabricjs/fabric.js) | MIT | TEST REFERENCE | CODE INTEGRATED | reachable |
| [konvajs/konva](https://github.com/konvajs/konva) | MIT | TEST REFERENCE | CODE INTEGRATED | reachable |
| [tracedraw/tracedraw](https://github.com/tracedraw/tracedraw) | MIT OR Apache-2.0 | TEST REFERENCE | LIVE CHROMIUM VERIFIED | no product code |
| [agentskills/agentskills](https://github.com/agentskills/agentskills) | Apache-2.0 | ADAPT CODE | INTEGRATED/UNIT | reachable |
| [anthropics/skills](https://github.com/anthropics/skills) | Apache-2.0 | ADAPT CODE | BEHAVIOR-COMPARED | reachable |
| [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Apache-2.0 (MIT for older contributions) | ADAPT CODE | CODE INTEGRATED | reachable |
| [Shopify/agent-skills](https://github.com/Shopify/agent-skills) | none | REJECT | CODE INTEGRATED | reachable |
| [Shopify/Shopify-AI-Toolkit](https://github.com/Shopify/Shopify-AI-Toolkit) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [googleads/google-ads-api-developer-assistant](https://github.com/googleads/google-ads-api-developer-assistant) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | reachable |
| [googleads/google-ads-python](https://github.com/googleads/google-ads-python) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | reachable |
| [meta/facebook-python-business-sdk](https://github.com/meta/facebook-python-business-sdk) | NOASSERTION | REJECT | CODE INTEGRATED | reachable |
| [mozilla/readability](https://github.com/mozilla/readability) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [apify/crawlee](https://github.com/apify/crawlee) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [microsoft/markitdown](https://github.com/microsoft/markitdown) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [docling-project/docling](https://github.com/docling-project/docling) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [ServiceNow/BrowserGym](https://github.com/ServiceNow/BrowserGym) | NOASSERTION | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [ServiceNow/AgentLab](https://github.com/ServiceNow/AgentLab) | NOASSERTION | ADAPT CODE | CODE INTEGRATED | no product code |
| [Aepzie/cutline](https://github.com/Aepzie/cutline) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [heychintan/openreel](https://github.com/heychintan/openreel) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [openfilm/openfilm](https://github.com/openfilm/openfilm) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [opencutvideo/Opencut](https://github.com/opencutvideo/Opencut) | none | TEST REFERENCE | SOURCE REVIEWED | no product code |
| [Panoptik-Studio/Panoptik](https://github.com/Panoptik-Studio/Panoptik) | AGPL-3.0 | REJECT | LIVE CHROMIUM VERIFIED | reachable |
| [motion-canvas/motion-canvas](https://github.com/motion-canvas/motion-canvas) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [ffmpegwasm/ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | MIT | INVOKE ON DEMAND | SOURCE REVIEWED | no product code |
| [Vanilagy/mediabunny](https://github.com/Vanilagy/mediabunny) | MPL-2.0 | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [mifi/editly](https://github.com/mifi/editly) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [lovell/sharp](https://github.com/lovell/sharp) | Apache-2.0 | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable |
| [visioncortex/vtracer](https://github.com/visioncortex/vtracer) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable |
| [xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) | BSD-3-Clause | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable |
| [manimCommunity/manim](https://github.com/ManimCommunity/manim) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable |
| [eracle/OpenOutreach](https://github.com/eracle/OpenOutreach) | Apache-2.0 | INVOKE ON DEMAND | CODE INTEGRATED | reachable |
| [Mahanaicoach/google-maps-scraper-kit](https://github.com/Mahanaicoach/google-maps-scraper-kit) | AGPL-3.0 | REJECT | SOURCE REVIEWED | reachable |
| [speedyapply/JobSpy](https://github.com/speedyapply/JobSpy) | MIT | INVOKE ON DEMAND | CODE INTEGRATED | reachable |
| [browser-use/workflow-use](https://github.com/browser-use/workflow-use) | AGPL-3.0 | REJECT | SOURCE REVIEWED | reachable |
| [alibaba/qz-browser-agent](https://github.com/alibaba/qz-browser-agent) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [browsing-skills/browsing-skills](https://github.com/browsing-skills/browsing-skills) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [ComeOnOliver/skillshub](https://github.com/ComeOnOliver/skillshub) | MIT | REJECT | BLOCKED | reachable |
| [vercel-labs/skills](https://github.com/vercel-labs/skills) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [browserbase/browse-plugin](https://github.com/browserbase/browse-plugin) | none | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [ScottSyms/Browser-Agent](https://github.com/ScottSyms/Browser-Agent) | none | REJECT | LIVE CHROMIUM VERIFIED | reachable |
| [cloudflare/agent-skills-discovery-rfc](https://github.com/cloudflare/agent-skills-discovery-rfc) | Apache-2.0 | REJECT | LIVE CHROMIUM VERIFIED | reachable |
| [esterhuizen/opensidekick](https://github.com/esterhuizen/opensidekick) | MIT | REJECT | LIVE CHROMIUM VERIFIED | reachable |
| [fullselfbrowsing/FSB](https://github.com/fullselfbrowsing/FSB) | MIT | REJECT | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills) | MIT | REJECT | CODE INTEGRATED | reachable |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [amzn/selling-partner-agentic-toolkit](https://github.com/amzn/selling-partner-agentic-toolkit) | NOASSERTION | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [remotion-dev/skills](https://github.com/remotion-dev/skills) | none | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | reachable; index or asset built by script |
| [VelvetAbyss/browser-agent-recorder](https://github.com/VelvetAbyss/browser-agent-recorder) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | reachable |
| [jackwener/OpenCLI](https://github.com/jackwener/OpenCLI) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | reachable; index or asset built by script |
| [browserbase/skills](https://github.com/browserbase/skills) | none | ADAPT CODE | CODE INTEGRATED | reachable; index or asset built by script |
| [browser-act/skills](https://github.com/browser-act/skills) | MIT | ADAPT CODE | CODE INTEGRATED | reachable; index or asset built by script |
| [ind4x/ai-agent-skills](https://github.com/ind4x/ai-agent-skills) | none | REJECT | SOURCE REVIEWED | no product code |
| [mcpHQ/awesome-mcp-servers](https://github.com/mcpHQ/awesome-mcp-servers) | MIT | ADAPT CODE | CODE INTEGRATED | reachable; index or asset built by script |
| [OpenAdaptAI/OpenAdapt](https://github.com/OpenAdaptAI/OpenAdapt) | MIT | ADAPT CODE | CODE INTEGRATED | reachable |
| [Skyvern-AI/skyvern](https://github.com/Skyvern-AI/skyvern) | AGPL-3.0 | REJECT | BEHAVIOR-COMPARED | no product code |
| [Hassan-Naeem-code/Browser-Operating-Agent](https://github.com/Hassan-Naeem-code/Browser-Operating-Agent) | none | REJECT | BEHAVIOR-COMPARED | reachable |
| [showlab/computer_use_ootb](https://github.com/showlab/computer_use_ootb) | Apache-2.0 | REJECT | BEHAVIOR-COMPARED | no product code |
| [psmux/browserglass](https://github.com/psmux/browserglass) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | reachable |
| [Crawlio-app/crawlio-browser](https://github.com/Crawlio-app/crawlio-browser) | Apache-2.0 | IDEA ONLY | CODE INTEGRATED | reachable |
| [gsd-build/gsd-browser](https://github.com/gsd-build/gsd-browser) | Apache-2.0 | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED | reachable |
| [microsoft/GUI-Actor](https://github.com/microsoft/GUI-Actor) | MIT | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED (PARTIAL) | reachable |
| [browser-use/browser-use (Midscene/OmniParser equivalents)](https://github.com/browser-use/browser-use (Midscene/OmniParser equivalents)) | NOASSERTION | ALREADY PRESENT / IDEA ONLY | AUDITED | reachable |
| [Officially-aditya/browserControl](https://github.com/Officially-aditya/browserControl) | MIT | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED (PARTIAL) | reachable |
| [browserbase/skills (browser-trace)](https://github.com/browserbase/skills (browser-trace)) | NOASSERTION | IDEA ONLY | CODE INTEGRATED | reachable |
| [ChromeDevTools/awesome-chrome-devtools](https://github.com/ChromeDevTools/awesome-chrome-devtools) | CC0-1.0 | IDEA ONLY | AUDITED | no product code |
