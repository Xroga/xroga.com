'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { computer } from '@/lib/computer/store';
import { terminalSession } from '@/lib/computer/terminalSession';
import styles from '@/components/code/code.module.css';

/** Commands typed here run on the reader's own computer, through the Xroga window they opened there. */
export default function ComputerTerminal({ checks }: { checks: readonly string[] }) {
  const { connected, waiting } = useSyncExternalStore(computer.subscribe, computer.state, computer.state);
  const { entries, cwd, running } = useSyncExternalStore(terminalSession.subscribe, terminalSession.state, terminalSession.state);
  const [line, setLine] = useState('');
  const [back, setBack] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (computer.paired()) void computer.check(); }, []);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }); }, [entries]);
  const typed = entries.map((entry) => entry.command);
  const submit = () => {
    if (!line.trim()) return;
    void terminalSession.enter(line);
    setLine(''); setBack(0);
  };
  const recall = (step: number) => {
    const next = Math.min(typed.length, Math.max(0, back + step));
    setBack(next); setLine(next ? typed[typed.length - next]! : '');
  };
  return <div className={styles.terminal}>
    {checks.map((text, index) => {
      const kind = ({ '✓': 'ok', '✗': 'bad', '–': 'skip', '$': 'command' } as const)[text[0] as '✓' | '✗' | '–' | '$'];
      if (kind === 'command') return <p key={index} data-kind={kind}><b>$</b>{text.slice(1)}</p>;
      return <p key={index} data-kind={kind}>{kind ? <><span className={styles.tag}>{kind === 'ok' ? 'PASS' : kind === 'bad' ? 'FAIL' : 'SKIP'}</span>{text.slice(1).trim()}</> : text || ' '}</p>;
    })}
    {/* The same greeting the window on the computer shows. */}
    {connected ? <div className="xv-term-brand"><strong>XROGA</strong><span>Super Intelligence, running on your computer</span><em>Your computer is connected. Type any command below.</em></div> : null}
    {entries.map((entry) => <div key={entry.id}>
      <p data-kind="command"><b>{entry.cwd || '~'} &gt; </b>{entry.command}</p>
      {entry.output ? <p data-kind={entry.exitCode ? 'bad' : undefined}>{entry.output}</p> : null}
      {entry.exitCode ? <p data-kind="skip">exit {entry.exitCode}</p> : null}
    </div>)}
    {connected ? <form className={styles.entry} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <b>{running ? '…' : `${cwd || '~'} >`}</b>
      <input value={line} onChange={(event) => setLine(event.target.value)} spellCheck={false} autoComplete="off" autoCapitalize="off"
        aria-label={running ? 'Answer the running command' : 'Command to run on your computer'} placeholder={running ? 'Type an answer and press Enter' : 'Type a command and press Enter'}
        onKeyDown={(event) => { if (event.key === 'ArrowUp') { event.preventDefault(); recall(1); } if (event.key === 'ArrowDown') { event.preventDefault(); recall(-1); } }} />
      {running ? <button type="button" onClick={() => void terminalSession.kill()}>Stop</button> : null}
    </form> : <div className={styles.connect}>
      <p>This terminal runs commands on your own computer. Connect it once, then type here.</p>
      <button type="button" onClick={() => computer.connect()}>{waiting ? 'Waiting for your computer…' : 'Connect my computer'}</button>
    </div>}
    <div ref={end} />
  </div>;
}
