'use client';

import { type ReactNode } from 'react';
import { X, Film } from 'lucide-react';
import { ChatBarMicrophoneButton, ChatBarSendButton, ChatBarUploadButton, type SendButtonState, type ChatbarSurface } from './ChatBarButtons';
import { AnimatedIcon } from '@/components/icons/animated/AnimatedIcon';
import { FileTextIcon } from '@/components/icons/animated/FileTextIcon';
import { ImageIcon } from '@/components/icons/animated/ImageIcon';
import { cn } from '@/lib/utils';

const FILE_ROWS = 2;

function FilePreviewGlyph({ type }: { type: string }) {
  if (type.startsWith('image/')) return <AnimatedIcon icon={ImageIcon} size={24} intro={false} />;
  if (type.startsWith('video/')) return <Film className="h-6 w-6" aria-hidden="true" />;
  return <AnimatedIcon icon={FileTextIcon} size={24} intro={false} />;
}

export function ChatBarFileStrip({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (index: number) => void;
}) {
  if (files.length === 0) return null;

  return (
    <div className="border-b border-[var(--card-border)]/30 px-3 py-2">
      <div className="xv-chatbar-files-scroll overflow-x-auto overflow-y-hidden scrollbar-hide">
        <div
          className="grid grid-flow-col gap-2 w-max"
          style={{ gridTemplateRows: `repeat(${FILE_ROWS}, minmax(0, auto))` }}
        >
          {files.map((f, i) => {
            const isImage = f.type.startsWith('image/');
            const url = isImage ? URL.createObjectURL(f) : null;
            return (
              <div
                key={`${f.name}-${i}`}
                className="relative flex flex-col items-center gap-1 text-[10px] px-2 py-2 rounded-xl bg-white/5 border border-[var(--card-border)] w-[100px] sm:w-[120px] shrink-0"
              >
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt="" className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg object-cover shrink-0" />
                ) : (
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-white/5 flex items-center justify-center">
                    <FilePreviewGlyph type={f.type} />
                  </div>
                )}
                <span className="w-full truncate text-center text-[var(--foreground)]">{f.name}</span>
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  className="p-0.5 hover:text-red-400 shrink-0"
                  aria-label={`Remove ${f.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ChatBarDragOverlay({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[inherit] bg-[var(--accent)]/8 backdrop-blur-[2px] border-2 border-dashed border-[var(--accent)]/50 pointer-events-none">
      <div className="xv-drag-drop-card px-6 py-4 rounded-2xl border border-[var(--accent)]/40 bg-[var(--card)]/90 shadow-xl text-center">
        <p className="text-sm font-semibold text-[var(--foreground)]">Drag & drop</p>
        <p className="text-[10px] text-[var(--muted)] mt-1">Images, video, audio, documents</p>
      </div>
    </div>
  );
}

export function ChatBarInputRow({
  arrowSend = false,
  uploading,
  onUploadClick,
  sendState,
  stopping,
  onStop,
  surface = 'dashboard',
  hideUpload = false,
  hideMicrophone = false,
  leadingExtras,
  trailingExtras,
  onTranscript,
  compactGo = false,
  hints,
  children,
}: {
  arrowSend?: boolean;
  uploading: boolean;
  onUploadClick: () => void;
  sendState: SendButtonState;
  stopping?: boolean;
  onStop?: () => void;
  surface?: ChatbarSurface;
  hideUpload?: boolean;
  hideMicrophone?: boolean;
  /** Sits beside the attach button, at the composer's bottom-left. */
  leadingExtras?: ReactNode;
  /** Sits just before the mic and send pair, at the bottom-right. */
  trailingExtras?: ReactNode;
  onTranscript?: (transcript: string) => void;
  compactGo?: boolean;
  /** Words under Speak and Send until each has been used. */
  hints?: { show: { speak: boolean; send: boolean }; dismiss: (hint: 'speak' | 'send') => void };
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'relative flex flex-col gap-1.5 xv-chatbar-row-modern xv-chatbar-row--stacked',
        surface === 'homepage' && 'xv-chatbar-row--home'
      )}
    >
      <div className="xv-chatbar-compose-field w-full min-w-0 relative">{children}</div>
      <div data-xroga-voice-stage="" className="xv-voice-session-stage" />
      <div className="xv-chatbar-tools flex items-center gap-1.5 w-full">
        {leadingExtras}
        {!hideUpload && (
          <ChatBarUploadButton onClick={onUploadClick} active={uploading} surface={surface} />
        )}
        <div className="flex-1 min-w-[4px]" />
        {hints ? (
          <span className="xv-hinted" onClickCapture={() => hints.dismiss('speak')}>
            {trailingExtras}
            {hints.show.speak ? <span className="xv-button-hint" aria-hidden="true">Speak</span> : null}
          </span>
        ) : trailingExtras}
        <div className="xv-chatbar-actions flex items-center gap-1.5 shrink-0">
          {!hideMicrophone && onTranscript ? (
            <ChatBarMicrophoneButton onTranscript={onTranscript} surface={surface} />
          ) : null}
          <span className="xv-hinted" onClickCapture={() => hints?.dismiss('send')}>
            <ChatBarSendButton arrowIcon={arrowSend} stopping={stopping} onStop={onStop} state={sendState} surface={surface} compact={compactGo} />
            {hints?.show.send ? <span className="xv-button-hint" aria-hidden="true">Send<br />prompt</span> : null}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Modern pill chips for GitHub / Deploy toolbar */
export function ChatBarToolChip({
  icon,
  label,
  onClick,
  accent,
  connected,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  accent?: string;
  connected?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="xv-chatbar-chip flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-medium border transition-all hover:-translate-y-px"
      style={
        accent
          ? { borderColor: `${accent}44`, background: `${accent}12`, color: 'var(--foreground)' }
          : undefined
      }
    >
      {connected ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" /> : null}
      {icon}
      <span>{label}</span>
    </button>
  );
}
