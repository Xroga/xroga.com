'use client';

import { useEffect } from 'react';
import { modelAnswerer } from '@/lib/models/previewBridge';

/** Answers a built game that asks for a model (see lib/models). Draws nothing. */
export default function PreviewModels() {
  useEffect(() => {
    const answer = modelAnswerer();
    const listen = (event: MessageEvent) => void answer(event);
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  return null;
}
