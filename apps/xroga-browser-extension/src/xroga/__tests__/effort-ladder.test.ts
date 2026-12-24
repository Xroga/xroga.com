import { describe, expect, it } from 'vitest';
import { EffortControl, startingEffort } from '../effort';

const fail = { error: true };
describe('starting effort from the request', () => {
  it('is none for ordinary work, including speed and politeness words', () => {
    for (const t of ['open the ads library and search for nike', 'please quickly read the first campaign', 'run a read-only query on users', 'complete the form fast']) expect(startingEffort(t).level, t).toBe('none');
  });
  it('is max when full effort is asked for, in English or Hindi', () => {
    for (const t of ['use your full potential on this', 'put your full effort into it', 'give me the most advanced result possible', 'do whatever it takes to make it profitable', 'poori koshish karo', 'फुल एफर्ट लगाओ', 'go all out']) expect(startingEffort(t).level, t).toBe('max');
  });
  it('is high for an advanced or diagnostic request', () => {
    for (const t of ['diagnose why my campaigns are not converting', 'do a deep audit of my google ads account', 'plan a multi-table migration, root cause first', 'I need a professional-level restructure']) expect(startingEffort(t).level, t).toBe('high');
  });
});

describe('the escalation ladder', () => {
  const make = () => new EffortControl('none', { ladder: true });
  it('one failure does nothing; two in a row go to high; two more to max', () => {
    const e = make();
    e.noteTurn(false, fail); expect(e.level).toBe('none');
    e.noteTurn(false, fail); expect(e.level).toBe('high');
    e.noteTurn(false, fail); expect(e.level).toBe('high');
    e.noteTurn(false, fail); expect(e.level).toBe('max');
  });
  it('a raised level steps down one after three turns of progress, and back up on the next failures', () => {
    const e = make();
    for (let i = 0; i < 4; i++) e.noteTurn(false, fail);
    expect(e.level).toBe('max');
    e.noteTurn(false); e.noteTurn(false); expect(e.level).toBe('max');
    e.noteTurn(false); expect(e.level).toBe('high');
    e.noteTurn(false); e.noteTurn(false); e.noteTurn(false); expect(e.level).toBe('none');
    e.noteTurn(false, fail); e.noteTurn(false, fail); expect(e.level).toBe('high');
  });
  it('never steps below the level the request asked for', () => {
    const e = make(); e.begin('high', 'asked');
    e.noteTurn(true); expect(e.level).toBe('max');
    for (let i = 0; i < 10; i++) e.noteTurn(false);
    expect(e.level).toBe('high');
  });
  it('a success between failures resets the count, so scattered errors do not escalate', () => {
    const e = make();
    for (let i = 0; i < 5; i++) { e.noteTurn(false, fail); e.noteTurn(false); }
    expect(e.level).toBe('none');
  });
  it('a stall steps up one level; a request can only raise the start', () => {
    const e = make(); e.begin('high', 'asked'); e.begin('none', 'x'); expect(e.level).toBe('high');
    e.noteTurn(true); expect(e.level).toBe('max');
  });
  it('a resumed task keeps its level and count, and every change is reported for saving', () => {
    const seen: Array<{ level: string; failures: number }> = [];
    const e = new EffortControl('none', { ladder: true, onChange: s => seen.push(s) });
    e.noteTurn(false, fail); e.noteTurn(false, fail);
    expect(seen.at(-1)).toEqual({ level: 'high', failures: 0 });
    const again = make(); again.restore({ level: 'high', failures: 1 });
    again.noteTurn(false, fail); expect(again.level).toBe('max');
  });
  it('separate runs do not share state', () => {
    const a = make(), b = make();
    a.noteTurn(false, fail); a.noteTurn(false, fail);
    expect(a.level).toBe('high'); expect(b.level).toBe('none');
  });
});
