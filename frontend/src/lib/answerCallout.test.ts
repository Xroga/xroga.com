import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calloutTone, keepTitleLines, nodeText } from './answerCallout';

test('labelled warnings and notes are recognised in several scripts', () => {
  for (const text of ['Warning: unplug it first.', '**Warning:** hot surface', '\u26A0\uFE0F Caution: sharp edge', 'DANGER! Stop.', 'चेतावनी: बिजली बंद करें', 'خبردار: بجلی بند کریں']) {
    assert.equal(calloutTone(text), 'danger', text);
  }
  for (const text of ['Note: prices vary.', '**Key takeaway:** treat it early', 'Tip: use cold water']) assert.equal(calloutTone(text), 'note', text);
});

test('ordinary sentences keep their ordinary style', () => {
  for (const text of ['Warnings are shown in the log file.', 'The warning light means low fuel.', 'Steps: open the app', 'Price: 10 dollars', '', 'A note about history']) {
    assert.equal(calloutTone(text), undefined, text);
  }
  assert.equal(nodeText({ children: [{ children: [{ value: 'Warning' }] }, { value: ': hot' }] }), 'Warning: hot');
});

test('a bold title keeps its own line, and nothing else changes', () => {
  assert.equal(keepTitleLines('1. **Bonding**\n   The classic reason.'), '1. **Bonding**  \n   The classic reason.');
  assert.equal(keepTitleLines('**Why**\nBecause it helps.'), '**Why**  \nBecause it helps.');
  for (const text of ['**Done**\n\nNext paragraph.', '**List**\n- one', 'a **bold** word\ncontinues', '```md\n**Why**\nBecause\n```', '- **One:** same line']) {
    assert.equal(keepTitleLines(text), text, JSON.stringify(text));
  }
});
