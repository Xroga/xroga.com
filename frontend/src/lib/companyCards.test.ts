import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlock } from './answerBlocks';

test('a company card keeps its website, tone and tag so the logo and panel can show', () => {
  const body = '# {database green} Supabase | open-source backend\nhttps://supabase.com\n# {sparkles violet} Claude | AI assistant\nhttps://claude.ai';
  const block = answerBlock('cards', body) as any;
  const cards = block?.cards ?? block?.items ?? block;
  assert.equal(cards[0].website, 'https://supabase.com/');
  assert.equal(cards[0].tone, 'green');
  assert.equal(cards[0].tag, 'open-source backend');
  assert.equal(cards[1].tone, 'violet');
});
