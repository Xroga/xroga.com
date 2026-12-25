import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeGuidance, wantsShape } from './shapeSkill.js';

test('requests for a 3D object get the instructions, in many languages', () => {
  for (const ask of ['Make a 3D model of a phone stand', 'I need an STL for my printer', 'एक 3डी मॉडल बनाओ', 'اصنع لي مجسم ثلاثي الأبعاد', '做一个三维模型', 'Сделай 3D модель', 'Erstelle ein dreidimensionales Haus', 'make a chair model in Blender', 'a CAD drawing of a bracket', 'Bana bir 3B vazo modeli yap', '3 boyutlu bir ev tasarla']) assert.ok(wantsShape(ask), ask);
});
test('other requests stay as short as they were', () => {
  for (const ask of ['Hello', 'Write a poem about the sea', 'What is the best blender for smoothies?', 'Explain this contract', 'Compare 3 drinks', 'translate this into French']) assert.equal(shapeGuidance(ask), '', ask);
});
test('a model made earlier can be changed without naming 3D again', () => {
  const made = 'Here it is.\n\n```model3d\n{"parts":[]}\n```';
  assert.ok(wantsShape('make it taller', [{ role: 'assistant', content: made }]));
  assert.ok(wantsShape('make it taller', [made]));
  assert.ok(!wantsShape('make it taller', [{ role: 'assistant', content: 'A tall tale.' }]));
});
test('the example in the instructions is a plan that can be read', () => {
  const text = shapeGuidance('3D model'), from = text.indexOf('{"name":"Phone stand"'), plan = JSON.parse(text.slice(from, text.indexOf(']}', text.indexOf('"cable"')) + 2)) as { parts: Array<{ id: string }> };
  assert.deepEqual(plan.parts.map(part => part.id), ['base', 'back', 'lip', 'cable']);
});
