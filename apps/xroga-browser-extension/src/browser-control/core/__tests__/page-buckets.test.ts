import { describe, expect, it } from 'vitest';
import { DiagnosticsLog, pageBuckets } from '../diagnostics';

describe('pageBuckets', () => {
  it('says what to do before any page was seen', () => {
    expect(pageBuckets(new DiagnosticsLog())[0]).toMatch(/no page load/);
  });
  it('puts each request and console problem under the page it happened in', () => {
    const log = new DiagnosticsLog();
    const t = Date.now();
    log.net.push({ method: 'GET', url: 'https://a.test/', type: 'Document', status: 200, at: t - 5000 });
    log.net.push({ method: 'GET', url: 'https://a.test/api/x', type: 'XHR', status: 500, at: t - 4000 });
    log.console.push({ level: 'error', text: 'boom', at: t - 3900 });
    log.net.push({ method: 'GET', url: 'https://a.test/next', type: 'Document', status: 200, at: t - 2000 });
    log.net.push({ method: 'GET', url: 'https://a.test/api/y', type: 'XHR', status: 200, at: t - 1000 });
    const text = pageBuckets(log, t).join('\n');
    expect(text).toContain('2 pages');
    expect(text).toMatch(/1\. https:\/\/a\.test\/ → 200 .*1 request, 1 problem, 1 console problem/);
    expect(text).toMatch(/2\. https:\/\/a\.test\/next → 200 .*1 request, 0 problems, 0 console problems/);
    expect(text).toContain('boom');
  });
});
