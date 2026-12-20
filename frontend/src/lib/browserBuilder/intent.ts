/**
 * Whether a build request in a chat changes the build before it or starts a separate product. Same rules as the server's
 * builder intent (backend/src/builder/intent.ts), kept as plain text so the browser builder can use them: a later request
 * continues the earlier build only when it reads as a change to it. "Build a Pomodoro timer" after a dental site is a new
 * product and must never overwrite the site.
 */
export type BuilderIntent = 'new_product' | 'followup' | 'other';

const EXPLICIT_NEW =
  /\b(?:start\s+(?:over|again|fresh)|from\s+scratch|(?:build|create|make|generate)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:brand[- ]new|completely\s+new|separate|different|second|another|new)\s+(?:(?!(?:for|of|to|in|on|my|the|our|your)\b)[a-z-]+\s+){0,2}?(?:app|application|site|website|project|product|store|saas|tool))\b|\bnew\s+project\b|\banother\s+project\b/i;

const CHANGE_VERB =
  /\b(?:add|adds|change|changes|update|modify|edit|fix|repair|remove|delete|rename|improve|redesign|restyle|reskin|switch|replace|move|adjust|tweak|refactor|support|enable|disable|customi[sz]e|translate|rework|rewrite|extend|include|hide|show|make\s+(?:it|the|my|this|that|them|everything)|turn|connect|integrate|style|colou?r|resize|shrink|enlarge|center|align|sort|filter|paginate|validate)\b/i;

const PROJECT_REFERENCE = /\b(?:my|the|this|that|current|existing)\s+(?:\w+\s+){0,2}?(?:dashboard|page|pages|site|website|app|application|project|booking|form|navbar|nav|header|footer|menu|homepage|home\s*page|layout|theme|design|login|signup|admin|table|list|button|section|feature)\b/i;

const NEW_PRODUCT =
  /\b(?:build|create|make|generate|design|develop)\s+(?:me\s+)?(?:a|an|the|my)?\s*(?:\w+[\s-]+){0,8}?(?:app|application|site|website|landing\s*page|portfolio|blog|dashboard|saas|store|shop|platform|tool|system|portal|crm|marketplace)\b/i;

const QUESTION = /^\s*(?:what|why|how|when|where|who|which|can\s+you\s+explain|could\s+you\s+explain|explain|tell\s+me|is\s+it|does|do\s+you)\b|\?\s*$/i;

/**
 * Whether a build request continues the build before it. The planner has already read the whole message in its own turn and
 * says which it is, in any language; that answer decides. Only when it gave none (a plan made without it, or an older
 * answer) does the wording fallback below decide.
 */
export function continuesEarlierBuild(plannedTarget: 'new' | 'earlier' | undefined, prompt: string): boolean {
  if (plannedTarget === 'new') return false;
  const byWording = classifyBuilderIntent(prompt, { hasProject: true });
  // A request that opens by asking for "a" or "an" whole thing and does not point at the current one stands alone, even if the
  // planner leaned towards a change: a change the planner reads correctly always points at what it changes.
  if (byWording === 'new_product') return false;
  return true;
}

/**
 * The build a request changes, among the builds of a chat (oldest first): none when it is a separate product. The planner
 * names the build by its number when it was shown several; with no usable number the newest is the one changed.
 */
export function chooseEarlierBuild(ids: readonly string[], plannedTarget: 'new' | 'earlier' | undefined, plannedRef: number | undefined, prompt: string): string | undefined {
  if (!ids.length || !continuesEarlierBuild(plannedTarget, prompt)) return undefined;
  return (plannedRef !== undefined && ids[plannedRef - 1]) || ids[ids.length - 1];
}

/** Numbered lines for the planner, so that it can say which build a request is about. Only when there is a choice to make. */
export function buildIndexNote(ids: readonly string[], describe: (id: string) => string | undefined): string | undefined {
  if (ids.length < 2) return undefined;
  const lines = ids.map((id, at) => `${at + 1}. ${describe(id) ?? 'a build whose details are no longer kept'}`);
  return `Builds made in this chat, oldest first:\n${lines.join('\n')}`;
}

const OPENS_WITH_NEW_THING = /^\W*(?:please\s+|now\s+|also\s+|next\s+|can\s+you\s+|could\s+you\s+)*(?:build|create|generate|design|develop|code|write)\s+(?:me\s+|us\s+)?(?:a|an|another|some)\s/i;

export function classifyBuilderIntent(prompt: string, context: { hasProject: boolean }): BuilderIntent {
  const text = (prompt ?? '').trim();
  if (!text) return 'other';
  if (EXPLICIT_NEW.test(text)) return 'new_product';
  if (!context.hasProject) return NEW_PRODUCT.test(text) ? 'new_product' : 'other';
  // A request that opens with a build verb and names a product is a new product unless it points at the current one
  // ("my site", "the page"): words such as "Center" in a clinic's name must not read as a change verb.
  if (/^\W*(?:please\s+|now\s+|can\s+you\s+)?(?:build|create|generate|design|develop)\b/i.test(text) && NEW_PRODUCT.test(text) && !PROJECT_REFERENCE.test(text)) return 'new_product';
  // "Now build me an advanced stickman game": a whole thing asked for with "a" or "an" is a new one, whatever it is called.
  if (OPENS_WITH_NEW_THING.test(text) && !PROJECT_REFERENCE.test(text) && !/\b(?:it|its|this|that|these|those|existing|current|same)\b/i.test(text)) return 'new_product';
  if (CHANGE_VERB.test(text)) return 'followup';
  if (QUESTION.test(text)) return 'other';
  if (PROJECT_REFERENCE.test(text)) return 'followup';
  // "Build me a restaurant website" inside an existing project is a request for something new,
  // not a change to the current one; changing the current project needs a change verb or reference.
  if (NEW_PRODUCT.test(text)) return 'new_product';
  // Inside a project workspace an unqualified instruction continues that project.
  return 'followup';
}
