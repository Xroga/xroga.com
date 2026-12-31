// Guards against loops. A nudge is a note on the tool result that caused it; a stop ends the run with one salvage call.
// Counters belong to the run and are not reset by navigation.
import type { Result } from '@src/browser-control';
import type { GuardState } from '@src/store/types';
import { EMPTY_GUARDS } from '@src/store/types';

export const REPEAT_WINDOW = 6;
export const REPEAT_LIMIT = 3;
export const NO_EFFECT_NUDGE = 2;
/** Repeated failure is first a change-of-method note (never a stop); the stops below are far-off backstops against an environment that is plainly broken. */
export const NO_EFFECT_STRONG = 3;
export const NO_EFFECT_STOP = 10;
export const ERROR_NUDGE = 5;
export const ERROR_STOP = 20;
/**
 * Calls in a row on one page (same tab and address) after which nothing on it has changed: no action had an effect, nothing navigated. Twenty such calls
 * (about two minutes of looking and trying) mean the thing asked for is not reachable there; the run ends with what it found instead of trying for many
 * more minutes. A read further into a long page (an offset) is progress and is not counted.
 */
export const STILL_STOP = 20;
export const STILL_NUDGE = 12;
export const STILL_FINAL = 16;
/** Calls in a row that only looked at pages before the agent is told to act or finish. */
export const READ_STREAK_NUDGE = 3;
/**
 * A run that keeps making only the same one or two calls with no change to the page (A, A, A... or A, B, A, B...) is going in circles. The window
 * of recent calls has to be full, hold at most two distinct calls (or the same three twice) and none that changed anything; this many calls later in that state the run stops.
 * Polling (`wait`, `parallel_task_status`) and any call whose outcome was `changed` are not cycles.
 */
export const CYCLE_NUDGE = 4;
/** Reads of a sheet since its last change before the loop is named (the first read is the look; the second is already a check of what was seen). */
const SHEET_READ_NUDGE = 2;
const WAIT_NUDGE = 4;
const ACTING_TOOLS = new Set(['click', 'type', 'press', 'canvas', 'set', 'drag']);
const ACTING_NUDGE = 2;
export const CYCLE_STOP = 16;
const POLLING_TOOLS = new Set([
  'wait', 'parallel_task_status',
  // Work that is not on the current page: a read of another address, data the run holds, a search, a skill, a plan. It cannot "change nothing on this page", so it never counts
  // toward the dead-end stop (a research run that fetches many sources is making progress, not repeating itself).
  'http_get', 'domain_check', 'verify_emails', 'run_code', 'site_scan', 'memory', 'lighthouse', 'python_repl', 'data_ops', 'sheets_requests', 'sheet_guard', 'read_sheet', 'calculate', 'browser_data', 'find_contacts', 'leads', 'outreach', 'job_alerts', 'find_businesses', 'hunt_leads', 'find_hiring', 'web_search', 'find_opportunities', 'find_free_times', 'find_skill', 'read_skill', 'plan', 'macro', 'read_attachment', 'plugin_search', 'plugin_read', 'plugin_action_search', 'plugin_chain',
]);

export interface GuardVerdict {
  nudge?: string;
  stop?: string;
  reobserve?: boolean;
  /** The agent has ignored the warnings of a loop: its next turn offers only `done`, so it reports what it has instead of going round again. */
  finish?: boolean;
  /** Which guard stopped the run. */
  guard?: 'errors' | 'no_effect';
}

const NO_EFFECT_TOOLS = new Set(['click', 'set', 'type', 'press', 'fill_form']);

/**
 * Writes the server refused. An action's receipt lists the requests it started with their status (`request: POST «/api/orders/fulfill» → 500 (...)`). A write
 * (POST, PUT, PATCH, DELETE) answered 4xx or 5xx, or one that failed on the network, did not happen, whatever the page prints next to it. The first such answer
 * is a nudge to check the saved state and not to press the control again to see what happens; the same write refused a second time stops the retrying: the
 * blocker is reported with what was verified, not tried a third time.
 */
export function refusedWrites(text: string | undefined): Array<{ write: string; why: string }> {
  if (!text) return [];
  const out: Array<{ write: string; why: string }> = [];
  for (const m of text.matchAll(/request: (POST|PUT|PATCH|DELETE) «([^»]+)»(?: → (\d{3})| FAILED (\S+))/g)) {
    const status = m[3] ? Number(m[3]) : undefined;
    if (status !== undefined && status < 400) continue;
    out.push({ write: `${m[1]} ${m[2]}`, why: status !== undefined ? `HTTP ${status}` : `network failure ${m[4]}` });
  }
  return out;
}
const LOOKING_TOOLS = new Set(['snapshot', 'read', 'find', 'screenshot']);

