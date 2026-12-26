'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { downloadAsk, sizeInWords, watchDownloadAsk } from '@/lib/local/ai';

/** Asks before a large model is fetched to this device. Small ones are simply fetched. */
export function ModelDownloadDialog() {
  const ask = useSyncExternalStore(watchDownloadAsk, downloadAsk, () => undefined);
  const no = useCallback(() => ask?.answer(false), [ask]);
  return <Dialog open={Boolean(ask)} onClose={no} title={ask ? `Download ${sizeInWords(ask.bytes)} once?` : ''}
    description={ask ? `To ${ask.use}, Xroga runs a model on this device. It is downloaded one time and kept in this browser, so your files never have to leave your computer.` : ''}
    footer={<div className="ml-auto flex gap-2">
      <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={no}>Not now</button>
      <button type="button" className="min-h-11 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white" onClick={() => ask?.answer(true)}>Download</button>
    </div>} />;
}
