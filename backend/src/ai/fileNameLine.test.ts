import assert from 'node:assert/strict';
import test from 'node:test';
import { extractProjectFiles } from './siteBuilder.js';

const fence = '```';

test('a file name written as the first line never becomes part of the code', () => {
  const answer = [fence + 'javascript', 'script.js', '(function () {})();', fence, fence + 'css', 'styles.css', 'body { margin: 0 }', fence].join('\n');
  const files = new Map(extractProjectFiles(answer).map(file => [file.path, file.content]));
  assert.equal(files.get('script.js'), '(function () {})();');
  assert.equal(files.get('styles.css'), 'body { margin: 0 }');
});

test('real first lines are kept', () => {
  const answer = [fence + 'javascript', '// script.js', 'const a = 1;', fence].join('\n');
  assert.equal(extractProjectFiles(answer).find(file => file.path === 'script.js')!.content, '// script.js\nconst a = 1;');
});
