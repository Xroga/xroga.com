import { describe, expect, it } from 'vitest';
import { buildFrameTree } from '../perception/outline';
import { renderContent } from '../perception/read';

// A feed shows a post's age as a short text in <time>: "1d", "3mo".
const ax = (nodeId: string, role: string, name: string, parentId?: string, childIds: string[] = []) => ({
  nodeId, ignored: false, role: { type: 'role', value: role }, name: { type: 'computedString', value: name }, ...(parentId ? { parentId } : {}), childIds, backendDOMNodeId: Number(nodeId) });

describe('the age of a post', () => {
  it('is kept in the outline and in the text', () => {
    const nodes = [
      ax('1', 'RootWebArea', 'Feed', undefined, ['2']),
      ax('2', 'article', '', '1', ['3', '5', '7']),
      ax('3', 'heading', 'Ann Lee', '2', ['4']), ax('4', 'StaticText', 'Ann Lee', '3'),
      ax('5', 'time', '', '2', ['6']), ax('6', 'StaticText', '1d', '5'),
      ax('7', 'paragraph', '', '2', ['8']), ax('8', 'StaticText', 'My bakery', '7'),
    ];
    const roots = buildFrameTree({ frameId: 'f', sessionId: 's', loaderId: 'l', url: '', status: 'captured', nodes, fields: {} } as never, { deepCut: 0, unknownMasked: 0 } as never);
    expect(JSON.stringify(roots)).toContain('1d');
    expect(renderContent(roots, 'text')).toContain('1d');
  });
});
