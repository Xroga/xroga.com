// Batch execution with control flow: a list of tool calls that run as one unit, where a step may carry `when` / `unless` conditions and a bounded
// `repeat`, so "dismiss the banner if there is one" and "click Next until it is gone" cost one model turn instead of one per step. Every model
// turn costs seconds; a step here costs milliseconds.
//
// Adapted from dylansantwani/openbrowser, extension/background/batch.js (MIT, Copyright (c) 2026 OpenBrowser contributors, commit 1f67080).
// This is a TypeScript port of its pure planner: the same step grammar and the same ceilings, with Xroga's own condition vocabulary and error
// style. No string a model writes is ever evaluated: conditions are data, answered by the caller.
//
// Pure: the caller supplies `run` (run one tool call) and `test` (answer one condition), so the planner is tested without Chrome. This module does
// not decide what may run: every step still goes through the caller's execution path, with its permissions, approvals and journal.

export const MAX_REPEAT_DEFAULT = 10;
export const MAX_REPEAT = 50_000;
export const MAX_OPS = 100_000;
export const MAX_NESTING = 3;

/** What a condition can ask about the page. Answered instantly, never waited for. */
export type Condition =
  | { for: 'text'; value: string }
  | { for: 'text_gone'; value: string }
  | { for: 'url'; value: string }
  | { for: 'visible'; role: string; name?: string }
  | { for: 'hidden'; role: string; name?: string };

export type Repeat = number | { until?: Condition; while?: Condition; max?: number };

export interface Step {
  tool?: string;
  args?: Record<string, unknown>;
  when?: Condition;
  unless?: Condition;
  /**
   * A postcondition: what must be true after this step ran (the same conditions as when). It is checked for up to ~3 s; if it never holds the step FAILS with the reason, so a click
   * that did nothing is caught inside the batch, not a turn later. Idea from gsd-browser assertions (Apache-2.0), written fresh.
   */
  expect?: Condition;
  repeat?: Repeat;
  /** Return this step's own text in the result (a read, find or snapshot in the middle of a batch), not only the last step's. */
  keep?: boolean;
  /** A group: these steps run as one unit under this step's when, unless and repeat. */
  steps?: Step[];
  /**
   * Run this step (or group) once per item, with `${item}`, `${item.field}` and `${index}` (from 1) replaced in every string of its arguments: ten drafts, fifty rows,
   * a list of cities become one call instead of one model turn each. The item is data, never code.
   */
  foreach?: Array<string | number | Record<string, string | number>>;
  /** With foreach: an item that fails is recorded and the loop goes on with the next (the trail shows which failed), instead of stopping the batch. */
  continueOnError?: boolean;
}

export const MAX_FOREACH = 50_000;
const PLACEHOLDER = /\$\{(item(?:\.[A-Za-z0-9_]+)?|index)\}/g;

