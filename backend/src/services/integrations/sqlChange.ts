/**
 * A connected database is asked through one tool, such as RUN_SQL_QUERY, and its name says "query" whether the SQL looks or
 * deletes. So the SQL itself decides: a statement that changes something is never a read, and goes through the approval of a
 * change. (Idea of the Supabase MCP server's destructive SQL check, Apache-2.0; written here.) A SELECT that calls a
 * function which changes data cannot be seen from its text, so the database is asked to refuse it (`lookOnly`).
 */
const NAMED = /sql|quer(?:y|ies)|statement|command|script/i;
const KIND = String.raw`(?:(?:or\s+replace|global|local|temp|temporary|unlogged|unique|materialized|recursive|foreign|event|constraint)\s+)*(?:table|view|index|schema|database|function|procedure|trigger|type|domain|sequence|extension|policy|role|user|group|publication|subscription|server|rule|aggregate|operator|cast|column|system|default|warehouse|stage|pipe|task|stream|dataset|collection|keyspace|dictionary|statistics|owned|text\s+search|access\s+method|tablespace|language|collation|conversion)\b`;
/** Unmistakably SQL, so it counts in any field a search or a query can be written in. */
const CHANGES = new RegExp(String.raw`^(?:insert\s+into|merge\s+into|replace\s+into|update\s+(?:only\s+)?[\w".$` + '`' + String.raw`]+(?:\s*\*)?(?:\s+(?:as\s+)?\w+)?\s+set\b|delete\s+from|truncate\s+(?:table\s+)?[\w".]+\s*(?:,|$|cascade|restart)|(?:drop|alter|create)\s+${KIND}|(?:grant|revoke)\s+(?:all|select|insert|update|delete|usage|execute)\b|do\s+(?:language\s+\w+\s+)?\$|call\s+[\w".]+\s*\(|refresh\s+materialized|import\s+foreign|reassign\s+owned)`, 'i');
/** Words that also begin an ordinary sentence. They count where the tool or the field says that it takes SQL. */
const IN_SQL = /^(?:truncate|drop|alter|create|update|grant|revoke|do|call|execute|copy\s+[^;]*?\bfrom|vacuum|reindex|cluster|comment\s+on|security\s+label|lock|undrop|put|unload|optimize|attach|detach|discard)\b/i;
const INSIDE = /\b(?:insert\s+into|merge\s+into|delete\s+from|update\s+(?:only\s+)?[\w".]+(?:\s+(?:as\s+)?\w+)?\s+set)\b/i;

type Reading = { backslash: boolean; nested: boolean; hash: boolean; carriage?: boolean };

/** One pass over the text: comments go, quoted text is emptied. What is never closed stays, so nothing can be hidden behind it. */
function outside(sql: string, { backslash, nested, hash, carriage }: Reading): string {
  const lastTag = new Map<string, number>();
  for (const tag of sql.matchAll(/\$\w*(?=\$)/g)) lastTag.set(tag[0] + '$', tag.index);
  const lastClose = sql.lastIndexOf('*/');
  const open = new Set<string>();
  const out: string[] = [];
  const token = /'|"|--|\/\*|#|\$\w*\$/g;
  let from = 0;
  for (let hit = token.exec(sql); hit; hit = token.exec(sql)) {
    const start = hit.index, mark = hit[0];
    let end = -1;
    let instead = ' ';
    if (mark === '--' || mark === '#') {
      if (mark === '#' && !hash) continue;
      const line = sql.slice(start).search(carriage ? /[\r\n]/ : /\n/);
      end = line < 0 ? sql.length : start + line;
    } else if (mark === '/*') {
      if (lastClose < start || open.has(mark)) continue;
      if (!nested) end = sql.indexOf('*/', start + 2) + 2;
      else {
        const edge = /\/\*|\*\//g;
        edge.lastIndex = start + 2;
        let depth = 1;
        for (let at = edge.exec(sql); at && depth; at = depth ? edge.exec(sql) : null) { depth += at[0] === '/*' ? 1 : -1; if (!depth) end = edge.lastIndex; }
      }
      if (end < start + 4) { open.add(mark); continue; }
    } else if (mark[0] === '$') {
      if ((lastTag.get(mark) ?? -1) < start + mark.length) continue;
      end = sql.indexOf(mark, start + mark.length) + mark.length;
      instead = '$$ $$';
    } else {
      if (open.has(mark)) continue;
      let at = start + 1;
      while (at < sql.length && sql[at] !== mark) at += backslash && sql[at] === '\\' ? 2 : 1;
      if (at >= sql.length) { open.add(mark); continue; }
      end = at + 1;
      // A quoted name needs no space around it: truncate"films" empties the table.
      instead = mark === '"' ? `${/\w/.test(sql[start - 1] ?? '') ? ' ' : ''}x${/\w/.test(sql[end] ?? '') ? ' ' : ''}` : "''";
    }
    out.push(sql.slice(from, start), instead);
    from = end;
    token.lastIndex = end;
  }
  out.push(sql.slice(from));
  return out.join('');
}

/**
 * The statements of an SQL text. Whether a backslash hides a quote, a comment can stand in a comment, # begins one, or a
 * carriage return alone ends one depends on the database, so the text is read each way and a change in any reading counts.
 */
function statements(sql: string): string[] {
  // MySQL runs what stands in a comment that begins with an exclamation mark.
  const text = sql.replace(/\/\*!\d*/g, ' ; ');
  const readings: Reading[] = [{ backslash: false, nested: false, hash: false }, { backslash: false, nested: true, hash: false },
    { backslash: true, nested: true, hash: false }, { backslash: true, nested: false, hash: true }];
  const all = /\r(?!\n)/.test(text) ? readings.flatMap((reading) => [reading, { ...reading, carriage: true }]) : readings;
  return [...new Set(all.map((reading) => outside(text, reading)))].flatMap((plain) => plain.split(';'))
    .map((one) => one.replace(/^(?:[\s(]|\*\/)+/, '')).filter(Boolean);
}

export function changesData(sql: string, surelySql = true): boolean {
  return statements(sql).some((one) => {
    const body = one.replace(/^explain\s*(?:\([^)]*\)|(?:(?:analy[sz]e|verbose)\s+)*)\s*/i, '');
    // A plan is only shown; with ANALYZE the statement really runs.
    if (body !== one && !/^explain\b[^;]*?\banaly[sz]e\b/i.test(one)) return false;
    return CHANGES.test(body) || (surelySql && IN_SQL.test(body)) || (/^(?:with|prepare)\b/i.test(body) && INSIDE.test(body)) || /^select\b[^;]*?\binto\s+(?:temp\w*\s+|unlogged\s+)?(?:table\s+)?[\w".]+\s+from\b/i.test(body);
  });
}

/** A tool that takes SQL can be used for a change although its name says it reads. */
export function takesSql(tool: { slug: string; inputSchema?: Record<string, unknown> }): boolean {
  return /(?:^|_)SQL(?:_|$)/i.test(tool.slug) || Object.keys((tool.inputSchema?.properties as Record<string, unknown> | undefined) ?? {}).some((name) => /(?:^|_)sql(?:_|$)/i.test(name));
}

/** Whether what a tool is given holds SQL that changes something. Only fields that are meant for a query are read. */
export function argumentsChangeData(slug: string, value: unknown): boolean {
  const sqlTool = takesSql({ slug });
  const look = (one: unknown, field: string, depth: number): boolean => {
    if (typeof one === 'string') return NAMED.test(field) && changesData(one, sqlTool || /sql/i.test(field));
    if (!one || typeof one !== 'object') return false;
    if (depth > 12) return true;
    return Array.isArray(one) ? one.some((item) => look(item, field, depth + 1))
      : Object.entries(one).some(([key, item]) => look(item, NAMED.test(field) ? `${field}.${key}` : key, depth + 1));
  };
  return look(value, '', 0);
}

/** A read is sent with the tool's own look-only switch on, where it has one. Then the database itself refuses a change, also
 * one that is hidden in a function, and the refusal says so. */
export function lookOnly(tool: { inputSchema?: Record<string, unknown> }, args: Record<string, unknown>): Record<string, unknown> {
  const field = (tool.inputSchema?.properties as Record<string, { type?: unknown } | undefined> | undefined)?.read_only;
  return field?.type === 'boolean' && takesQuery(args) ? { ...args, read_only: true } : args;
}
const takesQuery = (args: Record<string, unknown>) => Object.entries(args).some(([key, value]) => typeof value === 'string' && NAMED.test(key));

/** The risk of one exact call: the tool's own class, unless what it is given changes data. */
export const riskOfCall = <T extends string>(risk: T, slug: string, args: unknown): T | 'destructive' => (risk === 'read' && argumentsChangeData(slug, args) ? 'destructive' : risk);

/** The risk of a call the person asked for as a change. SQL such as SELECT archive_old() changes data through a function, which its
 * text does not show. It was turned away as "only a read"; now it asks the person, as every change of this kind does. */
export const riskOfChange = <T extends string>(risk: T, tool: { slug: string; inputSchema?: Record<string, unknown> }, args: Record<string, unknown>): T | 'destructive' =>
  (risk === 'read' && takesSql(tool) && takesQuery(args) ? 'destructive' : riskOfCall(risk, tool.slug, args));
