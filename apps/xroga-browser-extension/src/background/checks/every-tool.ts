// Every tool the extension owns, called once through the real panel, run manager and loop in real Chrome. A tool can be defined, listed and unit-tested and still not be connected;
// this finds that, because the only way to pass is for the call to reach its code and come back with a result.
import { ON_DEMAND_TOOLS } from '@src/agent/capability-router';
import { OWN_TOOLS } from '@src/extension/product-tools';
import { activeBranch, listConversations } from '@src/store/conversations';
import { settingsStorage } from '@src/store/settings';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

const FIXTURES = 'http://localhost:8787';
const at = (page: string) => `${FIXTURE_ORIGIN}/${page}`;
type Call = [name: string, input: Record<string, unknown>];

const CALLS: Call[] = [
  ['snapshot', {}], ['find', { role: 'button' }], ['read', { format: 'markdown' }], ['extract_rows', {}], ['form_model', {}],
  ['click', { target: { role: 'button', name: 'Add a row' } }], ['hover', { target: { role: 'button', name: 'Add a row' } }], ['press', { keys: 'Tab' }],
  ['scroll', { to: 'bottom' }], ['wait', { ms: 50 }], ['emulate', { reset: true }], ['audit_page', {}], ['diagnostics', { kind: 'console' }], ['tabs', { action: 'list' }],
  ['find_color', { color: '#ffffff' }], ['parse_screen', {}], ['ocr', {}], ['page_changes', { action: 'check' }], ['webmcp', { action: 'list' }],
  ['plan', { action: 'set', milestones: [{ id: 'a', title: 'Call every tool', basis: 'asked' }] }],
  ['calculate', { expressions: [{ name: 'sum', expr: '2+3*4' }] }],
  ['data_ops', { rows: [{ a: 1 }, { a: 1 }, { a: 2 }], steps: [{ op: 'dedupe' }] }],
  ['table', { action: 'create', name: 'every-tool', rows: [{ a: 1 }, { a: 2 }] }], ['table', { action: 'drop', name: 'every-tool' }],
  ['find_free_times', { participants: [{ timeZone: 'Asia/Karachi' }, { timeZone: 'Europe/London' }], from: '2027-01-04', to: '2027-01-05', minutes: 30 }],
  ['sheets_requests', { sheetId: 0, operations: [{ op: 'freeze', rows: 1 }] }],
  ['macro', { action: 'list' }], ['browser_data', { action: 'tabs_all' }], ['knowledge', { action: 'add', title: 'every-tool', text: 'The blue door opens at nine.' }],
  ['knowledge', { action: 'search', query: 'blue door' }], ['known_sites', { action: 'search', query: 'wikipedia' }], ['site_location', { action: 'list' }], ['mcp', { action: 'servers' }],
  ['find_skill', { query: 'cold email outreach' }], ['read_skill', { id: 'split-work-across-specialist-workers' }],
  ['save_skill', { name: 'Every tool check', description: 'Used by the every-tool check only', body: 'Open the page, then read it.' }],
  ['read_pdf', { url: at('sample-report.pdf') }], ['read_file', { url: at('c-api.json') }], ['site_map', { url: FIXTURE_ORIGIN }],
  ['make_document', { format: 'xlsx', filename: 'every-tool.xlsx', sheets: [{ name: 'S', rows: [['a', 'b'], [1, 2]] }] }], ['save_page_pdf', { filename: 'every-tool.pdf' }],
  ['save_file', { filename: 'every-tool.txt', content: 'hello', mimeType: 'text/plain' }], ['confirm_download', { waitSeconds: 1 }],
  ['run_code', { code: 'return 6 * 7;' }], ['chapters', { chapters: [{ time: 0, title: 'Start' }, { time: 30, title: 'Middle' }, { time: 60, title: 'End' }], duration: 90 }],
  ['compose_video', { help: 'spec' }], ['record_screen', { action: 'status' }], ['record_demo', { action: 'list' }], ['export_workflow', { action: 'list' }],
  ['leads', { action: 'save', leads: [{ name: 'Every Tool', company: 'Check Ltd', email: 'hello@every-tool.example', url: 'https://every-tool.example', evidence: 'https://every-tool.example/contact' }] }],
  ['leads', { action: 'list' }], ['outreach', { action: 'due' }], ['job_alerts', { emails: [{ subject: 'New job: Video editor', text: 'Video editor wanted at Check Ltd https://example.com/jobs/1' }] }],
  ['domain_check', { domain: 'example.com' }], ['verify_emails', { emails: ['ann@example.com', 'bob@gmial.com'] }],
  ['batch', { steps: [{ tool: 'snapshot' }, { tool: 'read' }] }], ['parallel_task_status', {}],
  ['find_contacts', { sites: ['https://example.com'] }], ['delegate', { jobs: [{ url: 'https://example.com' }] }],
  ['plan', { action: 'update', id: 'a', status: 'done', note: 'Every tool answered.' }],
];
/** Tools whose proof needs an app, a file or a site of its own: other checks and tests run them. */
const ELSEWHERE: Record<string, string> = {
  screenshot: 'needs a model that sees: canvas checks', hunt_leads: 'live hunts', find_opportunities: 'live hunts', find_businesses: 'live-new-tools', find_hiring: 'live-new-tools', menu_path: 'painted menus',
  write_grid: 'sheet checks', read_sheet: 'sheet checks', sheet_guard: 'sheet checks', site_action: 'needs a listed site', transcribe: 'media', media: 'media', convert_media: 'media',
  edit_xlsx: 'needs an attachment', submit_each: 'needs a form of its own: batch-plan tests', convert_image: 'media', start_parallel_tasks: 'parallel checks', find_image: 'repo-features',
};