/** The step with `${...}` filled in for one item. Throws when a placeholder names a field the item does not have. */
export function fill(step: Step, item: string | number | Record<string, string | number>, index: number): Step {
  const value = (key: string): string => {
    if (key === 'index') return String(index);
    if (key === 'item') {
      if (typeof item === 'object') throw new Error('${item} is an object: use ${item.field}');
      return String(item);
    }
    const field = key.slice(5);
    if (typeof item !== 'object' || item === null || !(field in item)) throw new Error(`item ${index} has no field "${field}"`);
    return String(item[field]);
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(PLACEHOLDER, (_m, key: string) => value(key));
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const { foreach: _f, continueOnError: _c, ...rest } = step;
  return walk(rest) as Step;
}

export interface StepResult {
  text: string;
  ok?: boolean;
  /** The step succeeded but the rest should not run (a person was asked to step in, a dialog is open): why. */
  halt?: string;
}

export interface StepMeta {
  label: string;
  /** The last top-level tool step: the only one that pays for a page observation. */
  final: boolean;
}

export interface PlanOptions {
  run: (tool: string, args: Record<string, unknown>, meta: StepMeta) => Promise<StepResult>;
  test: (condition: Condition) => Promise<boolean>;
  /** Merged under every step's own arguments (for example a tabId). */
  defaults?: Record<string, unknown>;
  stopOnError?: boolean;
  /** Tools a step may not name (a batch cannot start another batch or a worker). */
  forbidden?: ReadonlySet<string>;
  /** When given, only these tools may run in the batch. */
  allow?: (tool: string) => boolean;
}

/** Thrown inside the planner to end a plan early without failing it. */
class Halt extends Error {}

interface Output {
  label: string;
  tool: string;
  ok: boolean;
  skipped?: boolean;
  text: string;
  note?: string;
  runs?: number;
  keep?: boolean;
}

export class BatchError extends Error {
  constructor(message: string, readonly trail: string) {
    super(`${message}\n\nsteps run:\n${trail}${trail.includes('✓') ? '\nThe ✓ steps already happened and are NOT undone (a shape drawn by one is still on the page). Send only the failed step and the ones after it: repeating the ✓ steps would do them twice.' : ''}`);
  }
}

const CONDITION_KINDS = new Set(['text', 'text_gone', 'url', 'visible', 'hidden']);

export function isCondition(value: unknown): value is Condition {
  const c = value as Record<string, unknown> | null;
  if (!c || typeof c !== 'object' || typeof c.for !== 'string' || !CONDITION_KINDS.has(c.for)) return false;
  if (c.for === 'visible' || c.for === 'hidden') return typeof c.role === 'string' && c.role.length > 0 && (c.name === undefined || typeof c.name === 'string');
  return typeof c.value === 'string' && c.value.length > 0;
}

function describe(c: Condition): string {
  return 'value' in c ? `${c.for} ${JSON.stringify(c.value)}` : `${c.for} ${c.role}${c.name ? ` ${JSON.stringify(c.name)}` : ''}`;
}

/**
 * The room the kept steps share in one reply. A kept step is returned as the step itself produced it (a read already stops at the size its own call asked for), so a
 * batch that reads three pages gives all three, not the first 1,500 characters of each (which made the model read every page again, one turn each). The total only
 * protects the context window, and when it is reached the reply says which steps are not shown and how to get them.
 */
const KEEP_TOTAL = 60_000;

/** The texts of the steps marked keep (other than the last, which is returned anyway), each whole, up to KEEP_TOTAL characters together. */
export function keptSection(outputs: Output[], last: Output | undefined): string {
  const kept = outputs.filter(o => o.keep && o.ok && !o.skipped && o !== last && o.text);
  if (!kept.length) return '';
  let budget = KEEP_TOTAL;
  const lines: string[] = [];
  for (let i = 0; i < kept.length; i++) {
    const o = kept[i]!;
    if (o.text.length > budget) {
      const left = kept.slice(i).map(k => `step ${k.label}`).join(', ');
      lines.push(`(not shown, over the room one reply has: ${left}. Run ${kept.length - i === 1 ? 'it' : 'them'} again on their own, with read's match to take only the lines you need.)`);
      break;
    }
    budget -= o.text.length;
    lines.push(`[step ${o.label} · ${o.tool}]\n${o.text}`);
  }
  return `kept results:\n${lines.join('\n\n')}\n\nlast step:\n`;
}

/** `✓ navigate → ✓ click ×4 → – click (skipped: ...) → ✗ wait: ...` */
export function trailOf(outputs: Output[]): string {
  return outputs
    .map(o => {
      if (o.skipped) return `– ${o.tool} (${o.note})`;
      const times = (o.runs ?? 1) > 1 ? ` ×${o.runs}` : '';
      return `${o.ok ? '✓' : '✗'} ${o.tool}${times}${o.ok ? '' : `: ${o.text}`}`;
    })
    .join(' → ');
}

function clampMax(n: unknown): number {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 1) throw new Error('repeat max must be a positive integer');
  return Math.min(v, MAX_REPEAT);
}

