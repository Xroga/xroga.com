import React, { type ReactNode } from 'react';
import { AnswerIcon, hasIcon } from '@/components/native-openui/upstream/components/answer-icon';
import { takeMark } from '@/lib/answerMarks';

/** A heading may open with an icon mark, as in every other answer: the icon replaces the mark. */
export function headingV2(children: ReactNode): ReactNode {
  const [first, ...rest] = Array.isArray(children) ? children : [children];
  if (typeof first !== 'string') return children;
  // The joiner keeps the space between the mark's words and a following link.
  const { text, icon, tone } = takeMark(first + (rest.length ? '⁠' : ''));
  if (!icon || !(tone || icon.includes('-') || hasIcon(icon))) return children;
  return <><span className="xv-heading-mark" style={{ display: 'inline-flex', verticalAlign: '-0.15em', marginInlineEnd: '0.4em' }}><AnswerIcon icon={icon} tone={tone} /></span>{text.replace('⁠', '')}{rest}</>;
}
