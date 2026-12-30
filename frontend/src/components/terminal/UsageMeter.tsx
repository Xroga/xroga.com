'use client';

import { useEffect, useRef, useState } from 'react';
import { AnchoredPortalPopover } from '@/components/ui/AnchoredPortalPopover';
import { api } from '@/lib/api';
import styles from './usageMeter.module.css';
import Link from 'next/link';
import { creditsLeft, OUT_OF_CREDITS, planLine, usageStatus, usageTone, usedPercent } from './usageGauge';

type Usage = { capacityRemainingPercent: number | null; availableNowPercent: number | null; nextUnlockAt: string | null; endsAt?: string | null; state?: string };

/** When the credits come back, in the reader's own time; empty when the plan does not say. */
function resetText(usage: Usage | null) {
  const at = Date.parse(usage?.nextUnlockAt ?? usage?.endsAt ?? '');
  return at > Date.now() ? new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
}

function OutOfCredits({ usage }: { usage: Usage | null }) {
  const when = resetText(usage);
  return (
    <p className={styles.out} role="status">
      {OUT_OF_CREDITS} {when ? `Wait for the reset on ${when}` : 'Wait for the next reset'}, or <Link href="/dashboard/upgrade">upgrade to add more</Link>.
    </p>
  );
}

/** A gauge whose needle falls to the left as the credits run down. */
function Gauge({ used, tone }: { used: number | undefined; tone: string }) {
  const angle = 90 - 1.8 * (used ?? 0);
  return (
    <svg viewBox="0 0 24 24" className={styles.gauge} data-tone={tone} aria-hidden="true">
      {/* The used part of the dial is red and what is left is green. */}
      <path d="M3.5 17a9 9 0 1 1 17 0" fill="none" stroke={used === undefined ? 'currentColor' : '#f0523f'} strokeWidth="2.4" strokeLinecap="round" opacity={used === undefined ? '.45' : undefined} />
      {used !== undefined && used < 100 ? <path d="M3.5 17a9 9 0 1 1 17 0" pathLength={100} strokeDasharray={`${100 - used} 100`} fill="none" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" /> : null}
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
      <div><span>{label}</span><strong>{used === undefined ? 'Not available' : `${100 - used}% left`}</strong></div>
      <div className={styles.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used === undefined ? undefined : 100 - used}>
        <span style={{ width: `${used === undefined ? 0 : 100 - used}%` }} />
      </div>
    </div>
  );
}

export const USAGE_CHANGED = 'xroga:usage-changed';

/** Plan usage under the chat bar: only a gauge, which opens the figures and the connected apps' permissions. */
export function UsageMeter({ beside = false }: { /** The smaller one beside the reader's name in the sidebar. */ beside?: boolean }) {
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void api.billing.entitlement().then(result => { if (!cancelled) setUsage(result); }).catch(() => undefined);
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 300_000);
    // A finished reply has spent credits; the figure settles a moment after it.
    let settle = 0;
    const spent = () => { window.clearTimeout(settle); settle = window.setTimeout(load, 1500); };
    window.addEventListener(USAGE_CHANGED, spent);
    return () => { cancelled = true; window.clearInterval(timer); window.clearTimeout(settle); window.removeEventListener(USAGE_CHANGED, spent); };
  }, [open]);

  const left = creditsLeft(usage);
  const used = left === undefined ? undefined : 100 - left;
  const tone = usageTone(used);
  const resets = usage?.nextUnlockAt ? new Date(usage.nextUnlockAt) : undefined;
  return (
    <div className={beside ? styles.beside : styles.row}>
      <button ref={button} type="button" className={styles.button} data-tone={tone} onClick={() => setOpen(value => !value)}
        aria-haspopup="dialog" aria-expanded={open} aria-label={left === undefined ? 'Plan usage' : `Plan usage: ${left} of 100 credits left`}>
        {left === undefined ? null : <span className={styles.count}>{left}</span>}
        <Gauge used={used} tone={tone} />
      </button>
      {left === 0 && !beside ? <OutOfCredits usage={usage} /> : null}
      <AnchoredPortalPopover open={open} onClose={() => setOpen(false)} anchorRef={button} placement={beside ? 'top-start' : 'top-end'} width={300} ariaLabel="Plan usage">
        <div className={styles.panel} data-testid="usage-panel">
          <div className={styles.heading}><strong>Plan usage</strong>{resets && !Number.isNaN(resets.getTime()) ? <span>More at {resets.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span> : null}</div>
          <Row label="Available now" remaining={usage?.availableNowPercent ?? null} />
          <Row label="Whole plan" remaining={usage?.capacityRemainingPercent ?? null} />
          {planLine(usage) || usageStatus(usage) ? <p className={styles.plan}><span>{planLine(usage)}</span><strong data-ready={usageStatus(usage) === 'Ready to use' ? 'yes' : 'no'}>{usageStatus(usage)}</strong></p> : null}
          {left === 0 ? <OutOfCredits usage={usage} /> : null}
        </div>
      </AnchoredPortalPopover>
    </div>
  );
}
