'use client';
import { Component, lazy, Suspense, useMemo, type ReactNode } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { adaptResponseV2, type ResponseInputV2 } from './document';
import { InteractionScopeV2 } from './interactionContext';
import { usesWorkspaceMarks } from '@/lib/savedNativeAnswer';
const Canvas = lazy(() => import('./ResponseCanvasV2'));
class PresentationBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
/** How an answer looks depends only on the answer, never on a check made while the page loaded: a session that could not be
 * confirmed at that moment used to bring back a retired view for the whole visit. */
export function ResponseExperienceGate({ message, streaming, workspace = false, children }: { message: ResponseInputV2; streaming: boolean; /** The answer of work done on the computer: always the Workspace's own look. */ workspace?: boolean; children: ReactNode }) {
  const profileId = useAppStore(s => s.profile?.id);
  const enabled = Boolean(profileId);
  // An answer still being written keeps the same view as the finished one, so nothing changes shape when it ends.
  // An answer written with the Workspace's own marks stays with the renderer that understands them; any other view
  // would show the notation itself, with bare source numbers and no icons.
  const result = useMemo(() => enabled && !streaming && !workspace && !usesWorkspaceMarks(message.content ?? '') ? adaptResponseV2(message) : null, [enabled, message, streaming, workspace]);
  if (!result?.supported || !result.document.nodes.length) return <>{children}</>;
  return <PresentationBoundary key={message.id} fallback={children}><InteractionScopeV2.Provider value={JSON.stringify([profileId, message.id])}><Suspense fallback={children}><Canvas document={result.document} /></Suspense></InteractionScopeV2.Provider></PresentationBoundary>;
}
