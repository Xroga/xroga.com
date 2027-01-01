import { describe, expect, it } from 'vitest';
import { messageTime, messageTimeFull } from '../message-time';

// Built from local parts, so the expected words are the same in every time zone the test runs in.
const at = new Date(2027, 0, 1, 15, 33).getTime();

describe('the date and time of a command', () => {
  it('always names the day, month, year and time, however recent', () => {
    expect(messageTime(at, 'en')).toMatch(/^Jan 1, 2027, 3:33\sPM$/);
  });

  it('names the time zone in the tooltip', () => {
    expect(messageTimeFull(at, 'en')).toMatch(/Friday, January 1, 2027 at 3:33:00\sPM \S+/);
  });
});
