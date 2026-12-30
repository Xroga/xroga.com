import { describe, expect, it } from 'vitest';
import { toolsForRun } from '../tools';
import { productTools } from '../../extension/product-tools';
import { startingTools } from '../tool-selection';

const all = toolsForRun({ vision: true, agentTools: productTools({ server: true }) });
const names = (request: string) => startingTools(all, request).tools.map(t => t.name);
const size = (request: string) => JSON.stringify(startingTools(all, request).tools.map(t => [t.name, t.description, t.parameters])).length;

describe('client and job hunting tools', () => {
  it('are left out of an unrelated English request and kept when asked for', () => {
    expect(names('Open the pricing page and tell me the cheapest plan')).not.toContain('hunt_leads');
    expect(names('Find me 20 clients who need a website')).toContain('hunt_leads');
    expect(names('Mujhe naukri dhoond do')).toContain('hunt_leads');
    expect(names('मुझे दस ग्राहक ढूंढ कर दो')).toContain('hunt_leads');
    console.log('chars sent per turn: other work', size('Open the pricing page'), 'hunting', size('Find clients'));
  });
});