function normaliseRepeat(repeat: Repeat | undefined): { until?: Condition; while?: Condition; max: number } | null {
  if (repeat === undefined || repeat === null) return null;
  if (typeof repeat === 'number') return { max: clampMax(repeat) };
  if (typeof repeat !== 'object') throw new Error('repeat must be a number or {until, while, max}');
  if (!repeat.until && !repeat.while && repeat.max == null) throw new Error('repeat needs until, while, or max');
  if (repeat.until && !isCondition(repeat.until)) throw new Error('repeat.until is not a valid condition');
  if (repeat.while && !isCondition(repeat.while)) throw new Error('repeat.while is not a valid condition');
  return { until: repeat.until, while: repeat.while, max: clampMax(repeat.max ?? MAX_REPEAT_DEFAULT) };
}

/** Counts the tool calls a step list could run at most, to refuse a plan that cannot fit under the ceiling before it starts. */
export function worstCase(steps: Step[]): number {
  return steps.reduce((n, s) => {
    const times = (() => {
      try {
        return normaliseRepeat(s.repeat)?.max ?? 1;
      } catch {
        return 1;
      }
    })();
    return n + times * (Array.isArray(s.foreach) ? Math.min(s.foreach.length, MAX_FOREACH) : 1) * (Array.isArray(s.steps) ? worstCase(s.steps) : 1);
  }, 0);
}

/** How an item is named in a tally: a string or number as it is, an object by its email, to, name, id or title (else its first value). */
function itemKey(item: unknown): string {
  if (item && typeof item === 'object') {
    const o = item as Record<string, unknown>;
    const k = ['email', 'to', 'name', 'id', 'title'].find(f => o[f] !== undefined) ?? Object.keys(o)[0];
    return String(k ? o[k] : '').slice(0, 40);
  }
  return String(item).slice(0, 40);
}

/**
 * A model often writes the element beside the other arguments ({ ref: "di256" } or { role, name }) where the tool wants it inside `target`. The strict schema then
 * refuses the call and a whole turn is spent on a spelling. When `target` is missing and the element is named at the top level, it is moved inside; nothing else changes.
 */
export function withTarget(input: Record<string, unknown>): Record<string, unknown> {
  if (input.target !== undefined) return input;
  const keys = ['ref', 'role', 'name', 'nth', 'selector'] as const;
  if (!keys.some(k => input[k] !== undefined)) return input;
  if (input.ref === undefined && input.selector === undefined && input.role === undefined && input.name === undefined) return input;
  const target: Record<string, unknown> = {};
  const rest: Record<string, unknown> = { ...input };
  for (const k of keys) {
    if (input[k] !== undefined) {
      target[k] = input[k];
      delete rest[k];
    }
  }
  return { ...rest, target };
}

const STEP_KEYS = new Set(['tool', 'args', 'when', 'unless', 'expect', 'repeat', 'keep', 'steps', 'foreach', 'continueOnError']);

/**
 * Steps as models actually write them: the arguments beside `tool` instead of inside `args`, or no `tool` at all when the arguments say it (keys: a key press; an action with a
 * place: a canvas step). Reading them as meant costs nothing; refusing them costs a whole turn and, after the steps that already ran, a repeated drawing.
 */
export function readableStep(raw: unknown, known: ReadonlySet<string> = BATCH_TOOLS): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const step = raw as Record<string, unknown>;
  // A group that also names a tool is still a group (the steps are what was meant); the stray tool would only fail the whole batch.
  if (Array.isArray(step.steps)) { const { tool: _stray, ...rest } = step; return { ...rest, steps: step.steps.map(x => readableStep(x, known)) }; }
  const extra = Object.keys(step).filter(k => !STEP_KEYS.has(k));
  const args: Record<string, unknown> = { ...(step.args && typeof step.args === 'object' && !Array.isArray(step.args) ? (step.args as Record<string, unknown>) : {}) };
  const out: Record<string, unknown> = {};
  for (const k of STEP_KEYS) if (step[k] !== undefined && k !== 'args' && k !== 'tool') out[k] = step[k];
  let tool = typeof step.tool === 'string' ? step.tool : undefined;
  for (const k of extra) if (args[k] === undefined) args[k] = step[k];
  if (tool !== undefined && !known.has(tool) && typeof args.action === 'string') {
    args.tool = tool;
    tool = 'canvas';
  }
  if (tool === undefined) {
    if (typeof args.keys === 'string') tool = 'press';
    else if (typeof args.action === 'string') tool = 'canvas';
  }
  return { ...(tool !== undefined ? { tool } : {}), ...(Object.keys(args).length ? { args } : {}), ...out };
}

