'use client';

import { AudioLines, FileText, Film, Image as ImageIcon } from 'lucide-react';
import { useRef } from 'react';
import { formatTime } from '@/lib/video/analysis';
import type { AttachmentCard } from '@/lib/video/cards';

/** A picture or a video frame, shown where it was sent; pressing it shows it large. */
function Preview({ src, name }: { src: string; name: string }) {
  const large = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" aria-label={`Show ${name} larger`} onClick={() => large.current?.showModal()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={name} />
    </button>
    <dialog ref={large} aria-label={name} onClick={() => large.current?.close()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={name} />
    </dialog>
  </>;
}

/** The files sent with a message, as cards above it. */
export function AttachedFiles({ files: all }: { files?: ReadonlyArray<AttachmentCard> }) {
  // A follow-up about an earlier video repeats no card.
  const files = all?.filter(file => !file.repeated);
  if (!files?.length) return null;
  return <ul className="xv-attached-files" aria-label="Attached files">
    {files.map((file, index) => {
      const video = Boolean(file.videoId) || file.type.startsWith('video/');
      const sound = file.type.startsWith('audio/'), Icon = sound ? AudioLines : video ? Film : file.type.startsWith('image/') ? ImageIcon : FileText;
      const kind = video ? `${sound ? 'Recording' : 'Video'}${file.seconds ? ` · ${formatTime(file.seconds)}` : ''}` : file.type.startsWith('image/') ? 'Image' : (file.name.split('.').pop() || 'File').toUpperCase();
      return <li key={index} data-preview={file.thumbnail ? true : undefined}>
        {file.thumbnail ? <Preview src={file.thumbnail} name={file.name} /> : <Icon size={18} aria-hidden="true" />}
        <span><strong dir="auto" title={file.name}>{file.name}</strong><small>{kind}</small></span></li>;
    })}
  </ul>;
}
