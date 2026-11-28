import { FileText, Film, Image as ImageIcon } from 'lucide-react';

/** The files sent with a message, as small cards above it. */
export function AttachedFiles({ files }: { files?: ReadonlyArray<{ name: string; type: string }> }) {
  if (!files?.length) return null;
  return <ul className="xv-attached-files" aria-label="Attached files">
    {files.map((file, index) => {
      const video = / video frame \d+m\d+s\.jpg$/.test(file.name);
      const Icon = video ? Film : file.type.startsWith('image/') ? ImageIcon : FileText;
      const kind = video ? 'Video frame' : file.type.startsWith('image/') ? 'Image' : (file.name.split('.').pop() || 'File').toUpperCase();
      return <li key={index}><Icon size={18} aria-hidden="true" /><span><strong dir="auto">{file.name}</strong><small>{kind}</small></span></li>;
    })}
  </ul>;
}
