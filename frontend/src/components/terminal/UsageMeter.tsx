'use client';

import { useEffect, useRef, useState } from 'react';
import { ChatBarPortalPopover } from '@/components/ui/ChatBarPortalPopover';
import { api } from '@/lib/api';
import { ModelAppPermissions } from './ModelAppPermissions';
import styles from './usageMeter.module.css';
import { usageTone, usedPercent } from './usageGauge';

type Usage = { capacityRemainingPercent: number | null; availableNowPercent: number | null; nextUnlockAt: string | null };

/** A gauge whose needle turns right as more is used. */
function Gauge({ used, tone }: { used: number | undefined; tone: string }) {
  const angle = -90 + 1.8 * (used ?? 0);
  return (
    <svg viewBox="0 0 24 24" className={styles.gauge} data-tone={tone} aria-hidden="true">
      <path d="M3.5 17a9 9 0 1 1 17 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity=".45" />
      <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '12px 16px' }} className={styles.needle}>
        <path d="M12 16V7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="12" cy="16" r="1.7" fill="currentColor" />
    </svg>
  );
}

function Row({ label, remaining }: { label: string; remaining: number | null }) {
  const used = usedPercent(remaining);
  return (
    <div className={styles.item}>
      <div><span>{label}</span><strong>{used === undefined ? 'Not available' : `${used}% used`}</strong></div>
      <div className={styles.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}>
        <span data-tone={usageTone(used)} style={{ width: `${used ?? 0}%` }} />
      </div>
    </div>
  );
}

/** Plan usage under the chat bar: only a gauge, which opens the figures and the connected apps' permissions. */
export function UsageMeter() {
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void api.billing.entitlement().then(result => { if (!cancelled) setUsage(result); }).catch(() => undefined);
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 300_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [open]);

  const used = usedPercent(usage?.capacityRemainingPercent ?? usage?.availableNowPercent);
  const tone = usageTone(used);
  const resets = usage?.nextUnlockAt ? new Date(usage.nextUnlockAt) : undefined;
  return (
    <div className={styles.row}>
      <button ref={button} type="button" className={styles.button} data-tone={tone} onClick={() => setOpen(value => !value)}
        aria-haspopup="dialog" aria-expanded={open} aria-label={used === undefined ? 'Plan usage' : `Plan usage: ${used}% used`}>
        <Gauge used={used} tone={tone} />
      </button>
      <ChatBarPortalPopover open={open} onClose={() => setOpen(false)} anchorRef={button} width={300}>
        <div className={styles.panel} data-testid="usage-panel">
          <div className={styles.heading}><strong>Plan usage</strong>{resets && !Number.isNaN(resets.getTime()) ? <span>More at {resets.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span> : null}</div>
          <Row label="Available now" remaining={usage?.availableNowPercent ?? null} />
          <Row label="Whole plan" remaining={usage?.capacityRemainingPercent ?? null} />
          <a href="/dashboard#plan-usage" className={styles.link}>See all</a>
          {open ? <ModelAppPermissions /> : null}
        </div>
      </ChatBarPortalPopover>
    </div>
  );
}
