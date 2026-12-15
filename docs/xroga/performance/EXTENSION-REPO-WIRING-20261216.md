# Repository integration status (measured 2026-12-16)

Source: `docs/xroga/oss-capability-ledger.json` (89 repositories, written 2026-11-20). Status and licence are as that ledger records them; only the file column was re-checked today.

Today's wiring check covered the 126 product files named in `docs/xroga/donor-study/`: 123 are imported by product code or an entry point. Three are only used by their own tests, so they do nothing for a user:

- `apps/xroga-browser-extension/src/agent/pdf-structure.ts`
- `apps/xroga-browser-extension/src/agent/layout-assemble.ts`
- `backend/src/ai/universal/safeApi.ts`

Not checked per repository: runtime invocation, performance overhead, duplication.

| Repository | Licence | Decision | Ledger status | Listed files present |
|---|---|---|---|---|
| [nanobrowser/nanobrowser](https://github.com/nanobrowser/nanobrowser) | Apache-2.0 | ALREADY IMPLEMENTED | ALREADY PRESENT | 1 of 1 |
| [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser) | Apache-2.0 | ALREADY IMPLEMENTED | CODE INTEGRATED | 1 of 1 |
| [dylansantwani/openbrowser](https://github.com/dylansantwani/openbrowser) | MIT | ALREADY IMPLEMENTED | CODE INTEGRATED | 2 of 2 |
| [Tencent/BrowserSkill](https://github.com/Tencent/BrowserSkill) | MIT | ADAPT CODE | CODE INTEGRATED | 2 of 2 |
| [browser-use/browser-harness](https://github.com/browser-use/browser-harness) | MIT | ADAPT CODE | CODE INTEGRATED | 3 of 3 |
| [alibaba/page-agent](https://github.com/alibaba/page-agent) | MIT | ALREADY IMPLEMENTED | BEHAVIOR-COMPARED | 2 of 2 |
| [derpx06/webgenie](https://github.com/derpx06/webgenie) | Apache-2.0 | REJECT | CODE INTEGRATED | none listed |
| [openbrowse-ai/openbrowse](https://github.com/openbrowse-ai/openbrowse) | MIT | ADAPT CODE | CODE INTEGRATED | none listed |
| [browserbase/stagehand](https://github.com/browserbase/stagehand) | MIT | TEST REFERENCE | CODE INTEGRATED | 1 of 1 |
| [browser-use/browser-use](https://github.com/browser-use/browser-use) | MIT | ADAPT CODE | CODE INTEGRATED | 3 of 3 |
| [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | Apache-2.0 | TEST REFERENCE | CODE INTEGRATED | none listed |
| [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp) | Apache-2.0 | TEST REFERENCE | CODE INTEGRATED | none listed |
| [microsoft/playwright](https://github.com/microsoft/playwright) | Apache-2.0 | TEST REFERENCE | ALREADY PRESENT | none listed |
| [AliSharjeell/OpenBUA](https://github.com/AliSharjeell/OpenBUA) | none | REJECT | REBUILT (idea) | none listed |
| [anomalyco/browse](https://github.com/anomalyco/browse) | MIT | ALREADY IMPLEMENTED | ALREADY PRESENT | none listed |
| [uiuing/browser-agent](https://github.com/uiuing/browser-agent) | MIT | ADAPT CODE | INTEGRATED/UNIT | 3 of 3 |
| [jeet-dhandha/agent-webbridge](https://github.com/jeet-dhandha/agent-webbridge) | MIT | ADAPT CODE | CODE INTEGRATED | 2 of 2 |
| [pinchtab/pinchtab](https://github.com/pinchtab/pinchtab) | MIT | TEST REFERENCE | CODE INTEGRATED | none listed |
| [motailab/open-browser-agent](https://github.com/motailab/open-browser-agent) | Apache-2.0 | TEST REFERENCE | BEHAVIOR-COMPARED | none listed |
| [web-infra-dev/midscene](https://github.com/web-infra-dev/midscene) | MIT | ADAPT CODE | CODE INTEGRATED (PARTIAL) | 1 of 1 |
| [microsoft/OmniParser](https://github.com/microsoft/OmniParser) | CC-BY-4.0 | ADAPT CODE | CODE INTEGRATED | 3 of 3 |
| [bytedance/UI-TARS](https://github.com/bytedance/UI-TARS) | Apache-2.0 | REJECT | BEHAVIOR-COMPARED | none listed |
| [bytedance/UI-TARS-desktop](https://github.com/bytedance/UI-TARS-desktop) | Apache-2.0 | REJECT | CODE INTEGRATED | 2 of 2 |
| [A9T9/RPA](https://github.com/A9T9/RPA) | AGPL-3.0 | REJECT | BEHAVIOR-COMPARED | none listed |
| [fabricjs/fabric.js](https://github.com/fabricjs/fabric.js) | MIT | TEST REFERENCE | CODE INTEGRATED | 3 of 3 |
| [konvajs/konva](https://github.com/konvajs/konva) | MIT | TEST REFERENCE | CODE INTEGRATED | 2 of 2 |
| [tracedraw/tracedraw](https://github.com/tracedraw/tracedraw) | MIT OR Apache-2.0 | TEST REFERENCE | LIVE CHROMIUM VERIFIED | none listed |
| [agentskills/agentskills](https://github.com/agentskills/agentskills) | Apache-2.0 | ADAPT CODE | INTEGRATED/UNIT | 4 of 4 |
| [anthropics/skills](https://github.com/anthropics/skills) | Apache-2.0 | ADAPT CODE | BEHAVIOR-COMPARED | 1 of 1 |
| [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Apache-2.0 (MIT for older contributions) | ADAPT CODE | CODE INTEGRATED | 4 of 4 |
| [Shopify/agent-skills](https://github.com/Shopify/agent-skills) | none | REJECT | CODE INTEGRATED | 1 of 1 |
| [Shopify/Shopify-AI-Toolkit](https://github.com/Shopify/Shopify-AI-Toolkit) | MIT | ADAPT CODE | CODE INTEGRATED | 1 of 1 |
| [googleads/google-ads-api-developer-assistant](https://github.com/googleads/google-ads-api-developer-assistant) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | 1 of 1 |
| [googleads/google-ads-python](https://github.com/googleads/google-ads-python) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | 1 of 1 |
| [meta/facebook-python-business-sdk](https://github.com/meta/facebook-python-business-sdk) | NOASSERTION | REJECT | CODE INTEGRATED | 1 of 1 |
| [mozilla/readability](https://github.com/mozilla/readability) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | 4 of 4 |
| [apify/crawlee](https://github.com/apify/crawlee) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | 7 of 7 |
| [microsoft/markitdown](https://github.com/microsoft/markitdown) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 7 of 7 |
| [docling-project/docling](https://github.com/docling-project/docling) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 7 of 7 |
| [ServiceNow/BrowserGym](https://github.com/ServiceNow/BrowserGym) | NOASSERTION | ADAPT CODE | LIVE CHROMIUM VERIFIED | 6 of 6 |
| [ServiceNow/AgentLab](https://github.com/ServiceNow/AgentLab) | NOASSERTION | ADAPT CODE | CODE INTEGRATED | 1 of 1 |
| [Aepzie/cutline](https://github.com/Aepzie/cutline) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 9 of 9 |
| [heychintan/openreel](https://github.com/heychintan/openreel) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 12 of 12 |
| [openfilm/openfilm](https://github.com/openfilm/openfilm) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 6 of 6 |
| [opencutvideo/Opencut](https://github.com/opencutvideo/Opencut) | none | TEST REFERENCE | SOURCE REVIEWED | none listed |
| [Panoptik-Studio/Panoptik](https://github.com/Panoptik-Studio/Panoptik) | AGPL-3.0 | REJECT | LIVE CHROMIUM VERIFIED | 11 of 11 |
| [motion-canvas/motion-canvas](https://github.com/motion-canvas/motion-canvas) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 4 of 4 |
| [ffmpegwasm/ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | MIT | INVOKE ON DEMAND | SOURCE REVIEWED | none listed |
| [Vanilagy/mediabunny](https://github.com/Vanilagy/mediabunny) | MPL-2.0 | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 5 of 5 |
| [mifi/editly](https://github.com/mifi/editly) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 8 of 8 |
| [lovell/sharp](https://github.com/lovell/sharp) | Apache-2.0 | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 5 of 5 |
| [visioncortex/vtracer](https://github.com/visioncortex/vtracer) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 3 of 3 |
| [xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) | BSD-3-Clause | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 3 of 3 |
| [manimCommunity/manim](https://github.com/ManimCommunity/manim) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 10 of 10 |
| [eracle/OpenOutreach](https://github.com/eracle/OpenOutreach) | Apache-2.0 | INVOKE ON DEMAND | CODE INTEGRATED | 1 of 1 |
| [Mahanaicoach/google-maps-scraper-kit](https://github.com/Mahanaicoach/google-maps-scraper-kit) | AGPL-3.0 | REJECT | SOURCE REVIEWED | 6 of 6 |
| [speedyapply/JobSpy](https://github.com/speedyapply/JobSpy) | MIT | INVOKE ON DEMAND | CODE INTEGRATED | 3 of 3 |
| [browser-use/workflow-use](https://github.com/browser-use/workflow-use) | AGPL-3.0 | REJECT | SOURCE REVIEWED | 3 of 3 |
| [alibaba/qz-browser-agent](https://github.com/alibaba/qz-browser-agent) | Apache-2.0 | ADAPT CODE | LIVE CHROMIUM VERIFIED | 13 of 13 |
| [browsing-skills/browsing-skills](https://github.com/browsing-skills/browsing-skills) | MIT | ADAPT CODE | CODE INTEGRATED | 2 of 2 |
| [ComeOnOliver/skillshub](https://github.com/ComeOnOliver/skillshub) | MIT | REJECT | BLOCKED | 2 of 2 |
| [vercel-labs/skills](https://github.com/vercel-labs/skills) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 3 of 3 |
| [browserbase/browse-plugin](https://github.com/browserbase/browse-plugin) | none | ADAPT CODE | LIVE CHROMIUM VERIFIED | 1 of 1 |
| [ScottSyms/Browser-Agent](https://github.com/ScottSyms/Browser-Agent) | none | REJECT | LIVE CHROMIUM VERIFIED | 6 of 6 |
| [cloudflare/agent-skills-discovery-rfc](https://github.com/cloudflare/agent-skills-discovery-rfc) | Apache-2.0 | REJECT | LIVE CHROMIUM VERIFIED | 2 of 2 |
| [esterhuizen/opensidekick](https://github.com/esterhuizen/opensidekick) | MIT | REJECT | LIVE CHROMIUM VERIFIED | 5 of 5 |
| [fullselfbrowsing/FSB](https://github.com/fullselfbrowsing/FSB) | MIT | REJECT | LIVE CHROMIUM VERIFIED | 11 of 11 |
| [sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills) | MIT | REJECT | CODE INTEGRATED | 2 of 2 |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | MIT | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 3 of 3 |
| [amzn/selling-partner-agentic-toolkit](https://github.com/amzn/selling-partner-agentic-toolkit) | NOASSERTION | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 2 of 2 |
| [remotion-dev/skills](https://github.com/remotion-dev/skills) | none | INVOKE ON DEMAND | LIVE CHROMIUM VERIFIED | 2 of 2 |
| [VelvetAbyss/browser-agent-recorder](https://github.com/VelvetAbyss/browser-agent-recorder) | MIT | ADAPT CODE | LIVE CHROMIUM VERIFIED | 5 of 5 |
| [jackwener/OpenCLI](https://github.com/jackwener/OpenCLI) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | 6 of 6 |
| [browserbase/skills](https://github.com/browserbase/skills) | none | ADAPT CODE | CODE INTEGRATED | 2 of 2 |
| [browser-act/skills](https://github.com/browser-act/skills) | MIT | ADAPT CODE | CODE INTEGRATED | 4 of 4 |
| [ind4x/ai-agent-skills](https://github.com/ind4x/ai-agent-skills) | none | REJECT | SOURCE REVIEWED | none listed |
| [mcpHQ/awesome-mcp-servers](https://github.com/mcpHQ/awesome-mcp-servers) | MIT | ADAPT CODE | CODE INTEGRATED | 4 of 4 |
| [OpenAdaptAI/OpenAdapt](https://github.com/OpenAdaptAI/OpenAdapt) | MIT | ADAPT CODE | CODE INTEGRATED | 2 of 2 |
| [Skyvern-AI/skyvern](https://github.com/Skyvern-AI/skyvern) | AGPL-3.0 | REJECT | BEHAVIOR-COMPARED | none listed |
| [Hassan-Naeem-code/Browser-Operating-Agent](https://github.com/Hassan-Naeem-code/Browser-Operating-Agent) | none | REJECT | BEHAVIOR-COMPARED | 1 of 1 |
| [showlab/computer_use_ootb](https://github.com/showlab/computer_use_ootb) | Apache-2.0 | REJECT | BEHAVIOR-COMPARED | none listed |
| [psmux/browserglass](https://github.com/psmux/browserglass) | Apache-2.0 | ADAPT CODE | CODE INTEGRATED | 3 of 3 |
| [Crawlio-app/crawlio-browser](https://github.com/Crawlio-app/crawlio-browser) | Apache-2.0 | IDEA ONLY | CODE INTEGRATED | 5 of 5 |
| [gsd-build/gsd-browser](https://github.com/gsd-build/gsd-browser) | Apache-2.0 | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED | 4 of 4 |
| [microsoft/GUI-Actor](https://github.com/microsoft/GUI-Actor) | MIT | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED (PARTIAL) | 1 of 1 |
| [browser-use/browser-use (Midscene/OmniParser equivalents)](https://github.com/browser-use/browser-use (Midscene/OmniParser equivalents)) | NOASSERTION | ALREADY PRESENT / IDEA ONLY | AUDITED | 1 of 1 |
| [Officially-aditya/browserControl](https://github.com/Officially-aditya/browserControl) | MIT | ALREADY PRESENT / IDEA ONLY | CODE INTEGRATED (PARTIAL) | 4 of 4 |
| [browserbase/skills (browser-trace)](https://github.com/browserbase/skills (browser-trace)) | NOASSERTION | IDEA ONLY | CODE INTEGRATED | 1 of 1 |
| [ChromeDevTools/awesome-chrome-devtools](https://github.com/ChromeDevTools/awesome-chrome-devtools) | CC0-1.0 | IDEA ONLY | AUDITED | none listed |
