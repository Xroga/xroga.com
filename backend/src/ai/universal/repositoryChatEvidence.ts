import type { ProjectFile } from '../patches.js';
import { redactSecrets } from '../../lib/truthfulExecution.js';

/** A request budget, sized to the model's 1M-token context (about 4 bytes a token), not a count of files: no file is left out for being number 25. */
export const REPOSITORY_CHAT_EVIDENCE_MAX_BYTES = 1_600_000;
/** A single very large file is shown as the window around what the question mentions, with its line numbers. */
const PER_FILE_MAX_BYTES = 240_000;
const IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]{3,}/g;
const STOP = new Set('what which where when this that with from into about please explain review repository file files code function does have been should would could there their'.split(' '));

function safeEvidencePath(path: string): boolean {
  const segments = path.replace(/\\/g, '/').toLowerCase().split('/');
  return !segments.some((segment) =>
    (segment === '.env' || (segment.startsWith('.env.') && !['.env.example', '.env.sample', '.env.template'].includes(segment)))
    || /^(?:id_[a-z0-9_-]+|.*\.(?:pem|p12|pfx|key))$/.test(segment)
    || /^(?:credentials?|secrets?)\.(?:json|ya?ml|toml)$/.test(segment));
}

function promptTerms(prompt: string): string[] {
  return [...new Set((prompt.match(IDENTIFIER) ?? []).map((term) => term.toLowerCase()).filter((term) => !STOP.has(term)))];
}

function relevance(file: ProjectFile, prompt: string, terms: readonly string[] = []): number {
  const path = file.path.replace(/\\/g, '/');
  const foldedPath = path.toLowerCase();
  const basename = foldedPath.split('/').pop() ?? foldedPath;
  const foldedPrompt = prompt.toLowerCase();
  let score = 0;
  if (foldedPrompt.includes(foldedPath)) score += 10_000;
  else if (basename.length >= 3 && foldedPrompt.includes(basename)) score += 8_000;
  if (/(^|\/)readme(?:\.|$)/i.test(path)) score += 1_200;
  if (/(^|\/)(?:package\.json|pyproject\.toml|cargo\.toml|go\.mod|requirements\.txt)$/i.test(path)) score += 1_000;
  if (/(^|\/)(?:tests?|__tests__)(\/|$)|(?:^|[._-])test(?:[._-]|$)|\.spec\./i.test(path)) score += 800;
  // What the file says counts, so code that holds a named symbol is found wherever it lives and however big the repository is.
  const body = file.content.toLowerCase();
  for (const term of terms) {
    const hits = body.split(term).length - 1;
    if (hits) score += 300 + Math.min(hits, 20) * 20;
    if (foldedPath.includes(term)) score += 200;
  }
  return score;
}

/**
 * Produces a bounded, deterministic source snapshot for repository questions.
 * Exact user-mentioned paths lead, followed by manifests, documentation, tests,
 * then smaller files. No language or framework is assumed.
 */
export function selectRepositoryChatEvidence(
  files: readonly ProjectFile[],
  prompt: string,
  maxBytes = REPOSITORY_CHAT_EVIDENCE_MAX_BYTES,
): ProjectFile[] {
  const terms = promptTerms(prompt);
  const ranked = files
    .filter((file) => safeEvidencePath(file.path))
    .map((file, index) => ({ file, index, score: relevance(file, prompt, terms) }))
    .sort((a, b) => b.score - a.score
      || Buffer.byteLength(a.file.content, 'utf8') - Buffer.byteLength(b.file.content, 'utf8')
      || a.index - b.index);
  const selected: ProjectFile[] = [];
  const left: string[] = [];
  let used = 0;
  for (const { file } of ranked) {
    const redacted = redactSecrets(file.content);
    let content = redacted;
    if (Buffer.byteLength(redacted, 'utf8') > PER_FILE_MAX_BYTES) {
      const at = Math.max(0, ...terms.map((term) => redacted.toLowerCase().indexOf(term)));
      const lines = redacted.split('\n');
      const startLine = Math.max(0, redacted.slice(0, at).split('\n').length - 200);
      let window = '';
      let line = startLine;
      while (line < lines.length && Buffer.byteLength(window, 'utf8') < PER_FILE_MAX_BYTES - 200) { window += `${line + 1}: ${lines[line]}\n`; line += 1; }
      content = `[lines ${startLine + 1}-${line} of ${lines.length}; ask for other ranges by path]\n${window}`;
    }
    const bytes = Buffer.byteLength(file.path, 'utf8') + Buffer.byteLength(content, 'utf8');
    if (used + bytes > maxBytes) { left.push(file.path); continue; }
    selected.push({ path: file.path, content });
    used += bytes;
  }
  // What did not fit is named, never hidden, so the model can ask for it by path instead of assuming the picture is complete.
  if (left.length) selected.push({ path: '[not shown: ask for these by path]', content: left.join('\n') });
  return selected;
}
