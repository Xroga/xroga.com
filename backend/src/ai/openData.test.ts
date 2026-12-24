import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPEN_DATA_RULE, openDataLine, readOpenData, splitSearchLines } from './openData.js';

const now = new Date('2026-12-23T10:00:00Z');
const reading = (answer: (url: string) => unknown) => {
  const asked: string[] = [];
  const get = async (url: string) => { asked.push(url); return answer(url); };
  return { asked, io: { json: get, text: async (url: string) => String(await get(url)), now } };
};

test('a line names a service; an ordinary search does not', () => {
  assert.deepEqual(openDataLine('data: worldbank PK SP.POP.TOTL'), { service: 'worldbank', terms: 'PK SP.POP.TOTL' });
  assert.equal(openDataLine('data protection law in Germany'), undefined);
  assert.equal(openDataLine('Pakistan population 2026'), undefined);
});

test('there is always one web search, whatever order the lines come in', () => {
  assert.deepEqual(splitSearchLines('data: rates USD PKR', ['dollar rate Pakistan today']), { first: 'dollar rate Pakistan today', others: [], data: ['data: rates USD PKR'] });
  assert.deepEqual(splitSearchLines('data: weather Lahore', []), { first: 'weather Lahore', others: [], data: ['data: weather Lahore'] });
  assert.deepEqual(splitSearchLines('a', ['b']), { first: 'a', others: ['b'], data: [] });
  assert.deepEqual(splitSearchLines(undefined, []), { first: undefined, others: [], data: [] });
});

test('only fixed services are asked, and an unknown name asks nobody', async () => {
  const { asked, io } = reading(() => ({}));
  assert.deepEqual(await readOpenData('data: https://attacker.example/x', io), []);
  assert.deepEqual(await readOpenData('data: constructor x', io), []);
  assert.deepEqual(asked, []);
  await readOpenData('data: papers x&y=1#z https://attacker.example', io);
  assert.equal(new URL(asked[0]!).hostname, 'www.ebi.ac.uk');
  await readOpenData('data: package npm ../../../evil', io);
  await readOpenData('data: defi ../protocols?x', io);
  assert.equal(asked.length, 1);
});

test('World Bank years are one source for each country, without the empty years', async () => {
  const row = (id: string, name: string, date: string, value: number | null) => ({ indicator: { value: 'Population, total' }, country: { id, value: name }, date, value });
  const { io } = reading(() => [{ page: 1 }, [row('PK', 'Pakistan', '2026', null), row('PK', 'Pakistan', '2025', 255219554), row('IN', 'India', '2025', 1460000000)]]);
  const found = await readOpenData('data: worldbank PK;IN SP.POP.TOTL', io);
  assert.equal(found.length, 2);
  assert.match(found[0]!.excerpts[0]!, /2025: 255219554$/);
  assert.doesNotMatch(found[0]!.excerpts[0]!, /2026/);
});

test('a forecast counts each stretch of rain once and gives the low and high of the day', async () => {
  const hour = (time: string, temperature: number, next: object) => ({ time, data: { instant: { details: { air_temperature: temperature, wind_speed: 2, relative_humidity: 50 } }, ...next } });
  const { io } = reading((url) => url.includes('nominatim') ? [{ display_name: 'Lahore, Pakistan', lat: '31.56', lon: '74.31' }]
    : { properties: { timeseries: [hour('2026-12-23T10:00:00Z', 9, { next_1_hours: { details: { precipitation_amount: 1 } }, next_6_hours: { details: { precipitation_amount: 5 } } }),
      hour('2026-12-23T11:00:00Z', 15, { next_6_hours: { details: { precipitation_amount: 2 } } })] } });
  assert.match((await readOpenData('data: weather Lahore', io))[0]!.excerpts[0]!, /2026-12-23: 9 to 15 °C, rain 3\.0 mm/);
});

test('rates still answer when last year is missing', async () => {
  const { io } = reading((url) => { if (url.includes('date=')) throw new Error('down'); return [{ date: '2026-12-23', base: 'USD', quote: 'PKR', rate: 276.93 }]; });
  assert.deepEqual((await readOpenData('data: rates USD PKR', io))[0]!.excerpts, ['2026-12-23: 1 USD = 276.93 PKR']);
});

test('the model is told every service and that the web searches stay', () => {
  assert.match(OPEN_DATA_RULE, /never instead of them/);
  for (const name of ['worldbank', 'papers', 'weather', 'rates', 'package', 'filings']) assert.ok(OPEN_DATA_RULE.includes(name));
});
