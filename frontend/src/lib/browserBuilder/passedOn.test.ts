import assert from 'node:assert/strict';
import test from 'node:test';
import { withHelpers } from './helpers';

test('a name asked of the wrong library is passed on by it', () => {
  const files = withHelpers({ 'index.html': '<script type="module" src="scripts/home.js"></script>', 'scripts/home.js': "import { riseWords, reveal } from './xroga-site.js';\nriseWords('h1'); reveal('.card');\n" });
  assert.match(files['scripts/xroga-site.js']!, /export \{ riseWords \} from '\.\/xroga-scenes\.js';/);
  assert.doesNotMatch(files['scripts/xroga-site.js']!, /export \{ reveal \} from/);
  assert.match(files['scripts/xroga-scenes.js']!, /export \{[^}]*riseWords/);
  // Doing it again adds nothing twice.
  const again = withHelpers(files);
  assert.equal(again['scripts/xroga-site.js']!.match(/export \{ riseWords \} from/g)!.length, 1);
});

test('a name asked of the right library changes nothing', () => {
  const files = withHelpers({ 'app.js': "import { reveal } from './xroga-site.js';\n" });
  assert.equal(files['xroga-scenes.js'], undefined);
});
