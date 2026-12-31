import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { withHelpers } from './helpers';
import { LIBRARIES, THREE_VERSION, withImportMap } from './libraries';

const page = '<!doctype html><body><script type="module" src="main.js"></script></body>';

test('a plain page gets an import map for exactly what it imports', () => {
  const files = withHelpers({ 'index.html': page, 'main.js': "import * as THREE from 'three';\nimport { Tree } from '@dgreenheck/ez-tree';\nimport x from './local.js';" });
  const map = JSON.parse(/<script type="importmap" data-xroga>(.*?)<\/script>/.exec(files['index.html']!)![1]!).imports;
  assert.equal(map['@dgreenheck/ez-tree'], LIBRARIES['@dgreenheck/ez-tree']!.url);
  assert.match(map.three, new RegExp(THREE_VERSION));
  assert.equal(map['manifold-3d'], undefined);
  assert.ok(files['index.html']!.indexOf('importmap') < files['index.html']!.indexOf('main.js'));
});

test('a library imported in a later edit is added to the map, and one no longer used leaves it', () => {
  const first = withImportMap({ 'index.html': page, 'main.js': "import 'three';" });
  assert.equal(withImportMap(first), first);
  const second = withImportMap({ ...first, 'main.js': "import 'n8ao';" });
  assert.equal(second['index.html']!.match(/importmap/g)!.length, 1);
  assert.ok(second['index.html']!.includes(LIBRARIES.n8ao!.url) && second['index.html']!.includes(LIBRARIES.postprocessing!.url));
  assert.equal(withImportMap({ ...second, 'main.js': 'const a = 1;' })['index.html'], page);
});

test('an app with its own import map, a package.json or nothing to resolve is left alone', () => {
  for (const files of [
    { 'index.html': '<script type="importmap">{}</script>', 'main.js': "import 'three';" },
    { 'index.html': page, 'main.js': "import 'three';", 'package.json': '{}' },
    { 'index.html': page, 'main.js': "import a from './a.js';" },
  ]) assert.equal(withImportMap(files), files);
});

test('every library the model is told about can be resolved, and every resolvable one is described', () => {
  const skills = readFileSync(new URL('../../../../backend/src/ai/builderSkills.ts', import.meta.url), 'utf8');
  const body = skills.split("name: 'proven-3d-libraries'")[1]!.split('\n')[1]!;
  const named = [...body.matchAll(/from "((?:@[\w.-]+\/)?[\w][\w.-]*)"/g)].map((m) => m[1]!).filter((name) => name !== 'three');
  for (const name of named) assert.ok(LIBRARIES[name], `${name} is described but cannot be resolved`);
  const all = skills + readFileSync(new URL('../../../../backend/src/ai/builderWebLibraries.ts', import.meta.url), 'utf8');
  for (const name of Object.keys(LIBRARIES)) assert.ok(all.includes(`"${name}"`), `${name} is resolvable but not described`);
});

test('a WebGPU page and its ocean library share one build of three', () => {
  const out = withImportMap({ 'index.html': page, 'main.js': "import * as THREE from 'three/webgpu';\nimport { Water } from 'threejs-water-free';" });
  const map = JSON.parse(/<script type="importmap" data-xroga>(.*?)<\/script>/.exec(out['index.html']!)![1]!).imports;
  assert.equal(map.three, map['three/webgpu']);
  assert.match(map.three, /three\.webgpu\.js$/);
  assert.match(map['three/tsl'], /three\.tsl\.js$/);
  assert.equal(map['threejs-water-free'], LIBRARIES['threejs-water-free']!.url);
});
