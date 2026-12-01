'use client';
import { Component, createContext, lazy, Suspense, useContext, useMemo, type ReactNode } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { adaptResponseV2, type ResponseInputV2 } from './document';
import { InteractionScopeV2 } from './interactionContext';
import { usesWorkspaceMarks } from '@/lib/savedNativeAnswer';
const Canvas = lazy(() => import('./ResponseCanvasV2'));
const PresentationAccessContext = createContext<string | null>(null);

/** The ID comes only from request-scoped server authorization, never a query ID. */
export function ResponseExperienceProvider({ authorizedUserId, children }: { authorizedUserId: string | null; children: ReactNode }) {
  return <PresentationAccessContext.Provider value={authorizedUserId}>{children}</PresentationAccessContext.Provider>;
}
class PresentationBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function useResponseExperienceEnabled() {
  const authorizedUserId = useContext(PresentationAccessContext);
  const profileId = useAppStore(s => s.profile?.id);
  return Boolean(authorizedUserId && authorizedUserId === profileId);
}
export function ResponseExperienceGate({ message, streaming, children }: { message: ResponseInputV2; streaming: boolean; children: ReactNode }) {
  const authorizedUserId = useContext(PresentationAccessContext);
  const profileId = useAppStore(s => s.profile?.id);
  const enabled = Boolean(authorizedUserId && authorizedUserId === profileId);
  // An answer still being written keeps the same view as the finished one, so nothing changes shape when it ends.
  // An answer written with the Workspace's own marks stays with the renderer that understands them; any other view
  // would show the notation itself, with bare source numbers and no icons.
  const result = useMemo(() => enabled && !streaming && !usesWorkspaceMarks(message.content ?? '') ? adaptResponseV2(message) : null, [enabled, message, streaming]);
  if (!result?.supported || !result.document.nodes.length) return <>{children}</>;
  return <PresentationBoundary key={message.id} fallback={children}><InteractionScopeV2.Provider value={JSON.stringify([authorizedUserId, message.id])}><Suspense fallback={children}><Canvas document={result.document} /></Suspense></InteractionScopeV2.Provider></PresentationBoundary>;
}
