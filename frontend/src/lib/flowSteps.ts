import { takeMark, type AnswerMark } from './answerMarks';

export interface FlowBox extends AnswerMark { parts: string[]; detail: string; apps?: string[] }

/** A short public website name, such as shopify.com. Longer or deeper addresses are not used for logos. */
const appDomain = /^(?:(?:cloud|mail|docs|drive|sheets|calendar|firebase|quickbooks|kafka|aws|azure|pay|ads|business|developers|console|platform|app|workspace|meet|chat|analytics)\.)?[a-z0-9-]{1,30}\.[a-z]{2,10}(?:\.[a-z]{2})?$/;
export interface FlowStep extends FlowBox { also?: FlowBox[] }

function box(raw: string): FlowBox {
  // "... @ shopify.com, supabase.com" names the apps of a step, so their real logos are shown.
  const ending = /\s@\s*((?:[\w-]+(?:\.[\w-]+)+)(?:\s*,\s*[\w-]+(?:\.[\w-]+)+)*)\s*$/u.exec(raw);
  const apps = [...new Set((ending?.[1] ?? '').split(',').map(item => item.trim().toLowerCase().replace(/^www\./, '')).filter(item => appDomain.test(item)))].slice(0, 4);
  const { text, ...mark } = takeMark(ending ? raw.slice(0, ending.index).replace(/\s*\|\s*$/, '') : raw);
  const split = /^(.{1,90}?)(?::\s+|\s\|\s)(.*)$/u.exec(text);
  const title = (split ? split[1]! : text).replace(/\*\*/g, '');
  return { ...mark, parts: title.split(/\s*(?:->|→)\s*/u).filter(Boolean), detail: split ? split[2]!.replace(/\*\*/g, '').replace(/\s*->\s*/g, ' → ') : '', ...(apps.length ? { apps } : {}) };
}

/** A flow written one step per line, as "Title: detail"; "->" inside a title shows hand-offs and "||" separates
 * steps that happen side by side. */
export function flowSteps(code: string): FlowStep[] {
  return code.split(/\r?\n/).map(line => line.replace(/^(?:\s*(?:\d{1,3}[.)]|->|=>|→|↓|>|[-*•])(?=\s|[\p{L}{]))+\s*/u, '').trim()).filter(line => line && !/^[-=|↓→>v]+$/u.test(line))
    .flatMap(line => {
      const [first, ...rest] = line.split('||').map(part => part.trim()).filter(Boolean).map(box);
      return first ? [rest.length ? { ...first, also: rest } : first] : [];
    });
}
