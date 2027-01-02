// The one list of tools a run is offered: the main agent, every parallel worker and the acceptance runs all take it from here. Two hand-kept copies drifted apart: workers
// had no Python, site scan, repositories or connected apps (found 2026-12-25).
// run_script_console is left out on purpose: painted editors are drawn on with the mouse, never by script (founder's rule, commit 4bc9a8971).
import type { AgentTool } from '@src/agent/tools';
import { BATCH_TOOL, SUBMIT_EACH_TOOL } from '@src/agent/batch-plan';
import { BROWSER_DATA_TOOL } from '@src/agent/browser-data';
import { CALCULATE_TOOL } from '@src/agent/calculate';
import { COMPOSE_TOOL } from '@src/agent/compose-spec';
import { CONFIRM_DOWNLOAD_TOOL } from '@src/agent/confirm-download';
import { CONTACTS_TOOL } from '@src/agent/contacts';
import { CONVERT_TOOL } from '@src/agent/convert-spec';
import { DATA_OPS_TOOL } from '@src/agent/data-ops';
import { RECORD_DEMO_TOOL } from '@src/agent/demo-tool';
import { MAKE_DOCUMENT_TOOL } from '@src/agent/document-tool';
import { EXPORT_WORKFLOW_TOOL } from '@src/agent/export-workflow-tool';
import { READ_FILE_TOOL } from '@src/agent/file-format';
import { FREE_TIMES_TOOL } from '@src/agent/free-times';
import { WRITE_GRID_TOOL } from '@src/agent/grid-write';
import { HUNT_TOOL } from '@src/agent/hunt-job';
import { CONVERT_IMAGE_TOOL } from '@src/agent/image-spec';
import { JOB_ALERTS_TOOL } from '@src/agent/job-alerts';
import { KNOWLEDGE_TOOL } from '@src/agent/knowledge-store';
import { KNOWN_SITES_TOOL } from '@src/agent/known-sites';
import { SITE_LOCATION_TOOL } from '@src/agent/site-location';
import { LEADS_TOOL } from '@src/agent/leads';
import { LIGHTHOUSE_TOOL } from '@src/agent/lighthouse-tool';
import { MACRO_TOOL } from '@src/agent/macro-tool';
import { MCP_TOOL } from '@src/agent/mcp-client';
import { MEDIA_TOOL } from '@src/agent/media-tool';
import { MEMORY_TOOL } from '@src/agent/memory';
import { MENU_PATH_TOOL } from '@src/agent/menu-path';
import { OPPORTUNITIES_TOOL } from '@src/agent/opportunities';
import { OUTREACH_TOOL } from '@src/agent/outreach';
import { PAGE_CHANGES_TOOL } from '@src/agent/page-changes';
import { READ_PDF_TOOL } from '@src/agent/pdf-format';
import { BUSINESSES_TOOL, HIRING_TOOL } from '@src/agent/prospects';
import { DOMAIN_CHECK_TOOL } from '@src/agent/domain-check';
import { VERIFY_EMAILS_TOOL } from '@src/agent/verify-emails';
import { RUN_CODE_TOOL } from '@src/agent/ptc';
import { PYTHON_REPL_TOOL } from '@src/agent/python-repl';
import { RECORD_SCREEN_TOOL } from '@src/agent/record-tool';
import { SHEET_GUARD_TOOL } from '@src/agent/sheet-guard';
import { READ_SHEET_TOOL } from '@src/agent/sheet-read';
import { SHEETS_REQUESTS_TOOL } from '@src/agent/sheets-requests';
import { SITE_ACTION_TOOL } from '@src/agent/site-actions';
import { SITE_MAP_TOOL } from '@src/agent/site-map';
import { SITE_SCAN_TOOL } from '@src/agent/site-scan';
import { FIND_SKILL_TOOL, READ_SKILL_TOOL } from '@src/agent/skill-catalog';
import { DELEGATE_TOOL } from '@src/agent/subagents';
import { TABLE_TOOL } from '@src/agent/table-store';
import { PLAN_TOOL } from '@src/agent/task-plan';
import { TRANSCRIBE_TOOL, CHAPTERS_TOOL } from '@src/agent/transcript-format';
import { SAVE_SKILL_TOOL } from '@src/agent/user-skills';
import { WEBMCP_TOOL } from '@src/agent/webmcp';
import { EDIT_XLSX_TOOL } from '@src/agent/xlsx-edit';
import { HTTP_GET_TOOL, REPO_RUN_TOOL, CHANGE_REPO_TOOL, PLUGIN_TOOLS, PLUGIN_CHAIN_TOOL, PLUGIN_CONNECT_TOOL } from '@src/xroga/plugins';
import { PARALLEL_TOOLS, PIPELINE_TOOLS } from './parallel-workers';

/** Work done by the extension itself. */
export const OWN_TOOLS: readonly AgentTool[] = [
  DELEGATE_TOOL, HUNT_TOOL, RUN_CODE_TOOL, OPPORTUNITIES_TOOL, CONTACTS_TOOL, LEADS_TOOL, OUTREACH_TOOL, JOB_ALERTS_TOOL, BUSINESSES_TOOL, HIRING_TOOL, DOMAIN_CHECK_TOOL, VERIFY_EMAILS_TOOL,
  BATCH_TOOL, SUBMIT_EACH_TOOL, MENU_PATH_TOOL, WRITE_GRID_TOOL, READ_SHEET_TOOL, SITE_ACTION_TOOL, PLAN_TOOL, RECORD_DEMO_TOOL,
  EXPORT_WORKFLOW_TOOL, MCP_TOOL, KNOWLEDGE_TOOL, KNOWN_SITES_TOOL, SITE_LOCATION_TOOL, PAGE_CHANGES_TOOL, FREE_TIMES_TOOL, CALCULATE_TOOL, DATA_OPS_TOOL,
  SHEETS_REQUESTS_TOOL, SHEET_GUARD_TOOL, MACRO_TOOL, BROWSER_DATA_TOOL, FIND_SKILL_TOOL, READ_SKILL_TOOL, SAVE_SKILL_TOOL, READ_PDF_TOOL,
  READ_FILE_TOOL, SITE_MAP_TOOL, TRANSCRIBE_TOOL, CHAPTERS_TOOL, MEDIA_TOOL, COMPOSE_TOOL, CONVERT_TOOL, RECORD_SCREEN_TOOL, MAKE_DOCUMENT_TOOL,
  EDIT_XLSX_TOOL, CONVERT_IMAGE_TOOL, TABLE_TOOL, WEBMCP_TOOL, CONFIRM_DOWNLOAD_TOOL,
];

/** Work that goes through the signed-in Xroga account. */
export const SERVER_TOOLS: readonly AgentTool[] = [
  HTTP_GET_TOOL, SITE_SCAN_TOOL, MEMORY_TOOL, LIGHTHOUSE_TOOL, REPO_RUN_TOOL, CHANGE_REPO_TOOL, PYTHON_REPL_TOOL,
];

/** The apps the person connected. */
export const APP_TOOLS: readonly AgentTool[] = [...PLUGIN_TOOLS, PLUGIN_CHAIN_TOOL, PLUGIN_CONNECT_TOOL];

/** A worker has every tool of the main agent, helpers of its own included, and hands items on to the tasks beside it. */
export function productTools(run: { worker?: boolean; server?: boolean; apps?: boolean }): AgentTool[] {
  return [...OWN_TOOLS, ...(run.server ? SERVER_TOOLS : []), ...(run.apps ? APP_TOOLS : []), ...PARALLEL_TOOLS, ...(run.worker ? PIPELINE_TOOLS : [])];
}
