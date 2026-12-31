/**
 * The owner's list of open-source projects with what each is for, opened like any published skill. Generated from study
 * copies of the repositories; none of their code is copied here and nothing in them was run.
 */
export const REPO_CATALOG_PLACE = 'xroga/open-source-repositories';
export const REPO_CATALOG_ENTRY: [name: string, about: string, place: string, licence: string] = [
  'open-source-repositories',
  'Which open-source repository to use for a job, and several together: coding and computer agents, browser automation, code editors and previews, website builders and UI components, animation and 3D, 3D scanning and CAD, video and audio, design, databases and backends, AI frameworks and local models, automation, games and science, documents and PDF, testing and performance.',
  REPO_CATALOG_PLACE,
  'Xroga',
];

export const REPO_CATALOG_TEXT = `# Open-source repositories to build with

156 projects, by the job each does. This is a map for choosing, not installed software: say what would be installed or run, and run it only on a connected computer after the person agrees.

How to use it:
- Read the request for every job inside it (look, motion, data, documents, media, testing), and take the best project for each. Most work of any size needs several; use them together and give each one job.
- Prefer one that is a library the build can import over an application that has to be installed.
- Before relying on one, read its current README, licence file and examples; do not write calls from memory.
- GPL, AGPL, Business Source and Sustainable Use projects: use them as programs or services, and do not copy their code into something the person will sell or distribute without telling them what that licence asks.
- Licence names below were read from the repository's own licence file on 2026-12-31; where none is shown, read it before use.
- "Start" is the install or run line from that project's own README; it was not run here. Where none is given, read the README.
- For the commands, tool servers and example files each project has in its source, open the "repositories-…" skill of that category.
- Stop choosing once every job has a project. Do not install or read ones the work does not need.

## AI coding agents and autonomous computer operation
- OpenHands (github.com/OpenHands/OpenHands, MIT): Autonomous software engineering, repository editing, terminal operations and agent execution. Start: \`npm install -g @openhands/agent-canvas\`
- OpenCode (github.com/anomalyco/opencode, MIT): Terminal-based AI coding agent with model-provider flexibility and project tools.
- Cline (github.com/cline/cline, Apache-2.0): Agentic coding, multi-file editing, terminal and browser tools, MCP integrations. Start: \`npm i -g cline\`
- Aider (github.com/Aider-AI/aider, Apache-2.0): AI pair programming, Git-aware code editing and multi-file changes.
- SWE-agent (github.com/SWE-agent/SWE-agent, MIT): Autonomous issue investigation, code changes and software engineering tasks.
- mini-SWE-agent (github.com/SWE-agent/mini-SWE-agent, MIT): Lightweight software-engineering agent implementation. Start: \`pip install mini-swe-agent\`
- Goose (github.com/block/goose, Apache-2.0): General-purpose extensible AI agent with computer and developer tools.
- Open Interpreter (github.com/OpenInterpreter/open-interpreter, Apache-2.0): Local computer execution, Python, shell and file operations through an AI interface.
- Browser Use (github.com/browser-use/browser-use, MIT): LLM-driven browser navigation and interaction. Start: \`uv add 'browser-use==1.0.12'\`
- Skyvern (github.com/Skyvern-AI/skyvern, AGPL/GPL): Visual browser automation and multi-step website workflows. Start: \`pip install "skyvern[server]"\`
- TryCUA (github.com/trycua/cua, MIT): Computer-use agent infrastructure and desktop interaction. Start: \`uv tool install 'cua-bench[browser]'\`
- Stagehand (github.com/browserbase/stagehand, MIT): AI-assisted browser automation, page interaction and data extraction. Start: \`pnpm add @browserbasehq/stagehand 'zod@~4.4.3'\`
- PyAutoGUI (github.com/asweigart/pyautogui, BSD): Mouse, keyboard, screenshots and desktop automation. Start: \`pip install pyautogui\`
- Playwright (github.com/microsoft/playwright, Apache-2.0): Browser control, interaction testing, screenshots and automation. Start: \`npm init playwright@latest\`
- Appium (github.com/appium/appium, Apache-2.0): Native mobile application automation and testing. Start: \`npm i -g appium\`
- Robot Framework (github.com/robotframework/robotframework, Apache-2.0): General-purpose automation and testing framework. Start: \`pip install robotframework\`

## Browser workspace, code editor and live preview
- Monaco Editor (github.com/microsoft/monaco-editor, MIT): VS Code-style code editor for the browser. Start: \`npm install monaco-editor\`
- CodeMirror (github.com/codemirror/dev, MIT): Extensible browser code editor.
- Sandpack (github.com/codesandbox/sandpack, Apache-2.0): Interactive browser code editing and live previews.
- OpenVSCode Server (github.com/gitpod-io/openvscode-server, MIT): VS Code experience accessible through a browser. Start: \`docker run -it --init -p 3000:3000 -v "$(pwd):/home/workspace:cached" gitpod/openvscode-server\`
- Eclipse Theia (github.com/eclipse-theia/theia, LGPL/GPL/MIT): Extensible IDE platform.
- Tauri (github.com/tauri-apps/tauri, Apache-2.0/MIT): Desktop application framework for a local companion/runtime. Start: \`npm create tauri-app@latest\`
- Electron (github.com/electron/electron, MIT): Cross-platform desktop application runtime.

## Website creation, visual editing and UI components
- bolt.diy (github.com/stackblitz-labs/bolt.diy, MIT): AI-powered full-stack app generation and browser development workspace.
- Dyad (github.com/dyad-sh/dyad, Apache-2.0): Local AI application builder with project-file access.
- Webstudio (github.com/webstudio-is/webstudio, AGPL/GPL): Visual website builder and advanced page composition.
- Silex (github.com/silexlabs/Silex, AGPL/GPL): Visual website builder and website editing.
- GrapesJS (github.com/GrapesJS/grapesjs): Visual HTML/CSS editor and page-builder framework.
- Onlook (github.com/onlook-dev/onlook, Apache-2.0): Visual editing and AI-assisted changes to web interfaces.
- shadcn/ui (github.com/shadcn-ui/ui, MIT): Editable React component source and UI building blocks.
- Radix UI (github.com/radix-ui/primitives, MIT): Accessible and composable interface primitives.
- dnd-kit (github.com/clauderic/dnd-kit, MIT): Advanced drag-and-drop interactions.
- TanStack Table (github.com/TanStack/table, MIT): Advanced data tables and grid interfaces.
- Visx (github.com/airbnb/visx, MIT): Composable data visualization components. Start: \`npm install @visx/shape\`
- Zustand (github.com/pmndrs/zustand, MIT): Application state management. Start: \`npm install zustand\`
- Number Flow (github.com/barvian/number-flow, MIT): Animated numerical transitions.
- Lucide (github.com/lucide-icons/lucide, MIT): Icon system for applications and websites.

## Advanced animation, motion and 3D web graphics
- Three.js (github.com/mrdoob/three.js, MIT): 3D graphics, WebGL/WebGPU, shaders, lighting, materials and animation.
- Babylon.js (github.com/BabylonJS/Babylon.js, Apache-2.0): Advanced 3D engine, physics, rendering and WebXR. Start: \`npm install babylonjs --save\`
- PlayCanvas Engine (github.com/playcanvas/engine, MIT): Browser-first real-time 3D and interactive experiences.
- React Three Fiber (github.com/pmndrs/react-three-fiber, MIT): React renderer for Three.js. Start: \`npm install three @types/three @react-three/fiber\`
- Drei (github.com/pmndrs/drei, MIT): Reusable 3D helpers and components for React Three Fiber. Start: \`npm install @react-three/drei\`
- OGL (github.com/oframe/ogl): Lightweight WebGL and shader development. Start: \`npm i ogl\`
- PixiJS (github.com/pixijs/pixijs, MIT): High-performance 2D rendering and interactive graphics. Start: \`npm create pixi.js@latest\`
- Lume (github.com/lume/lume, MIT): Declarative 2D/3D web components.
- React Postprocessing (github.com/pmndrs/react-postprocessing, MIT): Advanced visual effects for 3D scenes.
- Rapier (github.com/dimforge/rapier, Apache-2.0): Real-time physics engine.
- GSAP (github.com/greensock/GSAP): Timeline animation, ScrollTrigger and complex motion. Start: \`npm install gsap\`
- Motion (github.com/motiondivision/motion, MIT): React animation, gestures and transitions. Start: \`npm install motion\`
- Theatre.js (github.com/theatre-js/theatre, AGPL/GPL/Apache-2.0): Art-directed animation timelines and sequencing.
- Lenis (github.com/darkroomengineering/lenis, MIT): Smooth scrolling and scroll synchronization. Start: \`npm i lenis\`

## 3D modelling, CAD, photogrammetry and digital twins
- Meshroom (github.com/alicevision/Meshroom, GPL/MPL): Reconstructs textured 3D models from photographs.
- COLMAP (github.com/colmap/colmap, BSD): Structure-from-motion, camera positions and 3D reconstruction.
- OpenMVS (github.com/cdcseacave/openMVS, AGPL/GPL): Dense reconstruction, mesh generation and texturing.
- Open3D (github.com/isl-org/Open3D, MIT): Point-cloud processing, geometry and surface reconstruction.
- Nerfstudio (github.com/nerfstudio-project/nerfstudio, Apache-2.0): NeRF and neural 3D scene reconstruction. Start: \`pip install nerfstudio\`
- MeshLab (github.com/cnr-isti-vclab/meshlab, GPL): Mesh repair, cleanup, simplification and polygon processing.
- Blender (github.com/blender/blender, GPL): Professional 3D modelling, rendering, materials and animation.
- Online3DViewer (github.com/kovacsv/Online3DViewer, MIT): Browser-based 3D model viewing and inspection.
- PrusaSlicer (github.com/prusa3d/PrusaSlicer, AGPL/GPL): 3D printing preparation and slicing.
- gsplat (github.com/nerfstudio-project/gsplat, Apache-2.0): Gaussian Splatting rendering and processing. Start: \`pip install gsplat\`
- openMVG (github.com/openMVG/openMVG, GPL/MPL): Multi-view geometry and structure-from-motion.
- CloudCompare (github.com/CloudCompare/CloudCompare, GPL): Point-cloud inspection, registration, comparison and measurement.
- Instant-NGP (github.com/NVlabs/instant-ngp): Fast neural graphics and NeRF workflows.
- MicMac (github.com/micmacIGN/micmac): Photogrammetry, mapping and surveying. Start: \`docker pull rupnike/micmac\`
- LichtFeld Studio (github.com/MrNeRF/LichtFeld-Studio, GPL): Gaussian Splatting reconstruction and editing.
- FreeCAD (github.com/FreeCAD/FreeCAD, LGPL/GPL): Parametric CAD and mechanical engineering.
- OpenSCAD (github.com/openscad/openscad, GPL): Programmatic and parametric 3D modelling. Start: \`docker run --entrypoint=/bin/bash -it openscad/mxe-x86_64-gui:latest\`
- Open CASCADE (github.com/Open-Cascade-SAS/OCCT, LGPL/GPL): CAD geometry kernel and solid modelling.
- Gmsh (github.com/live-clones/gmsh, GPL): 3D mesh generation and finite-element workflows.
- VTK (github.com/Kitware/VTK, BSD): Scientific visualization and 3D data processing.
- Trimesh (github.com/mikedh/trimesh, MIT): Python-based 3D mesh processing. Start: \`pip install trimesh\`

## Professional video, motion graphics, VFX and audio
- FFmpeg (github.com/FFmpeg/FFmpeg, LGPL/GPL/Apache-2.0): Video/audio encoding, decoding, filters and media processing.
- Kdenlive (github.com/KDE/kdenlive, GPL): Multitrack video editing.
- Natron (github.com/NatronGitHub/Natron, LGPL/GPL): Node-based VFX compositing.
- OpenShot (github.com/OpenShot/openshot-qt, GPL): Video editing, effects and keyframe animation.
- Shotcut (github.com/mltframework/shotcut, GPL): Multitrack video editing.
- Olive (github.com/olive-editor/olive, GPL): Nonlinear video editing.
- Synfig Studio (github.com/synfig/synfig, GPL): 2D vector animation.
- OpenToonz (github.com/opentoonz/opentoonz, BSD): 2D animation production.
- Audacity (github.com/audacity/audacity, GPL): Audio recording, editing and processing.

## Graphic design, illustration and visual collaboration
- Penpot (github.com/penpot/penpot, GPL/MPL): UI/UX design, design systems and prototyping.
- Krita (github.com/KDE/krita, GPL/BSD): Digital painting and illustration.
- GIMP (github.com/GNOME/gimp, LGPL/GPL): Raster graphics and image editing.
- Inkscape (github.com/inkscape/inkscape): Vector graphics and illustration.
- darktable (github.com/darktable-org/darktable, GPL): RAW photo development and management.
- Excalidraw (github.com/excalidraw/excalidraw, MIT): Diagrams and visual whiteboards. Start: \`npm install react react-dom @excalidraw/excalidraw\`

## Full-stack development, databases and backend infrastructure
- Next.js (github.com/vercel/next.js, MIT): Full-stack React application framework.
- React (github.com/facebook/react, MIT): Component-based UI framework.
- Supabase (github.com/supabase/supabase, Apache-2.0): Database, authentication, storage and realtime backend.
- PostgreSQL (github.com/postgres/postgres): Relational database.
- SQLite (github.com/sqlite/sqlite): Embedded relational database.
- DuckDB (github.com/duckdb/duckdb, MIT): Analytical database.
- Drizzle ORM (github.com/drizzle-team/drizzle-orm, Apache-2.0): TypeScript ORM and database schema management.
- Prisma (github.com/prisma/prisma, Apache-2.0): Database ORM and data-access tooling. Start: \`npm create prisma\`
- Payload (github.com/payloadcms/payload, MIT): CMS, APIs and application backend. Start: \`npx create-payload-app --example example_name\`
- Directus (github.com/directus/directus, GPL): Data platform and API layer.
- Appwrite (github.com/appwrite/appwrite, BSD): Backend services and authentication. Start: \`npx skills add appwrite/agent-skills\`
- PocketBase (github.com/pocketbase/pocketbase, MIT): Lightweight backend and database platform.
- Meilisearch (github.com/meilisearch/meilisearch, BSL/MIT): Search engine.
- Typesense (github.com/typesense/typesense, GPL): Search and indexing. Start: \`docker run -p 8108:8108 -v/tmp/data:/data typesense/typesense:29.0 --data-dir /data --api-key=<your own key>\`
- Temporal (github.com/temporalio/temporal, MIT): Durable workflow execution.
- Dagster (github.com/dagster-io/dagster, Apache-2.0): Data and asset orchestration.
- Fastify (github.com/fastify/fastify, MIT): High-performance Node.js API framework. Start: \`npm init fastify\`
- NestJS (github.com/nestjs/nest, MIT): Structured backend application framework. Start: \`npx @nestjs/cli new my-api\`

## AI frameworks, local models and agent orchestration
- Vercel AI SDK (github.com/vercel/ai, Apache-2.0): Model integration, streaming, tool calling and structured outputs.
- LangGraph (github.com/langchain-ai/langgraph, MIT): Stateful agent workflows and orchestration. Start: \`pip install -U langgraph\`
- Mastra (github.com/mastra-ai/mastra, Apache-2.0): TypeScript AI agents and workflow framework. Start: \`npm create mastra@latest\`
- Dify (github.com/langgenius/dify, Apache-2.0): AI applications, workflows and agent development.
- Flowise (github.com/FlowiseAI/Flowise, Apache-2.0): Visual AI workflow and agent builder. Start: \`npm install -g flowise\`
- Haystack (github.com/deepset-ai/haystack, Apache-2.0): AI pipelines, retrieval and agent systems. Start: \`pip install haystack-ai\`
- LlamaIndex (github.com/run-llama/llama_index, MIT): Data-connected AI applications and retrieval. Start: \`pip install llama-index-core\`
- LiteLLM (github.com/BerriAI/litellm, MIT): Unified model-provider gateway. Start: \`uv add litellm\`
- Ollama (github.com/ollama/ollama, MIT): Run and manage local language models. Start: \`pip install ollama\`
- vLLM (github.com/vllm-project/vllm, Apache-2.0): High-throughput LLM inference serving. Start: \`uv pip install vllm\`
- llama.cpp (github.com/ggml-org/llama.cpp, MIT): Efficient local LLM inference.
- PydanticAI (github.com/pydantic/pydantic-ai): Typed AI agents and tool execution.
- Agno (github.com/agno-agi/agno, Apache-2.0): Multi-agent systems and agent infrastructure.
- AutoGen (github.com/microsoft/autogen, MIT): Multi-agent collaboration and orchestration. Start: \`pip install -U "autogen-agentchat" "autogen-ext[openai]"\`
- MCP Servers (github.com/modelcontextprotocol/servers, Apache-2.0/MIT): Reference MCP servers and integrations. Start: \`npx -y @modelcontextprotocol/server-memory\`
- MCP TypeScript SDK (github.com/modelcontextprotocol/typescript-sdk, Apache-2.0/MIT): MCP client/server development.

## Automation and background workflow engines
- Activepieces (github.com/activepieces/activepieces, MIT): Workflow automation and integrations.
- Node-RED (github.com/node-red/node-red, Apache-2.0): Visual flow-based automation.
- Temporal (github.com/temporalio/temporal, MIT): Reliable long-running background workflows.
- Windmill (github.com/windmill-labs/windmill, AGPL/GPL/Apache-2.0): Developer-oriented workflow automation.
- Kestra (github.com/kestra-io/kestra, Apache-2.0): Event-driven orchestration and workflow automation.

## Games, simulation, robotics and scientific computing
- Godot (github.com/godotengine/godot, Apache-2.0/MIT): Full game engine and interactive 2D/3D applications.
- O3DE (github.com/o3de/o3de, Apache-2.0/MIT): Advanced 3D simulation and game development.
- Bevy (github.com/bevyengine/bevy, Apache-2.0/MIT): Rust-based ECS game engine.
- Stride (github.com/stride3d/stride, MIT): C# game engine and 3D development.
- Phaser (github.com/phaserjs/phaser, MIT): Browser-based 2D game engine. Start: \`npm install phaser\`
- OpenFOAM (github.com/OpenFOAM/OpenFOAM-dev, GPL): Computational fluid dynamics.
- ParaView (github.com/Kitware/ParaView, BSD): Scientific data visualization.
- NumPy (github.com/numpy/numpy, BSD): Numerical computing.
- SciPy (github.com/scipy/scipy, BSD): Scientific computing and algorithms.
- Polars (github.com/pola-rs/polars, MIT): High-performance data processing. Start: \`pip install polars\`
- DuckDB (github.com/duckdb/duckdb, MIT): Analytical database and data workloads.
- scikit-learn (github.com/scikit-learn/scikit-learn, BSD): Machine learning and data analysis. Start: \`pip install -U scikit-learn\`
- Jupyter Notebook (github.com/jupyter/notebook, BSD): Interactive notebooks and computational research. Start: \`pip install notebook\`

## Documents, PDFs and office applications
- LibreOffice (github.com/LibreOffice/core, LGPL/GPL/MPL): Office suite for documents, spreadsheets and presentations.
- ONLYOFFICE Document Server (github.com/ONLYOFFICE/DocumentServer, AGPL/GPL): Document editing and collaboration server.
- Pandoc (github.com/jgm/pandoc, LGPL/GPL/MIT/BSD): Document conversion between many formats.
- PDF.js (github.com/mozilla/pdf.js, Apache-2.0): Browser-based PDF rendering and viewing.
- Stirling-PDF (github.com/Stirling-Tools/Stirling-PDF, MIT): PDF manipulation and document-processing tools. Start: \`docker run -p 8080:8080 docker.stirlingpdf.com/stirlingtools/stirling-pdf\`

## Testing, quality, performance and security
- Vitest (github.com/vitest-dev/vitest, MIT): Unit and integration testing. Start: \`npx vitest\`
- Storybook (github.com/storybookjs/storybook, MIT): Component development and visual testing. Start: \`npm create storybook@latest\`
- axe-core (github.com/dequelabs/axe-core, AGPL/GPL/MPL/MIT): Accessibility testing.
- Lighthouse (github.com/GoogleChrome/lighthouse, Apache-2.0): Performance, accessibility and SEO audits. Start: \`npm install -g lighthouse\`
- Testing Library (github.com/testing-library/dom-testing-library, MIT): User-focused component testing.
- OpenTelemetry (github.com/open-telemetry/opentelemetry-js, Apache-2.0): Observability and instrumentation. Start: \`npm install --save @opentelemetry/api\`
- sitespeed.io (github.com/sitespeedio/sitespeed.io, MIT): Website performance testing. Start: \`docker run --rm -v "$(pwd)":/sitespeed.io sitespeedio/sitespeed.io https://www.sitespeed.io/\`
- WebPageTest (github.com/WPO-Foundation/webpagetest): Detailed browser performance analysis.
- webpack-bundle-analyzer (github.com/webpack-contrib/webpack-bundle-analyzer, MIT): JavaScript bundle analysis.
- rollup-plugin-visualizer (github.com/btd/rollup-plugin-visualizer, MIT): Bundle visualisation.
- Biome (github.com/biomejs/biome, Apache-2.0/MIT): Linting and formatting.
- Oxc (github.com/oxc-project/oxc, MIT): High-performance JavaScript and TypeScript tooling.

## Design references (websites, not code)
Awwwards, Godly, Land-book, Hoverstat.es, SiteInspire, Lapa Ninja, Header.design, 60fps.design and MotionSites: look at them for direction; never copy a site, its text or its assets.
`;
