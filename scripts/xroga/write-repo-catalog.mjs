/**
 * Writes frontend/public/connect/repo-catalog.json from shallow clones of every listed repository: where each one is,
 * the exact commit, its licence, and which of its own files explain how it is used. The computer agent searches the
 * catalogue with repos.mjs and reads those files from the project itself at that commit, so nothing is copied or goes
 * stale by being retold.
 *
 *   node scripts/xroga/write-repo-catalog.mjs <folder that holds the clones>
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** How a person's computer gets each one, in one line. What it does is read from the project's own README. */
const GET = {
  img2threejs: 'npx --yes img2threejs@latest install, or clone and follow SKILL.md; Python 3; use its procedural profile (the textured one is paid)',
  'Game-Anything': 'ready as a tool server: mcptool.mjs tools gametest; npm package game-anything, Node 20.10+',
  'three-gpu-pathtracer': 'npm three-gpu-pathtracer with three and three-mesh-bvh; a final-picture renderer, not a game loop',
  JoltPhysics: 'in web pages and Node: npm jolt-physics (WebAssembly); C++ builds need CMake',
  infinigen: 'Python 3.11 and Blender from code; full scenes on Linux, Mac or WSL2',
  'kandinsky-6': 'NVIDIA card, uv and just; just setup, just download, just generate', 'kandinsky-video-sr': 'NVIDIA card; large model download',
  warp: 'pip install warp-lang (Python 3.11+); runs on the processor, faster on NVIDIA', threestudio: 'NVIDIA 6 GB or more; research setup; check each model licence',
  AnimStudio: 'browser editor run from its source; AGPL', OpenUSD: 'pip install usd-core', MaterialX: 'pip install MaterialX', OpenColorIO: 'pip install opencolorio',
  OpenImageIO: 'pip install OpenImageIO', OpenEXR: 'pip install OpenEXR', openvdb: 'inside Blender; no Windows pip wheel', OpenTimelineIO: 'pip install opentimelineio',
  OpenSubdiv: 'inside Blender; pip install PyOpenSubdiv', alembic: 'inside Blender; pip install alembic', assimp: 'inside many tools; no Windows pip wheel',
  Open3D: 'pip install open3d', manifold: 'pip install manifold3d, npm manifold-3d', trimesh: 'pip install trimesh',
  krita: 'winget install KDE.Krita', gimp: 'winget install GIMP.GIMP', inkscape: 'winget install Inkscape.Inkscape',
  ComfyUI: 'winget install Comfy.ComfyUI-Desktop, or clone and pip install; models are large', InvokeAI: 'its own installer; models are large',
  Natron: 'installer from its releases page', kdenlive: 'winget install KDE.Kdenlive', mlt: 'melt, inside Kdenlive and Shotcut', libopenshot: 'inside winget OpenShot.OpenShot',
  audacity: 'winget install Audacity.Audacity', ardour: 'from ardour.org', lmms: 'winget install LMMS.LMMS',
  FreeCAD: 'winget install FreeCAD.FreeCAD', OCCT: 'inside FreeCAD and CadQuery', cadquery: 'pip install cadquery', openscad: 'winget install OpenSCAD.OpenSCAD',
  'kicad-source-mirror': 'winget install KiCad.KiCad', sverchok: 'Blender add-on', ParaView: 'winget install Kitware.ParaView', VTK: 'pip install vtk', ITK: 'pip install itk',
  chrono: 'conda package pychrono', dolfinx: 'Linux or WSL2, conda or Docker', 'OpenFOAM-dev': 'Linux or WSL2', 'gz-sim': 'Linux or WSL2 best', ros2: 'Linux or WSL2 best',
  QGIS: 'winget install OSGeo.QGIS', gdal: 'inside QGIS; conda', PROJ: 'pip install pyproj', core: 'winget install TheDocumentFoundation.LibreOffice',
  DocumentServer: 'Docker server; on Windows ONLYOFFICE.DesktopEditors for editing', pandoc: 'winget install JohnMacFarlane.Pandoc, or pip install pypandoc_binary',
  tesseract: 'winget install UB-Mannheim.TesseractOCR', registry: 'mcptool.mjs find searches it', 'mcp-agent': 'pip install mcp-agent', fastmcp: 'pip install fastmcp',
  'typescript-sdk': 'npm @modelcontextprotocol/sdk', inspector: 'npx @modelcontextprotocol/inspector', 'Windows-MCP': 'ready as a tool server: mcptool.mjs tools windows',
  touchpoint: 'ready as a tool server: mcptool.mjs tools desktop', 'playwright-mcp': 'ready as a tool server: mcptool.mjs tools browser', 'playwright-cli': 'npm @playwright/cli',
  pywinauto: 'pip install pywinauto', repomix: 'ready as a tool server: mcptool.mjs tools repository', OmniParser: 'Python and model weights; one detector is AGPL, use icon_detect_v3 and icon_caption',
  OpenAdapt: 'pip install openadapt', cedar: 'policy language; Rust or WASM', OpenGame: 'npm package from its source; an LLM key of its own', autopilot: 'Unity editor package',
  'ml-agents': 'Unity package and pip mlagents', ComfyUI_: '', 'BlendLuxCore': 'Blender add-on from its releases', LuxCore: 'renderer inside BlendLuxCore',
  threepipe: 'npm threepipe', 'ekza-studio': 'web studio run from its source', 'ayon-core': 'studio pipeline server and add-ons; Docker', 'ayon-blender': 'AYON add-on', 'ayon-unreal': 'AYON add-on',
  kitsu: 'production tracker; Docker', zou: 'Kitsu API; Docker or pip', PartCrafter: 'NVIDIA card; model weights', CRM: 'NVIDIA card; model weights',
  'SUPRA-Tex': 'research texturing; its material adapter is not for commercial use', UniRig: 'NVIDIA 8 GB or more', mov2rig: 'Python; Blender adapter is GPL', 'reverse-animate-anything': 'Node, three.js',
  Rigger: 'Blender 4.2+ add-on', SpawnScene: 'WebGPU browser app; no licence file, read only', vggt: 'NVIDIA card; model weights', gsplat: 'NVIDIA card, PyTorch',
  'Wan2.2': 'NVIDIA card with 24 GB for the smallest model; ComfyUI runs packed versions on less', MOVA: 'NVIDIA card 12 GB or more and much memory',
  'patina-toolset': 'ready as a tool server: mcptool.mjs tools materials (needs uv)', 'material-painter': 'installer or zip from its releases page', materialcreator: 'zip from its releases page',
  groomlab: 'build with CMake and Visual Studio; no ready download', pose2sim: 'uv pip install pose2sim (about 1.5 GB)', mmpose: 'pip with mmcv; NVIDIA advised',
  OpenSplat: 'build with CMake and LibTorch; the processor works, slowly', oidn: 'zip from its releases page; bin/oidnDenoise.exe', 'Real-ESRGAN': 'ready Windows zip on its releases page, any graphics chip',
  '3dcodebench': 'pip install -r requirements.txt; a benchmark that scores generated Blender work',
  'three.js': 'npm three, or an importmap from cdn.jsdelivr.net/npm/three@0.180.0 with no install', drei: 'npm @react-three/drei with react-three-fiber', postprocessing: 'npm postprocessing with three', 'react-three-fiber': 'npm @react-three/fiber with react and three',
  'Babylon.js': 'npm @babylonjs/core', engine: 'npm playcanvas', rapier: 'npm @dimforge/rapier3d-compat', 'cdmx-eagle': 'open its page; raw WebGPU example', 'material-maker': 'ready builds on its releases page',
  TRELLIS: 'NVIDIA card 16 GB; large weights', 'ACE-Step-1.5': 'its installer; large weights, graphics card advised', kokoro: 'pip install kokoro soundfile; runs on the processor', ZzFX: 'copy its one small script', 'Tone.js': 'npm tone', jsfxr: 'npm jsfxr',
  rigby2d: 'run from its source', sculta: 'build with cargo', 'unity-mcp': 'inside Unity, as its README says', Unreal_mcp: 'inside Unreal Engine, as its README says', godot: 'winget install GodotEngine.GodotEngine',
  Skills: 'read the skill files', 'awesome-gamedev-agent-skills': 'read the skill files', 'Claude-Code-Game-Studios': 'read the skill files', phaser: 'npm phaser', pixijs: 'npm pixi.js', colyseus: 'npm colyseus',
  'mesh2motion-app': 'open app.mesh2motion.org, or npm install and run its source', limboai: 'Godot 4 plugin from its releases page', Terrain3D: 'Godot 4 add-on from its releases page', Effekseer: 'ready editor on its releases page; web runtime EffekseerForWebGL',
  GeoMeshy: 'build with Rust: cargo build --release --locked -p geomeshy-cli', bonedry: 'build with Rust: cargo build --release -p bonedry-cli', rootcause: 'build with Rust: cargo build --release -p rootcause-cli', hullyeah: 'ready as a tool server: mcptool.mjs tools hullyeah; npx -y hullyeah-3d@0.4.0', hypbr: 'its README; texture models are large', animaJS: 'npm from its GitHub tag archive, with three@0.185.1', GeoloJS: 'npm from its GitHub archive, with three', AllWeatherJS: 'npm i github:maxliebscher/AllWeatherJS', 'Eteru-ThreeJS-VFX': 'clone and copy the effects needed',
  'threejs-cinematic-skill-for-agents': 'copy its skill folder, npm install for the examples', meshoptimizer: 'npm meshoptimizer', 'glTF-Transform': 'npx @gltf-transform/cli', OpenGeometry: 'npm i opengeometry three', SurfaceCraft: 'build with Rust', cua: 'pip install cua; its driver has MCP and CLI', OpenAdapt: 'uvx --python 3.12 openadapt@latest quickstart', pywinauto: 'pip install pywinauto', robotframework: 'pip install robotframework', AutoHotkey: 'winget install AutoHotkey.AutoHotkey; GPL, use as a program',
  sverchok: 'Blender add-on from its releases; GPL, use as a program', bevy: 'Rust: cargo add bevy', PowerToys: 'winget install Microsoft.PowerToys', UnityCsReference: 'reference to read only, inside an installed Unity', Graphics: 'part of Unity; read only', playwright: 'npm i playwright; also mcptool.mjs tools browser', blender: 'winget install BlenderFoundation.Blender',
  servers: 'ready as tool servers: npx @modelcontextprotocol/server-<name>, or mcptool.mjs find', 'three.quarks': 'npm three.quarks with three', 'blender-mcp': 'Blender add-on addon.py plus uvx blender-mcp', 'godot-mcp': 'npx @coding-solo/godot-mcp with Godot 4',
  'Hunyuan3D-2': 'NVIDIA card 6 GB or more; large weights; its own licence limits use and places, read it first', 'three-mesh-bvh': 'npm three-mesh-bvh', 'three-pathfinding': 'npm three-pathfinding', n8ao: 'npm n8ao with three and postprocessing', 'realism-effects': 'npm realism-effects with three and postprocessing', troika: 'npm troika-three-text', 'camera-controls': 'npm camera-controls', yuka: 'npm yuka',
  'game-assets': 'MIT game models as GLB, nothing to install: list is raw.githubusercontent.com/holokat/game-assets/main/site/collections/catalog.json and each variant path is fetched from raw.githubusercontent.com/holokat/game-assets/main/site + path',
  'threejs-game-skills': 'read its skill files', 'three.js-skills': 'read its skill files; written for WebGPU, adapt for WebGL2', 'world-taste': 'read its skill files', 'OpenJSCAD.org': 'npm @jscad/modeling', 'three-bvh-csg': 'npm three-bvh-csg with three; experimental',
  theatre: 'npm @theatre/core; the studio editor is AGPL', 'motion-canvas': 'npm init @motion-canvas@latest', puck: 'npm @measured/puck', mantine: 'npm @mantine/core @mantine/hooks', 'monaco-editor': 'npm monaco-editor', 'tree-sitter': 'npm tree-sitter or web-tree-sitter', OpenHands: 'pip or Docker, as its README says; an LLM key of its own', UFO: 'clone and pip install; an LLM key of its own', aider: 'pip install aider-install; an LLM key of its own', 'penpot-mcp': 'a tool server for Penpot, as its README says', FFmpeg: 'winget install Gyan.FFmpeg', penpot: 'penpot.app in the browser, or self-hosted with Docker',
  'tree-tools-addon': 'Blender add-on', 'TerraForge---Procedural-Terrain-Generation': 'terrain generator from its source',
};

