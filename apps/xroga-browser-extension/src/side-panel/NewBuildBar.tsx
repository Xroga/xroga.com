// A newer build of this unpacked extension is on disk (update/self-reload.ts): one press loads it. With the panel closed it loads itself.
import { useEffect, useState } from 'react';
import { READY_KEY } from '@src/update/self-reload';

export function NewBuildBar() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const session = chrome.storage?.session;
    if (!session?.onChanged) return;
    void session.get(READY_KEY).then(v => setReady(!!v[READY_KEY]), () => undefined);
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (READY_KEY in changes) setReady(!!changes[READY_KEY].newValue);
    };
    session.onChanged.addListener(changed);
    return () => session.onChanged.removeListener(changed);
  }, []);
  if (!ready) return null;
  return (
    <button type="button" className="mx-3 mb-1 shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700" onClick={() => chrome.runtime.reload()}>
      New version ready. Update now
    </button>
  );
}
