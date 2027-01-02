// The agent's tools: the layer's catalogue as it is, plus the agent's own. One list for every model; `screenshot` is
// offered to vision models only, and page script, devtools and uploads from a path are not in the list at all.
import { argsJsonSchema, isReadOnly, TOOL_SPECS } from '@src/browser-control';
import type { ToolDefinition } from '@src/llm';
import { READ_ATTACHMENT_TOOL } from './attachments';
import { SAVE_FILE_TOOL, SAVE_PDF_TOOL } from './save-file';

export type ToolKind = 'read' | 'wait' | 'mutate' | 'control' | 'state';

export interface AgentTool extends ToolDefinition {
  name: string;
  /** Where it comes from: the layer runs it, or the agent itself. */
  source: 'layer' | 'agent';
  /** The group the tool belongs to. */
  group: 'reading' | 'acting' | 'files' | 'working';
  /** `snapshot` and `done`: a run always has them, even with `disabled`. */
  required?: boolean;
}

/** Tools of the layer the agent never gets: page script, devtools, coordinates and selectors. */
const NOT_OFFERED = new Set(['eval', 'devtools']);

const GROUPS: Record<string, AgentTool['group']> = {
  snapshot: 'reading',
  find: 'reading',
  read: 'reading',
  screenshot: 'reading',
  wait: 'reading',
  click: 'acting',
  set: 'acting',
  type: 'acting',
  press: 'acting',
  navigate: 'acting',
  handle_dialog: 'acting',
  fill_form: 'acting',
  hover: 'acting',
  drag: 'acting',
  canvas: 'acting',
  scroll: 'acting',
  tabs: 'acting',
  ask_user: 'working',
  upload: 'files',
  // Evidence tools the layer has always had but the model never saw: the page's own network, console, pixels and stack; device and network emulation; a page audit; a form's fields; a page's rows.
  diagnostics: 'reading',
  emulate: 'acting',
  audit_page: 'reading',
  form_model: 'reading',
  extract_rows: 'reading',
  // One call for what navigating to a search engine and reading its page took many turns to do.
  web_search: 'reading',
  find_opportunities: 'reading',
  find_contacts: 'reading',
  find_businesses: 'reading',
  find_hiring: 'reading',
  domain_check: 'reading',
  job_alerts: 'reading',
};

/** Parameters the wrapper sets or the session decides, removed from what the model sees. */
const HIDDEN: Record<string, string[]> = {
  '*': ['observe'],
  ask_user: ['timeoutMs', 'intent'],
  // The agent names attached files by id; the wrapper turns them into bytes.
  upload: ['paths', 'attachments'],
  // A point inside a known element is offered only to runs that need it (toolsForRun with pointAt), so the base catalogue stays small.
  click: ['at'],
  drag: ['fromAt', 'toAt'],
};

/** What the model gives `upload` in place of paths or bytes: the ids of files the user attached. */
const ATTACHMENT_IDS = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 20,
  description: 'Ids of files attached to this chat',
};

function withAttachmentIds(schema: unknown): unknown {
  const s = schema as { properties?: Record<string, unknown>; required?: string[] };
  return {
    ...s,
    properties: {
      ...s.properties,
      attachmentIds: ATTACHMENT_IDS,
      paths: { type: 'array', items: { type: 'string' }, description: 'Instead: full path of a file on the user computer, as the user wrote it' },
    },
    required: s.required ?? [],
  };
}

function schemaWithout(schema: unknown, hidden: string[]): unknown {
  const s = { ...(schema as Record<string, unknown>) };
  delete s.$schema;
  if (s.properties && typeof s.properties === 'object') {
    const props = { ...(s.properties as Record<string, unknown>) };
    for (const h of hidden) delete props[h];
    s.properties = props;
    if (Array.isArray(s.required)) s.required = (s.required as string[]).filter(r => !hidden.includes(r));
  }
  return s;
}

const SAFE_INT = 9007199254740991;

/**
 * What the model sees of a tool's schema, without what it can never use: the integer bounds that only restate the language's
 * limits, the target forms for a CSS selector or screen coordinates (the agent is not offered selectors or pixel clicks, and the
 * layer still checks every call against its own full schema), and the timeout, which the layer sets. Every model turn pays for the
 * catalogue, so a smaller schema is a faster turn.
 */
/** The names of a postcondition's fields say what they check; their one-line descriptions only cost tokens. */
function withoutLeafDescriptions(schema: unknown): unknown {
  const s = schema as { properties?: Record<string, Record<string, unknown>> };
  if (!s?.properties) return schema;
  const properties = Object.fromEntries(
    Object.entries(s.properties).map(([name, value]) => [name, Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'description'))]),
  );
  return { ...s, properties };
}

/**
 * The postconditions with a nested query (exists, count) are shown to the model as plain objects: their shape is in one line of the system prompt,
 * and the layer checks every call against its own full schema, so the catalogue does not pay for the nested shape in every action tool.
 */
