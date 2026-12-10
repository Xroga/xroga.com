import { describe, expect, it } from 'vitest';
import { wordsIn } from '../words';
import { matchUserSkills } from '../user-skills';

describe('wordsIn', () => {
  it('finds words in any script, with or without spaces', () => {
    expect(wordsIn('Fix the invoice-report')).toEqual(['fix', 'the', 'invoice', 'report']);
    for (const text of ['बिल की रिपोर्ट बनाओ', 'ماہانہ رپورٹ بناؤ', 'сделай месячный отчет', '帮我做月度报告', 'ทำรายงานประจำเดือน'])
      expect(wordsIn(text).length).toBeGreaterThan(1);
  });
  it('matches a person\'s own skill written in their language', () => {
    const skill = { name: 'monthly', description: '帮我做月度报告', body: '', enabled: true } as never;
    expect(matchUserSkills([skill], '请做这个月的月度报告')).toEqual([skill]);
  });
});
