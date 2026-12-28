import { describe, expect, it } from 'vitest';
import { parseWider, widen, type WidenState } from '../hunt-widen';

const state: WidenState = { request: 'clients for my agency', offer: 'web development', queries: ['need a website'], communities: ['https://community.known.test'], yields: [], needEmail: true };
const directory = async () => ({ topics: [{ title: 'Shop owners', featured_link: 'https://shop.test', tags: [{ name: 'ecommerce' }] }, { title: 'Known', featured_link: 'https://community.known.test/x', tags: [] }, { title: 'Space game', featured_link: 'https://game.test', tags: ['gaming'] }] });

describe('where a hunt looks next', () => {
  it('reads the plan inside a fence and drops what is not an address', () => {
    expect(parseWider('```json\n{"queries":["site keeps crashing"],"communities":["https://a.test","r/shopify"],"topics":["ecommerce"]}\n```')).toEqual({ queries: ['site keeps crashing'], communities: ['https://a.test'], topics: ['ecommerce'], web: [], pages: [] });
    expect(parseWider('sorry')).toEqual({ queries: [], communities: [], topics: [], web: [], pages: [] });
  });

  it('adds forums the model picks from the public directory, and never repeats a phrase or a community', async () => {
    const prompts: string[] = [];
    const say = async (_s: string, p: string) => { prompts.push(p); return prompts.length === 1 ? '{"queries":["Need a website","who built your store"],"communities":["https://community.known.test/","https://named.test"],"topics":["ecommerce"]}' : '1'; };
    const out = await widen(state, say, directory);
    expect(out).toEqual({ queries: ['who built your store'], communities: ['https://named.test', 'https://shop.test'], web: [], pages: [] });
    expect(prompts[1]).toContain('1. Shop owners (ecommerce)');
    expect(prompts[1]).not.toContain('Known');
  });

  it('still answers when the directory is down', async () => {
    const out = await widen(state, async () => '{"queries":["a b"],"communities":[],"topics":["x"]}', async () => { throw new Error('504'); });
    expect(out).toEqual({ queries: ['a b'], communities: [], web: [], pages: [] });
  });
});
