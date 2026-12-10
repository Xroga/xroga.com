'use client';

import { useEffect, useRef, useState } from 'react';

const read = () => fetch('/api/release', { cache: 'no-store' }).then((answer) => answer.json() as Promise<{ deployment?: string }>).then((body) => body.deployment).catch(() => undefined);

/** A tab left open keeps running the code it loaded, so it says when a newer version is out. */
export default function UpdateNotice() {
  const loaded = useRef<string>();
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = await read();
      if (!now) return;
      if (!loaded.current) loaded.current = now; else if (loaded.current !== now) setNewer(true);
    };
    void check();
    const timer = setInterval(() => void check(), 5 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  return newer ? <button type="button" onClick={() => window.location.reload()}
    className="fixed left-1/2 top-3 z-[210] -translate-x-1/2 rounded-full border border-blue-400/60 bg-black px-4 py-2 text-xs font-medium text-white shadow-lg">New version of Xroga is ready. Reload</button> : null;
}
