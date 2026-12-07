import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAlgebra, safeExpression, solveAlgebra } from './answerAlgebra';
import { calculator } from './answerBlocks';
import { liveRate } from './liveRates';

test('calculus, algebra and matrices are worked out exactly', async () => {
  const engine = await loadAlgebra();
  const exact = (source: string) => solveAlgebra(engine, source)?.exact;
  assert.equal(exact('diff(x^3+2x, x)'), '2+3*x^2');
  assert.equal(exact('integrate(x*cos(x), x)'), 'cos(x)+sin(x)*x');
  assert.equal(exact('defint(x^2, 0, 3, x)'), '9');
  assert.equal(exact('simplify((x^2-1)/(x-1))'), '1+x');
  assert.equal(exact('solve(x^2-5x+6=0, x)'), '{2, 3}');
  assert.match(exact('solve(x+y=3, x-y=1)')!, /x = 2.*y = 1/);
  assert.equal(exact('determinant([[1,2],[3,4]])'), '-2');
  assert.equal(exact('[[1,2],[3,4]] * [[5],[6]]'), 'matrix([17], [39])');
  assert.equal(exact('invert([[1,2],[2,4]])'), undefined, 'a singular matrix has no inverse');
  assert.equal(exact('integrate(x^x, x)'), undefined, 'no answer is invented');
});

test('only listed functions can be named', () => {
  assert.equal(safeExpression('setFunction(f, x)'), false);
  assert.equal(safeExpression('alert("x")'), false);
});

test('a block may hold maths lines and a live rate', () => {
  assert.equal(calculator('math | Derivative | diff(x^2, x)')!.maths!.length, 1);
  const found = calculator('amount | Amount | 100 | USD\nrate | Rate | live USD PKR\n= out | In rupees | amount * rate | PKR')!;
  assert.deepEqual(found.inputs[1]!.live, { from: 'USD', to: 'PKR' });
});

test('a rate is only ever the published one', async () => {
  const answer = (body: unknown) => (async () => ({ json: async () => body })) as unknown as typeof fetch;
  assert.deepEqual(await liveRate('USD', 'PKR', answer({ result: 'success', rates: { PKR: 280.5 }, time_last_update_unix: 1796515200 })), { rate: 280.5, updated: new Date(1796515200000).toISOString().slice(0, 10) });
  assert.equal(await liveRate('USD', 'XXX', answer({ result: 'success', rates: {} })), undefined);
});
