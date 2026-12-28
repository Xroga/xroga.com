import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allows } from '@src/browser-control/core/url-policy';
import { CONNECT_SRC, extensionPagesPolicy } from '../extension-csp';

describe("the extension's own security policy", () => {
  it('lets the background readers reach any public site, and still runs no outside script', () => {
    const policy = extensionPagesPolicy('https://xroga.com');
    expect(policy).toMatch(/connect-src [^;]*\bhttps:(?!\/)[^;]*\bhttp:(?!\/)/);
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval';");
  });

  it('is the same in the test build, so a live test cannot pass on a request the product refuses', () => {
    const config = readFileSync(resolve(import.meta.dirname, '../../../wxt.config.ts'), 'utf8');
    expect(config.match(/connect-src(?! 'none')/g)).toBeNull();
    expect(config).toContain('${CONNECT_SRC}');
    expect(config).toContain('extensionPagesPolicy(workspaceOrigin)');
    expect(CONNECT_SRC).not.toMatch(/\*/);
  });

  it("the readers stay off the person's own computer and network", () => {
    const open = (url: string) => allows({ allow: [], deny: [], publicHttps: true, blocked: ['no.test'] }, url);
    for (const url of ['http://192.168.1.1/', 'http://localhost:3000/', 'http://127.0.0.1/', 'http://[::1]/', 'http://router/', 'https://no.test/x']) expect(open(url)).toBe(false);
    for (const url of ['https://community.shopify.com/search.json?q=x', 'http://small-shop.co.uk/contact']) expect(open(url)).toBe(true);
  });
});
