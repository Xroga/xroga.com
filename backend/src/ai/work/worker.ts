/** Runs the work a reply asked for beside the server, so a very long calculation holds up nobody and can be stopped. */
import { parentPort, workerData } from 'node:worker_threads';
import { runWorkTool } from './tools.js';

parentPort!.postMessage({ index: -1 });
for (const [index, job] of (workerData as { jobs: Array<{ tool: string; args: Record<string, unknown> }> }).jobs.entries()) {
  try { parentPort!.postMessage({ index, text: runWorkTool(job.tool, job.args) }); }
  catch (error) { parentPort!.postMessage({ index, error: (error instanceof Error ? error.message : String(error)).slice(0, 1_500) }); }
}
