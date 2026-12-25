// What fills a model request, by part, in characters: the system prompt, the tool list, and the messages by role, with the
// largest tool results named. Sizes and tool names only, never content, so it can be logged on every turn and read afterwards
// to see why a request is large (a page outline, a long search list, the tool catalogue, an image).

export interface RequestShape {
  total: number;
  system: number;
  tools: number;
  toolCount: number;
  user: number;
  assistant: number;
  results: number;
  images: number;
  /** The largest tool results, as `name:chars`, biggest first. */
  biggest: string[];
}

type Part = { type?: string; text?: string; toolName?: string; image?: unknown; data?: unknown };
type Message = { role?: string; content?: unknown; parts?: Part[] };
type Tool = { name?: string; description?: string; parameters?: unknown };

const size = (v: unknown): number => (typeof v === 'string' ? v.length : v === undefined ? 0 : JSON.stringify(v).length);

export function requestShape(system: string, tools: readonly Tool[], messages: readonly Message[], top = 5): RequestShape {
  const shape: RequestShape = { total: 0, system: system.length, tools: 0, toolCount: tools.length, user: 0, assistant: 0, results: 0, images: 0, biggest: [] };
  shape.tools = size(tools.map(t => [t.name, t.description, t.parameters]));
  const results: Array<[string, number]> = [];
  for (const m of messages) {
    const parts: Part[] = Array.isArray(m.parts) ? m.parts : typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? (m.content as Part[]) : [];
    for (const p of parts) {
      if (p.type === 'image' || p.type === 'image_url' || p.image !== undefined) { shape.images++; continue; }
      const n = size(p.text ?? p.data ?? '');
      if (m.role === 'tool' || p.type === 'tool-result') { shape.results += n; results.push([p.toolName ?? 'tool', n]); }
      else if (m.role === 'assistant') shape.assistant += n + size((p as { input?: unknown }).input);
      else shape.user += n;
    }
  }
  shape.biggest = results.sort((a, b) => b[1] - a[1]).slice(0, top).map(([name, n]) => `${name}:${n}`);
  shape.total = shape.system + shape.tools + shape.user + shape.assistant + shape.results;
  return shape;
}
