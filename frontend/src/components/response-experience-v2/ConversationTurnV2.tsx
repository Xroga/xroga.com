'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, GitBranch, Pencil, Share2, Square, Volume2 } from 'lucide-react';
import { MessageShareModal } from '@/components/terminal/MessageShareModal';
import { AttachedFiles } from '@/components/terminal/AttachedFiles';
import { MadeFiles } from '@/components/terminal/MadeFiles';
import type { AttachmentCard } from '@/lib/video/cards';
import type { MadeCard } from '@/lib/video/made';
import { serializeAssistantCopy } from '@/lib/assistantCopy';
import { canReadAloud, readAloud } from '@/lib/readAloud';
import { publicAnswerExportText } from '@/lib/publicAnswerText';
import styles from './conversation-v2.module.css';
import { readingScript } from './conversation';
import type { ResponseInputV2 } from './document';
import { richShareSnapshot } from './shareSnapshot';
import { NATIVE_SHARE_PREFIX } from '../../../../backend/src/ai/nativeOpenUiShare';

function TurnActions({ role, content, prompt, message, richResponse, onEdit, onBranch }: { role: 'user' | 'assistant'; content: string; prompt?: string; message?: ResponseInputV2; richResponse?: string; onEdit?: () => void; onBranch?: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [sharing, setSharing] = useState(false);
  const [speech, setSpeech] = useState<'off' | 'on' | 'silent'>('silent');
  const [speechNote, setSpeechNote] = useState('');
  const stopSpeech = useRef<() => void>();
  // Known only in the browser, so the first drawing matches the server's.
  useEffect(() => { if (role === 'assistant' && canReadAloud()) setSpeech('off'); return () => stopSpeech.current?.(); }, [role]);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copiedText = role === 'assistant' ? serializeAssistantCopy(content, {
    collapseDuplicateTables: richResponse?.startsWith(NATIVE_SHARE_PREFIX),
  }) : content;
  async function copy() {
    try {
      await navigator.clipboard.writeText(copiedText);
      setCopyState('copied');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopyState('idle'), 1800);
    } catch { setCopyState('failed'); }
  }
  function listen() {
    if (speech === 'on') { stopSpeech.current?.(); return; }
    setSpeechNote('');
    setSpeech('on');
    stopSpeech.current = readAloud(copiedText, problem => { setSpeech('off'); setSpeechNote(problem ?? ''); });
  }
  if (!content.trim()) return null;
  const snapshot = role === 'assistant' && message && publicAnswerExportText(message.content) === message.content
    ? richResponse ?? richShareSnapshot(message, copiedText)
    : undefined;
  return <>
    <div className={styles.actions} aria-label={role === 'user' ? 'Your message actions' : 'Answer actions'}>
      <button type="button" onClick={() => void copy()} aria-label={copyState === 'copied' ? 'Copied' : 'Copy message'} title="Copy message">{copyState === 'copied' ? <Check /> : <Copy />}</button>
      <button type="button" onClick={() => setSharing(true)} aria-label="Share message" title="Share message"><Share2 /></button>
      {speech !== 'silent' ? <button type="button" onClick={listen} aria-label={speech === 'on' ? 'Stop reading' : 'Read aloud'} title={speech === 'on' ? 'Stop reading' : 'Read aloud'}>{speech === 'on' ? <Square /> : <Volume2 />}</button> : null}
      {onEdit ? <button type="button" onClick={onEdit} aria-label="Edit message" title="Edit and send again"><Pencil /></button> : null}
      {onBranch ? <button type="button" onClick={onBranch} aria-label="Fork from here" title="Fork from here: starts a new chat from this point. This one stays as it is."><GitBranch /></button> : null}
      <span role="status">{copyState === 'failed' ? 'Could not copy. Select the text to copy it.' : copyState === 'copied' ? 'Copied' : speechNote}</span>
    </div>
    <MessageShareModal open={sharing} onClose={() => setSharing(false)} prompt={role === 'assistant' ? prompt : undefined} response={copiedText} richResponse={snapshot} richResponseUnavailable={role === 'assistant' && !!message && !snapshot} literalContent contentLabel={role === 'user' ? 'prompt' : 'answer'} />
  </>;
}

/** Whole-turn presentation only. Submission, approvals and task mutations remain
 * owned by the canonical Workspace and arrive as unchanged control slots. */
/** A long pasted message is shown folded, so it does not push the answer off the screen. */
function PersonMessage({ content }: { content: string }) {
  const [whole, setWhole] = useState(false);
  const lines = content.split('\n').length;
  const folds = lines > 20;
  return <>
    <div className={styles.userMessage} dir="auto" data-script={readingScript(content)} style={folds && !whole ? { maxHeight: '18em', overflow: 'hidden' } : undefined}>{content}</div>
    {folds ? <button type="button" className="xv-show-all" aria-expanded={whole} onClick={() => setWhole((value) => !value)}>{whole ? 'Show less' : `Show all · ${lines} lines`}</button> : null}
  </>;
}

export function ConversationTurnV2({ role, content, copyContent = content, prompt, message, richResponse, streaming, activity, controls, attachedFiles, madeFiles, onEdit, onBranch, stamp, children }: {
  role: 'user' | 'assistant'; content: string; copyContent?: string; prompt?: string;
  message?: ResponseInputV2; richResponse?: string;
  streaming: boolean; activity?: ReactNode; controls?: ReactNode; children?: ReactNode;
  attachedFiles?: ReadonlyArray<AttachmentCard>;
  madeFiles?: ReadonlyArray<MadeCard>;
  /** Puts the sent message back in the message box to change and send again. The earlier turn stays as it was. */
  onEdit?: () => void;
  /** Opens a new chat from this turn, with this chat's conversation up to here. */
  onBranch?: () => void;
  /** When it was sent, or whether and when its work was completed. */
  stamp?: string;
}) {
  return <div className={styles.turn} data-conversation-turn-v2={role}>
    {role === 'user' ? <>
      <AttachedFiles files={attachedFiles} />
      {content ? <PersonMessage content={content} /> : null}
      {stamp ? <p className="m-0 w-full text-right text-[11px] text-[var(--muted)]">{stamp}</p> : null}
      <TurnActions role={role} content={content} onEdit={onEdit} onBranch={onBranch} />
    </> : <>
      {activity && <div className={styles.activity}>{activity}</div>}
      {controls && <div className={styles.controls}>{controls}</div>}
      <div className={styles.answer} data-script={readingScript(content || copyContent)}>{children}</div>
      <MadeFiles files={madeFiles} />
      {stamp ? <p className="m-0 text-[11px] text-[var(--muted)]">{stamp}</p> : null}
      {!streaming && <TurnActions role={role} content={copyContent} prompt={prompt} message={message} richResponse={richResponse} onBranch={onBranch} />}
    </>}
  </div>;
}