/** The tab a recorded look was at: its tabId, or the active tab when it named none. */
function lookedAt(signature: string): string {
  try {
    const args = JSON.parse(signature.slice(signature.indexOf(' ') + 1, signature.lastIndexOf(' → '))) as { tabId?: unknown };
    return String(args.tabId ?? 'active');
  } catch {
    return 'active';
  }
}

/**
 * The newest recorded calls, in a row, that only looked at a page, and how many different tabs they looked at. A task that reads
 * many different pages is not a loop: only repeated looks at the same one or two pages are.
 */
function lookingStreak(recent: readonly string[]): { count: number; tabs: number } {
  const looks: string[] = [];
  for (let i = recent.length - 1; i >= 0 && LOOKING_TOOLS.has(recent[i].split(' ')[0]); i--) looks.push(recent[i]);
  return { count: looks.length, tabs: new Set(looks.map(lookedAt)).size };
}

function targetKey(args: Record<string, unknown>, result: Result | undefined): string | null {
  const target = result?.receipt?.target?.replace(/^\[[^\]]+\] /, '') ?? args.target ?? args.submit;
  const tab = result?.page?.tabId ?? args.tabId;
  return target ? JSON.stringify([tab ?? null, target]) : null;
}

/** The signature of a call: tool, arguments (the agent's purpose left out) and what came of it. */
export function signature(
  tool: string,
  args: Record<string, unknown>,
  result: Result | undefined,
  isError: boolean,
): string {
  const rest = Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'intent'));
  const outcome = result
    ? result.ok
      ? (result.receipt?.effect.verdict ?? 'ok')
      : (result.error?.code ?? 'error')
    : isError
      ? 'error'
      : 'ok';
  return `${tool} ${JSON.stringify(rest)} → ${outcome}`;
}

/**
 * Repeats that are not the same click again but the same kind of wasted work: the same tool search, the same page opened again, the
 * same repository file read again, the same worker research started twice. Each gets a note that names the changed approach and keeps
 * what is already done. Counted for the run in memory (a restart starts counting again, which only makes the note come later).
 */
