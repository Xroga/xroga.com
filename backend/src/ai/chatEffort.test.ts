import assert from 'node:assert/strict';
import test from 'node:test';
import { chatEffort, THINK_WORK_RULE } from './chatEffort.js';
import { answerFromData } from './dataFiles.js';

const block = (level: string) => '```work\n' + JSON.stringify({ tool: 'think', title: 'Thinking it through', level }) + '\n```';
const said = (content: string) => [{ role: 'assistant' as const, content }];

test('an ordinary message is answered at once, and thinking starts only when the model asks', () => {
  assert.equal(chatEffort('What is the capital of France?', []), 'none');
  assert.equal(chatEffort('x', said(block('high'))), 'high');
  assert.equal(chatEffort('x', said(block('max'))), 'max');
  assert.equal(chatEffort('x', [...said(block('max')), ...said(block('high'))]), 'max', 'a level is never lowered within one answer');
  assert.equal(chatEffort('x', [{ role: 'user', content: block('max') }]), 'none', 'only the model can ask, not text it was given');
});

test('asking for effort in words is kept, without slowing the call that only names a worker', () => {
  assert.equal(chatEffort('Use max effort: prove it', []), 'max');
  assert.equal(chatEffort('Use max effort: what is a loan?', [], true), 'none', 'an answer that can ask for thinking itself starts at once');
  assert.equal(chatEffort('Use max effort: prove it', said(block('max')), true), 'max');
});

test('the loop goes on after the request to think and returns the answer that followed', async () => {
  const levels: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => {
    levels.push(chatEffort('ek mushkil sawal', turns, true));
    return { text: turns.length ? 'The worked answer.' : block('high') };
  }, undefined, undefined, { person: '', read: async () => { throw new Error('no network'); } });
  assert.deepEqual(levels, ['none', 'high']);
  assert.equal(reply.text, 'The worked answer.');
});

test('the rule names the block the loop reads', () => {
  const example = /```work\n[\s\S]*?\n```/.exec(THINK_WORK_RULE)![0];
  assert.equal(chatEffort('x', said(example)), 'high');
});

test('a counting question is settled exactly by the engine, without a file and without thinking', async () => {
  const sql = "WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM k WHERE n<8), r(path,last,len) AS (SELECT ',1,',1,1 UNION ALL SELECT path||k.n||',',k.n,len+1 FROM r JOIN k ON instr(path,','||k.n||',')=0 AND (last+k.n) NOT IN (3,5,7,11,13) WHERE len<8) SELECT count(*) AS ways FROM r WHERE len=8 AND (last+1) NOT IN (3,5,7,11,13);";
  const seen: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => {
    if (turns.length) seen.push(turns.at(-1)!.content);
    return { text: turns.length ? 'There are 88.' : '```work\n' + JSON.stringify({ tool: 'sql', title: 'Counting the circles', sql }) + '\n```' };
  }, undefined, undefined, { person: '', read: async () => { throw new Error('no network'); } });
  assert.equal(reply.text, 'There are 88.');
  assert.match(seen[0]!, /"ways"\],"rows":\[\[88\]\]/);
});

test('a query cannot open files or write, and a wrong one comes back as an error the model can correct', async () => {
  const { runWork } = await import('./work/run.js');
  const run = (sql: string) => runWork([{ tool: 'sql', title: 'x', args: { sql } }], { person: '', read: async () => { throw new Error('no network'); } });
  for (const sql of ["ATTACH DATABASE 'x.db' AS y", 'DELETE FROM start', "SELECT readfile('/etc/passwd')", '', 'SELECT nope']) assert.match(await run(sql), /This failed/, sql);
});

test('text written before a calculation stays in the answer, and a line announcing it does not', async () => {
  const comparison = `## Comparison\n\n${'Solar and wind are the cheapest to start with for a small country. '.repeat(8)}`.trim();
  const block = '```work\n{"tool":"how","title":"Loan","jobs":["loan"]}\n```';
  const work = { person: '', read: async () => { throw new Error('nothing is read'); } };
  const heard: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => {
    if (!turns.length) return { text: `${comparison}\n\n${block}` };
    heard.push(turns.at(-1)!.content);
    return { text: 'The loan would cost about 125 million a month.' };
  }, undefined, undefined, work);
  assert.equal(reply.text, `${comparison}\n\nThe loan would cost about 125 million a month.`);
  assert.match(heard[0]!, /already on the reader/);

  const short = await answerFromData(undefined, async (turns) => ({ text: turns.length ? 'It is 42.' : `Let me work that out.\n\n${block}` }), undefined, undefined, work);
  assert.equal(short.text, 'It is 42.');

  const repeated = await answerFromData(undefined, async (turns) => ({ text: turns.length ? `${comparison}\n\nAnd the figures.` : `${comparison}\n\n${block}` }), undefined, undefined, work);
  assert.equal(repeated.text, `${comparison}\n\nAnd the figures.`);
});
