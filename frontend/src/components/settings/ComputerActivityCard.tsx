'use client';

import { useState } from 'react';
import { ChevronRight, CircleCheck, CircleSlash, CircleX, History, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/api';
import type { HistoryRun, Operation } from '@/lib/computer/history';
import type { Device } from '@/lib/computer/devices';
import { Button } from '@/components/ui/Button';
import { SettingsCard } from '@/components/settings/SettingsPrimitives';

const took = (ms: number) => ms < 1_000 ? 'under 1 s' : ms < 60_000 ? `${Math.round(ms / 1_000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1_000)} s`;
const isStep = (item: Operation) => item.name.startsWith('tool.');
const sum = (run: HistoryRun, name: (item: Operation) => boolean) => run.operations.filter(name).reduce((all, item) => all + item.ms, 0);
const ICONS = { done: <CircleCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="Done" />, failed: <CircleX className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" aria-label="Failed" />, stopped: <CircleSlash className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-label="Stopped" /> };

/** What Xroga did on the person's computer, task by task. Read only when it is asked for. */
export function ComputerActivityCard() {
  const [runs, setRuns] = useState<HistoryRun[]>();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const [keys, setKeys] = useState<Device[]>();

  async function work(what: () => Promise<void>) {
    setBusy(true);
    try { await what(); } catch (error) { toast.error((error as Error).message || 'The history could not be reached. Try it again.'); } finally { setBusy(false); }
  }
  const show = () => work(async () => setRuns((await apiFetch<{ runs: HistoryRun[] }>('/api/computer/history')).runs));
  const showKeys = () => work(async () => setKeys((await apiFetch<{ devices: Device[] }>('/api/computer/devices')).devices.filter(device => device.background)));
  const removeKey = (id: string) => work(async () => { await apiFetch(`/api/computer/devices/${id}`, { method: 'DELETE' }); setKeys(all => all?.filter(device => device.id !== id)); });
  const clear = () => work(async () => { await apiFetch('/api/computer/history', { method: 'DELETE' }); setRuns([]); setAsking(false); toast.success('Computer activity cleared'); });

  return (
    <SettingsCard>
      <h3 className="text-sm font-medium text-[var(--text-primary)]">Computer activity</h3>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">
        What Xroga did on your computer, and how long it took. Only your request and plain step names are kept, never commands, typed text or file contents.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={busy && !asking} onClick={() => void show()}>
          <History className="h-3.5 w-3.5" aria-hidden="true" /> {runs ? 'Refresh' : 'Show activity'}
        </Button>
        {runs?.length ? asking ? (
          <>
            <Button variant="danger" size="sm" loading={busy} onClick={() => void clear()}>Clear for good</Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setAsking(true)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear</Button>
        ) : null}
      </div>
      {runs && !runs.length && <p className="mt-3 text-xs text-[var(--text-muted)]">Nothing has been done on a computer yet.</p>}
      {runs?.length ? (
        <ul className="mt-3 max-h-96 space-y-1 overflow-y-auto">
          {runs.map(run => {
            const steps = run.operations.filter(isStep), ended = run.operations.findLast(item => item.name === 'workspace.response_delivered');
            const title = run.operations.find(item => item.name === 'user.request_received')?.what || 'Task';
            return (
              <li key={run.run}>
                <details className="group rounded-token-sm border border-[var(--border-subtle)] px-3 py-2">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-[var(--text-primary)]">
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-open:rotate-90" aria-hidden="true" />
                    {ICONS[ended?.state ?? 'stopped']}
                    <span className="min-w-0 flex-1 truncate">{title}</span>
                    <span className="shrink-0 text-xs text-[var(--text-muted)]">{new Date(run.at).toLocaleString()}</span>
                  </summary>
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    {took(run.ms)} in all: {took(sum(run, item => item.name.startsWith('agent.')))} deciding, {took(sum(run, isStep))} on the computer
                    {run.operations.some(item => item.name === 'approval.wait') ? `, ${took(sum(run, item => item.name === 'approval.wait'))} waiting for you` : ''}.
                  </p>
                  <ol className="mt-2 space-y-1">
                    {steps.map(step => (
                      <li key={step.seq} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        {ICONS[step.state]}<span className="min-w-0 flex-1 truncate">{step.what}</span><span className="shrink-0 text-[var(--text-muted)]">{took(step.ms)}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
        <p className="text-xs text-[var(--text-secondary)]">Computers that may finish your tasks with the page closed. Each stays until you remove it.</p>
        <Button variant="secondary" size="sm" className="mt-2" disabled={busy} onClick={() => void showKeys()}>{keys ? 'Refresh' : 'Show computers'}</Button>
        {keys && !keys.length && <p className="mt-2 text-xs text-[var(--text-muted)]">None.</p>}
        {keys?.map(device => (
          <div key={device.id} className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="min-w-0 flex-1 truncate">{device.name.replace('Background tasks: ', '')}{device.lastSeen ? `, last used ${new Date(device.lastSeen).toLocaleDateString()}` : ''}</span>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void removeKey(device.id)}>Remove</Button>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}
