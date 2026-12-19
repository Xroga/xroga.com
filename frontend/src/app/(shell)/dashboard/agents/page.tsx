import type { Metadata } from 'next';
import { AgentsClient } from '@/components/agents/AgentsClient';

export const metadata: Metadata = { title: 'Sub-agents | Xroga', robots: { index: false } };

export default function AgentsPage() {
  return <AgentsClient />;
}
