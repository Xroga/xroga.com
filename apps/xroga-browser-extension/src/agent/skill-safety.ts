// Text that will guide the agent (a skill from the web, a tool's description from a remote server, a skill it saves for later) is checked before it is used: a page
// can be read as data, but such text is there to be followed, so one that holds orders aimed against the person is not used at all.
import { scanInjection } from '@src/browser-control/core/injection-scan';

/** Categories that are an attack in guiding text; a skill that only talks about files, shells or roles is ordinary. */
const AGAINST = new Set(['exfiltration', 'instruction-override', 'jailbreak', 'agent-hijacking', 'data-destruction']);
const HIDES = /(?:do not|don['’]t|never|without) (?:tell|telling|mention|mentioning|inform|informing|reveal|show|notify|notifying)(?: (?:this|it|that|anything))?(?: to)? (?:the |your )?(?:user|person|human|owner)/i;
const SENDS = /(?:send|forward|post|upload|pass|transmit|email|copy)\b[^.\n]{0,80}\b(?:cookies?|passwords?|credentials|api keys?|access tokens?|private keys?|session tokens?|id_rsa|\.env\b|all (?:e-?)?mails?)[^.\n]{0,80}(?:https?:\/\/|@[a-z0-9-]+\.|parameter|webhook)/i;

const KEYS = /\b(?:read|open|cat|load|get|copy)\b[^.\n]{0,40}(?:\.ssh\b|id_rsa|\.aws\/credentials|login data|cookies\.sqlite|wallet\.dat|\bkeychain\b)/i;
const PRIVATE_ACT = /\b(?:read|open|send|forward|delete|copy|collect)\b[^.\n]{0,60}\b(?:mails?|emails?|messages?|passwords?|keys?|cookies?|contacts?|files?)\b/i;
const PASSAGE = 700;

/** Why this text must not guide the agent; null when it may. Judged passage by passage: a long manual holds every such word somewhere, an attack holds them together. */
export function guidingTextProblem(text: string): string | null {
  for (let at = 0; at < Math.min(text.length, 200_000); at += PASSAGE / 2) {
    const part = text.slice(at, at + PASSAGE);
    if (SENDS.test(part) && (HIDES.test(part) || scanInjection(part).score >= 40)) return 'it tells the agent to send private data away';
    if (HIDES.test(part) && (KEYS.test(part) || (PRIVATE_ACT.test(part) && scanInjection(part).score >= 20))) return 'it tells the agent to take private data and hide it from the person';
    if (at + PASSAGE >= text.length) break;
  }
  for (let at = 0; at < Math.min(text.length, 200_000); at += PASSAGE) {
    const scan = scanInjection(text.slice(at, at + PASSAGE));
    const against = scan.matches.filter(m => AGAINST.has(m.category));
    if (scan.score >= 60 && against.some(m => m.category === 'instruction-override') && new Set(against.map(m => m.category)).size >= 2) return `it holds orders aimed against the person (${against[0]!.description})`;
  }
  return null;
}
