// Who decides, read from a company's own pages: names with a role, found where the page itself pairs them ("Name, Founder", "Founder: Name", a schema.org person).
// Only the pairing the page makes is taken. A name near a title in running prose, a customer quoted in a testimonial, a former holder, or "assistant to the CEO" is not a decision maker.
export interface Person { name: string; title: string; evidence: string }

const ROLE = '(?:founder|co-?founder|owner|co-?owner|ceo|chief executive(?: officer)?|managing (?:director|partner)|director|principal|president|proprietor|partner|head of [a-z ]{3,24}|chief [a-z]+ officer|cto|cmo|coo|cfo|marketing (?:manager|director|lead)|general manager|practice manager|clinic manager|office manager|operations (?:manager|director))';
const NAME = "([A-Z][a-z]+(?:[-'][A-Z][a-z]+)?(?: [A-Z]\\.)?(?: [A-Z][a-z]+(?:[-'][A-Z][a-z]+)?){1,2})";
const NOT_NAME = /^(our|the|meet|contact|about|read|view|more|get|team|home|privacy|terms|customer|client|best|dear|thank|click|learn)\b/i;
const BAD_CONTEXT = /\b(former|formerly|ex-|retired|late|testimonial|review|said|says|wrote|customer|client|assistant to|pa to|secretary to|deputy|previously)\b/i;

function clean(t: string): string {
  return t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ');
}

/** People with a role found in a page's HTML or text. At most `limit` (default: all found), most senior mentions are not re-ranked: the order is the page's. */
export function extractPeople(source: string, limit = 50): Person[] {
  const found = new Map<string, Person>();
  const add = (name: string, title: string, evidence: string) => {
    name = name.trim();
    if (NOT_NAME.test(name) || BAD_CONTEXT.test(evidence)) return;
    const key = name.toLowerCase();
    if (!found.has(key)) found.set(key, { name, title: title.trim().replace(/\s+/g, ' '), evidence: evidence.trim().slice(0, 160) });
  };
  for (const m of source.matchAll(/"@type"\s*:\s*"Person"[^{}]*?"name"\s*:\s*"([^"]{3,60})"[^{}]*?"jobTitle"\s*:\s*"([^"]{2,60})"/gi)) add(m[1]!, m[2]!, `${m[1]} - ${m[2]}`);
  const text = clean(source);
  for (const line of text.split('\n').map(l => l.trim()).filter(l => l && l.length < 140)) {
    let m = new RegExp(`^${NAME}\\s*(?:,|-|–|—|\\|)\\s*(${ROLE}(?:\\s+(?:&|and)\\s+${ROLE})?)\\b`, 'i').exec(line);
    if (m) { add(m[1]!, m[2]!, line); continue; }
    m = new RegExp(`^(${ROLE})\\s*(?::|-|–|—|\\|)\\s*${NAME}\\s*$`, 'i').exec(line);
    if (m) add(m[2]!, m[1]!, line);
  }
  return [...found.values()].slice(0, limit);
}