const WASTE_LIMITS: Array<{ tools: string[]; key: (a: Record<string, unknown>) => string | null; limit: number; note: string }> = [
  { tools: ['plugin_search', 'plugin_action_search'], limit: 2, key: a => (typeof a.query === 'string' ? a.query.trim().toLowerCase() : null),
    note: 'this tool search was already run in this task and its tools are listed above. Call one of those tools now, or change the method (a free public API, the browser, another connected app). Do not search with the same words again.' },
  { tools: ['navigate', 'tabs'], limit: 3, key: a => (typeof a.url === 'string' ? a.url.replace(/#.*$/, '') : null),
    note: 'you opened this same page 3 times. Use what you already read from it, or take a different route (another page, a search, a connected app). Keep the progress so far.' },
  { tools: ['http_get'], limit: 4, key: a => (typeof a.url === 'string' ? (/github(?:usercontent)?\.com\/([^/]+\/[^/]+)/i.exec(a.url)?.[1]?.toLowerCase() ?? null) : null),
    note: 'you have read this repository 4 times. You know enough to decide: use it, or say what is missing and finish the outcome another way.' },
  { tools: ['delegate', 'start_parallel_tasks'], limit: 2, key: a => JSON.stringify(a).slice(0, 300),
    note: 'this same research was already handed to workers in this task. Use their results, do not start it again.' },
];

export class Guards {
  state: GuardState;
  readonly #waste = new Map<string, number>();

  constructor(state: GuardState = EMPTY_GUARDS) {
    this.state = structuredClone(state);
  }

  /** Records one call's outcome and says whether to nudge or stop. A stop or an older note wins over the wasted-work note. */
  record(tool: string, args: Record<string, unknown>, result: Result | undefined, isError: boolean): GuardVerdict {
    let waste: string | undefined;
    for (const rule of WASTE_LIMITS) {
      if (!rule.tools.includes(tool)) continue;
      const k = rule.key(args);
      if (!k) continue;
      const id = rule.tools[0] + '|' + k;
      const count = (this.#waste.get(id) ?? 0) + 1;
      this.#waste.set(id, count);
      if (count >= rule.limit) waste = rule.note;
    }
    const verdict = this.#check(tool, args, result, isError);
    const refused = this.#refusedWrite(result);
    if (refused && !verdict.stop) return refused;
    return waste && !verdict.stop && !verdict.nudge ? { ...verdict, nudge: waste } : verdict;
  }

  /** A write the server refused: the cause is named each time, and a repeat asks for another way. It never ends the run: the rest of the task goes on. */
  #refusedWrite(result: Result | undefined): GuardVerdict | undefined {
    const refused = refusedWrites(result?.text);
    if (!refused.length) return undefined;
    const counts = (this.state.writeFails ??= {});
    let worst: { write: string; why: string; n: number } | undefined;
    for (const r of refused) {
      counts[r.write] = (counts[r.write] ?? 0) + 1;
      if (!worst || counts[r.write]! > worst.n) worst = { ...r, n: counts[r.write]! };
    }
    if (!worst) return undefined;
    if (worst.n >= 2) return { nudge: `The server refused the same write ${worst.n} times (${worst.write}: ${worst.why}): it did NOT happen, whatever the page now shows, and the same try will be refused again. Change what it was refused for or take another way (another control, page or tool). If this one part cannot be done, go on with the rest of the task and say at the end exactly what was refused.` };
    return { nudge: `The server refused this write (${worst.write}: ${worst.why}): it did NOT happen, whatever the page now shows. Do not press the control again to see what happens. Check the saved state, then fix the cause (a required field, the account, a stale page) or report the failure with what you verified.` };
  }

  #check(tool: string, args: Record<string, unknown>, result: Result | undefined, isError: boolean): GuardVerdict {
    const s = this.state;
    const sig = signature(tool, args, result, isError);
    s.recent = [...s.recent, sig].slice(-REPEAT_WINDOW);
    // Calls in a row on one page that changed nothing there (STILL_STOP). Failed calls count too: a page where every attempt fails or does nothing is the same dead end.
    // A failed call carries no page of its own; it belongs to the page the run is on. Waiting (a slow page, workers' progress) is not counted.
    let still = s.still;
    if (!POLLING_TOOLS.has(tool)) {
      const page = result?.page ? `${result.page.tabId ?? ''}|${result.page.url ?? ''}` : (tool === 'navigate' || tool === 'tabs') && typeof args.url === 'string' ? `${args.tabId ?? ''}|${args.url}` : s.still?.page ?? `${args.tabId ?? ''}|`;
      // Focus moving (Tab, Shift+Tab) is a change, but not one that gets anywhere on its own.
      const signals = result?.receipt?.effect.signals ?? [];
      const focusOnly = signals.length > 0 && signals.every(x => /^focus /.test(x));
      const moved = (result?.receipt?.effect.verdict === 'changed' && !focusOnly) || (tool === 'read' && typeof args.offset === 'number' && args.offset > 0);
      // Counted per page since the last real change, so leaving a page and coming back (a detour to a linked page, a reload) does not restart its count.
      const byPage = moved ? {} : { ...(s.still?.byPage ?? (s.still ? { [s.still.page]: s.still.calls } : {})) };
      if (!moved) byPage[page] = (byPage[page] ?? 0) + 1;
      const keys = Object.keys(byPage);
      if (keys.length > 12) delete byPage[keys[0]!];
      still = { page, calls: byPage[page] ?? 0, byPage };
      s.still = still;
    }
    s.errorsInRow = isError ? s.errorsInRow + 1 : 0;
    // A revisit loop: the same few targets clicked again and again (the tabs of a workbook, the pages of a list). Each click works and "changes" the page, so
    // no other check sees a loop; but two or more controls among at most six, one of them clicked three times in the last sixteen clicks, have been looked at enough (one control clicked again and again, like Next, is not this).
    // Something typed or filled between the clicks is work, not looking again: sending one mail after another clicks Compose and Send
    // every time, and that once took every tool away halfway through a list.
    if (['set', 'fill_form', 'type', 'upload'].includes(tool) && !isError) {
      s.clicks = [];
      s.revisitWarnings = 0;
    }
    if (tool === 'click' && result?.ok) {
      const t = (args.target ?? {}) as { ref?: unknown; role?: unknown; name?: unknown; text?: unknown };
      const ref = String(t.ref ?? args.ref ?? (t.name || t.text ? `${String(t.role ?? '')}|${String(t.name ?? t.text)}` : ''));
      if (ref) s.clicks = [...(s.clicks ?? []), ref].slice(-16);
      const counts = new Map<string, number>();
      for (const r of s.clicks ?? []) counts.set(r, (counts.get(r) ?? 0) + 1);
      const most = Math.max(0, ...counts.values());
      const revisited = [...counts.values()].filter(n => n >= 2).length;
      if (counts.size <= 6 && revisited >= 2 && most >= 3 && (most === 3 || (most >= 5 && most % 2 === 1))) {
        return {
          ...(((s.revisitWarnings = (s.revisitWarnings ?? 0) + 1) >= 3) ? { finish: true } : {}),
          nudge: `you have clicked the same ${counts.size} control${counts.size > 1 ? 's' : ''} ${most} times each in your last ${s.clicks!.length} clicks. Every click worked and every view was shown to you; nothing new will appear by clicking them again. Answer now from what you saw (done with the findings), or take a different step that is not one of these clicks.`,
        };
      }
    }
    // One step per model turn: every turn costs seconds, a step in a batch costs milliseconds. A run of acting calls with no look between them is steps the
    // model already knew; it is told once in a while to send the next ones together.
    if (ACTING_TOOLS.has(tool)) s.acting = (s.acting ?? 0) + 1;
    else if (tool !== 'wait') s.acting = 0;
    // Waits with nothing done between them (page-agent, MIT, tells the model how long it has waited): polls are not cycles, so no other guard sees this loop.
    if (tool === 'wait') s.waits = (s.waits ?? 0) + 1;
    else if (ACTING_TOOLS.has(tool)) s.waits = 0;
    if (tool === 'wait' && s.waits! % WAIT_NUDGE === 0) {
      return { nudge: `you have waited ${s.waits} times since you last did anything on the page. If what you are waiting for has not appeared by now it may never: look at the page once, then act on what is there, try another way, or call done and say what did not happen.` };
    }
    if (ACTING_TOOLS.has(tool) && !isError && result?.receipt?.effect.verdict !== 'none' && (s.acting ?? 0) >= ACTING_NUDGE && ((s.acting ?? 0) - ACTING_NUDGE) % 4 === 0) {
      return { nudge: `you have done ${s.acting} actions in a row, one per turn. Steps you already know (select the tool, drag, type, press Escape; fill the next fields) go in ONE batch call, or as several tool calls in the same turn, with a single look (screenshot or snapshot) at the end. Do that for the next steps.` };
    }
    // Reading a sheet again and again with nothing changed between the reads: the first read already showed its current state. A read after the last change, then a trace of
    // each cell, an audit and another read, is turns spent confirming what is already on the screen. Only said, never stopped: a reader who needs one more look still takes it.
    if (tool === 'read_sheet') {
      s.sheetReads = isError ? (s.sheetReads ?? 0) : (s.sheetReads ?? 0) + 1;
      if (!isError && (s.sheetReads ?? 0) >= SHEET_READ_NUDGE && ((s.sheetReads ?? 0) - SHEET_READ_NUDGE) % 2 === 0) {
        return { nudge: `you have read this sheet ${s.sheetReads} times since you last changed it, and every read showed the same cells. The last read is the sheet as it is now. If it matches what the task asked, call done now with what you saw; trace one more cell only if a value is still unexplained, not to check the rest.` };
      }
    } else if (tool !== 'wait' && tool !== 'read' && tool !== 'find' && tool !== 'snapshot' && tool !== 'screenshot') s.sheetReads = 0;
    if (s.errorsInRow >= ERROR_STOP && s.errorsInRow % ERROR_STOP === 0) return { nudge: `${s.errorsInRow} calls in a row failed. Nothing stops you; use a completely different route to the goal, or finish with what you have and say what blocked you.`, reobserve: true };
    if (s.errorsInRow >= ERROR_NUDGE && s.errorsInRow % ERROR_NUDGE === 0) {
      return { nudge: `${s.errorsInRow} calls in a row failed. Read the exact error of the last one, say what it means, and switch to a materially different method (a different tool, the screenshot and a pointer action, a keyboard shortcut, the application's own command or script console, a connected API). Keep the work already done.`, reobserve: true };
    }

    if (still && !POLLING_TOOLS.has(tool)) {
      if (still.calls >= STILL_STOP && still.calls % STILL_STOP === 0) return { nudge: `${still.calls} calls on this page in a row changed nothing on it. Nothing stops you; try another page, tool or route, or finish with what you found.`, reobserve: true };
      if (still.calls === STILL_FINAL) return { nudge: `${still.calls} calls on this page changed nothing and the last reminder was not followed. Your next call must be done: say what you found and what is not there, with outcome partial or failed. Do not try another variation.`, reobserve: false };
      if (still.calls === STILL_NUDGE) return { nudge: `${still.calls} calls on this page in a row changed nothing on it. If what you are looking for is not on this page, say so now with what you found (done with outcome partial or failed and the evidence); otherwise take an action that changes something.` };
    }

    const key = NO_EFFECT_TOOLS.has(tool) ? targetKey(args, result) : null;
    if (key && (result?.receipt?.postcondition?.status === 'met' || result?.receipt?.effect.verdict === 'changed')) {
      delete s.noEffect[key];
    }
    if (
      key &&
      result?.ok &&
      result.receipt?.effect.verdict === 'none' &&
      result.receipt.postcondition?.status !== 'met'
    ) {
      const count = (s.noEffect[key] ?? 0) + 1;
      s.noEffect[key] = count;
      // Every other way was asked for twice over: the run reports what it has, so it cannot go round for ever.
      if (count >= NO_EFFECT_STOP * 2)
        return { nudge: `${tool} on the same target had no effect ${count} times. Finish now: report what is done and what is blocking.`, finish: true };
      if (count >= NO_EFFECT_STOP && count % NO_EFFECT_STOP === 0)
        return { nudge: `${tool} on the same target had no effect ${count} times. Nothing stops you; use a different element, tool or route.`, reobserve: true };
      if (count >= NO_EFFECT_STRONG) {
        const signals = result.receipt.effect.signals.join(' · ') || 'no signal';
        return { nudge: `${tool} on this target had no effect ${count} times (${signals}). Stop repeating it: observe the page again and use a different way to reach the goal (another element, a pointer action from a screenshot, a keyboard path, the application's command interface).`, reobserve: true };
      }
      if (count >= NO_EFFECT_NUDGE) {
        const signals = result.receipt.effect.signals.join(' · ') || 'no signal';
        return {
          nudge: `${tool} on this target had no effect ${count} times (${signals}). Try another way, or ask the user.`,
          reobserve: true,
        };
      }
    }
    const cycling =
      s.recent.length >= REPEAT_WINDOW &&
      // Two calls taking turns, or three going round (A B C A B C).
      (new Set(s.recent).size <= 2 || s.recent.slice(0, 3).join('\n') === s.recent.slice(3).join('\n')) &&
      !s.recent.some(r => r.endsWith('→ changed') || POLLING_TOOLS.has(r.split(' ')[0]));
    s.cycle = cycling ? (s.cycle ?? 0) + 1 : 0;
    if (s.cycle >= CYCLE_NUDGE && s.cycle % 2 === 0) {
      return { nudge: 'You are repeating the same calls and nothing on the page changes. Diagnose why, then take a materially different approach; do not repeat these calls.', reobserve: true };
    }
    if (s.cycle >= CYCLE_STOP * 2) {
      return { nudge: `The same calls were repeated ${s.cycle} times and nothing changed. Finish now: report what is done and what is blocking.`, finish: true };
    }
    if (s.cycle >= CYCLE_STOP && s.cycle % CYCLE_STOP === 0) {
      return { nudge: 'You have repeated the same calls many times and nothing changed. Nothing stops you; take a completely different approach or finish with what you have.', reobserve: true };
    }
    const repeats = s.recent.filter(r => r === sig).length;
    if (
      NO_EFFECT_TOOLS.has(tool) &&
      result?.error?.delivered === false &&
      ['REF_NOT_PRESENTED', 'REF_UNKNOWN', 'STALE_DOCUMENT', 'NODE_DETACHED', 'TARGET_CHANGED',
        'NOT_VISIBLE', 'NOT_STABLE', 'OBSCURED', 'INTERCEPTED', 'NO_MATCH'].includes(result.error.code) &&
      repeats === 1
    ) {
      return { reobserve: true };
    }
    if (repeats >= REPEAT_LIMIT) {
      return {
        nudge: `you made the same call with the same outcome ${repeats} times in your last ${REPEAT_WINDOW} calls. Try something else, or ask the user.${tool === 'screenshot' || tool === 'snapshot' ? ' Identical views can be the true content (the same chart or table on several sheets or tabs): do not force a repaint with zoom, arrow keys or reloads. Confirm which tab or sheet is selected (find role=tab and read which one is selected) and answer from what you saw.' : ''}`,
      };
    }
    // Re-reading the page again and again is the other loop: every look is a model turn, and none of them moves the task on.
    const looks = lookingStreak(s.recent);
    if (LOOKING_TOOLS.has(tool) && looks.count >= READ_STREAK_NUDGE && looks.tabs <= 2) {
      return {
        nudge: `your last ${looks.count} calls only looked at the same page${looks.tabs > 1 ? 's' : ''}. Do not read it again: if you have what the task needs, finish with done; if a step is left, do it now.`,
      };
    }
    return {};
  }
}