/** What went wrong in a failed step: the first line, and the lines under an `error CODE` line that say why (which argument, what to use instead). Cut at the page-content marker. */
export function failureLine(text: string): string {
  const lines = text.split('\n');
  const first = lines[0] || 'the step failed';
  if (!/^error [A-Z_]+/.test(first)) return first;
  const why: string[] = [];
  for (const l of lines.slice(1, 6)) {
    if (!l.trim() || /^(snapshot|diff|<<<|The text between)/.test(l)) break;
    why.push(l.trim());
  }
  return `${first}${why.length ? ` — ${why.join(' ').slice(0, 400)}` : ''}`;
}

export async function runPlan(steps: Step[], opts: PlanOptions): Promise<{ text: string; ran: number; ok: boolean; halted?: string }> {
  const { run, test, defaults = {}, stopOnError = true, forbidden = new Set<string>(), allow } = opts;
  if (!Array.isArray(steps) || !steps.length) throw new Error('batch needs at least one step');
  const outputs: Output[] = [];
  const tallies: string[] = [];
  let ops = 0;
  let halted: string | undefined;
  let finalIndex = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]?.tool && !Array.isArray(steps[i]?.steps)) {
      finalIndex = i;
      break;
    }
  }

  const evaluate = async (cond: Condition | undefined, where: string): Promise<boolean> => {
    if (!isCondition(cond)) throw new Error(`${where} needs a condition such as {for:"text", value:"Next"}`);
    return !!(await test(cond));
  };

  const validate = (step: Step, label: string, depth: number) => {
    if (!step || typeof step !== 'object') throw new Error(`step ${label} is not an object`);
    const isGroup = Array.isArray(step.steps);
    if (!isGroup && !step.tool) throw new Error(`step ${label} needs a tool (or steps)`);
    if (isGroup && step.tool) throw new Error(`step ${label} has both tool and steps: a group has no tool of its own`);
    if (step.tool && (forbidden.has(step.tool) || (allow && !allow(step.tool)))) throw new Error(`step ${label}: ${step.tool} cannot run inside a batch${step.tool === 'screenshot' ? ': take it as its own call right after the batch (both can go in the same turn)' : ''}`);
    if (isGroup && depth + 1 > MAX_NESTING) throw new Error(`step ${label}: groups nest at most ${MAX_NESTING} deep`);
    if (isGroup && !step.steps!.length) throw new Error(`step ${label}: an empty group does nothing`);
  };

  const once = async (step: Step, args: Record<string, unknown>, label: string, depth: number, iteration: number, tool: string): Promise<void> => {
    if (Array.isArray(step.steps)) {
      await list(step.steps, depth + 1, label);
      return;
    }
    if (++ops > MAX_OPS) throw new BatchError(`batch exceeded ${MAX_OPS} tool calls: a repeat is probably not terminating`, trailOf(outputs));
    try {
      const result = await run(step.tool!, args, { label, final: depth === 0 && label === String(finalIndex + 1) });
      if (result.ok === false) throw new Error(failureLine(result.text));
      if (step.expect) {
        let held = false;
        // Checked every 150 ms, so an effect that shows at once moves the batch on at once.
        for (let k = 0; k < 21 && !held; k++) {
          held = await evaluate(step.expect, 'expect');
          if (!held && k < 20) await new Promise(r => setTimeout(r, 150));
        }
        if (!held) throw new Error(`error EXPECTATION_FAILED: after this step ${describe(step.expect)} was expected and did not hold within 3 s, so the step did not have its effect`);
      }
      const prev = iteration > 1 ? [...outputs].reverse().find(o => o.label === label && o.ok && !o.skipped) : undefined;
      if (prev) {
        prev.text = result.text;
        prev.runs = iteration;
      } else {
        outputs.push({ label, tool, ok: true, text: result.text, runs: iteration || 1, ...(step.keep === true ? { keep: true } : {}) });
      }
      if (result.halt) {
        halted = result.halt;
        throw new Halt(result.halt);
      }
    } catch (error) {
      if (error instanceof Halt) throw error;
      const message = error instanceof Error ? error.message : String(error);
      outputs.push({ label, tool, ok: false, text: message, runs: iteration });
      if (stopOnError) throw new BatchError(`step ${label} (${tool}) failed: ${message}`, trailOf(outputs));
    }
  };

  const one = async (step: Step, label: string, depth: number): Promise<void> => {
    validate(step, label, depth);
    if (Array.isArray(step.foreach)) {
      // The step runs once per item; its own when / unless / repeat apply to each run.
      const failed: string[] = [];
      let done = 0;
      const tally = () => {
        const total = step.foreach!.length;
        const bad = failed.length ? ` Failed: ${failed.slice(0, 12).join('; ')}${failed.length > 12 ? '; ...' : ''}.` : '';
        const miss = total - done - failed.length;
        tallies.push(`foreach ${label}: ${done} of ${total} items ran every step without error${failed.length ? `, ${failed.length} failed` : ''}${miss > 0 ? `, ${miss} not reached` : ''}.${bad} This counts finished steps, not saved items: reopen the list and confirm each one.`);
      };
      for (const [k, item] of step.foreach.entries()) {
        const before = outputs.length;
        try {
          await one(fill(step, item, k + 1), `${label}[${k + 1}]`, depth);
          if (outputs.slice(before).every(o => o.ok)) done++;
          else failed.push(`${k + 1} ${itemKey(item)}`);
        } catch (error) {
          failed.push(`${k + 1} ${itemKey(item)}`);
          if (error instanceof Halt || !step.continueOnError || !(error instanceof BatchError)) { tally(); throw error; }
        }
      }
      tally();
      return;
    }
    const args = { ...defaults, ...(step.args ?? {}) };
    const isGroup = Array.isArray(step.steps);
    const tool = isGroup ? `group(${step.steps!.length})` : step.tool!;
    // Gate first. A skipped step is recorded so the trail says why nothing ran.
    if (step.when && !(await evaluate(step.when, 'when'))) {
      outputs.push({ label, tool, ok: true, skipped: true, text: '', note: `skipped: ${describe(step.when)} was false` });
      return;
    }
    if (step.unless && (await evaluate(step.unless, 'unless'))) {
      outputs.push({ label, tool, ok: true, skipped: true, text: '', note: `skipped: ${describe(step.unless)} was true` });
      return;
    }
    const repeat = normaliseRepeat(step.repeat);
    if (!repeat) return once(step, args, label, depth, 0, tool);
    // A `while` that is already false runs zero times; an `until` runs at least once (do/while): "click Next until it is gone".
    let runs = 0;
    let satisfied = !(repeat.until || repeat.while);
    while (runs < repeat.max) {
      if (repeat.while && !(await evaluate(repeat.while, 'while'))) {
        satisfied = true;
        break;
      }
      await once(step, args, label, depth, runs + 1, tool);
      runs++;
      if (repeat.until && (await evaluate(repeat.until, 'until'))) {
        satisfied = true;
        break;
      }
    }
    if (!satisfied) {
      const cond = describe((repeat.until ?? repeat.while)!);
      const message = `repeat hit max ${repeat.max} with ${cond} still ${repeat.until ? 'false' : 'true'}`;
      outputs.push({ label, tool, ok: false, text: message, runs });
      if (stopOnError) throw new BatchError(`step ${label} (${tool}) ${message}`, trailOf(outputs));
    }
  };

  async function list(items: Step[], depth: number, path: string): Promise<void> {
    for (const [i, step] of items.entries()) await one(step, path ? `${path}.${i + 1}` : String(i + 1), depth);
  }

  // The whole plan is checked before anything runs: a bad step late in the list must not leave the earlier ones done.
  const precheck = (items: Step[], depth: number, path: string, filled = false): void => {
    for (const [i, step] of items.entries()) {
      const label = path ? `${path}.${i + 1}` : String(i + 1);
      validate(step, label, depth);
      // A placeholder that no foreach fills would be typed into a page as it is: refused before anything runs.
      const inForeach = filled || Array.isArray(step.foreach);
      if (!inForeach && /\$\{(?:item(?:\.[A-Za-z0-9_]+)?|index)\}/.test(JSON.stringify(step.args ?? {}))) {
        throw new Error(`step ${label}: its arguments contain a placeholder such as \${item.field} but no foreach applies to it. Put foreach (a list of items) on this step or on the group that holds it, as a key of the step, not of the batch call.`);
      }
      if (step.when !== undefined && !isCondition(step.when)) throw new Error(`step ${label}: when needs a condition such as {for:"text", value:"Next"}`);
      if (step.unless !== undefined && !isCondition(step.unless)) throw new Error(`step ${label}: unless needs a condition such as {for:"text", value:"Next"}`);
      // The tools' own way of writing it ({text:"Saved"}) is passed to the tool, which checks it.
      if (step.expect && typeof step.expect === 'object' && !('for' in step.expect) && step.tool && step.args?.expect === undefined) {
        step.args = { ...step.args, expect: step.expect };
        delete step.expect;
      }
      if (step.expect !== undefined && !isCondition(step.expect)) throw new Error(`step ${label}: expect needs a condition such as {for:"text", value:"Saved"}`);
      normaliseRepeat(step.repeat);
      if (step.foreach !== undefined) {
        if (!Array.isArray(step.foreach) || !step.foreach.length) throw new Error(`step ${label}: foreach is a non-empty list of items`);
        if (step.foreach.length > MAX_FOREACH) throw new Error(`step ${label}: foreach takes at most ${MAX_FOREACH} items; split the list across calls`);
        // Every item is filled in once before anything runs, so a missing field is found now, not after nine drafts.
        step.foreach.forEach((item, k) => { try { fill(step, item, k + 1); } catch (e) { throw new Error(`step ${label}: ${e instanceof Error ? e.message : String(e)}`); } });
      }
      if (Array.isArray(step.steps)) precheck(step.steps, depth + 1, label, inForeach);
    }
  };
  precheck(steps, 0, '');
  if (worstCase(steps) > MAX_OPS) throw new Error(`this batch could run more than ${MAX_OPS} tool calls; make it smaller`);
  try {
    await list(steps, 0, '');
  } catch (error) {
    if (!(error instanceof Halt)) throw error;
  }
  const last = [...outputs].reverse().find(o => o.ok && !o.skipped) ?? outputs[outputs.length - 1];
  const stopped = halted ? `\n\nThe batch stopped here: ${halted}` : '';
  const kept = keptSection(outputs, last);
  return { text: `${trailOf(outputs)}\n\n${tallies.length ? tallies.join('\n') + '\n\n' : ''}${kept}${last?.text ?? ''}${stopped}`.trim(), ran: ops, ok: outputs.every(o => o.ok), ...(halted ? { halted } : {}) };
}

