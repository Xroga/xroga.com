// The only module that imports Puppeteer. It connects through ExtensionTransport (chrome.debugger) and
// hands out the page whose frame manager tracks frames, out-of-process iframes included.
import { logAgentInput } from './cdp-session';
import { openForAgent } from './page-lock';
import { connect, ExtensionTransport } from 'puppeteer-core/internal/puppeteer-core-browser.js';
import type { KeyInput, PageEvent, ProtocolType } from 'puppeteer-core/internal/puppeteer-core-browser.js';
import type { Browser } from 'puppeteer-core/internal/api/Browser.js';
import type { Frame } from 'puppeteer-core/internal/api/Frame.js';
import type { Page } from 'puppeteer-core/internal/api/Page.js';
import { _keyDefinitions } from 'puppeteer-core/internal/common/USKeyboardLayout.js';

export type { Browser, Frame, KeyInput, Page, PageEvent };

/** Whether Puppeteer's US layout has a key of this name (or for this character). */
export function isKnownKey(key: string): key is KeyInput {
  return Object.prototype.hasOwnProperty.call(_keyDefinitions, key);
}

export interface PuppeteerConnection {
  tabId: number;
  browser: Browser;
  page: Page;
}

export async function connectTab(tabId: number): Promise<PuppeteerConnection> {
  const transport = await ExtensionTransport.connectTab(tabId);
  // Puppeteer's keyboard sends its key events through this transport, not through sendRaw: they are logged here as the agent's, like every other input.
  const send = typeof transport.send === 'function' ? transport.send.bind(transport) : undefined;
  if (send) transport.send = (message: string) => {
    try {
      const m = JSON.parse(message) as { method?: unknown; params?: unknown };
      if (typeof m.method === 'string' && m.method.startsWith('Input.')) {
        logAgentInput(tabId, m.method, (m.params ?? {}) as Record<string, unknown>);
        setTimeout(openForAgent(tabId), 250);
      }
    } catch {
      /* not JSON: nothing to log */
    }
    return send(message);
  };
  // Puppeteer lets go of the debugger without waiting: on a tab that has already closed that is an uncaught error.
  const close = typeof transport.close === 'function' ? transport.close.bind(transport) : undefined;
  if (close && typeof chrome !== 'undefined') transport.close = () => {
    const detach = chrome.debugger.detach;
    const quiet = (target: chrome.debugger.Debuggee) =>
      Promise.resolve((detach as (t: chrome.debugger.Debuggee) => Promise<void>).call(chrome.debugger, target)).catch(() => undefined);
    chrome.debugger.detach = quiet as typeof detach;
    try {
      close();
    } finally {
      chrome.debugger.detach = detach;
    }
  };
  // The debugger is attached from here on: any failure detaches it again, or the tab could not be attached later.
  let browser: Browser | undefined;
  try {
    browser = await connect({ transport, defaultViewport: null, protocol: 'cdp' as ProtocolType });
    const [page] = await browser.pages();
    if (!page) throw new Error(`No page target for tab ${tabId}`);
    return { tabId, browser, page };
  } catch (error) {
    // Disconnecting closes the transport; without a browser, the transport is closed directly.
    if (browser) await browser.disconnect().catch(() => transport.close());
    else transport.close();
    throw error;
  }
}

export async function disconnectTab(connection: PuppeteerConnection): Promise<void> {
  // Disconnecting closes the transport, which detaches the debugger.
  await connection.browser.disconnect();
}
