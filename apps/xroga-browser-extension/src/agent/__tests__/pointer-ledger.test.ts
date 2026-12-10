import { describe, expect, it } from 'vitest';
import { PointerLedger } from '../pointer-ledger';

describe('PointerLedger', () => {
  const drag = { action: 'drag', tool: 'F6', at: [0.4, 0.3], to: [0.6, 0.5], fill: 'red' };
  it('has no signature for clicks and keys', () => {
    expect(PointerLedger.signature({ action: 'click', at: [0.1, 0.1] })).toBeUndefined();
    expect(PointerLedger.signature({ action: 'key', key: 'F6' })).toBeUndefined();
  });
  it('refuses an identical verified drag and allows it after undo', () => {
    const l = new PointerLedger();
    const sig = PointerLedger.signature(drag)!;
    expect(l.duplicate(sig)).toBeUndefined();
    const id = l.begin(sig);
    expect(l.duplicate(sig)).toBeUndefined();
    l.judge(id, true);
    expect(l.duplicate(sig)).toContain('already worked as action ' + id);
    l.noteKey('Control+Z');
    expect(l.duplicate(sig)).toBeUndefined();
  });
  it('allows a repeat of a drag that did nothing', () => {
    const l = new PointerLedger();
    const sig = PointerLedger.signature(drag)!;
    l.judge(l.begin(sig), false);
    expect(l.duplicate(sig)).toBeUndefined();
  });
  it('treats different ends as different actions', () => {
    const l = new PointerLedger();
    l.judge(l.begin(PointerLedger.signature(drag)!), true);
    expect(l.duplicate(PointerLedger.signature({ ...drag, to: [0.7, 0.5] })!)).toBeUndefined();
  });
});
