import { describe, expect, it } from 'vitest';
import { groupLabel } from '../activity-label';
import type { ToolRow } from '@src/ui/protocol';

const row = (toolCallId: string, tool: string, status: ToolRow['status'] = 'done') => ({ toolCallId, tool, status }) as ToolRow;

describe('groupLabel', () => {
  it('counts the steps by what they did and says what failed', () => {
    const label = groupLabel([row('1', 'navigate'), row('2', 'read'), row('3', 'snapshot'), row('4', 'click', 'failed'), row('5', 'plugin_read')]);
    expect(label).toBe('Opened a page, Read pages 2 times, Clicked once, Used a connected app, 1 failed');
  });
});
