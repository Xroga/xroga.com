import assert from 'node:assert/strict';
import test from 'node:test';
import { publishTargets } from './publishTargets';

test('a project is offered the places that fit it, not one for everything', () => {
  assert.equal(publishTargets({ 'index.html': '<p>' }).kind, 'Website');
  assert.equal(publishTargets({ 'manifest.json': '{"manifest_version":3}' }).targets[0]!.name, 'Chrome Web Store');
  assert.equal(publishTargets({ 'style.css': '/*\nTheme Name: X\n*/' }).kind, 'WordPress');
  assert.equal(publishTargets({ 'package.json': '{"dependencies":{"expo":"1"}}' }).targets[0]!.name, 'Google Play');
  assert.equal(publishTargets({ 'package.json': '{"dependencies":{"express":"1"}}' }).kind, 'Server or API');
});
