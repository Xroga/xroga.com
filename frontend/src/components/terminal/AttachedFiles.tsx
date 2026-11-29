import { FileText, Film, Image as ImageIcon } from 'lucide-react';
import { formatTime } from '@/lib/video/analysis';
import type { AttachmentCard } from '@/lib/video/cards';

/** The files sent with a message, as small cards above it. */
export function AttachedFiles({ files: all }: { files?: ReadonlyArray<AttachmentCard> }) {
  // A follow-up about an earlier video repeats no card.
  const files = all?.filter(file => !file.repeated);
  if (!files?.length) return null;
  return <ul className="xv-attached-files" aria-label="Attached files">
    {files.map((file, index) => {
      const video = Boolean(file.videoId);
      const Icon = video ? Film : file.type.startsWith('image/') ? ImageIcon : FileText;
      const kind = video ? `Video${file.seconds ? ` · ${formatTime(file.seconds)}` : ''}` : file.type.startsWith('image/') ? 'Image' : (file.name.split('.').pop() || 'File').toUpperCase();
      return <li key={index}>{/* eslint-disable-next-line @next/next/no-img-element */}
        {file.thumbnail ? <img src={file.thumbnail} alt="" /> : <Icon size={18} aria-hidden="true" />}<span><strong dir="auto">{file.name}</strong><small>{kind}</small></span></li>;
    })}
  </ul>;
}
