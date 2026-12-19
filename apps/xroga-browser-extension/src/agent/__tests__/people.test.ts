import { describe, expect, it } from 'vitest';
import { extractPeople } from '../people';

describe('extractPeople', () => {
  it('takes names the page pairs with a role', () => {
    const html = '<div class="card"><h3>Amira Khan</h3></div><p>Amira Khan, Founder &amp; CEO</p><li>Managing Director: John Reyes</li><li>Mark Lee - Practice Manager</li>';
    const p = extractPeople(html);
    expect(p.map(x => x.name)).toEqual(expect.arrayContaining(['Amira Khan', 'John Reyes', 'Mark Lee']));
    expect(p.find(x => x.name === 'Amira Khan')!.title).toMatch(/Founder/i);
  });
  it('skips testimonials, former holders, assistants and headings', () => {
    const html = '<p>Sara Ford - Customer</p><p>Tom Hill, former CEO</p><p>Ann Cole, Assistant to the CEO</p><h2>Meet Our Director</h2><p>"Great service" said Paul West, owner of a rival shop</p>';
    expect(extractPeople(html)).toEqual([]);
  });
  it('reads schema.org people', () => {
    expect(extractPeople('<script type="application/ld+json">{"@type":"Person","name":"Lina Ortiz","jobTitle":"Owner"}</script>')[0]).toMatchObject({ name: 'Lina Ortiz', title: 'Owner' });
  });
});

import { titleRank } from '../people';
describe('title rank', () => {
  it('puts owners first and does not mistake near-titles', () => {
    expect(titleRank('Owner')).toBeGreaterThan(titleRank('Marketing Manager'));
    expect(titleRank('Vice President')).toBeLessThan(titleRank('President'));
    expect(titleRank('Partnerships Manager')).toBeLessThan(titleRank('Partner'));
    expect(titleRank('Assistant to the CEO')).toBeLessThan(titleRank('CEO'));
    expect(extractPeopleOrder()).toEqual(['Zed Owner', 'Amy Boss']);
  });
});
function extractPeopleOrder() { return extractPeople('<p>Amy Boss, Marketing Manager</p><p>Zed Owner, Owner</p>').map(p => p.name === 'Amy Boss' ? 'Amy Boss' : 'Zed Owner'); }
