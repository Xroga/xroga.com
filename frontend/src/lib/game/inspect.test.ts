/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { watchModel } from './inspect.js';

const mesh = () => ({ isMesh: true, userData: {} as any, onBeforeRender: undefined as any });
const root = (parts: any[]) => ({ parts, traverse(visit: (o: any) => void) { this.parts.forEach(visit); } });

test('a watched model is listed once, parts added later are watched too, and drawing is learned from the frame', () => {
  const here = globalThis as any; delete here.__xrogaModels; delete here.__xrogaView;
  const first = mesh(), object = root([first]);
  watchModel(object, 'lion');
  const late = mesh(); object.parts.push(late);
  watchModel(object, 'lion');
  assert.equal(here.__xrogaModels.length, 1);
  const camera = { isPerspectiveCamera: true }, renderer = { getRenderTarget: () => null };
  late.onBeforeRender(renderer, 'scene', camera);
  assert.deepEqual(here.__xrogaView, { renderer, scene: 'scene', camera });
  assert.equal(typeof here.__xrogaSheet, 'function');
});

test('every maker of creatures and people hands its root to the reviewer', () => {
  const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
  assert.match(read('./beasts.js'), /watchModel\(object, own\);/);
  assert.match(read('./actors.js'), /watchModel\(root, /);
  assert.match(read('./wildlifekit.js'), /watchModel\(object, /);
});
