import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programDocument } from './programs';

test('a React 3D app is given versions that run together, whatever it asked for', () => {
  const page = programDocument({
    'package.json': JSON.stringify({ dependencies: { react: '^19', '@react-three/fiber': '^9' } }),
    'src/App.jsx': "import { Canvas } from '@react-three/fiber';\nexport default () => <Canvas />;",
  }, 'n')!;
  assert.ok(page.includes('"@react-three/fiber":"8.18.0"'));
  assert.ok(page.includes('||("0.182.0"?') || page.includes('||(true?"0.182.0":"")'));
});