/** The tools a batch step may name: the page tools of the layer. Everything else (agent tools, `upload`, `done`) runs as an ordinary call. */
export const BATCH_TOOLS: ReadonlySet<string> = new Set([
  'snapshot', 'find', 'read', 'wait', 'click', 'set', 'type', 'press', 'navigate', 'fill_form', 'scroll', 'hover', 'drag', 'canvas', 'tabs', 'handle_dialog',
]);

export const BATCH_TOOL = {
  name: 'batch',
  source: 'agent' as const,
  group: 'acting' as const,
  description:
    'One form sent once per item (mail or messages to many people, records) is submit_each, not this: it writes the texts and runs far faster. ' +
    'Run several page tools as ONE call, with no model turn between steps. Use it when you already know the steps: fill several fields, dismiss a banner only if it is there ' +
    '(when/unless), click Next until it is gone (repeat with until). Each step is {tool, args} with the same arguments the tool takes alone, plus optional when / unless ' +
    '(a condition: {for:"text"|"text_gone"|"url", value} or {for:"visible"|"hidden", role, name}) and repeat (a number, or {until|while: condition, max}). ' +
    'steps inside a step make a group. Targets must be known: use refs or role and name from a snapshot you have. The batch stops at the first failure and ' +
    'returns the trail of what ran plus the last result; add keep:true to a read, find or snapshot step in the middle to get its text back too (check ten items in one call). Do a snapshot or read afterwards to check the page. Consequential steps still need their approvals. ' +
    'foreach (a list of strings or {field: value} objects) runs a step or group once per item with ${item}, ${item.field} and ${index} filled into its arguments: ten drafts or fifty rows in ONE call; continueOnError records a failed item and goes on. ' +
    'ON A CANVAS this is THE way to work the mouse: from ONE screenshot plan every pointer step and send them all in ONE batch of 10 to 40 steps, each {tool:"canvas", args:{action:"click"|"drag"|"key"|"type", px:[x,y], toPx:[x,y] for a drag, color:"#0000ff" to click a palette chip by its colour, key, text}} (no intent needed), ending with a screenshot step; the cursor then runs the whole plan without a model turn between steps, and you read the result once. ' +
    'Do not put a batch inside a batch. Do not use it when a step needs what the previous one shows (a canvas plan is the exception: the positions come from the picture you already have).',
  parameters: {
    type: 'object',
    properties: {
      foreach: { type: 'array', maxItems: 5000 },
      continueOnError: { type: 'boolean' },
      steps: {
        type: 'array',
        minItems: 1,
        maxItems: 2000,
        items: {
          type: 'object',
          properties: {
            tool: { type: 'string', enum: [...BATCH_TOOLS] },
            args: { type: 'object' },
            when: { type: 'object' },
            unless: { type: 'object' },
            repeat: {},
            keep: { type: 'boolean' },
            foreach: { type: 'array', maxItems: 5000 },
            continueOnError: { type: 'boolean' },
            steps: { type: 'array', items: { type: 'object' } },
          },
          additionalProperties: false,
        },
      },
    },
    required: ['steps'],
    additionalProperties: false,
  },
};

