/**
 * How a project is installed and started on a real computer, read from its own files (the idea of Railpack's language
 * providers and mise's per-project versions, written for Xroga). Used where the browser cannot run the project, and by
 * the computer agent. Each language is one entry, so another is added without touching the rest.
 */
import type { BuildFiles } from './loop';

export interface RunPlan { language: string; version?: string; install?: string; build?: string; start: string }

type Find = (name: RegExp) => string | undefined;
interface Provider { language: string; marker: RegExp; plan(files: BuildFiles, marker: string, find: Find): Omit<RunPlan, 'language'> }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (text: string | undefined): Record<string, any> => { try { return JSON.parse(text ?? '') ?? {}; } catch { return {}; } };
const pinned = (files: BuildFiles, tool: string, ...names: string[]): string | undefined => {
  for (const name of names) if (files[name]?.trim()) return files[name]!.trim().split('\n')[0]!.replace(/^v/, '');
  const line = new RegExp(`^\\s*(?:${tool})\\s*(?:=\\s*)?["']?([\\w.\\-]+)`, 'm');
  return line.exec(files['.tool-versions'] ?? '')?.[1] ?? line.exec(files['mise.toml'] ?? files['.mise.toml'] ?? '')?.[1];
};

const PROVIDERS: Provider[] = [
  { language: 'Node.js', marker: /^package\.json$/, plan: (files) => {
    const manifest = json(files['package.json']), scripts = manifest.scripts ?? {};
    const tool = files['pnpm-lock.yaml'] ? 'pnpm' : files['yarn.lock'] ? 'yarn' : files['bun.lockb'] || files['bun.lock'] ? 'bun' : 'npm';
    const run = (name: string) => `${tool} run ${name}`;
    const entry = ['server.js', 'index.js', 'app.js', 'src/index.js'].find((name) => name in files);
    return { version: pinned(files, 'node|nodejs', '.nvmrc', '.node-version') ?? manifest.engines?.node, install: `${tool} install`,
      ...(scripts.build ? { build: run('build') } : {}), start: scripts.start ? run('start') : scripts.dev ? run('dev') : `node ${manifest.main ?? entry ?? 'index.js'}` };
  } },
  { language: 'Deno', marker: /^deno\.jsonc?$/, plan: (files) => ({ version: pinned(files, 'deno', '.deno-version'), start: json(files['deno.json']).tasks?.start ? 'deno task start' : 'deno run -A main.ts' }) },
  { language: 'Python', marker: /^(?:requirements\.txt|pyproject\.toml|Pipfile|[^/]+\.py)$/, plan: (files, _marker, find) => {
    const uses = (name: string) => Object.entries(files).some(([file, body]) => /\.py$/.test(file) && new RegExp(`^\\s*(?:from|import)\\s+${name}\\b`, 'm').test(body));
    const main = find(/^(?:main|app|server|run)\.py$/) ?? find(/\.py$/) ?? 'main.py';
    const moduleName = main.replace(/\.py$/, '');
    return { version: pinned(files, 'python', '.python-version', 'runtime.txt'),
      install: files['requirements.txt'] !== undefined ? 'pip install -r requirements.txt' : files['pyproject.toml'] !== undefined ? 'pip install .' : files['Pipfile'] !== undefined ? 'pipenv install' : undefined,
      start: files['manage.py'] !== undefined ? 'python manage.py migrate && python manage.py runserver' : uses('streamlit') ? `streamlit run ${main}` : uses('fastapi') ? `uvicorn ${moduleName}:app` : uses('flask') ? `flask --app ${moduleName} run` : `python ${main}` };
  } },
  { language: 'Go', marker: /^go\.mod$/, plan: (files) => ({ version: pinned(files, 'go|golang', '.go-version') ?? /^go\s+([\d.]+)/m.exec(files['go.mod']!)?.[1], install: 'go mod tidy', build: 'go build ./...', start: 'go run .' }) },
  { language: 'Rust', marker: /^Cargo\.toml$/, plan: (files) => ({ version: /channel\s*=\s*"([\w.\-]+)"/.exec(files['rust-toolchain.toml'] ?? '')?.[1] ?? pinned(files, 'rust', 'rust-toolchain'), build: 'cargo build', start: 'cargo run' }) },
  { language: 'PHP', marker: /^(?:composer\.json|index\.php|public\/index\.php)$/, plan: (files) => ({ version: pinned(files, 'php', '.php-version'),
    ...(files['composer.json'] !== undefined ? { install: 'composer install' } : {}),
    start: files['artisan'] !== undefined ? 'php artisan serve' : files['public/index.php'] !== undefined ? 'php -S localhost:8000 -t public' : 'php -S localhost:8000' }) },
  { language: 'Ruby', marker: /^(?:Gemfile|[^/]+\.rb)$/, plan: (files, _marker, find) => ({ version: pinned(files, 'ruby', '.ruby-version'),
    ...(files['Gemfile'] !== undefined ? { install: 'bundle install' } : {}),
    start: files['config/application.rb'] !== undefined ? 'bin/rails server' : files['config.ru'] !== undefined ? 'bundle exec rackup' : `ruby ${find(/^(?:main|app)\.rb$/) ?? find(/\.rb$/) ?? 'main.rb'}` }) },
  { language: 'Java (Maven)', marker: /^pom\.xml$/, plan: (files) => ({ version: pinned(files, 'java', '.java-version'), build: 'mvn package', start: /spring-boot/.test(files['pom.xml']!) ? 'mvn spring-boot:run' : 'mvn exec:java' }) },
  { language: 'Java or Kotlin (Gradle)', marker: /^build\.gradle(?:\.kts)?$/, plan: (files, marker) => ({ version: pinned(files, 'java', '.java-version'), build: './gradlew build', start: /spring/.test(files[marker]!) ? './gradlew bootRun' : './gradlew run' }) },
  { language: '.NET', marker: /\.(?:csproj|fsproj|sln)$/, plan: () => ({ install: 'dotnet restore', build: 'dotnet build', start: 'dotnet run' }) },
  { language: 'Elixir', marker: /^mix\.exs$/, plan: (files) => ({ install: 'mix deps.get', start: /phoenix/.test(files['mix.exs']!) ? 'mix phx.server' : 'mix run' }) },
  { language: 'Dart or Flutter', marker: /^pubspec\.yaml$/, plan: (files) => (/\bflutter:/.test(files['pubspec.yaml']!) ? { install: 'flutter pub get', start: 'flutter run' } : { install: 'dart pub get', start: 'dart run' }) },
  { language: 'Swift', marker: /^Package\.swift$/, plan: () => ({ build: 'swift build', start: 'swift run' }) },
  { language: 'Scala', marker: /^build\.sbt$/, plan: () => ({ build: 'sbt compile', start: 'sbt run' }) },
  { language: 'Zig', marker: /^build\.zig$/, plan: () => ({ build: 'zig build', start: 'zig build run' }) },
  { language: 'R', marker: /^(?:app|server)\.R$/i, plan: (_files, marker) => ({ start: marker.toLowerCase() === 'app.r' ? 'Rscript -e "shiny::runApp()"' : `Rscript ${marker}` }) },
  { language: 'Lua', marker: /^main\.lua$/, plan: (files) => ({ start: /\blove\./.test(files['main.lua']!) ? 'love .' : 'lua main.lua' }) },
  { language: 'C or C++ (CMake)', marker: /^CMakeLists\.txt$/, plan: (files) => ({ install: 'cmake -S . -B build', build: 'cmake --build build', start: `./build/${/add_executable\(\s*([\w-]+)/.exec(files['CMakeLists.txt']!)?.[1] ?? 'app'}` }) },
  { language: 'Gleam', marker: /^gleam\.toml$/, plan: () => ({ install: 'gleam deps download', build: 'gleam build', start: 'gleam run' }) },
  // A Procfile says how the project is started, and a start script does too (Railpack reads both).
  { language: 'Procfile', marker: /^Procfile$/, plan: (files) => ({ start: /^web:\s*(.+)$/m.exec(files.Procfile!)?.[1]?.trim() ?? /^[\w-]+:\s*(.+)$/m.exec(files.Procfile!)?.[1]?.trim() ?? 'foreman start' }) },
  { language: 'Shell', marker: /^start\.sh$/, plan: () => ({ start: 'sh start.sh' }) },
  { language: 'C or C++ (Make)', marker: /^Makefile$/, plan: (files) => ({ build: 'make', start: /^run:/m.test(files['Makefile']!) ? 'make run' : './a.out' }) },
];

