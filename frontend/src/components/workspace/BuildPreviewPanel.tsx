'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './buildPreviewPanel.css';

/** The built page, beside the conversation instead of inside it. On a narrow screen it covers the page. */
export function BuildPreviewPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      // Gone for good (another chat was opened), not just drawn again: give the room back.
      setTimeout(() => { if (!document.querySelector('.xv-build-preview')) onClose(); }, 600);
    };
  }, [onClose]);
  if (!mounted) return null;
  return createPortal(<aside className="xv-build-preview" aria-label="Preview">
    <div className="xv-build-preview__bar">
      <p>{title}</p>
      <button type="button" onClick={onClose} aria-label="Close preview"><X className="h-4 w-4" /></button>
    </div>
    {children}
  </aside>, document.body);
}
