import { describe, expect, it } from 'vitest';
import { sendButtonArrived } from '../gate';

const before = { category: 'submit' as const, reason: 'Enter submits the form (GET «https://a.test/chat»)', basis: 'submit: x → GET https://a.test/chat' };
const now = (reason: string, where = 'GET https://a.test/chat', category: 'submit' | 'pay' = 'submit') => ({ category, reason, basis: `${category}: ${reason} → ${where}` });

describe('a Send button that appears once there is text', () => {
  it('is the same submission', () => {
    expect(sendButtonArrived('enter', before, now('Enter submits through «Send prompt»'))).toBe(true);
  });
  it('is not when the address, the kind or the button differ', () => {
    expect(sendButtonArrived('enter', before, now('Enter submits through «Send prompt»', 'POST https://b.test/pay'))).toBe(false);
    expect(sendButtonArrived('enter', before, now('Enter submits through «Send money»', undefined, 'pay'))).toBe(false);
    expect(sendButtonArrived('enter', before, now('Enter submits through «Publish post»'))).toBe(false);
    expect(sendButtonArrived('activate', before, now('Enter submits through «Send prompt»'))).toBe(false);
  });
});
