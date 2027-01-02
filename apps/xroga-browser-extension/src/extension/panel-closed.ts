import type { PanelConnection, RunManager } from './run-manager';

/**
 * Closed, not merely reloading or moved to another tab: after a moment no side panel exists at all. A panel whose tab is gone
 * was taken away with the tab (the agent closing its own page, a window closing), which is not the person closing Xroga.
 */
export async function pauseIfClosed(manager: Pick<RunManager, 'panelClosed'>, connection: Pick<PanelConnection, 'tabId'>, wait = 1_500): Promise<boolean> {
  await new Promise(resolve => setTimeout(resolve, wait));
  const open = await chrome.runtime.getContexts?.({ contextTypes: ['SIDE_PANEL' as chrome.runtime.ContextType] }).catch(() => undefined);
  if (!open || open.length) return false;
  if (connection.tabId !== null && !(await chrome.tabs.get(connection.tabId).then(() => true, () => false))) return false;
  await manager.panelClosed();
  return true;
}
