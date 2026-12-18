'use client';

import { memo, useMemo, type ComponentProps } from 'react';
import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';
import type { LucideIcon } from 'lucide-react';
import { lucideNameForText } from '@/lib/terminal/textIcons';
import type { StepIconKey } from '@/lib/terminal/stepIcons';
import type { XrogaActivityKind } from '@/lib/terminal/activityPresentation';
import { stepIcon } from './stepIcon';

const KNOWN: ReadonlySet<string> = new Set(iconNames);
type Step = { text?: string; icon?: StepIconKey; kind?: XrogaActivityKind; story?: unknown };

/**
 * The picture for one step. A name the worker chose wins; otherwise the nouns in the step's own words are matched to
 * any of Lucide's icons (loaded only when a step needs one), so a step about flights, invoices or drivers gets its
 * own picture; a step with no such words keeps the picture of its kind. The kind's picture also shows while the
 * specific one loads, so the row never jumps.
 */
export const StepGlyph = memo(function StepGlyph({ step, fallback, ...rest }: { step: Step; fallback: LucideIcon } & Omit<ComponentProps<'svg'>, 'ref'>) {
  const Base = stepIcon(step, fallback);
  // A command's own words come first too: what it worked on says more than how it did it.
  const named = Boolean(step.icon) && !step.story;
  const name = useMemo(() => (named || !step.text ? undefined : lucideNameForText(step.text, KNOWN)), [named, step.text]);
  if (!name) return <Base {...rest} />;
  return <DynamicIcon {...rest} name={name as IconName} fallback={() => <Base {...rest} />} />;
});
