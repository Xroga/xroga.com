/** Weak places in code an answer shows, found by the same check Builder uses. It runs in the browser once the code stands still, so no answer waits for it. */
const FILES: Record<string, string> = { js: 'a.js', javascript: 'a.js', jsx: 'a.jsx', ts: 'a.ts', typescript: 'a.ts', tsx: 'a.tsx', py: 'a.py', python: 'a.py', php: 'a.php', go: 'a.go', golang: 'a.go', java: 'a.java', kotlin: 'a.kt', kt: 'a.kt', cs: 'a.cs', csharp: 'a.cs', 'c#': 'a.cs', ruby: 'a.rb', rb: 'a.rb', dockerfile: 'Dockerfile', docker: 'Dockerfile', yaml: 'a.yml', yml: 'a.yml', tf: 'a.tf', hcl: 'a.tf', terraform: 'a.tf',
  rust: 'a.rs', rs: 'a.rs', c: 'a.c', cpp: 'a.cpp', 'c++': 'a.cpp', cc: 'a.cpp', solidity: 'a.sol', sol: 'a.sol', sh: 'a.sh', bash: 'a.sh', shell: 'a.sh' };

export const checkable = (language?: string): boolean => Object.hasOwn(FILES, language?.toLowerCase() ?? '');
export async function codeNotes(code: string, language: string): Promise<string[]> {
  const named = FILES[language.toLowerCase()];
  if (!named || code.length > 200_000) return [];
  const { weakSpots, newPastedSql } = await import('../../../backend/src/ai/weakSpots');
  // Workflow files are known by their folder, which a block in an answer does not have.
  const name = named === 'a.yml' && /^on\s*:/m.test(code) && /^jobs\s*:/m.test(code) ? '.github/workflows/a.yml' : named, said = new Set<string>();
  const spots = weakSpots(name, code).filter(({ text }) => !said.has(text) && said.add(text)).map(({ line, text }) => `Line ${line} ${text}.`);
  return [...spots, ...(spots.some((spot) => /SQL|query/i.test(spot)) ? [] : newPastedSql({ [name]: code }).map((spot) => spot.replace(name, 'This code')))].slice(0, 5);
}
