import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentEvidence } from './documentText.js';
import { captionsOf, citedIn, paperId, paperNotes, referencesOf, sectionsOf } from './paperStructure.js';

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

test('raised citation numbers, entries marked (1), and first names first are read as real papers print them', () => {
  const raised = 'Shown before.^1,3–4 It costs 10^2 and r^2 fits.\nReferences\n(1) Goh, G. B. Deep learning. J. Chem. 2017, 38, 1291.\n(2) Ito, K. Two. 2018.\n(3) Ray, C. Three. 2019.\n(4) Li, B. Four. 2020.';
  assert.deepEqual(referencesOf(raised).map((entry) => entry.key), ['1', '2', '3', '4']);
  assert.deepEqual(citedIn('Shown before.^1,3–4 It costs 10^2 and r^2 fits.', true), ['1', '3', '4']);
  assert.deepEqual(citedIn('Known [2], x.^5', true), ['2']);
  const acl = 'References\nShubham Agarwal, Issam H Laradji, Laurent Char-\nlin, and Christopher Pal. 2024. Litllm: A toolkit\nfor review. arXiv preprint\narXiv:2402.01788.\nMarwah Alaofi, Luke Gallagher, and Paul Thomas. 2023. Can models\ncreate variants? In Proceedings, pages 1869–\n1873.\nBo Li. 2020a. One title.';
  assert.deepEqual(referencesOf(acl).map((entry) => entry.key), ['agarwal 2024', 'alaofi 2023', 'li 2020a']);
  assert.match(referencesOf(acl)[0]!.text, /Laurent Charlin, and Christopher Pal.*2402\.01788\.$/);
});

test('figures and tables keep their page and caption, and the paper is known by its own number', () => {
  const text = '[Page 1]\narXiv:2501.10120v1 [cs.IR] 17 Jan 2025\nA title\n[Page 4]\nFig. 2: How it works\nas Table 1 shows, it does.\n[Page 5]\nTable 1. What it costs\nTable 1. Continued';
  assert.deepEqual(captionsOf(text), ['Figure 2 (page 4): How it works', 'Table 1 (page 5): What it costs']);
  assert.equal(paperId(text), 'arXiv 2501.10120v1');
  assert.equal(paperId('See https://doi.org/10.1016/j.jmbbm.2019.07.015. More'), 'DOI 10.1016/j.jmbbm.2019.07.015');
});
