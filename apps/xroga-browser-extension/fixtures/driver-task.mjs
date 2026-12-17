// Gives the extension panel one task about a given tab and records what the panel shows until it settles. It never clicks Allow or Deny: approvals stay with the person.
// Usage: node driver-task.mjs <extension id> <url pattern of the target tab> <task file> <log file> [max minutes]
import { createRequire } from 'node:module';
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const [id, pattern, taskFile, logFile, maxMin = '15'] = process.argv.slice(2);
const task = readFileSync(taskFile, 'utf8').trim();
const log = line => appendFileSync(logFile, line + '\n');
writeFileSync(logFile, '');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const panel = context.pages().find(p => p.url().includes(id + '/sidepanel.html'));
if (!panel) throw new Error('panel page not open');
const target = context.pages().find(p => p.url().includes(pattern));
if (!target) throw new Error('target tab not open');
await target.bringToFront();
const tabId = await panel.evaluate(async pat => { const tabs = await chrome.tabs.query({}); return tabs.find(t => (t.url || '').includes(pat))?.id; }, pattern);
log('target tab id ' + tabId);
// The panel is a tab here, so point its notion of the current tab at the target page.
await panel.evaluate(tid => { const orig = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async q => (q && q.active ? [await chrome.tabs.get(tid)] : orig(q)); }, tabId);
await panel.getByRole('button', { name: 'New chat' }).click().catch(() => {});
await panel.waitForTimeout(800);
const box = panel.locator('textarea');
await box.fill(task);
await panel.getByRole('button', { name: 'Send' }).click();
log('sent: ' + task.slice(0, 120));
let last = '';
let stable = 0;
const end = Date.now() + Number(maxMin) * 60000;
while (Date.now() < end) {
  await panel.waitForTimeout(10000);
  const text = await panel.innerText('body');
  if (text !== last) { log('--- ' + new Date().toISOString() + '\n' + text.slice(-3500)); last = text; stable = 0; } else stable++;
  const busy = await panel.getByRole('button', { name: /stop/i }).count();
  if (!busy && stable >= 3) break;
}
await panel.screenshot({ path: logFile.replace(/\.log$/, '') + '-panel.png' });
await target.screenshot({ path: logFile.replace(/\.log$/, '') + '-target.png' });
log('DONE');
await browser.close();
