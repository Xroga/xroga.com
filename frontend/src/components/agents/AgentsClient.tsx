'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AgentGraph } from './AgentGraph';
import { BlackHoleRun } from './BlackHoleRun';
import { RUN_LABEL, STATE_LABEL, type AgentRun } from './agentLayout';
import styles from './agents.module.css';
import { NativeWorkspaceAnswer } from '@/components/native-openui/NativeWorkspaceAnswer';

const FINAL = new Set(['succeeded', 'failed', 'incomplete', 'cancelled']);

export function AgentsClient() {
  const [goal, setGoal] = useState('');
  const [run, setRun] = useState<AgentRun | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const runId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poll = useCallback(async () => {
    const id = runId.current;
    if (!id) return;
    try {
      const next = await apiFetch<AgentRun>(`/api/swarm/subagents/${id}`);
      setRun(next);
      if (FINAL.has(next.status)) { setBusy(false); return; }
    } catch { /* the run row does not exist until the first save; try again */ }
    timer.current = setTimeout(poll, 1500);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const start = async () => {
    if (!goal.trim() || busy) return;
    const id = crypto.randomUUID();
    runId.current = id; setRun(null); setError(''); setBusy(true);
    void poll();
    try {
      await apiFetch(`/api/swarm/subagents`, { method: 'POST', body: JSON.stringify({ goal, runId: id }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The run could not be started.');
    }
  };
  const cancel = async () => { if (runId.current) await apiFetch(`/api/swarm/subagents/${runId.current}/cancel`, { method: 'POST' }).catch(() => undefined); };

  return (
    <main className={styles.page}>
      <h1>Sub-agents</h1>
      <p>Give one goal. It is split into parts that work at the same time, then combined. Everything shown below is the stored state of that run.</p>
      <div className={styles.form}>
        <label htmlFor="goal">Goal</label>
        <textarea id="goal" value={goal} onChange={event => setGoal(event.target.value)} placeholder="For example: compare three databases for a small SaaS and recommend one" />
        <div className={styles.row}>
          <button type="button" className={`${styles.btn} ${styles.primary}`} disabled={busy || !goal.trim()} onClick={start}>Start</button>
          {busy ? <button type="button" className={styles.btn} onClick={cancel}>Cancel</button> : null}
        </div>
      </div>
      {error ? <div role="alert" className={styles.banner}>{error}</div> : null}
      {run ? (
        <section aria-live="polite" style={{ display: 'grid', gap: 16 }}>
          <div className={`${styles.banner} ${run.status === 'waiting_for_provider' ? styles.wait : ''}`}>{RUN_LABEL[run.status] ?? run.status}</div>
          <BlackHoleRun tasks={run.tasks} />
          <AgentGraph tasks={run.tasks} />
          <ul className={styles.list} aria-label="Tasks">
            {run.tasks.map(task => <li key={task.id} className={styles.item}><strong>{task.title}</strong><span>{STATE_LABEL[task.state] ?? task.state}{task.detail ? ` — ${task.detail}` : ''}</span></li>)}
          </ul>
          {run.answer ? <div className={styles.answer}><NativeWorkspaceAnswer answer={{ text: run.answer, library: 'xroga-native-v1', format: 'xroga-openui-v1' }} /></div> : null}
        </section>
      ) : null}
    </main>
  );
}
