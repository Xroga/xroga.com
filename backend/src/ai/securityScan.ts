import type { ProjectFile } from './patches.js';
import { findSecrets, replaceSecrets, standIn } from '../security/secretRules.js';

export interface SecurityFinding {
  severity: 'critical' | 'warn';
  path: string;
  message: string;
}

export interface SecurityScanResult {
  ok: boolean;
  findings: SecurityFinding[];
  /** Files with critical findings stripped/redacted for push safety */
  blocked: boolean;
}

const DANGEROUS_HTML = [
  { re: /<script[^>]+src=["']https?:\/\/(?!cdn\.|unpkg\.|jsdelivr\.|esm\.sh)/i, label: 'Remote script from unknown host' },
  { re: /document\.write\s*\(/i, label: 'document.write usage' },
  { re: /eval\s*\(/i, label: 'eval() usage' },
  { re: /innerHTML\s*=\s*[^;]+request|innerHTML\s*=\s*[^;]+location/i, label: 'Unsafe innerHTML from request/location' },
];

/** Files that show what a key looks like: a stand-in there is right, a real key is not. */
const showsExamples = (path: string) => path === '.env.example' || path.endsWith('.md');

/**
 * Pre-push security scan — blocks critical secret leaks; warns on risky patterns.
 */
export function scanProjectFiles(files: ProjectFile[]): SecurityScanResult {
  const findings: SecurityFinding[] = [];

  for (const f of files) {
    const content = f.content ?? '';
    const examples = showsExamples(f.path), said = new Set<string>();
    for (const { label, line, start, end } of findSecrets(content)) {
      if (said.has(label) || (examples && standIn(content.slice(start, end)))) continue;
      said.add(label);
      findings.push({
        severity: 'critical',
        path: f.path,
        message: `Possible hardcoded secret (${label}, line ${line}) — remove before push; use Vercel env / Xroga vault`,
      });
    }
    if (examples) continue;

    if (/\.(html|jsx|tsx|js|ts)$/i.test(f.path)) {
      for (const { re, label } of DANGEROUS_HTML) {
        if (re.test(content)) {
          findings.push({ severity: 'warn', path: f.path, message: label });
        }
      }
    }

    if (f.path === 'package.json') {
      try {
        const pkg = JSON.parse(content) as { dependencies?: Record<string, string> };
        const deps = pkg.dependencies || {};
        for (const [name, ver] of Object.entries(deps)) {
          if (ver === '*' || ver === 'latest') {
            findings.push({
              severity: 'warn',
              path: f.path,
              message: `Unpinned dependency ${name}@${ver}`,
            });
          }
        }
      } catch {
        findings.push({ severity: 'critical', path: f.path, message: 'Invalid package.json' });
      }
    }
  }

  const blocked = findings.some((f) => f.severity === 'critical');
  return { ok: !blocked, findings, blocked };
}

/** Redact obvious secrets so a blocked push can still ship a safe tree after abort+fix. */
export function redactCriticalSecrets(files: ProjectFile[]): ProjectFile[] {
  return files.map((f) => ({
    path: f.path,
    content: replaceSecrets(f.content, (_found, value) => (showsExamples(f.path) && standIn(value) ? value : '[REDACTED_SECRET]')),
  }));
}
