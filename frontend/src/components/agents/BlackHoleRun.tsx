'use client';

import type { AgentTask } from './agentLayout';
import styles from './agents.module.css';

/**
 * The run as a black hole. One dot per stored task: working tasks orbit, queued tasks wait on the outer ring,
 * finished tasks have fallen in (they only count towards the centre). Nothing is drawn that is not a stored task.
 */
export function BlackHoleRun({ tasks }: { tasks: AgentTask[] }) {
  const working = tasks.filter(task => task.state === 'running');
  const queued = tasks.filter(task => task.state === 'pending');
  const done = tasks.filter(task => task.state === 'succeeded').length;
  const stopped = tasks.filter(task => ['failed', 'blocked', 'skipped'].includes(task.state)).length;
  const place = (count: number, index: number, radius: number) => {
    const angle = (index / Math.max(1, count)) * Math.PI * 2;
    return { x: 110 + Math.cos(angle) * radius, y: 110 + Math.sin(angle) * radius };
  };
  const label = `${working.length} working, ${queued.length} queued, ${done} finished, ${stopped} stopped`;
  return (
    <figure className={styles.hole} aria-label={label}>
      <svg viewBox="0 0 220 220" role="img" aria-label={label}>
        <circle cx="110" cy="110" r="94" className={styles.ringOuter} />
        <circle cx="110" cy="110" r="62" className={styles.ringInner} />
        <circle cx="110" cy="110" r="26" className={styles.core} />
        {queued.map((task, index) => { const p = place(queued.length, index, 94); return <circle key={task.id} cx={p.x} cy={p.y} r="4" className={styles.dotQueued}><title>{task.title}: queued</title></circle>; })}
        <g className={styles.spin}>
          {working.map((task, index) => { const p = place(working.length, index, 62); return <circle key={task.id} cx={p.x} cy={p.y} r="5" className={styles.dotWorking}><title>{task.title}: working</title></circle>; })}
        </g>
        <text x="110" y="108" textAnchor="middle" className={styles.coreNumber}>{done}</text>
        <text x="110" y="124" textAnchor="middle" className={styles.coreLabel}>finished</text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}
