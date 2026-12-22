import { describe, expect, it } from 'vitest';
import { requestShape } from '../request-shape';

describe('requestShape', () => {
  it('splits a request into its parts and names the largest tool results, without any content', () => {
    const shape = requestShape(
      'S'.repeat(100),
      [{ name: 'read', description: 'd', parameters: { type: 'object' } }],
      [
        { role: 'user', parts: [{ type: 'text', text: 'u'.repeat(30) }, { type: 'image', image: 'x' }] },
        { role: 'assistant', parts: [{ type: 'text', text: 'a'.repeat(20) }] },
        { role: 'tool', parts: [{ type: 'tool-result', toolName: 'find_opportunities', text: 'r'.repeat(500) }] },
        { role: 'tool', parts: [{ type: 'tool-result', toolName: 'snapshot', text: 'p'.repeat(900) }] },
      ],
    );
    expect(shape.system).toBe(100);
    expect(shape.user).toBe(30);
    expect(shape.assistant).toBe(20);
    expect(shape.results).toBe(1400);
    expect(shape.images).toBe(1);
    expect(shape.toolCount).toBe(1);
    expect(shape.biggest).toEqual(['snapshot:900', 'find_opportunities:500']);
    expect(shape.total).toBe(100 + shape.tools + 30 + 20 + 1400);
    expect(JSON.stringify(shape)).not.toContain('rrrr');
  });
});
