'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ChangedLine } from '@/lib/browserBuilder/lineChanges';
import styles from './code.module.css';

/** A change as an editor shows it: what was added on green, what was removed on red. */
export default function DiffView({ name, lines, added, removed, folded }: { name?: string; lines: readonly ChangedLine[]; added?: number; removed?: number; /** Set to let the reader fold the file; true starts it folded. */ folded?: boolean }) {
  const [closed, setClosed] = useState(folded ?? false);
  const folds = folded !== undefined;
  let at = 0;
  const numbered = !lines.some((line) => line.text === '…');
  return <div className={styles.surface}>
    {name ? <div className={styles.bar} role={folds ? 'button' : undefined} tabIndex={folds ? 0 : undefined} aria-expanded={folds ? !closed : undefined}
      onClick={folds ? () => setClosed(!closed) : undefined} onKeyDown={folds ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setClosed(!closed); } } : undefined}
      style={folds ? { cursor: 'pointer' } : undefined}>
      {folds ? <ChevronDown aria-hidden="true" width={14} height={14} style={{ flex: 'none', transform: closed ? 'rotate(-90deg)' : undefined }} /> : null}
      <span className={styles.name}>{name}</span>
      <span className={styles.added}>+{added ?? lines.filter((line) => line.mark === '+').length}</span>
      <span className={styles.removed}>−{removed ?? lines.filter((line) => line.mark === '-').length}</span>
    </div> : null}
    {closed ? null : <div className={styles.scroll} tabIndex={0} aria-label={name ? `Changes to ${name}` : 'Changes'}>
      <div className={styles.lines}>{lines.map((line, index) => {
        if (line.mark !== '-') at++;
        return <div key={index} className={styles.line} data-mark={line.mark}>
          <span className={styles.number} aria-hidden="true">{numbered && line.mark !== '-' ? at : ''}</span>
          <span className={styles.mark} aria-hidden="true">{line.mark === '-' ? '−' : line.mark}</span>
          <code>{line.text || ' '}</code>
        </div>;
      })}</div>
    </div>}
  </div>;
}

export const asAdded = (text: string): ChangedLine[] => text.replace(/\n$/, '').split('\n').map((line) => ({ mark: '+', text: line }));
