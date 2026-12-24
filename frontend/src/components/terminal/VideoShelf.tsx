'use client';

import { AudioLines, Film, RotateCw, Square, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { formatTime } from '@/lib/video/analysis';
import { videoSession } from '@/lib/video/workspace';

/** The videos waiting in the message box: what has been read, what is being read and what failed. */
export function VideoShelf({ ids, onRemove }: { ids: readonly string[]; onRemove: (id: string) => void }) {
  const all = useSyncExternalStore(videoSession.subscribe, videoSession.entries, videoSession.entries);
  const videos = ids.flatMap(id => all.find(entry => entry.id === id) ?? []);
  if (!videos.length) return null;
  const ready = videos.filter(entry => entry.status === 'ready').length;
  return <div className="xv-video-shelf">
    {videos.length > 1 ? <p role="status">{ready} of {videos.length} videos ready</p> : null}
    <ul aria-label="Attached videos">
      {videos.map(entry => {
        const state = entry.status === 'ready' && entry.index
          ? !entry.index.width ? formatTime(entry.index.duration) : `${formatTime(entry.index.duration)} · ${entry.index.shots.length} ${entry.index.shots.length === 1 ? 'scene' : 'scenes'}`
          : entry.status === 'reading' ? `Reading ${Math.round(entry.progress * 100)}%`
            : entry.status === 'queued' ? 'Waiting' : entry.status === 'stopped' ? 'Stopped' : entry.error ?? 'Could not be read';
        return <li key={entry.id} data-status={entry.status}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {entry.index?.thumbnail ? <img src={entry.index.thumbnail} alt="" /> : entry.index ? <AudioLines size={18} aria-hidden="true" /> : <Film size={18} aria-hidden="true" />}
          <span><strong dir="auto" title={entry.file.name}>{entry.id} · {entry.file.name}</strong><small>{state}</small></span>
          {entry.status === 'reading' || entry.status === 'queued'
            ? <button type="button" onClick={() => videoSession.stop(entry.id)} aria-label={`Stop reading ${entry.file.name}`}><Square size={13} aria-hidden="true" /></button> : null}
          {entry.status === 'failed' || entry.status === 'stopped'
            ? <button type="button" onClick={() => videoSession.retry(entry.id)} aria-label={`Try ${entry.file.name} again`}><RotateCw size={13} aria-hidden="true" /></button> : null}
          <button type="button" onClick={() => { videoSession.stop(entry.id); onRemove(entry.id); }} aria-label={`Remove ${entry.file.name}`}><X size={13} aria-hidden="true" /></button>
          {entry.status === 'reading' ? <i style={{ width: `${Math.round(entry.progress * 100)}%` }} aria-hidden="true" /> : null}
        </li>;
      })}
    </ul>
  </div>;
}
