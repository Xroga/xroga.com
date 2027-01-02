import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { consoleState } from '@/lib/adminConsoleAccess';
import { API_URL } from '@/lib/api';
import AdminConsole from './AdminConsole';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin — Xroga', robots: { index: false, follow: false, noarchive: true } };

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login?next=%2Fadmin');

  const role = await supabase.rpc('current_community_role');
  if (consoleState(user, role.error ? null : role.data) === 'denied') notFound();
  return <AdminConsole apiUrl={API_URL} email={user.email ?? ''} />;
}
