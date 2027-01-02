import type { BuildFiles, PlanStep } from './loop';

/**
 * Plan lines that report what really happened. They are added as the build goes: the files that were written, each repair
 * that was started, and each check that really ran. Nothing here is a prediction and no model call is spent on it.
 * They are for the reader only: the model is never given them as work to do.
 */
export const CHECK_ID = 'check';
export const NOTE = 'note-';
export const isModelStep = (step: PlanStep) => step.id !== CHECK_ID && !step.id.startsWith(NOTE);

const short = (text: string, max = 90) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);

/** Puts the notes just before the closing check line, replacing earlier notes with the same id. */
function put(plan: PlanStep[], notes: PlanStep[]): PlanStep[] {
  const ids = new Set(notes.map((note) => note.id));
  const rest = plan.filter((step) => !ids.has(step.id));
  const at = rest.findIndex((step) => step.id === CHECK_ID);
  return at < 0 ? [...rest, ...notes] : [...rest.slice(0, at), ...notes, ...rest.slice(at)];
}

export function noteWritten(plan: PlanStep[], files: BuildFiles, changing: boolean): PlanStep[] {
  const names = Object.keys(files).filter((name) => !/^xroga\./.test(name));
  if (!names.length) return plan;
  const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
  return put(plan, [{ id: NOTE + 'written', title: `${changing ? 'Changed' : 'Wrote'} ${names.length} ${names.length === 1 ? 'file' : 'files'}: ${shown}`, status: 'done' }]);
}

export function noteRepair(plan: PlanStep[], failures: string[], round: number): PlanStep[] {
  // A page dump taken at the moment of failure is for the repair, not for the reader.
  const shown = failures.filter((failure) => !/^On screen when it failed/.test(failure));
  // A traceback is named by its last line, the error itself, not by the top of the stack.
  const headline = (failure: string) => (/^Traceback/.test(failure) ? failure.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) ?? failure : failure);
  const first = shown[0] === undefined ? undefined : headline(shown[0]);  if (!first) return plan;
  const settled = plan.map((step) => (step.id.startsWith(NOTE + 'repair-') ? { ...step, status: 'done' as const } : step));
  return put(settled, [{ id: NOTE + 'repair-' + round, title: `Fixing: ${short(first)}${shown.length > 1 ? ` (+${shown.length - 1} more)` : ''}`, status: 'active' }]);
}

/** The one look at the finished game, and what came of it. */
export function noteLook(plan: PlanStep[], title: string, status: PlanStep['status']): PlanStep[] {
  return put(plan, [{ id: NOTE + 'look', title, status }]);
}

/** Told while something not built in is being found, so the longer wait is explained (owner 2027-01-02). */
export function noteHunt(plan: PlanStep[], status: PlanStep['status']): PlanStep[] {
  return put(plan, [{ id: NOTE + 'hunt', title: 'Not built in yet: finding open-source projects for it (a little longer)', status }]);
}

export function noteChecked(plan: PlanStep[], checked: string[]): PlanStep[] {
  const settled = plan.map((step) => (step.id.startsWith(NOTE + 'repair-') ? { ...step, status: 'done' as const } : step));
  return put(settled, checked.map((line, index) => ({ id: NOTE + 'checked-' + index, title: line, status: 'done' as const })));
}

/**
 * The model's own steps for this request replace the one line made from the request, once and only while that line is
 * the plan. Nothing is added when the model gave fewer than two steps.
 */
export function applyModelPlan(plan: PlanStep[], titles: readonly string[]): PlanStep[] {
  const mine = plan.filter(isModelStep);
  if (mine.length !== 1 || mine[0]!.id !== 'step-0' || mine[0]!.status === 'done') return plan;
  const steps = [...new Set(titles.map((title) => short(title.replace(/\s+/g, ' ').trim(), 110)).filter(Boolean))].slice(0, 6);
  if (steps.length < 2) return plan;
  const rest = plan.filter((step) => !isModelStep(step));
  return [...steps.map((title, index): PlanStep => ({ id: 'step-' + index, title, status: index === 0 ? 'active' : 'pending' })), ...rest];
}

/** The first step says what this request is, in the person's own words, instead of a line that fits every build. */
export function requestTitle(request: string, changing: boolean): string {
  const text = request.replace(/\s+/g, ' ').trim();
  return (changing ? 'Change: ' : 'Build: ') + (text ? short(text, 80) : changing ? 'the change you asked for' : 'what you asked for');
}
