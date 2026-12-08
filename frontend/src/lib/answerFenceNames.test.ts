import test from 'node:test';
import assert from 'node:assert/strict';
import { answerBlock, drawnFence } from './answerBlocks';

test('a chart fenced by its shape is drawn as a chart, titled or not', () => {
  for (const code of ['donut | Budget\nRent: 1200\nFood: 600', 'Rent: 1200\nFood: 600']) {
    const fence = drawnFence(code, 'donut');
    assert.equal(fence.language, 'chart');
    assert.equal(answerBlock(fence.language, fence.code)?.kind, 'chart');
  }
});

test('a bullet that carries its own number is drawn as a numbered point', async () => {
  const { repairAnswerMarkup } = await import('./repairAnswer');
  assert.equal(repairAnswerMarkup('- **1. Tax loss**\n  Revenue shrank.\n- **Plain** point'), '1. **Tax loss**\n  Revenue shrank.\n- **Plain** point');
});