function looseNested(schema: unknown): unknown {
  const s = schema as { properties?: Record<string, unknown> };
  if (!s?.properties) return schema;
  const properties = { ...s.properties };
  for (const name of ['exists', 'count']) if (name in properties) properties[name] = { type: 'object' };
  return { ...s, properties };
}

export function compactSchema(schema: unknown, tool = ''): unknown {
  const walk = (node: unknown, key = ''): unknown => {
    if (Array.isArray(node)) return node.map(n => walk(n));
    if (!node || typeof node !== 'object') return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if ((k === 'minimum' && v === -SAFE_INT) || (k === 'maximum' && v === SAFE_INT)) continue;
      if (k === 'anyOf' && Array.isArray(v) && key === 'target') {
        const kept = v.filter(variant => {
          const required = (variant as { required?: string[] }).required ?? [];
          return !required.includes('selector') && !(required.includes('x') && required.includes('y'));
        });
        out[k] = kept.length ? kept.map(n => walk(n)) : v.map(n => walk(n));
        continue;
      }
      if (k === 'properties' && v && typeof v === 'object') {
        const props: Record<string, unknown> = {};
        for (const [name, value] of Object.entries(v as Record<string, unknown>)) {
          if (name === 'timeoutMs' && tool !== 'wait') continue;
          props[name] = name === 'expect' ? looseNested(withoutLeafDescriptions(walk(value, name))) : walk(value, name);
        }
        out[k] = props;
        continue;
      }
      out[k] = walk(v, k);
    }
    return out;
  };
  return walk(schema);
}

export const DONE_TOOL: AgentTool = {
  name: 'done',
  source: 'agent',
  group: 'working',
  required: true,
  description:
    'Finish the task and report to the user. outcome "success" only when you have seen the result of every action you took; otherwise "partial" or "failed". The summary is your final answer to the user.',
  parameters: {
    type: 'object',
    properties: {
      outcome: { type: 'string', enum: ['success', 'partial', 'failed'] },
      summary: { type: 'string', description: 'The answer for the user, in Markdown' },
      asked: { type: 'number', description: 'Count asked, 0 if none' },
      delivered: { type: 'number' },
    },
    required: ['outcome', 'summary', 'asked', 'delivered'],
    additionalProperties: false,
  },
};

/** Every tool the agent can have, before switches and capabilities. */
export function allTools(agentTools: AgentTool[] = []): AgentTool[] {
  const layer = TOOL_SPECS.filter(spec => spec.available && !NOT_OFFERED.has(spec.name) && GROUPS[spec.name]).map(
    spec =>
      ({
        name: spec.name,
        source: 'layer',
        group: GROUPS[spec.name],
        required: spec.name === 'snapshot',
        description: spec.description,
        parameters: ((p: unknown) => (spec.name === 'upload' ? withAttachmentIds(p) : p))(
          compactSchema(schemaWithout(argsJsonSchema(spec), [...HIDDEN['*'], ...(HIDDEN[spec.name] ?? [])]), spec.name),
        ),
      }) satisfies AgentTool,
  );
  return [...layer, DONE_TOOL, READ_ATTACHMENT_TOOL, SAVE_FILE_TOOL, SAVE_PDF_TOOL, ...agentTools];
}

/**
 * The tools a run gets: every tool the model can use. The run keeps this list from start to end, so its prompt prefix
 * stays cached; it is checked again at dispatch. `disabled` is for the unit tests and scenario sets, which test that
 * check and keep requests small; the product never passes it.
 */
export function toolsForRun(options: {
  disabled?: readonly string[];
  vision: boolean;
  localScreenshots?: boolean;
  agentTools?: AgentTool[];
  /** Offer click's `at` (fractions inside an element's box), for canvases and editors whose layout the app tells the model. */
  pointAt?: boolean;
}): AgentTool[] {
  const withAt = (t: AgentTool): AgentTool => {
    if (!options.pointAt || (t.name !== 'click' && t.name !== 'drag')) return t;
    const spec = TOOL_SPECS.find(s => s.name === t.name);
    if (!spec) return t;
    return { ...t, parameters: compactSchema(schemaWithout(argsJsonSchema(spec), [...HIDDEN['*']]), t.name) as AgentTool['parameters'] };
  };
  return allTools(options.agentTools)
    .filter(
      t =>
        (t.required || !options.disabled?.includes(t.name)) &&
        (t.name !== 'screenshot' || options.vision || options.localScreenshots) &&
        // Pointer actions on a canvas are offered with the point options: to a model that can see, or to an editor-like task.
        (t.name !== 'canvas' || options.pointAt) &&
        // The recorder is offered through the agent tool record_demo only.
        t.name !== 'demo',
    )
    .map(withAt)
    .map(t =>
      t.name === 'screenshot' && options.localScreenshots && !options.vision
        ? {
            ...t,
            description:
              'Slow, and you cannot see it: it only saves a redacted picture for the person. Use it only when they ask for a picture or a finished result needs picture evidence. Never to read text, headings or links or to find controls: read, find and snapshot are far faster and show you the page.',
          }
        : t,
    );
}

