import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageFaults } from './browserCheck';

const page = (body: string, head = '<meta name="viewport" content="width=device-width">') => `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`;

test('faults a run does not show are found, and a part made by script is not one', () => {
  const found = pageFaults({ 'index.html': page('<a href="#gone">x</a><a href="#later">y</a><a href="#here">z</a><div id="here"></div><p id="here"></p><img src="https://x.example/a.png">', ''), 'script.js': 'el.id = "later";' });
  assert.equal(found.failures.length, 3);
  assert.match(found.failures.join('\n'), /viewport[\s\S]*“here”[\s\S]*“#gone”/);
  assert.doesNotMatch(found.failures.join('\n'), /#later/);
  assert.match(found.notes[0]!, /1 picture has no description/);
  assert.deepEqual(pageFaults({ 'index.html': page('<a href="#a">x</a><h2 id="a">A</h2><img alt="" src="a.png"><template><i id="a"></i></template>') }), { failures: [], notes: [] });
});