/** Files a person would open to learn how to drive the project, best first. */
const WANTED = [
  [/(^|\/)SKILL\.md$/i, 9],
  [/(^|\/)(skills|grimoire)\/.*\.md$/i, 6],
  [/^README(\.md|\.rst|\.adoc|\.txt)?$/i, 8],
  [/(command[-_ ]?line|commandline|\bcli\b|headless|batch[-_]?mode)[^/]*\.(md|rst|adoc|txt|dox|cpp|cc|py|ts|mjs|rs|hs)$/i, 7],
  [/(^|\/)(docs?|documentation|manual)\/.*(script|python|api|automat|render|convert|export|mcp|usage|quick|getting|install|tutorial|guide|how)[^/]*\.(md|rst|adoc|txt|dox)$/i, 4],
  [/(^|\/)(examples?|samples?|scripting)\/[^/]*\.(py|mjs|js|ts|sh)$/i, 2],
];
const NOT = /(^|\/)(node_modules|third[-_]?party|thirdparty|vendor|external|test|tests|testing|fixtures|locale|i18n|po|translations)\//i;
const MOST = 60;

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();

export function pickFiles(paths) {
  return paths.filter((path) => !NOT.test(path))
    .map((path) => ({ path, weight: Math.max(0, ...WANTED.map(([pattern, weight]) => (pattern.test(path) ? weight : 0))) }))
    .filter((file) => file.weight)
    .sort((a, b) => b.weight - a.weight || a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path))
    .slice(0, MOST).map((file) => file.path);
}

