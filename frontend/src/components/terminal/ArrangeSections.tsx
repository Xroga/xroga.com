'use client';

import { useState } from 'react';
import { Copy, GripVertical, Trash2 } from 'lucide-react';
import { BLOCKS, duplicateBlock, insertBlock, moveBlock, pageBlocks, removeBlock } from '@/lib/browserBuilder/arrange';
import { asJsx, jsxBlocks } from '@/lib/browserBuilder/arrangeJsx';
import { editBuild } from './BuildCodeSave';

/** The file whose sections can be edited: a plain page's own, otherwise the component with the most of them. */
export function editableSections(files: ReadonlyArray<{ path: string; content: string }>) {
  const plain = files.find((file) => file.path === 'index.html');
  if (plain && pageBlocks(plain.content).length) return plain;
  let best: { path: string; content: string } | undefined, most = 1;
  for (const file of files) {
    const count = /\.[jt]sx$/.test(file.path) ? jsxBlocks(file.content).length : 0;
    if (count > most) { best = file; most = count; }
  }
  return best;
}

/** The page editor: drag a section to move it, drag a ready-made block in, copy or delete. Every change edits
 *  the page's own file, so undo, the code view, downloads and GitHub all carry it. No model call. */
export function ArrangeSections({ name, html }: { name: string; html: string }) {
  const [held, setHeld] = useState<{ section?: number; block?: number }>();
  const jsx = /\.[jt]sx$/.test(name), read = jsx ? jsxBlocks : pageBlocks;
  const piece = (block: string) => jsx ? asJsx(block) : block;
  const blocks = read(html);
  if (!blocks.length) return null;
  const change = (make: (page: string) => string) => editBuild((files) => ({ ...files, [name]: make(files[name]!) }));
  const drop = (to: number) => {
    if (held?.section !== undefined) change((page) => moveBlock(page, held.section!, Math.min(to, blocks.length - 1), read));
    else if (held?.block !== undefined) change((page) => insertBlock(page, to, piece(BLOCKS[held.block!]!.html), read));
    setHeld(undefined);
  };
  const target = (to: number) => ({
    onDragOver: (event: React.DragEvent) => event.preventDefault(),
    onDrop: (event: React.DragEvent) => { event.preventDefault(); drop(to); },
  });
  const icon = 'rounded p-1 text-[var(--muted)] hover:text-[var(--foreground)]';
  return <details className="border-b border-[var(--card-border)]/40 px-2 py-1 text-xs">
    <summary className="cursor-pointer text-[var(--muted)]">Edit page</summary>
    <p className="mt-1 text-[var(--muted)]">Drag a block into the list, or press it to add it at the end.</p>
    <div className="mt-1 flex flex-wrap gap-1">{BLOCKS.map((block, i) => <button key={block.name} type="button" draggable
      className="cursor-grab rounded-md border border-[var(--card-border)] px-2 py-1"
      onDragStart={(event) => { setHeld({ block: i }); event.dataTransfer.setData('text/plain', block.name); }}
      onClick={() => change((page) => insertBlock(page, blocks.length, piece(block.html), read))}>+ {block.name}</button>)}</div>
    <ul className="mt-1 max-h-48 overflow-auto">{blocks.map((section, i) => <li key={`${section.start}:${section.label}`} draggable tabIndex={0} {...target(i)}
      className="flex cursor-grab items-center gap-1 rounded px-1 py-1 hover:bg-[var(--card-border)]/20"
      onDragStart={(event) => { setHeld({ section: i }); event.dataTransfer.setData('text/plain', String(i)); }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (step && blocks[i + step]) { event.preventDefault(); change((page) => moveBlock(page, i, i + step, read)); }
      }}>
      <GripVertical className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{section.label}</span>
      <button type="button" className={icon} aria-label={`Copy ${section.label}`} onClick={() => change((page) => duplicateBlock(page, i, read))}><Copy className="h-3 w-3" /></button>
      <button type="button" className={icon} aria-label={`Delete ${section.label}`} onClick={() => change((page) => removeBlock(page, i, read))}><Trash2 className="h-3 w-3" /></button>
    </li>)}
      <li {...target(blocks.length)} className="rounded border border-dashed border-[var(--card-border)] px-1 py-1 text-center text-[var(--muted)]">Drop here to put it last</li>
    </ul>
  </details>;
}
