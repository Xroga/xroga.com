import { describe, expect, it } from 'vitest';
import { parsePixel, pixelReport } from '../tracking-pixels';
import { DiagnosticsLog } from '../diagnostics';

describe('tracking pixels', () => {
  it('reads vendor, id and event, and keeps parameter names but never values', () => {
    const p = parsePixel('https://www.facebook.com/tr/?id=12345&ev=Purchase&cd[value]=9.99&cd[currency]=USD&em=secrethash', 'GET', 1)!;
    expect(p).toMatchObject({ vendor: 'meta', id: '12345', event: 'Purchase' });
    expect(p.keys).toContain('cd[value]');
    expect(JSON.stringify(p)).not.toContain('secrethash');
    expect(parsePixel('https://example.com/x?id=1')).toBeNull();
    expect(parsePixel('https://googleads.g.doubleclick.net/pagead/conversion/987654321/?label=AbC_d')).toMatchObject({ vendor: 'google_ads', id: 'AW-987654321/AbC_d', event: 'conversion' });
  });
  it('flags a purchase without value, a double fire, a failure and a missing page view', () => {
    const t = Date.now();
    const a = parsePixel('https://www.facebook.com/tr/?id=1&ev=Purchase', 'GET', t)!;
    const b = parsePixel('https://www.facebook.com/tr/?id=1&ev=Purchase&cd[value]=1&cd[currency]=USD', 'GET', t + 500)!;
    b.status = 500;
    const text = pixelReport([a, b], t + 1000).join('\n');
    expect(text).toMatch(/Purchase is missing value, currency/);
    expect(text).toMatch(/fired Purchase twice/);
    expect(text).toMatch(/not delivered \(500\)/);
    expect(text).toMatch(/no page view event/);
  });
  it('is filled from the request log and answered by status', () => {
    const log = new DiagnosticsLog();
    log.request('1', 'GET', 'https://www.google-analytics.com/g/collect?v=2&tid=G-ABC123&en=page_view', 'Ping');
    log.response('1', 204);
    expect(log.pixels[0]).toMatchObject({ vendor: 'ga4', id: 'G-ABC123', event: 'page_view', status: 204 });
    expect(pixelReport(log.pixels).join('\n')).toContain('No problem found');
  });
});
