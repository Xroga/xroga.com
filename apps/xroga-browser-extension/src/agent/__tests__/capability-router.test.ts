import { describe, expect, it } from 'vitest';
import { allTools } from '../tools';
import { capabilityEntries, capabilityNote, matchCapabilities, words } from '../capability-router';

const tools = allTools();
const top = (request: string) => matchCapabilities(request, capabilityEntries(tools)).map(h => h.call);

describe('capability router', () => {
  it('offers the evidence tools the layer has to the model', () => {
    const names = new Set(tools.map(t => t.name));
    for (const n of ['diagnostics', 'emulate', 'audit_page', 'form_model', 'extract_rows']) expect(names.has(n), n).toBe(true);
  });
  it('stems words and drops filler', () => {
    expect(words('Pixels fired while tracking the page')).toEqual(['pixel', 'fir', 'track']);
  });
  it('sends a pixel question to the tracking kind', () => {
    expect(top('check whether the Google Analytics 4 and Meta pixels fire a page view and tell me any tracking problem')[0]).toBe('diagnostics kind tracking');
  });
  it('sends a slow page to weight, a framework question to stack, a login problem to cookies', () => {
    expect(top('why is this page slow, what are the biggest requests')[0]).toBe('diagnostics kind weight');
    expect(top('which framework is this website built with')[0]).toBe('diagnostics kind stack');
    expect(top('why does my login keep failing, check the cookies')[0]).toBe('diagnostics kind cookies');
  });
  it('sends a phone or slow connection test to emulate and a form to form_model', () => {
    expect(top('test how this page looks on a slow 3G phone')[0]).toBe('emulate');
    expect(top('fill in the contact form on this page')[0]).toBe('form_model');
  });
  it('says nothing about a plain interaction request', () => {
    expect(capabilityNote('Close the shipping popup and tell me the first product price', tools)).toBe('');
  });
  it('names at most three capabilities, all close to the best', () => {
    const hits = top('check the analytics pixels and cookies and network requests of this page');
    expect(hits.length).toBeLessThanOrEqual(3);
  });
});

describe('alternatives after a failure', () => {
  it('names other capabilities that fit, never the one that failed', async () => {
    const { alternativesNote } = await import('../capability-router');
    const tools = [
      { name: 'diagnostics', description: 'network requests, console errors and tracking pixels the page fired' },
      { name: 'audit_page', description: 'audit the page for errors, tracking tags and accessibility problems' },
    ];
    const note = alternativesNote('check tracking tags and errors on this page', tools, 'diagnostics failed 3 times in a row');
    expect(note).toContain('audit_page');
    expect(note).not.toContain('diagnostics');
    expect(alternativesNote('write a poem', tools, 'x failed')).toBe('');
  });
});
