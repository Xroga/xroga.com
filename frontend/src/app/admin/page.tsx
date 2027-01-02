import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { consoleState } from '@/lib/adminConsoleAccess';
import { API_URL } from '@/lib/api';
import AdminConsole from './AdminConsole';
import MfaStepUp from './MfaStepUp';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin — Xroga', robots: { index: false, follow: false, noarchive: true } };

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login?next=%2Fadmin');

  const [role, assurance] = await Promise.all([
    supabase.rpc('current_community_role'),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  const state = consoleState(user, role.error ? null : role.data, assurance.error ? null : assurance.data.currentLevel);
  if (state === 'denied') notFound();
  if (state === 'needs_mfa') return <MfaStepUp />;
  return <AdminConsole apiUrl={API_URL} email={user.email ?? ''} />;
}