/** One form, sent once per item: mail, a direct message, a site's contact form, a record. The model names the controls once; the batch does the rest. */
export const SUBMIT_EACH_TOOL = {
  name: 'submit_each',
  source: 'agent' as const,
  group: 'acting' as const,
  description:
    'Fill and submit one form once per item, in ONE call with no model turn between: mail or messages to many people, a contact form on many records, many entries. ' +
    'Take open, fields and submit (role and name) from a snapshot of the form. A field takes a short value from each item (from), or is written for each item (write: your brief): give messages that way. ' +
    'Each then gets its own full text, written from what that item says about the recipient, several at once, so put in each item everything you know about that one. ' +
    'One same text for all (value, with {key} filled in) only when the person asked for that. It runs thousands of items; past 100, send in calls of 100. ' +
    'Upload any attachment first only if every item takes the same file.',
  parameters: {
    type: 'object',
    properties: {
      open: { type: 'object', description: '{role,name} of what opens an empty form, e.g. the Compose button. Leave out when the form stays open.' },
      fields: { type: 'array', items: { type: 'object', properties: { role: { type: 'string' }, name: { type: 'string' }, from: { type: 'string', description: 'the item key this field takes' }, write: { type: 'string', description: 'instead of from: the brief for writing this field for each item: what is offered, who signs, tone, language, length, what to include' }, value: { type: 'string', description: 'instead of from: one text for all items, with {key} replaced by that item\'s key, e.g. "Hi {first_name},\n\n{opening}\n\n..."' } }, required: ['role', 'name'] } },
      submit: { type: 'object', description: '{role,name} of the Send or Submit button' },
      sent: { type: 'string', description: 'text the page shows after a submit that worked' },
      items: { type: 'array', items: { type: 'object' } },
    },
    required: ['fields', 'submit', 'items'],
  },
};

