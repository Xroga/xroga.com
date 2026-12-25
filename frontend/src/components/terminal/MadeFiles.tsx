'use client';

import { AudioLines, Captions, Download, Film, Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatTime } from '@/lib/video/analysis';
import { madeFile, type MadeCard } from '@/lib/video/made';
import { CameraWatch } from './CameraWatch';

const sizeOf = (bytes: number) => bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function MadeFileCard({ card }: { card: MadeCard }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const file = madeFile(card.id);
    if (!file) return;
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => { setUrl(undefined); URL.revokeObjectURL(address); };
  }, [card.id]);
  const kind = card.type.split('/')[0], Icon = kind === 'video' ? Film : kind === 'audio' ? AudioLines : kind === 'image' ? ImageIcon : Captions;
  const facts = [card.seconds ? formatTime(card.seconds) : '', card.width ? `${card.width}×${card.height}` : '', sizeOf(card.size)].filter(Boolean).join(' · ');
  return <li>
    {url && kind === 'video' ? <video src={url} poster={card.thumbnail} controls playsInline preload="metadata" aria-label={card.name} /> : null}
    {url && kind === 'audio' ? <audio src={url} controls preload="metadata" aria-label={card.name} /> : null}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url && kind === 'image' ? <img src={url} alt={card.name} /> : null}
    <div>
      <Icon size={18} aria-hidden="true" />
      <span><strong dir="auto">{card.name}</strong><small>{facts}</small></span>
      {url ? <a href={url} download={card.name} aria-label={`Download ${card.name}`}><Download size={16} aria-hidden="true" /> Download</a> : null}
    </div>
    {url ? null : <p>This file was made in an earlier visit and is no longer kept. Ask for it again with the video attached.</p>}
    {card.notes?.map(note => <p key={note}>{note}</p>)}
  </li>;
}

/** Files made from the person's videos, ready to play and save. */
export function MadeFiles({ files }: { files?: ReadonlyArray<MadeCard> }) {
  return files?.length ? <ul className="xv-made-files" aria-label="Files made for you">{files.map(card => card.camera ? <CameraWatch key={card.id} card={{ ...card, camera: card.camera }} /> : <MadeFileCard key={card.id} card={card} />)}</ul> : null;
}