defineCheck({
  name: 'every-tool',
  title: 'Every tool answers',
  description: 'Calls every tool once through the real panel and lists any that is not connected.',
  async run() {
    await seedFixtureModel();
    // Every tool's description at once is more than the small window of the other checks.
    await chrome.storage.local.set({ 'nb.providers': [{ ...FIXTURE_PROVIDER, models: [{ name: 'fixture-model', overrides: { contextWindow: 262_144 } }] }] });
    // Act without asking: this check is about what runs, not about the approval cards.
    await settingsStorage.set(s => ({ ...s, defaultMode: 'auto' }));
    await scriptReplies([
      { toolCalls: [{ name: 'load_tools', input: { names: [...new Set(CALLS.map(c => c[0]))] } }] },
      ...CALLS.map(([name, input]) => ({ toolCalls: [{ name, input }] })),
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Every tool was called.' } }] },
      // The end check of the run reads the whole trace; without an answer of its own the fake model would echo all of it, slowly.
      { text: 'COMPLETE' },
    ]);
    const window = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId: window, url: at('c-effects.html'), active: false });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    try {
      await panel(page.id!, 'type-send', { text: 'EVERY-TOOL: call every tool once' });
      const began = Date.now();
      let status = '';
      const until = Date.now() + 100_000;
      while (Date.now() < until) {
        status = (await panel(page.id!, 'read')).status;
        if (status === 'Done') break;
        await sleep(300);
      }
      const conversation = (await listConversations()).find(c => c.title.startsWith('EVERY-TOOL'));
      const results = conversation
        ? (await activeBranch(conversation.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' ? [{ tool: p.toolName, text: p.text, error: !!p.isError }] : [])) : []))
        : [];
      const trail = conversation ? (await activeBranch(conversation.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? [`${Math.round((Date.parse(e.at) - began) / 100) / 10}s ${e.message.parts.flatMap(p => (p.type === 'tool-result' ? [p.toolName] : [])).join('+')}`] : [])) : [];
      const answered = new Set(results.map(r => r.tool));
      const failed = results.filter(r => r.error).map(r => `${r.tool}: ${r.text.slice(0, 260)}`);
      const silent = [...new Set(CALLS.map(c => c[0]))].filter(n => !answered.has(n));
      const uncovered = [...OWN_TOOLS, ...ON_DEMAND_TOOLS].map(t => t.name).filter(n => !CALLS.some(c => c[0] === n) && !ELSEWHERE[n]);
      const asked = (await (await fetch(`${FIXTURES}/__llm/requests`)).json()) as Array<{ tools?: unknown[]; messages?: unknown[] }>;
      const lastAsked = asked.slice(-3).map(r => `${r.tools?.length ?? 0} tools: ${JSON.stringify(r.messages?.slice(-1)).slice(0, 700)}`);
      const report = { status, requests: asked.length, lastAsked: status === 'Done' ? undefined : lastAsked, conversation: conversation?.status, trailEnd: conversation && status !== 'Done' ? (await activeBranch(conversation.id)).slice(-5).map(e => `${Math.round((Date.parse(e.at) - began) / 1000)}s ${JSON.stringify(e).slice(0, 420)}`) : undefined, called: CALLS.length, answered: answered.size, failed, silent, uncovered, trail: trail.join(' | '), last: (await panel(page.id!, 'read')).transcript.slice(-500) };
      if (status !== 'Done' || failed.length || silent.length || uncovered.length) throw new Error(JSON.stringify(report, null, 1));
      return report;
    } finally {
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
      await fetch(`${FIXTURES}/__llm/script`, { method: 'POST', body: JSON.stringify({ replies: [] }) }).catch(() => undefined);
    }
  },
});
