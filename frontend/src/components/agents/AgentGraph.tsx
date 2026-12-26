'use client';

import { useMemo, useState } from 'react';
import { STATE_LABEL, layoutAgents, type AgentTask } from './agentLayout';
import styles from './agents.module.css';

const W = 190, H = 54, GX = 70, GY = 18;

/** The live picture of one run. Every node is a stored task and every line a stored relation. */
export function AgentGraph({ tasks }: { tasks: AgentTask[] }) {
  const { nodes, edges, levels } = useMemo(() => layoutAgents(tasks), [tasks]);
  const [selected, setSelected] = useState<string | null>(null);
  const at = new Map(nodes.map(node => [node.task.id, node]));
  const width = Math.max(1, levels) * (W + GX) + 20;
  const height = Math.max(1, ...nodes.map(node => node.row + 1)) * (H + GY) + 20;
  const pos = (id: string) => { const n = at.get(id)!; return { x: 10 + n.level * (W + GX), y: 10 + n.row * (H + GY) }; };
  const chosen = tasks.find(task => task.id === selected);
  return (
    <div>
      <div className={styles.scroll}>
        <svg role="img" aria-label={`Agent graph with ${tasks.length} tasks`} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {edges.map(edge => {
            const a = pos(edge.from), b = pos(edge.to);
            return <path key={`${edge.from}>${edge.to}`} className={`${styles.edge} ${edge.kind === 'spawn' ? styles.spawn : ''}`} d={`M${a.x + W},${a.y + H / 2} C${a.x + W + GX / 2},${a.y + H / 2} ${b.x - GX / 2},${b.y + H / 2} ${b.x},${b.y + H / 2}`} />;
          })}
          {nodes.map(({ task }) => {
            const p = pos(task.id);
            return (
              <g key={task.id} className={`${styles.node} ${styles[`s_${task.state}`] ?? ''}`} transform={`translate(${p.x},${p.y})`} tabIndex={0} role="button"
                aria-label={`${task.title}: ${STATE_LABEL[task.state] ?? task.state}`} data-selected={selected === task.id || undefined}
                onClick={() => setSelected(task.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(task.id); } }}>
                <rect width={W} height={H} rx="12" className={task.state === 'running' ? styles.pulse : undefined} />
                <text x="12" y="22">{task.title.length > 24 ? `${task.title.slice(0, 23)}…` : task.title}</text>
                <text x="12" y="40" opacity=".7">{STATE_LABEL[task.state] ?? task.state}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {chosen ? (
        <div className={styles.banner} style={{ marginTop: 12 }}>
          <strong>{chosen.title}</strong> · {STATE_LABEL[chosen.state] ?? chosen.state} · attempts {chosen.attempts}
          <div>id {chosen.id}{chosen.parentId ? ` · started by ${chosen.parentId}` : ''}</div>
          {chosen.dependsOn.length ? <div>waits for {chosen.dependsOn.join(', ')}</div> : null}
          {chosen.detail ? <div>{chosen.detail}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
