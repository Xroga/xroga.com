import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerBlock } from './answerBlocks';

const live = (line: string) => {
  const block = answerBlock('calculator', line);
  return block?.kind === 'calculator' ? block.inputs[0]?.live : undefined;
};

test('a metal named in words with a trailing weight is the same live price as its code', () => {
  assert.deepEqual(live('price | सोने का भाव | live gold PKR per tola'), live('price | Gold per tola | live XAU PKR'));
  assert.equal(live('price | Bitcoin price | live BTC USD')?.from, 'BTC');
  assert.equal(live('price | Gold price | live something odd here'), undefined);
});
