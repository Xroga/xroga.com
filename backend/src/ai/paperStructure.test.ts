import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentEvidence } from './documentText.js';
import { citedIn, paperNotes, referencesOf, sectionsOf } from './paperStructure.js';

const filler = (page: number) => Array.from({ length: 60 }, (_, line) => `Ordinary sentence ${page}.${line} about weather stations and their upkeep.`).join('\n');
const PAPER = `[Page 1]
Growing Tea on Mars
Abstract
We grow tea on Mars.
1 Introduction
Tea needs water [1, 3]. Early work [2] disagreed.
${filler(1)}
[Page 2]
2 Methods
We used the red soil protocol [2-4] at 12 stations, see table [99].
${filler(2)}
[Page 3]
References
[1] A. Smith. Water for tea. Journal of Leaves,
2019. 12 pages.
[2] B. Lee and C. Ito. Dry tea. 2018.
[Page 4]
14
[3] D. Khan. Wet tea. Leaf Confer-
ence, 2020.
[4] E. Diaz. Red soil protocol. 2021.
Appendix A Extra tables
[5] is a row here`;

test('numbered references are read whole, across lines and pages, and end where the list ends', () => {
  const list = referencesOf(PAPER);
  assert.deepEqual(list.map((entry) => [entry.key, entry.page]), [['1', '3'], ['2', '3'], ['3', '4'], ['4', '4']]);
  assert.equal(list[0]!.text, 'A. Smith. Water for tea. Journal of Leaves, 2019. 12 pages.');
  assert.equal(list[2]!.text, 'D. Khan. Wet tea. Leaf Conference, 2020.');
  assert.deepEqual(referencesOf('No list here [1].'), []);
});

test('author and year citations meet their entries', () => {
  const text = 'As shown (Smith and Lee, 2020; van Dijk et al. 2019a), Ito et al. (2018) agree (Figure 2).\nReferences\nSmith, J. and Lee, K. Tea rooms.\nLeaf Press, 2020.\nvan Dijk, P. Cups. 2019a.\nIto, M. Pots. 2018.';
  const keys = referencesOf(text).map((entry) => entry.key);
  assert.deepEqual(keys, ['smith 2020', 'dijk 2019a', 'ito 2018']);
  assert.deepEqual(citedIn(text.split('\nReferences')[0]!, false).sort(), [...keys].sort());
});

test('marks, ranges and lists are told apart, and sections keep their pages', () => {
  assert.deepEqual(citedIn('a [1, 3–5] b [7] c [x]', true), ['1', '3', '4', '5', '7']);
  assert.deepEqual(sectionsOf(PAPER), ['Abstract (page 1)', '1 Introduction (page 1)', '2 Methods (page 2)', 'References (page 3)']);
});

test('a long paper brings the entries its passages cite, says which marks have none, and stays in its room', () => {
  const [sent] = documentEvidence([{ name: 'mars.pdf', text: PAPER }], 'which soil protocol did they use?', 3_500);
  assert.ok(sent!.length <= 3_500, String(sent!.length));
  assert.match(sent!, /red soil protocol \[2-4\]/);
  assert.match(paperNotes(PAPER, 'We used [2-4], see [99].', 2_000), /\[4\] E\. Diaz\. Red soil protocol\. 2021\. \(page 4\)[\s\S]*do not name them: 99/);
  assert.match(sent!, /own list has 4 references/);
  assert.equal(documentEvidence([{ name: 'a', text: filler(1) + filler(2) }], 'x', 2_000)[0]!.includes('references'), false);
});
