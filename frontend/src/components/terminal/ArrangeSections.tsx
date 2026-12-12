'use client';

import { useState } from 'react';
import { GripVertical } from 'lucide-react';
import { moveBlock, pageBlocks } from '@/lib/browserBuilder/arrange';
import { editBuild } from './BuildCodeSave';

/** Drag a section, or move it with the arrow keys, and the page's own file is reordered. No model call. */
export function ArrangeSections({ name, html }: { name: string; html: string }) {
  const [held, setHeld] = useState<number>();
  const blocks = pageBlocks(html);
  if (!blocks.length) return null;
  const move = (from: number, to: number) => editBuild((files) => ({ ...files, [name]: moveBlock(files[name]!, from, to) }));
  return <details className="border-b border-[var(--card-border)]/40 px-2 py-1 text-xs">
    <summary className="cursor-pointer text-[var(--muted)]">Arrange sections</summary>
    <ul className="mt-1 max-h-44 overflow-auto">{blocks.map((block, i) => <li key={`${block.start}:${block.label}`} draggable tabIndex={0}
      className="flex cursor-grab items-center gap-1 rounded px-1 py-1 hover:bg-[var(--card-border)]/20"
      onDragStart={(event) => { setHeld(i); event.dataTransfer.setData('text/plain', String(i)); }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); if (held !== undefined) move(held, i); setHeld(undefined); }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (step && blocks[i + step]) { event.preventDefault(); move(i, i + step); }
      }}><GripVertical className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="truncate">{block.label}</span></li>)}</ul>
  </details>;
}
