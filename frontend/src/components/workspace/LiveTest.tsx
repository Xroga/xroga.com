'use client';

import { useEffect, useRef } from 'react';
import { MousePointer2 } from 'lucide-react';
import { addStage } from '@/lib/browserBuilder/testStage';

/** The place a running test is shown: the built page itself, with a cursor going from control to control. */
export default function LiveTest() {
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!stage.current) return;
    // The test is only drawn where it can be seen whole, so it is brought up clear of the chat bar once.
    stage.current.scrollIntoView?.({ block: 'center' });
    return addStage(stage.current);
  }, []);
  return <div className="xv-live-test">
    <p><MousePointer2 aria-hidden="true" />Testing in your browser</p>
    <div ref={stage} />
  </div>;
}
