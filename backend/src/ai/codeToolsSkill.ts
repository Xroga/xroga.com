/**
 * Xroga's own written method for reading a code base fast: which open-source tool fits which job, and the commands each project's
 * README gives. Checked against the repositories on 2026-12-30; the commands were not run here. It is opened like any published skill.
 */
export const CODE_TOOLS_PLACE = 'xroga/code-mapping-tools';
export const CODE_TOOLS_ENTRY: [name: string, about: string, place: string, licence: string] = [
  'code-mapping-tools',
  'Read, map, index, search and edit a large code base or repository fast, find callers and what a change affects, with CodeGraph, codebase-memory-mcp, Serena, Graphify, code-review-graph, Gortex, XERJ and others: which to use, install and ask.',
  CODE_TOOLS_PLACE,
  'Xroga',
];

export const CODE_TOOLS_TEXT = `# Reading a code base fast

## First decide whether a tool is needed
- A question about one or a few files, or a small repository: list the files, search them, read what matters. Install nothing.
- A large code base, or many questions about the same one: build an index once, ask the index, then read only the files it points to. Update the index after changes instead of building it again.
- In the browser Builder and in chat these programs cannot run. Read the files there directly. The programs need the person's connected computer (or their own machine).

## Which one
- Map and ask (symbols, callers, what a change affects): CodeGraph, or codebase-memory-mcp.
- Edit by symbol (rename, replace a function, find references): Serena.
- Review what a change touches: code-review-graph.
- Code together with documents, schemas and PDFs: Graphify (open the skill "graphify").
- Several repositories that call each other: Gortex.
- Search over code, documents and logs: XERJ.

## Commands, as each README gives them
CodeGraph (MIT, github.com/colbymchenry/codegraph, Windows supported)
  npm i -g @colbymchenry/codegraph
  codegraph init            (build the index, in the project folder)
  codegraph explore "<question>" | codegraph callers <symbol> | codegraph impact <symbol>
  codegraph sync            (after changes)
codebase-memory-mcp (MIT, github.com/DeusData/codebase-memory-mcp, one program, Windows build)
  Windows: download install.ps1 from the repository, read it, then run it.
  codebase-memory-mcp cli index_repository --repo-path <folder>
  codebase-memory-mcp cli list_projects
  codebase-memory-mcp cli search_graph --project <name> --name-pattern ".*Handler.*"
  codebase-memory-mcp cli trace_path --project <name> --function-name <name> --direction both
Serena (application GPL-3.0-or-later, its solidlsp library MIT; github.com/oraios/serena)
  uv tool install -p 3.13 serena-agent
  serena init               (then it serves its tools over MCP)
  Using it as a tool is fine. Never copy its code into what you build for the person: that would make the product GPL.
code-review-graph (MIT, github.com/tirth8205/code-review-graph)
  uv tool install code-review-graph      (or pipx install code-review-graph)
  code-review-graph build | code-review-graph update | code-review-graph detect-changes --brief
Gortex (Apache-2.0; use github.com/zzet/gortex, the maintained original)
  The installer is at get.gortex.dev (PowerShell: install.ps1). Download it, read it, then run it.
  gortex install --start --track, then "gortex init" in the project.
XERJ (Apache-2.0, github.com/xerj-org/xerj)
  Its installer is a shell script: on Windows use WSL or check its releases for a Windows program.
  xerj autoindex <folder> | xerj search "<question>" | xerj def "<symbol>"

## Small or unproven (very few users on 2026-12-30): only when the person asks for them
- groundwork-mcp (MIT): git clone, uv sync, uv run groundwork-mcp
- code-context-mcp (MIT, npm vlm-code-context-mcp, Node 22+): npx code-context-reindex . --db ./context.db
- Continuous-Claude-v3 (MIT, archived, works only inside Claude Code): not a code reader. Its useful idea: keep a short written handoff of what was found and decided, and start the next session from it.

## Rules
- Ask before installing anything, and say what will be installed and from where. Read a downloaded install script before running it; never pipe one straight into a shell.
- Check the version or help output after installing. If a command differs from the above, follow the installed tool's help or README.
- If a tool fails, say so and carry on by searching and reading. Never claim a speed or a result that was not seen.`;
