/**
 * Working rules a chat answer can open for itself. The model sees the names and chooses by what the request means, so it works
 * the same in every language; matching words first gave a Hindi or Urdu request nothing at all (measured 2026-12-29).
 */
import { BUILDER_SKILLS, skillGuidance } from './builderSkills.js';
import { lookUpSkill, SKILL_RULE } from './skillLibrary.js';

const OPEN = BUILDER_SKILLS.filter((skill) => !skill.building).map((skill) => skill.name);

export const SKILL_WORK_RULE = `
Working rules. Xroga holds tested rules for many kinds of work, and an index of 915 methods published by specialists (science and medicine data, security, cloud, code, machine learning, documents, design, business). Before you answer something where expert method makes the result clearly better, such as SEO, security, a strategy, a review, a design, a plan for a product or how to train a model, open what fits first, in the same kind of block and with nothing else in the reply:
\`\`\`work
{"tool":"skill","title":"Reading the SEO method","names":["seo"]}
\`\`\`
names holds every one that helps, as many as the work needs, from: ${OPEN.join(', ')}. When none of them fits, use {"tool":"find_skill","title":"…","about":"two to five English words"} to search the published ones, or the exact name of a published one to read it. Send several blocks at once when the work has several parts, and open more later whenever the work shows a new need. A method guides you and never limits you: when nothing fits, do the work your own way. Choose by what the person means, in any language. Never do this for conversation, a simple fact, a short text or a sum, never open the same one twice, and never mention it: the reader wants the finished work, not the method.`;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What was asked for, ready for the next turn. A name that does not exist says so, so the answer goes on without it. */
export async function openSkills(jobs: ReadonlyArray<{ args: Record<string, unknown>; tool: string }>, lookUp: (query: string) => Promise<string> = lookUpSkill): Promise<string> {
  const names = [...new Set(jobs.filter((job) => job.tool === 'skill').flatMap((job) => (Array.isArray(job.args.names) ? job.args.names : [job.args.names ?? job.args.name])).map(text).filter(Boolean))];
  const known = names.filter((name) => OPEN.includes(name)), unknown = names.filter((name) => !OPEN.includes(name));
  const searches = [...new Set([...jobs.filter((job) => job.tool === 'find_skill').map((job) => text(job.args.about)), ...unknown.map((name) => name.replace(/-/g, ' '))].filter(Boolean).map((one) => one.slice(0, 120)))];
  const found = await Promise.all(searches.map((query) => lookUp(query).catch(() => `No published skill could be read for “${query}”.`)));
  return [
    known.length ? `Working rules for this answer. Use what helps. Files named xroga-… exist only in apps Xroga builds: for code the person runs elsewhere write that part out in full.\n${skillGuidance(known)}` : '',
    found.length ? `${SKILL_RULE}\n\n${found.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n') || 'No working rules were named. Answer without them.';
}
