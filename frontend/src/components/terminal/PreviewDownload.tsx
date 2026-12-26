'use client';

import { useEffect, useState } from 'react';
import { previewFile, type PreviewFile } from '@/lib/browserBuilder/previewDownload';

/** The button for a file the preview made, such as a saved film. */
export default function PreviewDownload() {
  const [made, setMade] = useState<(PreviewFile & { url: string }) | null>(null);

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const file = previewFile(event.origin, event.data);
      if (file) setMade({ ...file, url: URL.createObjectURL(file.file) });
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  useEffect(() => (made ? () => URL.revokeObjectURL(made.url) : undefined), [made]);

  if (!made) return null;
  return (
    <div role="status" className="absolute inset-x-2 bottom-2 z-10 flex items-center gap-3 rounded-xl border border-black/10 bg-white p-2 pl-3 text-sm text-black shadow-lg">
      <span className="min-w-0 flex-1 truncate">
        {made.name} · {(made.file.size / 1e6).toFixed(1)} MB
      </span>
      <a href={made.url} download={made.name} className="rounded-lg bg-black px-3 py-2 text-white">
        Download
      </a>
      <button type="button" onClick={() => setMade(null)} aria-label="Close" className="px-2 py-2">
        ✕
      </button>
    </div>
  );
}
