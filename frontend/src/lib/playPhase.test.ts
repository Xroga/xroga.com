import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewCheckOf } from './previewCheck';

test('the page check, with its keyboard and pointer phase, is valid script', () => {
  const html = previewCheckOf('<!doctype html><html><head></head><body><canvas></canvas><button>Go</button></body></html>', 'n1');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  assert.ok(scripts.length >= 2);
  // An async body is wrapped the way the page runs it; only whether it parses is under test.
  for (const code of scripts) assert.doesNotThrow(() => new Function(code));
  assert.ok(html.includes("send('keydown'"));
  assert.ok(html.includes('The screen is empty after opening'));
});

test('cards that show a pointer are among what is tried', () => {
  const html = previewCheckOf('<!doctype html><html><head></head><body><div style="cursor:pointer">x</div></body></html>', 'n2');
  assert.ok(html.includes("cursor==='pointer'"));
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(code!));
});
