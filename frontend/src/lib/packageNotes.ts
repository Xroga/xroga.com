/** Packages named in the code of an answer: a list such as package.json, or a command that installs them. */
import { packagesOf, type PackageKind, type WantedPackage } from '../../../backend/src/ai/packagesAdded';
import type { PackageReport } from './browserBuilder/packages';

/** The files a block of each language may be. The readers tell them apart by what is inside. */
const LISTS: Record<string, readonly string[]> = {
  json: ['package.json', 'composer.json', 'Package.resolved', 'renv.lock'], jsonc: ['package.json'], toml: ['Cargo.toml', 'pyproject.toml', 'Project.toml'], requirements: ['requirements.txt'],
  yaml: ['pubspec.yaml', 'environment.yml'], yml: ['pubspec.yaml', 'environment.yml'], ruby: ['Gemfile', 'Podfile'], rb: ['Gemfile', 'Podfile'], gemfile: ['Gemfile'], xml: ['pom.xml', 'a.csproj'], csproj: ['a.csproj'], groovy: ['build.gradle'], gradle: ['build.gradle'], kotlin: ['build.gradle.kts'], kts: ['build.gradle.kts'],
  elixir: ['mix.exs'], ex: ['mix.exs'], swift: ['Package.swift'], go: ['go.mod'], gomod: ['go.mod'], 'go.mod': ['go.mod'], mod: ['go.mod'], r: ['a.R'], ini: ['conanfile.txt'], podfile: ['Podfile'], conan: ['conanfile.txt'],
};
const SHELLS = new Set(['sh', 'bash', 'shell', 'zsh', 'console', 'terminal', 'powershell', 'ps1', 'cmd', 'bat', 'fish']), PLAIN = new Set(['', 'text', 'txt', 'plaintext']);
/** What follows the name of each program, and which list it installs from. */
const INSTALLS: ReadonlyArray<[RegExp, PackageKind, string]> = [
  [/^(?:npm\s+(?:i|install|add)|(?:yarn|pnpm|bun)\s+add|pnpm\s+(?:i|install)|bun\s+(?:i|install))\s+(.+)$/, 'npm', '@'], [/^(?:python3?\s+-m\s+|py\s+-m\s+)?(?:pip3?|uv\s+pip)\s+install\s+(.+)$/, 'pypi', '='], [/^(?:uv|poetry)\s+add\s+(.+)$/, 'pypi', '='],
  [/^cargo\s+add\s+(.+)$/, 'cargo', '@'], [/^gem\s+install\s+(.+)$/, 'rubygems', ':'], [/^composer\s+require\s+(.+)$/, 'packagist', ':'], [/^dotnet\s+add\s+(?:\S+\s+)?package\s+(.+)$/, 'nuget', '@'], [/^(?:dart|flutter)\s+pub\s+add\s+(.+)$/, 'pub', ':'],
  [/^(?:conda|mamba|micromamba)\s+install\s+(.+)$/, 'conda', '='],
];
/** Options that are followed by a value of their own, which is no package. */
const VALUED = /^(?:-r|--requirement|-c|--constraint|-i|--index-url|--extra-index-url|-t|--target|--prefix|--registry|-F|--features|-v|--version|-w|--workspace|--filter|-n|--name|--channel|-C|--cwd|-e|--editable|-f|--find-links|--group|-G)$/;

function installed(code: string): WantedPackage[] {
  return code.replace(/\\\r?\n/g, ' ').split(/\r?\n|&&|;|\|\|/).flatMap((written) => {
    const line = written.replace(/^\s*(?:[$>#]\s+|PS[^>]*>\s*)?(?:sudo\s+)?/, '').replace(/\s#.*$/, '').trim();
    for (const [form, kind, mark] of INSTALLS) {
      const words = form.exec(line)?.[1]?.split(/\s+/);
      if (!words) continue;
      const out: WantedPackage[] = [];
      for (let i = 0; i < words.length; i += 1) {
        const word = words[i]!.replace(/^["']|["']$/g, '');
        if (word.startsWith('-')) { if (VALUED.test(word)) i += 1; continue; }
        // A folder, a file, an address or a value to be filled in is not on a public list.
        if (/[<>$*\\]|^[./~]|:\/\/|^git[+@]/.test(word) && kind !== 'pypi' || /^[./~<$]|:\/\/|\.(?:whl|txt|gz|tgz)$/.test(word)) continue;
        if (kind === 'pypi') { out.push(...packagesOf({ 'requirements.txt': word })); continue; }
        const at = word.indexOf(mark, 1), name = at > 0 ? word.slice(0, at) : word, wants = at > 0 ? word.slice(at + 1) : '';
        if (/^@?[\w./-]+$/.test(name) && (name.includes('/') === false || kind === 'packagist' || (kind === 'npm' && name.startsWith('@')))) out.push({ kind, name, wants: /^(?:latest|next)$/.test(wants) ? '' : wants });
      }
      return out;
    }
    return [];
  });
}

export function packagesInCode(code: string, language = '', file = ''): WantedPackage[] {
  const key = language.toLowerCase(), found: WantedPackage[] = [];
  if (code.length > 200_000) return found;
  if (SHELLS.has(key)) found.push(...installed(code));
  else if (PLAIN.has(key)) { found.push(...installed(code)); if (!found.length && /^\s*[\w.-]+(?:\[[\w,\s-]*\])?\s*[=~]=\s*\d/m.test(code) && code.trim().split(/\r?\n/).every((line) => /^\s*(?:#.*|[\w.-]+(?:\[[\w,\s-]*\])?\s*(?:[=<>!~]=?\s*[\w.*]+\s*,?\s*)*(?:;.*)?)$/.test(line))) found.push(...packagesOf({ 'requirements.txt': code })); }
  const named = file.split('/').pop() ?? '';
  for (const name of named ? [named] : LISTS[key] ?? []) found.push(...packagesOf({ [name]: code }));
  const once = new Map(found.map((one) => [`${one.kind} ${one.name}`, one]));
  return [...once.values()].slice(0, 60);
}

const asked = new Map<string, Promise<string[]>>();
/** What the person should know before installing these. Asked once a page, and only for a signed-in person. */
export function packageNotes(packages: WantedPackage[], ask: (packages: WantedPackage[]) => Promise<PackageReport | undefined>): Promise<string[]> {
  if (!packages.length) return Promise.resolve([]);
  const key = packages.map((one) => `${one.kind} ${one.name} ${one.wants}`).sort().join('\n'), known = asked.get(key);
  if (known) return known;
  const answer = ask(packages).then((report) => (report ? [...report.problems, ...report.notes.map((note) => note.replace(/([^.])$/, '$1.'))].slice(0, 6) : []));
  asked.set(key, answer);
  // One that failed may be asked again when the block is next opened.
  answer.catch(() => asked.delete(key));
  if (asked.size > 200) asked.delete(asked.keys().next().value!);
  return answer;
}
