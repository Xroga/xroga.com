'use client';

import { AudioLines, Captions, Download, FileText, Film, Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatTime } from '@/lib/video/analysis';
import { recallMade, type MadeCard } from '@/lib/video/made';
import { restorePicture } from '@/lib/video/pictures';
import { videoSession } from '@/lib/video/workspace';
import { CameraWatch } from './CameraWatch';

const sizeOf = (bytes: number) => bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function MadeFileCard({ card }: { card: MadeCard }) {
  const [url, setUrl] = useState<string>(), [gone, setGone] = useState(false), { id, name, type, videoId, pictureId } = card;
  useEffect(() => {
    let address = '', left = false;
    void recallMade({ id, name, type }).then(file => {
      if (left) return;
      if (!file) { setGone(true); return; }
      // Later messages can use it again, also after a reload.
      if (videoId) videoSession.restore(videoId, file);
      if (pictureId) restorePicture(pictureId, file);
      address = URL.createObjectURL(file);
      setUrl(address);
    });
    return () => { left = true; setUrl(undefined); if (address) URL.revokeObjectURL(address); };
  }, [id, name, type, videoId, pictureId]);
  const kind = card.type.split('/')[0], Icon = kind === 'video' ? Film : kind === 'audio' ? AudioLines : kind === 'image' ? ImageIcon : kind === 'application' ? FileText : Captions;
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
    {gone ? <p>This file is not on this device any more. Ask for it again and it will be made anew.</p> : null}
    {card.notes?.map(note => <p key={note}>{note}</p>)}
  </li>;
}

/** Files made for the person from their videos, sound, pictures and PDFs, ready to look at and save. */
export function MadeFiles({ files }: { files?: ReadonlyArray<MadeCard> }) {
  return files?.length ? <ul className="xv-made-files" aria-label="Files made for you">{files.map(card => card.camera ? <CameraWatch key={card.id} card={{ ...card, camera: card.camera }} /> : <MadeFileCard key={card.id} card={card} />)}</ul> : null;
}
