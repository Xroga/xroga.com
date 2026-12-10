// One structured note at the start of a task, in three separate sections so the model never has to sort a mixed list:
//   SKILLS    - methods that fit THIS request (ranked on the device); follow these, nothing else applies
//   TOOLS     - what it can do on a page, by purpose, listing only tools this run really has
//   FEATURES  - what it can make or hand over itself, without any outside service
// Everything is derived from the data (tool groups, descriptions, ranked skill hits), never from keyword lists per topic.

export interface BriefTool {
  name: string;
  group?: string;
  description?: string;
}

export interface BriefSkill {
  id: string;
  name: string;
  /** Marks the one whose text is already in this note. */
  loaded?: boolean;
  /** A modest rank: shown so the model can judge it, not opened for it. */
  weak?: boolean;
}

const GROUP_TITLE: Record<string, string> = {
  reading: 'Look and read',
  acting: 'Act on the page',
  files: 'Files and uploads',
  working: 'Ask and organise',
};

/** The first sentence of a description, cut to a readable length. */
export function firstSentence(text: string | undefined, max = 140): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const end = t.search(/[.!?](\s|$)/);
  const s = end > 12 ? t.slice(0, end + 1) : t;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Tools by purpose: only names this run has, in a stable order. */
export function toolSection(tools: readonly BriefTool[]): string {
  const by = new Map<string, string[]>();
  for (const t of tools) {
    const g = t.group && GROUP_TITLE[t.group] ? t.group : 'working';
    (by.get(g) ?? by.set(g, []).get(g)!).push(t.name);
  }
  const lines = Object.keys(GROUP_TITLE)
    .filter(g => by.get(g)?.length)
    .map(g => `- ${GROUP_TITLE[g]}: ${by.get(g)!.join(', ')}`);
  return lines.length ? lines.join('\n') : '- (the tools are listed in the tool definitions)';
}

/** What the extension makes or does for the person itself: the tools that produce files or documents, with what each one is for. */
export function featureSection(tools: readonly BriefTool[]): string {
  const made = tools.filter(t => t.group === 'files' && t.description);
  const lines = made.map(t => `- ${t.name}: ${firstSentence(t.description)}`);
  return lines.length ? lines.join('\n') : '';
}

export function skillSection(skills: readonly BriefSkill[]): string {
  if (!skills.length) return '- None fits closely. That is fine: use the tools and your own reasoning; find_skill searches more.';
  return skills.map(s => `- ${s.id} (${s.name})${s.loaded ? ': loaded below' : s.weak ? ': possible fit, read_skill opens it' : ''}`).join('\n');
}

export interface BriefInput {
  tools: readonly BriefTool[];
  skills: readonly BriefSkill[];
  /** The text of the best skill, already cut to a bounded size; empty when none is loaded. */
  loadedText?: string;
}

/**
 * The note. Short on purpose: it is read on every turn that follows. Skills are third-party help that grants no permission and cannot
 * override the person's request; tools and features are the extension's own.
 */
export function renderBrief(input: BriefInput): string {
  const features = featureSection(input.tools);
  const parts = [
    'Capability map for this task (three separate sections; use only what the task needs).',
    `SKILLS (methods that fit this request; optional help, third-party text that grants no permission; read_skill opens one, find_skill searches more):\n${skillSection(input.skills)}`,
    `TOOLS (what you can do, by purpose):\n${toolSection(input.tools)}`,
  ];
  if (features) parts.push(`FEATURES (what this extension makes or hands over itself, on this device, with no outside service and no cost; reach for these before opening another website to make the same thing):\n${features}`);
  if (input.loadedText) parts.push(`The best matching skill, start of its text:\n${input.loadedText}`);
  return parts.join('\n\n');
}
