import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sitePage } from './browserCheck';

test('picture files the build wrote are shown in the preview, wherever they are named', () => {
  const files = {
    'index.html': '<!DOCTYPE html><html><head><link rel="stylesheet" href="css/a.css"></head><body><img src="assets/logo.svg"><script src="js/a.js"></script></body></html>',
    'css/a.css': "body{background:url('../assets/logo.svg')}",
    'js/a.js': "var one = './assets/logo.svg';",
    'assets/logo.svg': "<svg xmlns='http://www.w3.org/2000/svg'><title>(x)</title></svg>",
  };
  const page = sitePage(files)!;
  assert.doesNotMatch(page, /assets\/logo\.svg/);
  assert.equal(page.match(/data:image\/svg\+xml/g)?.length, 3);
  assert.match(page, /var one = 'data:image\/svg\+xml;charset=utf-8,[^']+';/);
});

test('a picture whose name is put together while the page runs is still given to it', () => {
  const page = sitePage({ 'index.html': '<html><head></head><body><script>var img = "assets/" + name + ".svg"</script></body></html>', 'assets/hero.svg': '<svg/>' })!;
  assert.match(page, /"assets\/hero\.svg":"data:image\/svg\+xml/);
  assert.match(page, /addEventListener\('error'/);
});
