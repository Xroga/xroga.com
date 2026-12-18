import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAlgebra, safeExpression, solveAlgebra } from './answerAlgebra';
import { calculator, calculatorValues } from './answerBlocks';
import { liveRate, rateHistory } from './liveRates';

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

const answer = (bodies: Record<string, unknown>) => (async (url: string) => {
  const found = Object.entries(bodies).find(([host]) => url.includes(host));
  if (!found) throw new Error('unreachable');
  return { json: async () => found[1] };
}) as unknown as typeof fetch;

test('a price is only ever a published one, from whichever source answers', async () => {
  assert.equal((await liveRate('USD', 'PKR', answer({ jsdelivr: { date: '2026-12-07', usd: { pkr: 280.5 } } })))!.rate, 280.5);
  assert.deepEqual(await liveRate('USD', 'EUR', answer({ frankfurter: { date: '2026-12-04', rates: { EUR: 0.92 } } })), { rate: 0.92, updated: '2026-12-04' });
  const gold = { 'gold-api': { price: 3000, updatedAt: '2026-12-07T10:00:00Z' }, jsdelivr: { date: '2026-12-07', usd: { pkr: 280 } } };
  assert.deepEqual(await liveRate('XAU', 'PKR', answer(gold)), { rate: 840000, updated: '2026-12-07', live: true });
  assert.equal((await liveRate('BTC', 'USD', answer({ jsdelivr: { date: '2026-12-06', btc: { usd: 46000 } } })))!.live, undefined);
  assert.equal(await liveRate('USD', 'XXX', answer({ jsdelivr: { date: '2026-12-07', usd: {} } })), undefined);
});

test('the chart holds only days that were really published', async () => {
  const points = await rateHistory('BTC', 'USD', answer({ '@2026-11-07': { btc: { usd: 40000 } }, '@2026-11-09': { btc: { usd: 41000 } } }), Date.parse('2026-12-07T12:00:00Z'));
  assert.deepEqual(points, [{ date: '2026-11-07', rate: 40000 }, { date: '2026-11-09', rate: 41000 }]);
});

test('a block may ask for crypto and metal rates', () => {
  for (const [written, from, to] of [['live BTC to USDT', 'BTC', 'USDT'], ['live XAU/PKR', 'XAU', 'PKR'], ['live usdt aed', 'USDT', 'AED']]) {
    assert.deepEqual(calculator('rate | Rate | ' + written + '\n= out | Value | rate * 2')!.inputs[0]!.live, { from, to });
  }
});

test('an estimate is marked as one and a divergent integral gets no number', async () => {
  const engine = await loadAlgebra();
  const hard = solveAlgebra(engine, 'defint(x^x, 0, 1, x)')!;
  assert.equal(hard.approximate, true);
  assert.match(hard.exact, /^0\.783430510/);
  assert.equal(solveAlgebra(engine, 'solve(cos(x)=x, x)')!.approximate, true);
  assert.equal(solveAlgebra(engine, 'defint(1/x^2, -1, 1, x)'), undefined);
  assert.equal(solveAlgebra(engine, 'defint(1/(x-0.3), 0, 1, x)'), undefined);
  assert.equal(solveAlgebra(engine, 'defint(1/sqrt(x), 0, 1, x)')!.exact, '2');
  assert.match(solveAlgebra(engine, 'invert([[4,7],[2,6]])')!.tex!, /bmatrix/);
  assert.match(solveAlgebra(engine, 'solve(x^2-5x+6=0, x)')!.asked!, /= 0/);
});

test('a metal price is converted to the weight its label names, and one code is enough', () => {
  const first = (line: string) => calculator(line + '\n= out | Value | price * 2')!.inputs[0]!.live!;
  assert.ok(Math.abs(first('price | Gold price per tola | live XAU PKR | PKR').per! - 0.375) < 0.0001);
  assert.equal(first('price | Silver price per 10 grams | live XAG AED | AED').weight, '10 grams');
  assert.equal(first('price | Gold price per ounce | live XAU USD | USD').per, undefined);
  assert.deepEqual(first('price | Bitcoin price | live BTC | USD'), { from: 'BTC', to: 'USD' });
});

test('rounding noise in a difference is zero, and a tiny constant is kept', () => {
  const trade = calculator('p | Price | 46761\na | Amount | 1000\n= coins | Coins | a / p\n= gain | Gain | coins * p - a')!;
  assert.equal(calculatorValues(trade.inputs, trade.results, {})!.gain, 0);
  const photon = calculator('h | Planck | 6.626e-34\nf | Frequency | 5e14\n= e | Energy | h * f - 0')!;
  assert.ok(calculatorValues(photon.inputs, photon.results, {})!.e! > 3e-19);
});

test('karat and weight come from the label, and arithmetic after the codes is not applied twice', () => {
  const live = calculator('price | 22K gold price per gram | live XAU AED * 0.9167 / 31.1035 | AED\n= v | Value | price * 15')!.inputs[0]!.live!;
  assert.ok(Math.abs(live.per! - (22 / 24) / 31.1034768) < 1e-9);
  assert.equal(live.weight, '22K, 1 gram');
});

test('a price alone is shown, and categories are words', () => {
  assert.equal(calculator('price | Silver price per kg | live XAG INR | INR\n= price | Silver price per kg | price | INR')!.inputs.length, 1);
  const bmi = calculator('w | Weight | 70\n= band | Category | w < 60 ? 1 : 2 | Underweight=1, Healthy=2\n= heavy | Above 60? | w > 60')!;
  assert.equal(bmi.results[0]!.words![1]!.label, 'Healthy');
  assert.equal(bmi.results[1]!.words![0]!.label, 'Yes');
});
