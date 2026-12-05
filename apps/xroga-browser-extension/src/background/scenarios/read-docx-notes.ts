// A Word file whose sources are in footnotes and endnotes, read on the device the way the agent reads it: the body shows the markers and the notes are listed under the same markers,
// so a source or caveat that lives only in a note is not lost.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { readFileAt } from '../../extension/file-read';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S4-read-docx-notes',
  set: 'C',
  title: 'a Word file keeps its footnotes and endnotes when read',
  covers: 'read_file on a docx: the footnote and endnote markers stay in the body, both notes are listed under their markers, and the separator note is not shown',
  async run() {
    const doc = await readFileAt(`${FIXTURE_ORIGIN}/docs/market-review.docx`);
    const checks: Record<string, boolean> = {
      title: /# Market review 2027/.test(doc.text),
      footMarker: /fell 8 percent in the second quarter\.\[\^2\]/.test(doc.text),
      endMarker: /Port delays eased\.\[\^e1\]/.test(doc.text),
      footNote: /\[\^2\]: Source: Rotterdam port authority bulletin 14, page 3\./.test(doc.text),
      endNote: /\[\^e1\]: All rates in EUR per container\./.test(doc.text),
      noSeparator: !/\[\^0\]/.test(doc.text),
    };
    return outcome(
      'the Word file reads with its footnote and endnote markers and the text of both notes',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), text: doc.text.slice(0, 500) }),
      Object.values(checks).every(Boolean),
    );
  },
});
