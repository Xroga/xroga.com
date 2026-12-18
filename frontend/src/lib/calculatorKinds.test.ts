import assert from 'node:assert/strict';
import test from 'node:test';
import { calculator, calculatorResults } from './answerBlocks';
import { compileFormula } from './answerFormula';
import { formatNumber, shownResult } from './calculatorFormat';

const value = (formula: string, values: Record<string, number> = {}) => compileFormula(formula)!(values);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= Math.abs(b) * 1e-9 + 1e-12, a + ' is not ' + b);
const run = (code: string) => { const found = calculator(code)!; return { found, values: calculatorResults(found.inputs, found.results, {}) }; };

test('scientific, statistical and logical formulas', () => {
  near(value('sin(rad(30)) + cos(pi)'), -0.5);
  near(value('5! + ncr(5, 2) + npr(5, 2)'), 150);
  near(value('log(8, 2) + ln(e) + log(1000)'), 7);
  near(value('stdev(2, 4, 4, 4, 5, 5, 7, 9)'), Math.sqrt(32 / 7));
  assert.equal(value('x == 0 ? 0 : 1 / x', { x: 0 }), 0);
  assert.equal(value('if(a > 1 and a != 3, 10, 20)', { a: 2 }), 10);
  assert.equal(compileFormula('alert(1)'), undefined, 'only listed functions run');
});

test('tiny and huge physical numbers keep their digits', () => {
  const { values } = run('g | Gravitational constant | 6.674 × 10^-11\nm1 | Mass one | 5.972e24 | kg\nm2 | Mass two | 70 | kg\nr | Distance | 6.371e6 | m\n= f | Force | g * m1 * m2 / r² | N');
  assert.ok(Math.abs(values.f! - 687.4) < 0.5);
  assert.equal(formatNumber(6.674e-11, '', 'en-US'), '6.674 × 10⁻¹¹');
  assert.notEqual(formatNumber(0.0004, '', 'en-US'), '0');
  assert.equal(formatNumber(497.7008, '$', 'en-US'), '497.7');
});

test('choices, dates and number bases', () => {
  const { found, values } = run('p | Money | 1000\nn | Compounded | Monthly=12, Yearly=1\nstart | Start | 2026-01-01\n= later | After 90 days | start + 90 | date\n= out | After a year | p * (1 + 0.1 / n)^n');
  assert.equal(found.inputs[1]!.options!.length, 2);
  assert.equal(shownResult(values.later!, 'date'), '2026-04-01');
  assert.equal(shownResult(255, 'hex'), '0xFF');
});

test('a curve and a free keypad', () => {
  const { found } = run('x | x | 1\n= y | y | x^2 - 4\nplot | y against x | y | x from -5 to 5');
  assert.equal(found.plots!.length, 1);
  assert.equal(calculator('keypad')!.keypad, true);
});

test('a result with no real value does not remove the calculator', () => {
  const { found, values } = run('a | a | 1\nb | b | 0\nc | c | 4\n= root1 | Root | (-b + sqrt(b^2 - 4*a*c)) / (2*a)\n= d | Discriminant | b^2 - 4*a*c');
  assert.equal(found.results.length, 2);
  assert.equal(values.root1, undefined);
  assert.equal(values.d, -16);
});

test('birthdays use the calendar, and a failed line never shows its formula', () => {
  const { values } = run('birth | Birth date | 1990-04-17\nnow | Today | 2026-12-07\n= age | Age | years(birth, now)\n= next | Next birthday | anniversary(birth, now) | date');
  assert.equal(values.age, 36);
  assert.equal(shownResult(values.next!, 'date'), '2027-04-17');
  const { found } = run('a | a | 1\n= ok | Fine | a + 1\n= nextBirthday | Next birthday | @AddDays(a, 1) | date');
  assert.deepEqual(found.notes, ['Next birthday']);
});

test('a plot may carry its own formula, with or without inputs', () => {
  const { found } = run('a | a | 1\n= d | d | a * 2\nplot | Parabola | a*x^2 - 4 | x from -5 to 5');
  assert.equal(found.plots![0]!.formula, 'a*x^2 - 4');
  assert.equal(calculator('plot | Sine | sin(x) | x from 0 to 6.28')!.plots!.length, 1);
  assert.equal(calculator('plot | Nothing | y | x from 0 to 1'), undefined);
});

test('a zero standing in for a missing value is not shown', () => {
  const { values } = run('a | a | 1\nb | b | 0\nc | c | 4\n= d | d | b^2 - 4*a*c\n= x1 | Root | d >= 0 ? (-b + sqrt(d)) / (2*a) : 0\n= v | Vertex | a == 0 ? 0 : -b / (2*a)\n= over | Overtime | c > 0 ? c * 2 : 0');
  assert.equal(values.x1, undefined);
  assert.equal(values.over, 8);
  assert.equal(run('a | a | 0\nb | b | 2\n= v | Vertex | a == 0 ? 0 : -b / (2*a)\n= k | k | b').values.v, undefined);
});
