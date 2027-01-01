'use client';

import { useState } from 'react';
import { computer } from '@/lib/computer/store';
import styles from './ComputerFiles.module.css';
import { listedFiles } from '@/lib/computer/listedFiles';

/** What a computer task made, with a button to open each thing and its folder. */
export function ComputerFiles({ text }: { text: string }) {
  const [problem, setProblem] = useState<string>();
  const files = listedFiles(text);
  const open = async (target: string, folder?: boolean) => { setProblem(undefined); setProblem(await computer.open(target, folder)); };
  if (!files.length) return null;
  return (
    <div className={styles.card}>
      <ul className={styles.list}>
        {files.map(file => (
          <li key={file.path} className={styles.row}>
            <span className={styles.name} title={file.path}><strong>{file.name}</strong>{file.label ? <small>{file.label}</small> : null}</span>
            {file.opens ? <button type="button" className={styles.primary} onClick={() => open(file.path)}>Open</button> : null}
            <button type="button" className={styles.secondary} onClick={() => open(file.folder, true)}>Show folder</button>
          </li>
        ))}
      </ul>
      {problem ? <p role="status" className={styles.problem}>{problem}</p> : null}
    </div>
  );
}
