import { describe, expect, it } from 'vitest';
import { mergePlaces, parseMapsBatch, plusCode } from '../maps-batch';

function entity(over: Record<number, unknown> = {}): unknown[] {
  const e: unknown[] = new Array(210).fill(null);
  e[11] = 'Smile Clinic'; e[13] = ['Dentist']; e[18] = 'Street 1, Dubai'; e[7] = ['https://smile.example']; e[178] = [['+971 4 123 4567']];
  e[4] = [null, null, '$$', null, null, null, null, 4.6, 120]; e[9] = [null, null, 25.2048, 55.2708]; e[78] = 'ChIJabc'; e[10] = '0x1:0x2';
  for (const [k, v] of Object.entries(over)) e[Number(k)] = v;
  return e;
}
function batch(entities: unknown[]): string {
  const root: unknown[] = new Array(70).fill(null);
  root[64] = entities.map(en => [null, en]);
  return ")]}'\n" + JSON.stringify(root);
}

describe('google maps result batches', () => {
  it('reads the fields of a place', () => {
    const [p] = parseMapsBatch(batch([entity()]));
    expect(p).toMatchObject({ title: 'Smile Clinic', category: 'Dentist', address: 'Street 1, Dubai', phone: '+971 4 123 4567', website: 'https://smile.example', rating: 4.6, reviews: 120, latitude: 25.2048, placeId: 'ChIJabc' });
    expect(p!.plusCode).toMatch(/^[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2}$/);
  });
  it('skips a place without a name and survives bad input', () => {
    expect(parseMapsBatch(batch([entity({ 11: null }), entity({ 11: 'B' })])).map(p => p.title)).toEqual(['B']);
    expect(parseMapsBatch('not json')).toEqual([]);
    expect(parseMapsBatch(')]}\'\n[1,2]')).toEqual([]);
  });
  it('merges batches without repeats', () => {
    const a = batch([entity(), entity({ 11: 'Other', 10: '0x3:0x4' })]);
    const b = batch([entity(), entity({ 11: 'Third', 10: '0x5:0x6' })]);
    expect(mergePlaces([a, b]).map(p => p.title)).toEqual(['Smile Clinic', 'Other', 'Third']);
  });
  it('plus code of a known point', () => {
    // 20.3700625, 2.7821875 is the example cell 7FG49Q00+ in the Open Location Code specification (ten digits 7FG49QCJ+2V)
    expect(plusCode(20.3700625, 2.7821875)).toBe('7FG49QCJ+2V');
  });
});