export function licenceOf(text) {
  const head = text.slice(0, 1500);
  const version = /Version\s+(\d(\.\d)?)/i.exec(head)?.[1] ?? '';
  if (/AFFERO GENERAL PUBLIC/i.test(head)) return `AGPL-${version || 3}`;
  if (/LESSER GENERAL PUBLIC|LIBRARY GENERAL PUBLIC/i.test(head)) return `LGPL ${version}`.trim();
  if (/GENERAL PUBLIC LICENSE/i.test(head)) return `GPL ${version}`.trim();
  if (/Apache License/i.test(head)) return 'Apache-2.0';
  if (/Mozilla Public License/i.test(head)) return 'MPL-2.0';
  if (/\bMIT License\b|Permission is hereby granted, free of charge/i.test(head)) return 'MIT';
  if (/Redistribution and use in source and binary forms/i.test(head)) return 'BSD';
  if (/Tomorrow Open Source|Modified Apache/i.test(head)) return 'modified Apache-2.0';
  return 'read the licence file';
}

export function aboutOf(readme) {
  const lines = readme.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  const said = [];
  for (const raw of lines) {
    const line = raw.replace(/<[^>]+>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
    const prose = line.length > 40 && /^[A-Za-z0-9"']/.test(line) && !/^(http|copyright|license)/i.test(line) && line.split(' ').length > 6;
    if (prose) said.push(line);
    if (said.join(' ').length > 220) break;
  }
  return said.join(' ').slice(0, 300);
}

function main(folder) {
  const entries = [];
  for (const name of readdirSync(folder).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
    const dir = join(folder, name);
    if (!statSync(dir).isDirectory()) continue;
    let origin, commit, paths;
    try {
      origin = git(dir, 'remote', 'get-url', 'origin').replace(/\.git$/, '');
      commit = git(dir, 'rev-parse', 'HEAD');
      paths = git(dir, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n');
    } catch { console.log(`skipped (no usable clone): ${name}`); continue; }
    const host = /^https:\/\/(github\.com|gitlab\.com|gitlab\.gnome\.org)\/([\w.-]+)\/([\w.-]+)$/.exec(origin);
    if (!host) { console.log(`skipped (unknown host): ${name}`); continue; }
    const read = (path) => { try { return git(dir, 'show', `HEAD:${path}`); } catch { return ''; } };
    const readme = paths.find((path) => /^README(\.md|\.rst|\.adoc|\.txt)?$/i.test(path));
    const licence = paths.find((path) => /^(LICEN[CS]E|COPYING)[^/]*$/i.test(path));
    entries.push({
      name, host: host[1], repo: `${host[2]}/${host[3]}`, commit,
      licence: licence ? licenceOf(read(licence)) : 'no licence file at the top: read only',
      about: readme ? aboutOf(read(readme)) : '',
      get: GET[name] ?? '',
      files: pickFiles(paths),
    });
  }
  const to = fileURLToPath(new URL('../../frontend/public/connect/repo-catalog.json', import.meta.url));
  writeFileSync(to, `${JSON.stringify(entries)}\n`);
  console.log(`${entries.length} repositories, ${entries.reduce((n, e) => n + e.files.length, 0)} files listed, ${entries.filter((e) => !e.get).map((e) => e.name).join(' ') || 'every one has a way to get it'}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(resolve(process.argv[2] ?? ''));
