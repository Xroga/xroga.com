import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { completeNativeWorkspaceAnswer } from './nativeOpenUiWorkspace.js';
import { asksForPapers, KEPT_PAPER_MARK, keptPaperRule, PAPER_INDEX_NAME, paperPlanningFor, paperSkillFor } from './paperSkill.js';

test('only a message with the list of PDFs carries the instructions', () => {
  for (const none of [undefined, [], [{ name: 'contract.pdf' }]]) { assert.equal(paperSkillFor(none), ''); assert.equal(paperPlanningFor(none), ''); }
  const listed = [{ name: 'contract.pdf' }, { name: PAPER_INDEX_NAME }];
  assert.match(paperSkillFor(listed), /```xroga-paper/);
  assert.match(paperSkillFor(listed), /never invent a name, number, date or signature/);
  assert.match(paperPlanningFor(listed), /conversation\.respond/);
});

test('an earlier PDF can be asked for by the answer itself, and not twice', () => {
  const history = [{ content: 'Sum it up\n\n' + KEPT_PAPER_MARK + ' "contract.pdf"' }];
  assert.match(keptPaperRule(history), /exactly \[\[pdf-files\]\]/);
  assert.equal(keptPaperRule(history, [{ name: PAPER_INDEX_NAME }]), '');
  assert.equal(keptPaperRule([{ content: 'hello' }]), '');
  const browser = readFileSync(new URL('../../../frontend/src/lib/papers/kept.ts', import.meta.url), 'utf8');
  assert.ok(browser.includes(KEPT_PAPER_MARK) && browser.includes('[[pdf-files]]'));
});

test('the request block comes through the check of an answer unchanged', () => {
  const block = '```xroga-paper\n{"files":[{"name":"a.xlsx","parts":[{"file":"F1"}]}]}\n```', answer = completeNativeWorkspaceAnswer('Taking the tables out.\n\n' + block, 'stop', undefined, 'Turn this PDF into Excel', () => {}, []);
  assert.ok(answer!.response.includes(block), answer!.response);
  assert.ok(asksForPapers(answer!.response));
  assert.equal(asksForPapers('# Summary\nDone'), false);
});

test('the browser and the server mean the same list, and the example in the instructions can be read', () => {
  assert.ok(readFileSync(new URL('../../../frontend/src/lib/papers/kept.ts', import.meta.url), 'utf8').includes(`'${PAPER_INDEX_NAME}'`));
  const example = /```xroga-paper\n([\s\S]*?)\n```/.exec(paperSkillFor([{ name: PAPER_INDEX_NAME }]))![1]!;
  assert.equal(JSON.parse(example).files[0].parts[0].file, 'F1');
});

test('references may be looked up where works can be cited, in any language, and not again once they were', async () => {
  const { referenceRule, REFERENCE_INDEX_NAME } = await import('./paperSkill.js');
  assert.match(referenceRule('क्या ये संदर्भ असली हैं?', undefined, [{ name: 'thesis.pdf', mimeType: 'application/pdf' }]), /\[\[check-references\]\]/);
  assert.match(referenceRule('Stimmen die? Rao, A. 2012. Netze. Li, B. 2015. Karten. Ito, C. 2019. Wege.', undefined), /Crossref/);
  assert.match(referenceRule('And were any retracted?', [{ content: 'See https://doi.org/10.1038/nature14539' }]), /Crossref/);
  assert.equal(referenceRule('Write a poem about the sea', [{ content: 'Hello' }]), '');
  assert.equal(referenceRule('What is in this?', undefined, [{ name: 'cat.jpg', mimeType: 'image/jpeg' }, { name: 'xroga-picture-index.txt', mimeType: 'text/plain' }]), '');
  assert.equal(referenceRule('Check them', undefined, [{ name: 'thesis.pdf', mimeType: 'application/pdf' }, { name: REFERENCE_INDEX_NAME, mimeType: 'text/plain' }]), '');
});