/** The kind of a call, for the execution policy. `tabs select` is ordered as a mutation. */
export function kindOf(tool: string, args: Record<string, unknown>): ToolKind {
  if (tool === 'done' || tool === 'ask_user') return 'control';
  if (tool === 'wait') return 'wait';
  if (tool === 'load_tools' || tool === 'delegate') return 'read';
  // Starting workers opens windows and runs: it is fenced like other effects. Reading their status is a read.
  if (tool === 'parallel_task_status') return 'read';
  // A batch may contain writes: it is fenced like one, and its steps are checked and recorded one by one.
  if (tool === 'batch' || tool === 'submit_each' || tool === 'run_code' || tool === 'run_script_console' || tool === 'menu_path' || tool === 'write_grid' || tool === 'site_action') return 'mutate';
  if (tool === 'start_parallel_tasks') return 'mutate';
  if (tool === 'plan') return 'read';
  // searches of public sources change no page: classed as changes they asked in Ask mode and skipped the calls sent beside them
  if (tool === 'outreach') return 'read';
  // a long hunt reads public places and saves each lead on this device as it goes: a read, so a message the person sends cuts it short instead of waiting for it
  if (tool === 'hunt_leads' || tool === 'find_opportunities' || tool === 'find_contacts' || tool === 'find_businesses' || tool === 'find_hiring' || tool === 'job_alerts' || tool === 'calculate' || tool === 'domain_check' || tool === 'verify_emails') return 'read';
  // the lead book is kept on this device: looking things up and writing them down read no page; deleting asks, the CSV saves a file
  if (tool === 'leads') return args.action === 'remove' ? 'mutate' : args.action === 'csv' ? 'state' : 'read';
  if (tool === 'browser_data') return ['history_search', 'bookmarks_search', 'tabs_all', 'tabs_duplicates', 'downloads_list'].includes(String(args.action)) ? 'read' : 'mutate';
  if (tool === 'save_file' || tool === 'save_page_pdf' || tool === 'convert_media') return 'state';
  // starting and stopping a recording changes no page; stopping saves a file, starting and status do not
  // the named tables are held on this device and touch no page
  if (tool === 'table') return 'read';
  // an export only reads what is kept on this device and returns text; saving a file is save_file
  if (tool === 'export_workflow') return 'read';
  // a remote MCP server: listing reads; a call sends arguments out and add/remove change the list, so they are effects behind the approval gate
  // repositories are the person's own data on this device: reading and keeping change no page; deleting one asks
  if (tool === 'knowledge') return args.action === 'remove' ? 'mutate' : 'read';
  // the address book: looking up and opening an entry read; adding or removing one changes what the agent will trust later, so they ask
  if (tool === 'known_sites') return args.action === 'add' || args.action === 'remove' ? 'mutate' : 'read';
  // the person saved the servers themselves; switching one site for the length of a task changes nothing on any site
  if (tool === 'site_location') return 'read';
  // looking at a page again and keeping its text on this computer changes nothing on any site
  if (tool === 'page_changes') return 'read';
  if (tool === 'mcp') return args.action === 'servers' || args.action === 'tools' ? 'read' : 'mutate';
  // making a document writes a file in Downloads, after the person agrees
  if (tool === 'make_document' || tool === 'edit_xlsx' || tool === 'convert_image') return 'state';
  if (tool === 'record_screen') return args.action === 'stop' ? 'state' : 'read';
  // a preview of a video makes no file; making it saves one
  if (tool === 'compose_video') return Array.isArray(args.preview) ? 'read' : 'state';
  // the readers of files and sites change nothing; webmcp lists are reads, and a call to a page's own tool may change data
  if (tool === 'read_pdf' || tool === 'read_file' || tool === 'site_map' || tool === 'transcribe' || tool === 'media' || tool === 'chapters') return 'read';
  if (tool === 'webmcp') return args.action === 'call' ? 'mutate' : 'read';
  if (tool === 'read_sheet' || tool === 'read_attachment' || tool === 'find_color' || tool === 'find_skill' || tool === 'read_skill' || tool === 'confirm_download' || tool === 'plugin_search' || tool === 'plugin_action_search' || tool === 'http_get' || tool === 'site_scan' || tool === 'memory' || tool === 'lighthouse' || tool === 'plugin_connect' || tool === 'run_repository' || tool === 'python_repl' || tool === 'change_repository') return 'read';
  // An approved connected read can transmit private arguments. Fence it like a dispatched effect on recovery.
  if (tool === 'plugin_read' || tool === 'plugin_chain') return 'mutate';
  if (tool === 'tabs') return args.action === 'list' ? 'read' : 'mutate';
  const spec = TOOL_SPECS.find(s => s.name === tool);
  if (!spec) return 'mutate';
  return isReadOnly(spec, args) ? 'read' : 'mutate';
}

/** Page actions that create verification debt. */
export const PAGE_ACTIONS = new Set([
  'click',
  'set',
  'fill_form',
  'type',
  'press',
  'hover',
  'drag',
  'canvas',
  'scroll',
  'navigate',
  'handle_dialog',
  'upload',
]);
