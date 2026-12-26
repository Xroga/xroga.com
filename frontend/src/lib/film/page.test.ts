import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHelpers } from '../browserBuilder/helpers';
import { XROGA_CHARTS } from '../browserBuilder/helpersFilm';

test('the charts file stands on its own and is added to a page that imports it', () => {
  new Function(`${XROGA_CHARTS.body}\nreturn [showChart, countUp]`)();
  const built = withHelpers({ 'index.html': "<script type=\"module\">import { showChart } from './xroga-charts.js';</script>" });
  assert.match(built['xroga-charts.js'] ?? '', /export \{ showChart, countUp \}/);
});

test('a figure ends on exactly its value when there is nothing to animate', () => {
  const countUp = new Function('matchMedia', 'addEventListener', 'removeEventListener', 'cancelAnimationFrame', `${XROGA_CHARTS.body}\nreturn countUp`)(() => ({ matches: true }), () => {}, () => {}, () => {});
  const element = { style: {} as Record<string, string>, textContent: '' };
  countUp(element, 1234.5, { before: '$' });
  assert.equal(element.textContent, '$1,234.50');
  countUp(element, 99);
  assert.equal(element.textContent, '99');
});
