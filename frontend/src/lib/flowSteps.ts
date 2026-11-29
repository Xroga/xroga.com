export interface FlowStep { parts: string[]; detail: string }

/** A flow written one step per line, as "Title: detail"; "->" inside a title shows branches or hand-offs. */
export function flowSteps(code: string): FlowStep[] {
  return code.split(/\r?\n/).map(line => line.replace(/^\s*(?:\d{1,3}[.)]|[-*•]|->|→|↓)\s*/u, '').trim()).filter(line => line && !/^[-=|↓→>v]+$/u.test(line))
    .map(line => {
      const split = /^(.{1,90}?)(?::\s+|\s\|\s)(.*)$/u.exec(line);
      const title = (split ? split[1]! : line).replace(/\*\*/g, '');
      return { parts: title.split(/\s*(?:->|→)\s*/u).filter(Boolean), detail: split ? split[2]!.replace(/\*\*/g, '').replace(/\s*->\s*/g, ' → ') : '' };
    });
}