export function runPlan(files: BuildFiles): RunPlan | undefined {
  const names = Object.keys(files).sort();
  const find: Find = (name) => names.find((file) => name.test(file));
  for (const provider of PROVIDERS) {
    const marker = find(provider.marker);
    if (marker) return { language: provider.language, ...provider.plan(files, marker, find) };
  }
}

/** A project whose parts live in folders of their own, such as a website beside its server: how each part is started. */
export function folderPlans(files: BuildFiles, limit = 4): Array<{ folder: string; plan: RunPlan }> {
  const found: Array<{ folder: string; plan: RunPlan }> = [];
  const folders = [...new Set(Object.keys(files).flatMap((name) => { const parts = name.split('/').slice(0, -1); return parts.map((_, index) => parts.slice(0, index + 1).join('/')); }))]
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const folder of folders) {
    if (found.length >= limit) break;
    // A part's own folders belong to it.
    if (found.some((one) => folder.startsWith(one.folder + '/'))) continue;
    const own = Object.fromEntries(Object.entries(files).filter(([name]) => name.startsWith(folder + '/')).map(([name, body]) => [name.slice(folder.length + 1), body]));
    // Only a manifest says that a folder is a part of its own; a lone script in a folder does not.
    if (!Object.keys(own).some((name) => /^(?:package\.json|deno\.jsonc?|requirements\.txt|pyproject\.toml|Pipfile|go\.mod|Cargo\.toml|composer\.json|Gemfile|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.(?:csproj|sln)|mix\.exs|pubspec\.yaml|Package\.swift)$/.test(name))) continue;
    const plan = runPlan(own);
    if (plan) found.push({ folder, plan });
  }
  return found;
}

