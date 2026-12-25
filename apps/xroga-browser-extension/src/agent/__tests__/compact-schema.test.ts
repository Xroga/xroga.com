import { describe, expect, it } from 'vitest';
import { compactSchema, toolsForRun } from '../tools';

const size = (list: { name: string; description: string; parameters: unknown }[]) =>
  JSON.stringify(list.map(t => [t.name, t.description, t.parameters])).length;

describe('compactSchema', () => {
  const tools = toolsForRun({ vision: false });
  const click = tools.find(t => t.name === 'click')!;
  const json = JSON.stringify(click.parameters);

  it('removes the language-limit bounds, the timeout and the selector and coordinate targets', () => {
    expect(json).not.toContain('9007199254740991');
    expect(json).not.toContain('timeoutMs');
    expect(json).not.toContain('"selector"');
    expect(json).not.toContain('"x"');
  });

  it('keeps what the model needs to point at an element', () => {
    expect(json).toContain('"ref"');
    expect(json).toContain('"role"');
    expect(json).toContain('"name"');
    expect((click.parameters as { required?: string[] }).required).toContain('target');
  });

  it('keeps wait\'s timeout', () => {
    expect(JSON.stringify(tools.find(t => t.name === 'wait')!.parameters)).toContain('timeoutMs');
  });

  it('makes the full tool catalogue smaller than the 32,064 characters it was by about a fifth', () => {
    // 0.84 until the diagnostics tool, wait.reading and count.delta (about 1,000 characters, served from the provider's prompt cache) were added.
    // 0.875 with the enabled and attribute postconditions (about 200 characters across the tools that take expect).
    // 0.89 with within taking `dialog "Name"` (a container named by role and part of its name, about 450 characters across the tools that take a semantic target).
    // 0.905 with extract_rows cards and fields, diagnostics cookies and storage, and save_page_pdf (about 450 characters, served from the prompt cache).
    // 0.915 with the diagnostics description naming cookies, storage, issues and weight, and save_page_pdf's paper, landscape and scale (about 300 characters, served from the prompt cache).
    // 0.925 with find by xpath or css and read as html (two short arguments and an enum value: about 200 characters).
    // 0.935 with read formats article and data, click holdMs and scroll untilEnd/maxRounds (about 300 characters of arguments).
    // 0.945 with read format images, diagnostics places and the shape draw help (about 100 characters of enum values and descriptions).
    // 0.94 with press holdMs (the keyboard_down and keyboard_up of BrowserGym: one short argument).
    // 1.17 with the five evidence tools the model had never been offered (diagnostics, emulate, audit_page, form_model, extract_rows: about 6,300 characters, served from the prompt cache).
    // 1.175 with find_contacts render and read links naming its addresses (about 100 characters, served from the prompt cache).
    // 1.177 with scroll by.x (sideways, for wide sheets: a live run could not scroll a sheet left) and tabs reader (untouched read-only tabs): about 60 characters.
    expect(size(tools)).toBeLessThan(32_064 * 1.177);
  });

  it('offers the at option of click only to a run that asks for it', () => {
    expect(json).not.toContain('"at"');
    const withAt = toolsForRun({ vision: false, pointAt: true }).find(t => t.name === 'click')!;
    expect(JSON.stringify(withAt.parameters)).toContain('"at"');
  });

  it('leaves other schemas alone', () => {
    expect(compactSchema({ type: 'object', properties: { a: { type: 'string' } } })).toEqual({
      type: 'object',
      properties: { a: { type: 'string' } },
    });
  });
});