/** "[Your name]" and its kind: a blank the writer meant to fill in. */
export const blanksIn = (text: string): string[] => text.match(/\[(?:your\b[^\]\n]{0,40}|name|first name|company|phone|email)\]/gi) ?? [];

interface Control { role?: string; name?: string }

/** The batch steps for a submit_each call, or why it cannot run. Nothing is sent when any item lacks text for a field. */
export function submitEachSteps(args: Record<string, unknown>, alreadySent: (address: string) => boolean = () => false, tryFirst = true): { steps: Step[]; skipped?: string } | { error: string } {
  const { open, submit, sent } = args as { open?: Control; submit?: Control; sent?: string };
  const given = (Array.isArray(args.fields) ? args.fields : []) as Array<Control & { from?: string; value?: string }>;
  let items = (Array.isArray(args.items) ? args.items : []) as Array<Record<string, string | number>>;
  if (!given.length || !items.length || !submit?.role || given.some(f => !f.from && !f.value)) return { error: 'submit_each needs fields [{role,name,from or value}], submit {role,name} and items [{...}].' };
  // A shared text is written out for each item here, so what is checked below is exactly what will be typed.
  const missing: string[] = [];
  const fields = given.map((f, n) => (f.value ? { ...f, from: `shared_${n}` } : f));
  items = items.map((item, i) => {
    const out = { ...item };
    given.forEach((f, n) => {
      if (!f.value) return;
      out[`shared_${n}`] = f.value.replace(/\{\{?\s*([A-Za-z_]\w*)\s*\}?\}/g, (whole, key: string) => {
        const own = String(item?.[key] ?? '').trim();
        if (!own) missing.push(`item ${i + 1} has no "${key}"`);
        return own || whole;
      });
    });
    return out;
  });
  if (missing.length) return { error: `Nothing was sent. The shared text names what some items do not give: ${missing.slice(0, 5).join('; ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.` };
  const blank = items.flatMap((item, i) => fields.filter(f => !String(item?.[f.from ?? ''] ?? '').trim()).map(f => `item ${i + 1} has no text for "${f.name}" (key "${f.from}")`));
  if (blank.length) return { error: `Nothing was sent. Give every item its full text first: ${blank.slice(0, 5).join('; ')}${blank.length > 5 ? ` and ${blank.length - 5} more` : ''}.` };
  // A mail signed "[Your name]" cannot be taken back, so such text is not sent.
  const unfinished = items.flatMap((item, i) => fields.flatMap(f => blanksIn(String(item[f.from ?? ''])).map(m => `item ${i + 1} still has ${m}`)));
  if (unfinished.length) return { error: `Nothing was sent. Write the finished text, leaving out what you do not know: ${unfinished.slice(0, 5).join('; ')}.` };
  // One message per address: an item already sent in this run, or listed twice, is left out and said so.
  const seen = new Set<string>();
  const left: string[] = [];
  items = items.filter(item => {
    const to = fields.map(f => String(item[f.from ?? ''] ?? '').trim().toLowerCase()).filter(v => /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(v));
    const again = to.filter(a => seen.has(a) || alreadySent(a));
    to.forEach(a => seen.add(a));
    left.push(...again);
    return !again.length;
  });
  const skipped = left.length ? `Left out, already sent or listed twice (not sent again): ${left.slice(0, 10).join(', ')}${left.length > 10 ? ` and ${left.length - 10} more` : ''}.` : undefined;
  if (!items.length) return { error: `Nothing was sent. ${skipped}` };
  const control = (c: Control) => ({ role: c.role, ...(c.name ? { name: c.name } : {}) });
  const steps: Step[] = [
    ...(open?.role ? [{ tool: 'click', args: { target: control(open) } }] : []),
    { tool: 'fill_form', args: { fields: fields.map(f => ({ target: control(f), value: `\${item.${f.from}}` })) } },
    { tool: 'click', args: { target: control(submit) }, ...(sent ? { expect: { for: 'text' as const, value: sent } } : {}) },
  ];
  // The first item alone, stopping on a problem: a wrong control is found on one, not repeated on all of them. The rest go on past a failed one.
  const head = tryFirst ? 1 : 0;
  return { steps: [...(head ? [{ foreach: items.slice(0, 1), steps }] : []), ...(items.length > head ? [{ foreach: items.slice(head), continueOnError: true, steps }] : [])], ...(skipped ? { skipped } : {}) };
}
