import { describe, expect, it } from 'vitest';
import { classifyDocumentStatus } from '../core/tools/navigate';

describe('classifyDocumentStatus', () => {
  it('says nothing for a page that succeeded or has no status', () => {
    expect(classifyDocumentStatus(undefined)).toBeUndefined();
    expect(classifyDocumentStatus(200)).toBeUndefined();
    expect(classifyDocumentStatus(304)).toBeUndefined();
  });
  it('tells a missing page from a refusal, a limit and a server failure', () => {
    expect(classifyDocumentStatus(404)).toMatch(/resource unavailable/);
    expect(classifyDocumentStatus(410)).toMatch(/resource unavailable/);
    expect(classifyDocumentStatus(403)).toMatch(/access restriction/);
    expect(classifyDocumentStatus(401)).toMatch(/access restriction/);
    expect(classifyDocumentStatus(429)).toMatch(/capacity limit/);
    expect(classifyDocumentStatus(503)).toMatch(/server failure/);
  });
  it('never tells the agent to guess another address after a 404', () => {
    expect(classifyDocumentStatus(404)).toMatch(/do not retry|invent/i);
  });
});
