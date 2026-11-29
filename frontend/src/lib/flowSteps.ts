export interface FlowBox { parts: string[]; detail: string }
export interface FlowStep extends FlowBox { also?: FlowBox[] }

function box(text: string): FlowBox {
  const split = /^(.{1,90}?)(?::\s+|\s\|\s)(.*)$/u.exec(text);
  const title = (split ? split[1]! : text).replace(/\*\*/g, '');
  return { parts: title.split(/\s*(?:->|→)\s*/u).filter(Boolean), detail: split ? split[2]!.replace(/\*\*/g, '').replace(/\s*->\s*/g, ' → ') : '' };
}

/** A flow written one step per line, as "Title: detail"; "->" inside a title shows hand-offs and "||" separates
 * steps that happen side by side. */
export function flowSteps(code: string): FlowStep[] {
  return code.split(/\r?\n/).map(line => line.replace(/^\s*(?:\d{1,3}[.)]|[-*•]|->|→|↓)\s*/u, '').trim()).filter(line => line && !/^[-=|↓→>v]+$/u.test(line))
    .flatMap(line => {
      const [first, ...rest] = line.split('||').map(part => part.trim()).filter(Boolean).map(box);
      return first ? [rest.length ? { ...first, also: rest } : first] : [];
    });
}
