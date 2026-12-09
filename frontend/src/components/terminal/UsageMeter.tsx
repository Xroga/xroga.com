'use client';

import { useEffect, useRef, useState } from 'react';
import { Gauge } from 'lucide-react';
import { ChatBarPortalPopover } from '@/components/ui/ChatBarPortalPopover';
import { api } from '@/lib/api';
import { ModelAppPermissions } from './ModelAppPermissions';
import styles from './usageMeter.module.css';

type Usage = { capacityRemainingPercent: number | null; availableNowPercent: number | null };
const left = (usage: Usage | null) => usage?.capacityRemainingPercent ?? usage?.availableNowPercent ?? null;

/** What is left of the plan, shown quietly under the chat bar; the panel keeps the connected apps' permissions. */
export function UsageMeter() {
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [failed, setFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void api.billing.entitlement().then(result => {
      if (cancelled) return;
      setUsage(result);
      setFailed(false);
    }).catch(() => { if (!cancelled) setFailed(true); });
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 300_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [open]);

  const percent = left(usage);
  const shown = percent == null ? null : Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={styles.row}>
      <button ref={button} type="button" className={styles.button} onClick={() => setOpen(value => !value)}
        aria-haspopup="dialog" aria-expanded={open} aria-label={shown == null ? 'Plan usage' : `Plan usage: ${shown}% left`}>
        <Gauge aria-hidden="true" />
        <span>{failed ? 'Usage unavailable' : shown == null ? 'Usage' : `${shown}% left`}</span>
        {shown != null ? <i className={styles.track} aria-hidden="true"><b style={{ width: `${shown}%` }} data-low={shown < 15 ? 'true' : undefined} /></i> : null}
      </button>
      <ChatBarPortalPopover open={open} onClose={() => setOpen(false)} anchorRef={button} width={260}>
        <div className={styles.panel} data-testid="usage-panel">
          <div className={styles.heading}><strong>Plan usage</strong><span>{shown == null ? (failed ? 'Unavailable' : 'Checking…') : `${shown}% left`}</span></div>
          <div className={styles.bar} role="progressbar" aria-label="Capacity remaining" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown ?? undefined}>
            <span style={shown == null ? undefined : { width: `${shown}%` }} />
          </div>
          <a href="/dashboard#plan-usage" className={styles.link}>View plan and usage</a>
          {open ? <ModelAppPermissions /> : null}
        </div>
      </ChatBarPortalPopover>
    </div>
  );
}
