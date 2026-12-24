'use client';

import { useEffect, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { holderId, RUNS_CHANGED, runsHere } from '@/lib/work/leases';

/** What the same person has running in another tab or on another device, read when they come back to this one. */
export function WorkingElsewhere() {
  const [tasks, setTasks] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      void apiFetch<{ working: Array<{ resource: string; holder: string; label: string }> }>('/api/work')
        .then(({ working }) => { if (!gone) setTasks(working.filter(item => item.resource.startsWith('run:') && item.holder !== holderId() && !runsHere(item.resource)).map(item => item.label || 'A task')); })
        // Signed out or unreachable: nothing is claimed about other devices.
        .catch(() => { if (!gone) setTasks([]); });
    };
    read();
    document.addEventListener('visibilitychange', read);
    window.addEventListener('focus', read);
    window.addEventListener(RUNS_CHANGED, read);
    return () => { gone = true; document.removeEventListener('visibilitychange', read); window.removeEventListener('focus', read); window.removeEventListener(RUNS_CHANGED, read); };
  }, []);
  if (!tasks.length) return null;
  return <p role="status" style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '0 0 6px', fontSize: 13, opacity: .75, minWidth: 0 }}>
    <MonitorSmartphone aria-hidden="true" width={14} height={14} style={{ flex: 'none' }} />
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} dir="auto">
      Also running elsewhere: {tasks[0]}{tasks.length > 1 ? ` and ${tasks.length - 1} more` : ''}
    </span>
  </p>;
}