/** The plan in one line a person can follow. */
export function runWords(plan: RunPlan, folder?: string): string {
  const steps = [plan.install, plan.build, plan.start].filter(Boolean).join(', then ');
  return `To run ${folder ? `the part in ${folder}` : 'it'} on your computer (${plan.language}${plan.version ? ' ' + plan.version : ''}): ${folder ? `cd ${folder}, then ` : ''}${steps}`;
}

const IMAGES: Record<string, (version?: string) => string> = { 'Node.js': (v) => `node:${v ?? '22'}-slim`, Python: (v) => `python:${v ?? '3.12'}-slim`, Go: (v) => `golang:${v ?? '1.23'}` };
const SERVES = /["'](?:express|fastify|koa|hono|next|@nestjs\/core)["']|^\s*(?:from|import)\s+(?:flask|fastapi|django)\b|^(?:flask|fastapi|django)\b|"net\/http"/im;

/** The settings a server reads, listed with no values, and the database or cache it expects, started beside it (Docker Compose). */
function withSettings(files: BuildFiles): BuildFiles {
  const code = Object.entries(files).filter(([name]) => /\.(?:[cm]?[jt]s|py)$/.test(name) && !/\.test\.|^(?:public|static)\//.test(name)).map(([, body]) => body).join('\n');
  const names = [...new Set([...code.matchAll(/process\.env(?:\.|\[["'])([A-Z][A-Z0-9_]*)|os\.(?:environ(?:\.get\(|\[)|getenv\()\s*["']([A-Z][A-Z0-9_]*)/g)].map((found) => found[1] ?? found[2]!)
    .concat(/xroga-keys/.test(code) ? [...code.matchAll(/\benv:\s*["']([A-Z][A-Z0-9_]*)["']/g)].map((found) => found[1]!) : []))]
    .filter((name) => name !== 'NODE_ENV').sort();
  const out = { ...files };
  if (names.length && files['.env.example'] === undefined) out['.env.example'] = `# Copy to .env and fill in. Never share or commit .env.\n${names.map((name) => `${name}=`).join('\n')}\n`;
  const redis = /["'](?:redis|ioredis)["']|^\s*(?:from|import)\s+redis\b/m.test(code);
  const postgres = /["']pg["']|^\s*(?:from|import)\s+psycopg/m.test(code);
  if ((redis || postgres) && !Object.keys(files).some((name) => /(^|\/)(?:docker-)?compose\.ya?ml$/.test(name))) {
    const beside = [...(redis ? ['redis'] : []), ...(postgres ? ['db'] : [])];
    out['compose.yaml'] = ['# docker compose up', 'services:', '  app:', '    build: .', '    ports:', '      - "3000:3000"', '    environment:',
      ...(redis ? ['      REDIS_URL: redis://redis:6379'] : []), ...(postgres ? ['      DATABASE_URL: postgres://app:${POSTGRES_PASSWORD}@db:5432/app'] : []),
      '    depends_on:', ...beside.flatMap((name) => [`      ${name}:`, '        condition: service_healthy']),
      ...(redis ? ['  redis:', '    image: redis:7-alpine', '    healthcheck:', '      test: ["CMD", "redis-cli", "ping"]', '      interval: 5s', '      retries: 10'] : []),
      ...(postgres ? ['  db:', '    image: postgres:17-alpine', '    environment:', '      POSTGRES_USER: app', '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}', '      POSTGRES_DB: app', '    healthcheck:', '      test: ["CMD-SHELL", "pg_isready -U app"]', '      interval: 5s', '      retries: 10', '    volumes:', '      - data:/var/lib/postgresql/data', 'volumes:', '  data:'] : []), ''].join('\n');
    if (postgres) out['.env.example'] = (out['.env.example'] ?? '# Copy to .env and fill in. Never share or commit .env.\n') + (names.includes('POSTGRES_PASSWORD') ? '' : 'POSTGRES_PASSWORD=\n');
  }
  if (out['.env.example'] !== undefined && files['.gitignore'] === undefined) out['.gitignore'] = 'node_modules\n.env\n';
  return out;
}

/** A server project is downloaded with a Dockerfile (the build plan of Railpack, written out), so any host can run it. */
export function withDockerfile(files: BuildFiles): BuildFiles {
  const plan = runPlan(files);
  const image = plan && IMAGES[plan.language];
  if (!Object.values(files).some((body) => SERVES.test(body))) return files;
  files = withSettings(files);
  if (!plan || !image || files.Dockerfile !== undefined) return files;
  const version = /^\D*(\d+(?:\.\d+)*)/.exec(plan.version ?? '')?.[1];
  const lines = [`FROM ${image(version)}`, 'WORKDIR /app', 'COPY . .', plan.install ? `RUN ${plan.install}` : '', plan.build ? `RUN ${plan.build}` : '', `CMD ${plan.start}`];
  // Inside a container the server has to listen on every address, not only its own.
  return { ...files, Dockerfile: lines.filter(Boolean).join('\n').replace(/(uvicorn \S+)/, '$1 --host 0.0.0.0').replace('manage.py runserver', 'manage.py runserver 0.0.0.0:8000') + '\n',
    ...(files['.dockerignore'] === undefined ? { '.dockerignore': 'node_modules\n.git\n.env\n' } : {}) };
}
